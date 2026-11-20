import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { buildSafeStorageObjectPath } from '@/modules/profiles/domain/schemas';
import {
  MAX_LOOK_IMAGE_BYTES,
  validateAndSanitizeImageBuffer,
} from '@/modules/social/domain/media-security';
import {
  createLookMetadataSchema,
  cursorQuerySchema,
  MAX_IMAGES_PER_LOOK,
  normalizeTagList,
  updateLookMetadataSchema,
} from '@/modules/social/domain/schemas';
import type { CursorPaginatedResult, LookPostSummary } from '@/modules/social/domain/types';
import type { Phase3Database } from './db-overlay.types';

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
  readonly authorUsername: string;
  readonly authorDisplayName: string;
}

/**
 * Publica atomicamente um novo look:
 * 1. Valida sessão ativa, rate limit, metadados e tags normalizadas.
 * 2. Inspeciona magic bytes, dimensões e remove metadados EXIF/GPS de cada imagem (1..4).
 * 3. Realiza upload seguro para `<userId>/<uuid>.<ext>` no bucket privado `look-media`.
 * 4. Invoca a RPC transacional `create_look_post` (fazendo rollback dos arquivos no Storage caso falhe).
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
    key: `social:create-post:${user.id}:${params.clientIpKey}`,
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

  // Fase 1: Validação binária + remoção de EXIF/GPS em memória antes de qualquer I/O externo
  const preparedImages = params.rawImages.map((img, idx) => {
    const sanitized = validateAndSanitizeImageBuffer(img.bytes, MAX_LOOK_IMAGE_BYTES);
    const storagePath = buildSafeStorageObjectPath(user.id, sanitized.extension);
    const altText = parsedMeta.data.altTexts[idx] ?? img.altText;

    return {
      sanitized,
      storagePath,
      altText: altText && altText.trim().length > 0 ? altText.trim() : null,
    };
  });

  // Fase 2: Upload para o bucket privado `look-media` com compensação em caso de falha
  const uploadedPaths: string[] = [];
  try {
    for (const item of preparedImages) {
      const { error: uploadErr } = await params.supabase.storage
        .from('look-media')
        .upload(item.storagePath, item.sanitized.sanitizedBytes, {
          contentType: item.sanitized.mimeType,
          upsert: false,
        });

      if (uploadErr) {
        throw new AppError(
          'INTERNAL_ERROR',
          'Falha ao armazenar imagem do look com segurança.',
          500,
        );
      }
      uploadedPaths.push(item.storagePath);
    }

    const rpcImagesPayload = preparedImages.map((item) => ({
      storagePath: item.storagePath,
      mimeType: item.sanitized.mimeType,
      width: item.sanitized.width,
      height: item.sanitized.height,
      byteSize: item.sanitized.byteSize,
      altText: item.altText,
    }));

    const { data: postId, error: rpcErr } = await params.supabase.rpc('create_look_post', {
      p_caption: parsedMeta.data.caption,
      p_images: rpcImagesPayload,
      p_tags: normalizedTags,
    });

    if (rpcErr || !postId) {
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
    if (uploadedPaths.length > 0) {
      await params.supabase.storage.from('look-media').remove(uploadedPaths);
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

  if (authErr || !user || user.is_anonymous === true) {
    throw new AppError('UNAUTHORIZED', 'Faça login para editar sua publicação.', 401);
  }

  enforceRateLimit({
    key: `social:update-post:${user.id}:${params.clientIpKey}`,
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

  const { data: updatedId, error: rpcErr } = await params.supabase.rpc('update_look_post', {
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

  if (authErr || !user || user.is_anonymous === true) {
    throw new AppError('UNAUTHORIZED', 'Faça login para excluir sua publicação.', 401);
  }

  enforceRateLimit({
    key: `social:delete-post:${user.id}:${params.clientIpKey}`,
    maxRequests: 10,
    windowMs: 60_000,
  });

  const { data: postImages } = await params.supabase
    .from('post_images')
    .select('storage_path')
    .eq('post_id', params.postId);

  const { data: deletedRows, error: delErr } = await params.supabase
    .from('posts')
    .delete()
    .eq('id', params.postId)
    .eq('author_id', user.id)
    .select('id');

  if (delErr || !deletedRows || deletedRows.length === 0) {
    throw new AppError(
      'FORBIDDEN',
      'Publicação não encontrada ou você não possui permissão para excluí-la.',
      403,
    );
  }

  const storagePaths = (postImages ?? []).map((row) => row.storage_path);
  if (storagePaths.length > 0) {
    await params.supabase.storage.from('look-media').remove(storagePaths);
  }

  return {
    ok: true,
    postId: params.postId,
    message: 'Publicação excluída permanentemente.',
  };
}

/**
 * Consulta looks visíveis ao usuário atual com paginação determinística por cursor `(created_at, id)`.
 * Tolera graciosamente a ausência das tabelas enquanto a Migração 0002 aguarda aplicação.
 */
export async function fetchCursorPaginatedLooks(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly authorId?: string;
  readonly tagSlug?: string;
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

  let query = params.supabase
    .from('posts')
    .select('id, author_id, caption, created_at')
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

  const { data: postRows, error } = await query;
  if (error || !postRows || postRows.length === 0) {
    return { items: [], nextCursor: null };
  }

  const hasMore = postRows.length > cursor.limit;
  const pagePosts = hasMore ? postRows.slice(0, cursor.limit) : postRows;
  const postIds = pagePosts.map((p) => p.id);
  const authorIds = Array.from(new Set(pagePosts.map((p) => p.author_id)));

  const [{ data: profilesData }, { data: imagesData }, { data: postTagsData }] = await Promise.all([
    params.supabase
      .from('profiles')
      .select('id, username, display_name')
      .in('id', authorIds),
    params.supabase
      .from('post_images')
      .select('post_id, storage_path, sort_order')
      .in('post_id', postIds)
      .order('sort_order', { ascending: true }),
    params.supabase.from('post_tags').select('post_id, tag_id').in('post_id', postIds),
  ]);

  const tagIds = Array.from(new Set((postTagsData ?? []).map((pt) => pt.tag_id)));
  const { data: tagsData } =
    tagIds.length > 0
      ? await params.supabase.from('tags').select('id, slug').in('id', tagIds)
      : { data: [] as Array<{ id: string; slug: string }> };

  // Gera URLs assinadas de curta duração (1 hora) exclusivamente para as imagens já autorizadas pelo RLS
  const allStoragePaths = (imagesData ?? []).map((img) => img.storage_path);
  const signedUrlMap = new Map<string, string>();
  if (allStoragePaths.length > 0) {
    const { data: signedList } = await params.supabase.storage
      .from('look-media')
      .createSignedUrls(allStoragePaths, 3600);

    for (const entry of signedList ?? []) {
      if (entry.path && entry.signedUrl) {
        signedUrlMap.set(entry.path, entry.signedUrl);
      }
    }
  }

  const profileMap = new Map(
    (profilesData ?? []).map((p) => [p.id, { username: p.username, displayName: p.display_name }]),
  );
  const tagSlugById = new Map((tagsData ?? []).map((t) => [t.id, t.slug]));

  const items: EnrichedLookPost[] = pagePosts.map((post) => {
    const author = profileMap.get(post.author_id) ?? {
      username: 'criador',
      displayName: 'Criador LookRoom',
    };
    const imgs = (imagesData ?? [])
      .filter((img) => img.post_id === post.id)
      .map((img) => signedUrlMap.get(img.storage_path))
      .filter((url): url is string => Boolean(url));

    const tags = (postTagsData ?? [])
      .filter((pt) => pt.post_id === post.id)
      .map((pt) => tagSlugById.get(pt.tag_id))
      .filter((slug): slug is string => Boolean(slug));

    return {
      id: post.id,
      authorId: post.author_id,
      authorUsername: author.username,
      authorDisplayName: author.displayName,
      caption: post.caption,
      imageUrls: imgs,
      tags,
      likesCount: 0,
      commentsCount: 0,
      createdAt: post.created_at,
    };
  });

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
