import { z } from 'zod';

export const MAX_IMAGES_PER_LOOK = 4;
export const MAX_TAGS_PER_LOOK = 8;
export const MAX_CAPTION_LENGTH = 1000;

export const tagSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((raw) => raw.replace(/^#+/, ''))
  .pipe(
    z
      .string()
      .min(2, 'Cada tag deve ter pelo menos 2 caracteres.')
      .max(32, 'Cada tag pode ter no máximo 32 caracteres.')
      .regex(/^[a-z0-9_]+$/, 'Tags permitem apenas letras minúsculas sem acento, números e _.'),
  );

export function normalizeTagList(rawTags: readonly string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const raw of rawTags) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const parsed = tagSlugSchema.parse(trimmed);
    if (!seen.has(parsed)) {
      seen.add(parsed);
      unique.push(parsed);
    }
  }

  return unique;
}

export const lookCaptionSchema = z
  .string()
  .trim()
  .max(MAX_CAPTION_LENGTH, `A legenda pode ter no máximo ${MAX_CAPTION_LENGTH} caracteres.`);

export const imageAltTextSchema = z
  .string()
  .trim()
  .max(200, 'O texto alternativo pode ter no máximo 200 caracteres.')
  .optional();

export const createLookMetadataSchema = z
  .object({
    caption: lookCaptionSchema.default(''),
    tags: z
      .array(tagSlugSchema)
      .max(MAX_TAGS_PER_LOOK, `Use no máximo ${MAX_TAGS_PER_LOOK} tags por look.`)
      .default([]),
    altTexts: z.array(imageAltTextSchema).max(MAX_IMAGES_PER_LOOK).default([]),
  })
  .strict();

export const updateLookMetadataSchema = z
  .object({
    postId: z.uuid('Identificador de publicação inválido.'),
    caption: lookCaptionSchema,
    tags: z
      .array(tagSlugSchema)
      .max(MAX_TAGS_PER_LOOK, `Use no máximo ${MAX_TAGS_PER_LOOK} tags por look.`)
      .default([]),
  })
  .strict();

export const cursorQuerySchema = z
  .object({
    cursorCreatedAt: z.iso.datetime({ offset: true }).optional(),
    cursorId: z.uuid().optional(),
    limit: z.number().int().min(1).max(24).default(12),
  })
  .strict();

export type CreateLookMetadataInput = z.infer<typeof createLookMetadataSchema>;
export type UpdateLookMetadataInput = z.infer<typeof updateLookMetadataSchema>;
export type CursorQueryInput = z.infer<typeof cursorQuerySchema>;
