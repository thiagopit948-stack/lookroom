import { AppError } from '@/lib/errors';
import { getGroqCaptionConfig } from '@/lib/env.server';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { isSameOriginRequest } from '@/lib/security/request-origin';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { captionContextSchema } from '@/modules/social/domain/caption-assistant';
import { generateCaptionSuggestion } from '@/modules/social/server/caption-provider';
import { createGroqCaptionProvider } from '@/modules/social/server/groq-caption-provider';

export const runtime = 'nodejs';

function failure(status: number, message: string): Response {
  return Response.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) return failure(403, 'Origem de envio inválida.');
  const mediaType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') return failure(415, 'Formato de envio inválido.');

  try {
    const session = await getAuthenticatedSessionContext();
    if (session.status === 'unauthenticated') return failure(401, 'Entre na sua conta para gerar sugestões.');
    if (session.status !== 'active') return failure(403, 'Uma conta ativa é necessária para gerar sugestões.');
    const config = getGroqCaptionConfig();
    if (!config) return failure(503, 'O assistente de legendas está indisponível neste ambiente.');

    let input: unknown;
    try {
      input = await readBoundedJson(request, 8 * 1024);
    } catch (error) {
      return error instanceof RangeError
        ? failure(413, 'O envio excede o limite de tamanho.')
        : failure(400, 'Descrição inválida.');
    }
    const context = captionContextSchema.safeParse(input);
    if (!context.success) return failure(400, context.error.issues[0]?.message ?? 'Descrição inválida.');

    // In-memory limit per account and process. Instances and cold starts do not share counters.
    enforceRateLimit({ key: `social:caption-suggestion:${session.userId}`, maxRequests: 4, windowMs: 60_000 });
    const suggestion = await generateCaptionSuggestion(createGroqCaptionProvider(config), context.data);
    return Response.json(suggestion, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof AppError) return failure(error.statusCode, error.message);
    return failure(500, 'Não foi possível gerar uma sugestão. Tente novamente.');
  }
}
