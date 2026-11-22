import 'server-only';
import { DiscoveryUnavailable } from '../domain/discovery';
import { profileMediaUrl } from '@/modules/profiles/domain/media-url';

import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { createSupabaseRestrictedAdminClient } from '@/lib/supabase/admin';
import { buildSafeStorageObjectPath } from '@/modules/profiles/domain/schemas';
import {
  MAX_LOOK_IMAGE_BYTES,
  validateAndSanitizeImageBuffer,
} from '@/modules/social/domain/media-security';
import {
  createLookMetadataSchema,
  cursorQuerySchema,
  imageAltTextSchema,
  MAX_IMAGES_PER_LOOK,
  normalizeTagList,
  updateLookMetadataSchema,
} from '@/modules/social/domain/schemas';
import type { CursorPaginatedResult, LookPostSummary } from '@/modules/social/domain/types';
import type { Phase3Database } from './db-overlay.types';
import {
  assertActiveMediaProfile,
  isOwnedMediaPath,
  LOOK_MEDIA_BUCKET,
  removeMediaObjects,
} from './media-storage';

export interface RawUploadImageFile {
  readonly bytes: Uint8Array;
  readonly altText?: string | undefined;
}

export interface LookPostMutationResult {
  readonly ok: boolean;
  readonly postId?: string;
  readonly message?: string;
  readonly fieldErrors?: Record<string, string>;
}

export interface EnrichedLookPost extends LookPostSummary {
  readonly imageDescriptions: readonly (string | null)[];
  readonly imageSizes: readonly { width: number; height: number }[];
  readonly authorUsername: string;
  readonly authorDisplayName: string;
  readonly avatarUrl: string | undefined;
}

/**
 * Valida e reencoda todas as imagens antes do upload. A RPC transacional
 * vincula os arquivos já armazenados ao post.
 */
export async function executeCreateLookPost(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly clientIpKey: string;
  readonly rawMetadata: unknown;
  readonly rawImages: readonly RawUploadImageFile[];
}): Promise<LookPostMutationResult> {
  const { data: userData, error: authErr } = await params.supabase.auth.getUser();
  const user = userData?.user;

  if (authErr || !user || user.is_anonymous === true || !user.email_confirmed_at) {
    throw new AppError('UNAUTHORIZED', 'Autenticação confirmada é obrigatória para publicar looks.', 401);
  }

  enforceRateLimit({
    key: `social:create-post:${user.id}`,
    maxRequests: 6,
    windowMs: 60_000,
  });

  if (params.rawImages.length < 1 || params.rawImages.length > MAX_IMAGES_PER_LOOK) {
    return {
      ok: false,
      fieldErrors: {
        images: `Envie entre 1 e ${MAX_IMAGES_PER_LOOK} imagens para publicar um look.`,
      },
    };
  }

  const parsedMeta = createLookMetadataSchema.safeParse(params.rawMetadata);
  if (!parsedMeta.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsedMeta.error.issues) {
      const key = issue.path[0];
      if (typeof key === 'string' && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { ok: false, fieldErrors };
  }

  const normalizedTags = normalizeTagList(parsedMeta.data.tags);

  const altTexts = validateImageAltTexts(params.rawImages, parsedMeta.data.altTexts);
  if (altTexts === null) {
    return { ok: false, fieldErrors: { altTexts: 'Use até 200 caracteres no texto alternativo.' } };
  }

  await assertActiveMediaProfile(params.supabase, user.id);
  const preparedImages = [];
  for (const [index, image] of params.rawImages.entries()) {
    const sanitized = await validateAndSanitizeImageBuffer(image.bytes, MAX_LOOK_IMAGE_BYTES);
    preparedImages.push({
      sanitized,
      storagePath: buildSafeStorageObjectPath(user.id, sanitized.extension),
      altText: altTexts[index] || null,
    });
  }

  const admin = createSupabaseRestrictedAdminClient<Phase3Database>();
  const attemptedPaths: string[] = [];
  let canRemoveUploads = true;
  try {
    for (const item of preparedImages) {
      attemptedPaths.push(item.storagePath);
      const { error: uploadErr } = await admin.storage
        .from(LOOK_MEDIA_BUCKET)
        .upload(item.storagePath, item.sanitized.sanitizedBytes, {
          contentType: item.sanitized.mimeType,
          cacheControl: '0',
          upsert: false,
        });

      if (uploadErr) {
        throw new AppError(
          'INTERNAL_ERROR',
          'Falha ao armazenar imagem do look com segurança.',
          500,
        );
      }
    }

    const rpcImagesPayload = preparedImages.map((item) => ({
      storagePath: item.storagePath,
      mimeType: item.sanitized.mimeType,
      width: item.sanitized.width,
      height: item.sanitized.height,
      byteSize: item.sanitized.byteSize,
      altText: item.altText,
    }));

    // A transport failure does not say whether PostgreSQL committed the post.
    canRemoveUploads = false;
    const { data: postId, error: rpcErr, status } = await admin.rpc('create_validated_look_post', {
      p_actor_id: user.id,
      p_caption: parsedMeta.data.caption,
      p_images: rpcImagesPayload,
      p_tags: normalizedTags,
    });

    if (rpcErr || !postId) {
      canRemoveUploads = status >= 400 && status < 500
        && /^(22|23|42)[A-Z0-9]{3}$/.test(rpcErr?.code ?? '');
      throw new AppError(
        'INTERNAL_ERROR',
        'Não foi possível concluir o registro da publicação.',
        500,
      );
    }

    return {
      ok: true,
      postId,
      message: 'Look publicado com sucesso!',
    };
  } catch (err) {
    if (canRemoveUploads) {
      await removeMediaObjects(admin, LOOK_MEDIA_BUCKET, attemptedPaths);
    } else {
      console.error('LookRoom: publicação ficou com resultado indeterminado.', { images: attemptedPaths.length });
    }

    if (err instanceof AppError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: 'Ocorreu um erro ao publicar seu look.',
    };
  }
}

function validateImageAltTexts(
  images: readonly RawUploadImageFile[],
  metadata: readonly (string | undefined)[],
): (string | undefined)[] | null {
  const texts = [];
  for (const [index, image] of images.entries()) {
    const parsed = imageAltTextSchema.safeParse(metadata[index] ?? image.altText);
    if (!parsed.success) return null;
    texts.push(parsed.data);
  }
  return texts;
}

/**
 * Edita legenda e tags de um look pertencente exclusivamente ao próprio autor.
 */
export async function executeUpdateLookPost(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<LookPostMutationResult> {
  const { data: userData, error: authErr } = await params.supabase.auth.getUser();
  const user = userData?.user;

  if (authErr || !user || user.is_anonymous === true || !user.email_confirmed_at) {
    throw new AppError('UNAUTHORIZED', 'Faça login para editar sua publicação.', 401);
  }

  enforceRateLimit({
    key: `social:update-post:${user.id}`,
    maxRequests: 10,
    windowMs: 60_000,
  });

  const parsed = updateLookMetadataSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === 'string' && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { ok: false, fieldErrors };
  }

  const normalizedTags = normalizeTagList(parsed.data.tags);

  const admin = createSupabaseRestrictedAdminClient<Phase3Database>();
  const { data: updatedId, error: rpcErr } = await admin.rpc('update_owned_look_post', {
    p_actor_id: user.id,
    p_post_id: parsed.data.postId,
    p_caption: parsed.data.caption,
    p_tags: normalizedTags,
  });

  if (rpcErr || !updatedId) {
    if (rpcErr?.code === '42501') {
      throw new AppError('FORBIDDEN', 'Você não tem permissão para editar esta publicação.', 403);
    }
    return {
      ok: false,
      message: 'Não foi possível atualizar a publicação.',
    };
  }

  return {
    ok: true,
    postId: updatedId,
    message: 'Look atualizado com sucesso.',
  };
}

/**
 * Exclui um look pertencente ao próprio usuário e remove as imagens correspondentes do Storage.
 */
export async function executeDeleteOwnLookPost(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly clientIpKey: string;
  readonly postId: string;
}): Promise<LookPostMutationResult> {
  const { data: userData, error: authErr } = await params.supabase.auth.getUser();
  const user = userData?.user;

  if (authErr || !user || user.is_anonymous === true || !user.email_confirmed_at) {
    throw new AppError('UNAUTHORIZED', 'Faça login para excluir sua publicação.', 401);
  }

  enforceRateLimit({
    key: `social:delete-post:${user.id}`,
    maxRequests: 10,
    windowMs: 60_000,
  });

  const admin = createSupabaseRestrictedAdminClient<Phase3Database>();
  const { data: deletedPaths, error } = await admin.rpc('delete_owned_look_post', {
    p_actor_id: user.id,
    p_post_id: params.postId,
  });
  if (error?.code === '42501') {
    throw new AppError('FORBIDDEN', 'Publicação indisponível para exclusão.', 403);
  }
  if (error || !deletedPaths) {
    return { ok: false, message: 'Não foi possível confirmar a exclusão da publicação.' };
  }

  const ownedPaths = deletedPaths.filter((path) => isOwnedMediaPath(path, user.id));
  const cleanup = await Promise.all([
    removeMediaObjects(admin, LOOK_MEDIA_BUCKET, ownedPaths),
    removeMediaObjects(admin, 'look-media', ownedPaths),
  ]);

  return {
    ok: true,
    postId: params.postId,
    message: cleanup.every(Boolean)
      ? 'Publicação excluída permanentemente.'
      : 'Publicação excluída. A remoção dos arquivos não pôde ser confirmada.',
  };
}

/**
 * Consulta looks visíveis ao usuário atual com paginação determinística por cursor `(created_at, id)`.
 */
export async function fetchCursorPaginatedLooks(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly authorId?: string;
  readonly tagSlug?: string;
  readonly discovery?: {term?:string;tag?:string;lookId?:string};
  readonly followingViewerId?: string;
  readonly rawCursor?: unknown;
}): Promise<CursorPaginatedResult<EnrichedLookPost>> {
  const cursor = cursorQuerySchema.parse(params.rawCursor ?? {});
  const fetchLimit = cursor.limit + 1;

  let postIdsFilter: string[] | null = null;
  if (params.tagSlug) {
    const { data: tagRow } = await params.supabase
      .from('tags')
      .select('id')
      .eq('slug', params.tagSlug.toLowerCase())
      .maybeSingle();

    if (!tagRow) {
      return { items: [], nextCursor: null };
    }

    const { data: postTagRows } = await params.supabase
      .from('post_tags')
      .select('post_id')
      .eq('tag_id', tagRow.id)
      .limit(200);

    postIdsFilter = (postTagRows ?? []).map((r) => r.post_id);
    if (postIdsFilter.length === 0) {
      return { items: [], nextCursor: null };
    }
  }

  const posts = params.supabase.from('posts');
  const fields = 'id, author_id, caption, created_at';
  // The two inner embeds filter root posts before ORDER BY and LIMIT.
  const source = params.followingViewerId
    ? posts.select('id,author_id,caption,created_at,author:profiles!posts_author_id_fkey!inner(id,relationship:follows!follows_following_id_fkey!inner(status))')
        .eq('author.relationship.follower_id', params.followingViewerId)
        .eq('author.relationship.status', 'accepted')
        .eq('author.is_suspended', false)
    : posts.select(fields);
  let query = source
    .eq('is_hidden_by_moderation', false)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(fetchLimit);

  if (params.authorId) {
    query = query.eq('author_id', params.authorId);
  }

  if (postIdsFilter) {
    query = query.in('id', postIdsFilter);
  }

  if (cursor.cursorCreatedAt && cursor.cursorId) {
    query = query.or(
      `created_at.lt.${cursor.cursorCreatedAt},and(created_at.eq.${cursor.cursorCreatedAt},id.lt.${cursor.cursorId})`,
    );
  }

  const {data:postRows,error} = params.discovery ? await params.supabase.rpc('discover_looks',{
    term:params.discovery.term ?? '', tag:params.discovery.tag ?? null, look_id:params.discovery.lookId ?? null,
    before_time:cursor.cursorCreatedAt ?? null,before_id:cursor.cursorId ?? null,page_size:fetchLimit,
  }) : await query;
  if (params.discovery && error?.code==='PGRST202') throw new DiscoveryUnavailable();
  if (error) throw new Error('Falha ao consultar publicações.');
  if (!postRows || postRows.length === 0) {
    return { items: [], nextCursor: null };
  }

  const hasMore = postRows.length > cursor.limit;
  const pagePosts = hasMore ? postRows.slice(0, cursor.limit) : postRows;
  const items = await enrichLookRows(params.supabase,pagePosts);
  const lastPost = pagePosts[pagePosts.length - 1];
  const nextCursor =
    hasMore && lastPost
      ? {
          createdAt: lastPost.created_at,
          id: lastPost.id,
        }
      : null;

  return { items, nextCursor };
}

export async function enrichLookRows(supabase: SupabaseClient<Phase3Database>, pagePosts: {id:string;author_id:string;caption:string;created_at:string}[]) {
  if (!pagePosts.length) return [];
  const postIds = pagePosts.map((p) => p.id);
  const authorIds = Array.from(new Set(pagePosts.map((p) => p.author_id)));

  const [profiles, images, postTags] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .eq('is_suspended', false)
      .in('id', authorIds),
    supabase
      .from('post_images')
      .select('id, post_id, sort_order, alt_text, width, height')
      .in('post_id', postIds)
      .eq('is_server_validated', true)
      .order('sort_order', { ascending: true }),
    supabase.from('post_tags').select('post_id, tag_id').in('post_id', postIds),
  ]);

  if (profiles.error || images.error || postTags.error) throw new Error('Falha ao carregar os looks.');
  const profilesData = profiles.data;
  const imagesData = images.data;
  const postTagsData = postTags.data;
  const tagIds = Array.from(new Set((postTagsData ?? []).map((pt) => pt.tag_id)));
  const { data: tagsData, error: tagsError } =
    tagIds.length > 0
      ? await supabase.from('tags').select('id, slug').in('id', tagIds)
      : { error: null, data: [] as Array<{ id: string; slug: string }> };

  if (tagsError) throw new Error('Falha ao carregar hashtags.');
  const profileMap = new Map(
    (profilesData ?? []).map((p) => [p.id, { username: p.username, displayName: p.display_name, avatarUrl: profileMediaUrl(p.id,'avatar',p.avatar_path) }]),
  );
  const tagSlugById = new Map((tagsData ?? []).map((t) => [t.id, t.slug]));

  const items: EnrichedLookPost[] = pagePosts.flatMap((post) => {
    const author = profileMap.get(post.author_id);
    if (!author) return [];
    const images = imagesData.filter(img => img.post_id === post.id);

    const tags = (postTagsData ?? [])
      .filter((pt) => pt.post_id === post.id)
      .map((pt) => tagSlugById.get(pt.tag_id))
      .filter((slug): slug is string => Boolean(slug));

    return {
      id: post.id,
      authorId: post.author_id,
      authorUsername: author.username,
      authorDisplayName: author.displayName,
      avatarUrl: author.avatarUrl,
      caption: post.caption,
      imageUrls: images.map(img => `/api/looks/media/${img.id}`),
      imageDescriptions: images.map(img => img.alt_text),
      imageSizes: images.map(({width, height}) => ({width, height})),
      tags,
      commentsCount: 0,
      createdAt: post.created_at,
    };
  });

  return items;
}
