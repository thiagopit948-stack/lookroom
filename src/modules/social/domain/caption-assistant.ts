import { z } from 'zod';
import { normalizeTagList, tagSlugSchema } from './schemas';

export const MAX_ASSISTANT_DESCRIPTION_LENGTH = 750;
export const MAX_SUGGESTED_CAPTION_LENGTH = 240;
export const MAX_SUGGESTED_TAGS = 5;

export const captionContextSchema = z.strictObject({
  description: z.string().trim()
    .min(1, 'Descreva o look antes de gerar uma sugestão.')
    .max(MAX_ASSISTANT_DESCRIPTION_LENGTH, `Use até ${MAX_ASSISTANT_DESCRIPTION_LENGTH} caracteres na descrição para gerar com IA.`),
});

export const captionSuggestionSchema = z.strictObject({
  caption: z.string().trim().min(1).max(MAX_SUGGESTED_CAPTION_LENGTH),
  hashtags: z.array(tagSlugSchema).min(1).max(MAX_SUGGESTED_TAGS).transform(normalizeTagList),
});

export type CaptionContext = z.infer<typeof captionContextSchema>;
export type CaptionSuggestion = z.infer<typeof captionSuggestionSchema>;
