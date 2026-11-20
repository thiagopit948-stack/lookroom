import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import { enforceRateLimit } from '@/lib/security/rate-limit';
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
 * Valida magic bytes, remove metadados EXIF/GPS e envia mídia de perfil (`avatar` ou `banner`)
 * exclusivamente para a pasta privada `<userId>/...` no bucket `profile-media`.
 */
export async function uploadSanitizedProfileAsset(params: {
  readonly supabase: SupabaseClient<Phase3Database>;
  readonly userId: string;
  readonly rawBytes: Uint8Array;
}): Promise<{ readonly storagePath: string }> {
  const sanitized = validateAndSanitizeImageBuffer(params.rawBytes, MAX_PROFILE_MEDIA_BYTES);
  const storagePath = buildSafeStorageObjectPath(params.userId, sanitized.extension);

  const { error } = await params.supabase.storage
    .from('profile-media')
    .upload(storagePath, sanitized.sanitizedBytes, {
      contentType: sanitized.mimeType,
      upsert: false,
    });

  if (error) {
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

  // Contadores tolerantes caso a Migração 0002 ainda não tenha sido aplicada no ambiente
  const [postsCountRes, followersCountRes, followingCountRes] = await Promise.all([
    params.supabase
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', profile.id),
    params.supabase
      .from('follows')
      .select('follower_id', { count: 'exact', head: true })
      .eq('following_id', profile.id)
      .eq('status', 'accepted'),
    params.supabase
      .from('follows')
      .select('following_id', { count: 'exact', head: true })
      .eq('follower_id', profile.id)
      .eq('status', 'accepted'),
  ]);

  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    bio: profile.bio,
    avatarUrl: profile.avatar_url,
    bannerUrl: profile.banner_url,
    level: 1,
    postsCount: postsCountRes.count ?? 0,
    followersCount: followersCountRes.count ?? 0,
    followingCount: followingCountRes.count ?? 0,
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
}): Promise<readonly PublicProfileIdentity[]> {
  const parsedQuery = profileSearchQuerySchema.safeParse(params.rawQuery);
  if (!parsedQuery.success || !parsedQuery.data) {
    return [];
  }

  const safeTerm = parsedQuery.data.toLowerCase();
  const limit = Math.min(Math.max(params.limit ?? 12, 1), 24);

  const { data } = await params.supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, banner_url, visibility')
    .or(`username.ilike.%${safeTerm}%,display_name.ilike.%${safeTerm}%`)
    .limit(limit);

  return (data ?? []).map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    bannerUrl: row.banner_url,
    level: 1,
    postsCount: 0,
    followersCount: 0,
    followingCount: 0,
    visibility: row.visibility === 'public' ? 'public' : 'followers_only',
  }));
}
