import { createLookMetadataSchema } from './schemas';

// Leave space for multipart headers and metadata below Vercel's 4.5 MB request limit.
export const MAX_LOOK_UPLOAD_MIB = 4;
export const MAX_LOOK_UPLOAD_BYTES = MAX_LOOK_UPLOAD_MIB * 1024 ** 2;
export const MAX_LOOK_REQUEST_BYTES = MAX_LOOK_UPLOAD_BYTES + 64 * 1024;
export const LOOK_UPLOAD_LIMIT_MESSAGE = `As imagens devem somar até ${MAX_LOOK_UPLOAD_MIB} MiB por look.`;

export function exceedsLookUploadBudget(files: readonly { size: number }[]): boolean {
  return files.reduce((total, file) => total + file.size, 0) > MAX_LOOK_UPLOAD_BYTES;
}

export interface ManualLookDraft {
  readonly description: string;
  readonly caption: string;
  readonly hashtags: string;
}

export type CaptionFields = Pick<ManualLookDraft, 'caption' | 'hashtags'>;

export function wouldReplaceCaptionFields(current: CaptionFields, suggestion: CaptionFields): boolean {
  return (['caption', 'hashtags'] as const).some(
    (field) => current[field].trim() !== '' && current[field].trim() !== suggestion[field].trim(),
  );
}

export function composeLookCaption(caption: string, description: string): string {
  return [caption.trim(), description.trim()].filter(Boolean).join('\n\n');
}

export function validateManualLookDraft(draft: ManualLookDraft) {
  return createLookMetadataSchema.safeParse({
    caption: composeLookCaption(draft.caption, draft.description),
    tags: draft.hashtags.split(/[\s,]+/u).filter(Boolean),
  });
}
