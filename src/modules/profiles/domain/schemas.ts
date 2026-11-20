import crypto from 'node:crypto';
import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { displayNameSchema } from '@/modules/auth/domain/schemas';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const bioSchema = z
  .string()
  .trim()
  .max(280, 'A biografia pode ter no máximo 280 caracteres.');

export const profileVisibilitySchema = z.enum(['public', 'followers_only']);

export const updateProfileInputSchema = z
  .object({
    displayName: displayNameSchema,
    bio: bioSchema,
    visibility: profileVisibilitySchema,
  })
  .strict();

export const profileSearchQuerySchema = z
  .string()
  .trim()
  .max(32, 'A busca pode ter no máximo 32 caracteres.')
  .transform((val) => val.replace(/[^a-zA-Z0-9_\sÀ-ÿ]/g, '').trim());

export type UpdateProfileInput = z.infer<typeof updateProfileInputSchema>;

/**
 * Gera caminho determinístico e seguro de objeto no Storage (`<ownerUuid>/<randomUuid>.<ext>`),
 * eliminando nomes de arquivos enviados pelo cliente e prevenindo Path Traversal.
 */
export function buildSafeStorageObjectPath(
  ownerUserId: string,
  extension: 'jpg' | 'png' | 'webp',
): string {
  const normalizedOwner = ownerUserId.trim().toLowerCase();
  if (!UUID_V4_REGEX.test(normalizedOwner)) {
    throw new AppError('VALIDATION_ERROR', 'Identificador de proprietário inválido.', 400);
  }

  const fileId = crypto.randomUUID().toLowerCase();
  return `${normalizedOwner}/${fileId}.${extension}`;
}
