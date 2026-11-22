import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import type { Phase3Database } from './db-overlay.types';

export const LOOK_MEDIA_BUCKET = 'look-media-validated';
export const PROFILE_MEDIA_BUCKET = 'profile-media-validated';

const uuidPathPart = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const mediaPathPattern = new RegExp(`^${uuidPathPart}/${uuidPathPart}\\.(jpg|png|webp)$`);

export function isOwnedMediaPath(path: string, authorId: string): boolean {
  return path.startsWith(`${authorId}/`) && mediaPathPattern.test(path);
}

export async function assertActiveMediaProfile(
  viewer: SupabaseClient<Phase3Database>,
  userId: string,
): Promise<void> {
  const { data, error } = await viewer.from('profiles')
    .select('id')
    .eq('id', userId)
    .eq('is_suspended', false)
    .maybeSingle();
  if (error) {
    throw new AppError('INTERNAL_ERROR', 'Não foi possível verificar o perfil.', 500);
  }
  if (!data) {
    throw new AppError('FORBIDDEN', 'Um perfil ativo é necessário para enviar imagens.', 403);
  }
}

export async function removeMediaObjects(
  admin: SupabaseClient<Phase3Database>,
  bucket: string,
  paths: readonly string[],
): Promise<boolean> {
  if (paths.length === 0) return true;

  try {
    const { error } = await admin.storage.from(bucket).remove([...paths]);
    if (!error) return true;
  } catch {
    // Storage failures must not mask the original operation's result.
  }

  console.error('LookRoom: falha na remoção de mídia do Storage.', { bucket, count: paths.length });
  return false;
}
