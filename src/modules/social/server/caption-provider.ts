import 'server-only';

import { AppError } from '@/lib/errors';
import { captionSuggestionSchema, type CaptionContext } from '@/modules/social/domain/caption-assistant';

export interface CaptionProvider {
  generate(context: CaptionContext): Promise<unknown>;
}

export async function generateCaptionSuggestion(provider: CaptionProvider, context: CaptionContext) {
  const result = captionSuggestionSchema.safeParse(await provider.generate(context));
  if (!result.success) {
    throw new AppError('INTERNAL_ERROR', 'O assistente retornou uma sugestão inválida. Tente novamente.', 502);
  }
  return result.data;
}
