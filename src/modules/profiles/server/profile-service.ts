import 'server-only';
import sharp from 'sharp';

import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { createSupabaseRestrictedAdminClient } from '@/lib/supabase/admin';
import { usernameSchema } from '@/modules/auth/domain/schemas';
import {
  buildSafeStorageObjectPath,
  profileSearchQuerySchema,
  updateProfileInputSchema,
} from '@/modules/profiles/domain/schemas';
import type { PublicProfileIdentity } from '@/modules/profiles/domain/types';
import {
  MAX_PROFILE_MEDIA_BYTES,
  validateAndSanitizeImageBuffer,
} from '@/modules/social/domain/media-security';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import {
  assertActiveMediaProfile,
  PROFILE_MEDIA_BUCKET,
  removeMediaObjects,
} from '@/modules/social/server/media-storage';

export interface ProfileMutationResult {
  readonly ok: boolean;
  readonly message?: string;
  readonly fieldErrors?: Record<string, string>;
}

/**
 * Atualiza atributos editáveis do próprio perfil, preservando obrigatoriamente
 * `visibility = 'followers_only'` para contas de adolescentes (`minor_protected_13_17`).
 */
export async function executeUpdateOwnProfile(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<ProfileMutationResult> {
  const { data: userData, error: authErr } = await params.supabase.auth.getUser();
  const user = userData?.user;

  if (authErr || !user || user.is_anonymous === true) {
    throw new AppError('UNAUTHORIZED', 'Faça login para editar seu perfil.', 401);
  }

  enforceRateLimit({
    key: `profile:update:${user.id}:${params.clientIpKey}`,
    maxRequests: 10,
    windowMs: 60_000,
  });

  const parsed = updateProfileInputSchema.safeParse(params.rawInput);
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

  const { data: safety } = await params.supabase
    .from('user_safety_settings')
    .select('declared_age_tier, age_verification_status')
    .eq('user_id', user.id)
    .maybeSingle();

  const isMinorProtected =
    safety?.declared_age_tier === 'minor_protected_13_17' &&
    safety?.age_verification_status !== 'verified_adult';

  if (isMinorProtected && parsed.data.visibility === 'public') {
    return {
      ok: false,
      fieldErrors: {
        visibility:
          'Contas com proteção reforçada para adolescentes (13 a 17 anos) permanecem restritas a seguidores aprovados.',
      },
    };
  }

  const { error: updateErr } = await params.supabase
    .from('profiles')
    .update({
      display_name: parsed.data.displayName,
      bio: parsed.data.bio === '' ? null : parsed.data.bio,
      visibility: isMinorProtected ? 'followers_only' : parsed.data.visibility,
    })
    .eq('id', user.id);

  if (updateErr) {
    return {
      ok: false,
      message: 'Não foi possível salvar as alterações do perfil.',
    };
  }

  return {
    ok: true,
    message: 'Perfil atualizado com sucesso.',
  };
}

/**
 * Reencoda a mídia e a armazena na pasta privada do titular.
 * O caminho retornado é interno e fica reservado para a vinculação ao perfil.
 */
export async function uploadSanitizedProfileAsset(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly userId: string;
  readonly rawBytes: Uint8Array;
  readonly framing?: {kind:'avatar'|'banner';position:number};
}): Promise<{ readonly storagePath: string }> {
  const { data, error: authError } = await params.supabase.auth.getUser();
  const user = data?.user;
  if (authError || !user || user.is_anonymous || !user.email_confirmed_at) {
    throw new AppError('UNAUTHORIZED', 'Sessão confirmada obrigatória para enviar imagens.', 401);
  }
  if (params.userId !== user.id) {
    throw new AppError('FORBIDDEN', 'Você só pode enviar imagens para o próprio perfil.', 403);
  }

  enforceRateLimit({ key: `profile:upload:${user.id}`, maxRequests: 10, windowMs: 60_000 });

  await assertActiveMediaProfile(params.supabase, user.id);
  const sanitized = await validateAndSanitizeImageBuffer(params.rawBytes, MAX_PROFILE_MEDIA_BYTES);
  let bytes = sanitized.sanitizedBytes;
  if (params.framing) {
    const {kind,position} = params.framing;
    if (!Number.isInteger(position) || position < 0 || position > 100) {
      throw new AppError('VALIDATION_ERROR','Posição de recorte inválida.');
    }
    const ratio = kind === 'avatar' ? 1 : 4;
    const height = Math.min(sanitized.height, Math.floor(sanitized.width / ratio));
    const width = height * ratio;
    bytes = await sharp(bytes).extract({
      width, height,
      left: Math.round((sanitized.width - width) * position / 100),
      top: Math.round((sanitized.height - height) * position / 100),
    }).resize({width:kind === 'avatar' ? 512 : 1600,withoutEnlargement:true}).toBuffer();
    if (bytes.byteLength > MAX_PROFILE_MEDIA_BYTES) throw new AppError('VALIDATION_ERROR','Recorte maior que 3 MiB.');
  }
  const storagePath = buildSafeStorageObjectPath(user.id, sanitized.extension);
  const admin = createSupabaseRestrictedAdminClient<Phase3Database>();

  try {
    const { error } = await admin.storage.from(PROFILE_MEDIA_BUCKET)
      .upload(storagePath, bytes, {
        contentType: sanitized.mimeType,
        cacheControl: '0',
        upsert: false,
      });
    if (error) throw error;
  } catch {
    await removeMediaObjects(admin, PROFILE_MEDIA_BUCKET, [storagePath]);
    throw new AppError(
      'INTERNAL_ERROR',
      'Não foi possível armazenar a imagem de perfil com segurança.',
      500,
    );
  }

  return { storagePath };
}

/**
 * Busca um perfil público pelo `@username` respeitando integralmente o RLS
 * (retorna `null` se suspenso, bloqueado ou `followers_only` sem vínculo `accepted`).
 */
export async function fetchVisibleProfileByUsername(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly rawUsername: string;
}): Promise<PublicProfileIdentity | null> {
  const parsedUsername = usernameSchema.safeParse(params.rawUsername);
  if (!parsedUsername.success) {
    return null;
  }

  const { data: profile, error } = await params.supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, banner_url, visibility')
    .eq('username', parsedUsername.data)
    .maybeSingle();

  if (error || !profile) {
    return null;
  }

  const [postsCountRes, social] = await Promise.all([
    params.supabase.from('posts').select('id', { count:'exact', head:true }).eq('author_id',profile.id),
    params.supabase.rpc('social_profile_state',{handle:profile.username}),
  ]);
  if (social.error || !social.data || typeof social.data !== 'object' || Array.isArray(social.data)) return null;
  const {followers,following} = social.data;
  if (typeof followers !== 'number' || typeof following !== 'number') return null;

  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    bio: profile.bio,
    avatarUrl: profile.avatar_url,
    bannerUrl: profile.banner_url,
    level: 1,
    postsCount: postsCountRes.count ?? 0,
    followersCount: followers,
    followingCount: following,
    visibility: profile.visibility === 'public' ? 'public' : 'followers_only',
  };
}

/**
 * Pesquisa segura de criadores visíveis pelo RLS.
 */
export async function searchVisibleProfiles(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly rawQuery: string;
  readonly limit?: number;
}): Promise<readonly { username:string; displayName:string }[]> {
  const parsedQuery = profileSearchQuerySchema.safeParse(params.rawQuery);
  if (!parsedQuery.success || !parsedQuery.data) {
    return [];
  }

  const safeTerm = parsedQuery.data.toLowerCase();
  const limit = Math.min(Math.max(params.limit ?? 12, 1), 24);

  const {data,error} = await params.supabase.rpc('social_directory',{term:safeTerm,page_size:limit});
  if (error) throw new Error('Falha ao pesquisar perfis.');
  return (data ?? []).map(row => ({username:row.username,displayName:row.display_name}));
}
