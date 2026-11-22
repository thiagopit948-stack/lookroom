import { AppError } from '@/lib/errors';
import { isSupabaseRuntimeConfigured } from '@/lib/env';
import { isSameOriginRequest } from '@/lib/security/request-origin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { MAX_LOOK_IMAGE_BYTES } from '@/modules/social/domain/media-security';
import { exceedsLookUploadBudget, LOOK_UPLOAD_LIMIT_MESSAGE, MAX_LOOK_REQUEST_BYTES } from '@/modules/social/domain/look-editor';
import { MAX_IMAGES_PER_LOOK } from '@/modules/social/domain/schemas';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { executeCreateLookPost, type LookPostMutationResult } from '@/modules/social/server/post-service';

export const runtime = 'nodejs';

function reply(status: number, body: LookPostMutationResult): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function reject(status: number, message: string): Response {
  return reply(status, { ok: false, message });
}

async function readBoundedForm(request: Request, contentType: string): Promise<FormData> {
  let bytes = 0;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > MAX_LOOK_REQUEST_BYTES) {
        throw new AppError('VALIDATION_ERROR', 'O formulário excede o limite de envio. Reduza o tamanho das imagens.', 413);
      }
      controller.enqueue(chunk);
    },
  }));

  return new Response(body, { headers: { 'Content-Type': contentType } }).formData();
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return reject(403, 'Origem de envio inválida.');
  }
  const contentType = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data\s*;/i.test(contentType)) {
    return reject(415, 'Formato de envio inválido.');
  }
  if (Number(request.headers.get('content-length')) > MAX_LOOK_REQUEST_BYTES) {
    return reject(413, 'O formulário excede o limite de envio. Reduza o tamanho das imagens.');
  }
  if (!isSupabaseRuntimeConfigured()) {
    return reject(503, 'A publicação está indisponível neste ambiente.');
  }

  try {
    const supabase = await createSupabaseServerClient<Phase3Database>();
    // Reject requests without a session before reading their body. The service
    // still obtains the verified user and checks the account before uploading.
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims.sub || data.claims.is_anonymous === true) {
      return reject(401, 'Entre na sua conta para publicar um look.');
    }

    let form: FormData;
    let rawMetadata: unknown;
    try {
      form = await readBoundedForm(request, contentType);
      const [metadata, ...extra] = form.getAll('metadata');
      if (typeof metadata !== 'string' || extra.length > 0) {
        return reject(400, 'Dados da publicação inválidos.');
      }
      rawMetadata = JSON.parse(metadata);
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 413) {
        return reject(413, error.message);
      }
      return reject(400, 'Não foi possível ler o formulário.');
    }

    const files = form.getAll('images');
    if (files.length < 1 || files.length > MAX_IMAGES_PER_LOOK
      || !files.every((file): file is File => file instanceof File
        && file.size > 0 && file.size <= MAX_LOOK_IMAGE_BYTES)) {
      return reply(400, {
        ok: false,
        fieldErrors: { images: `Envie de 1 a ${MAX_IMAGES_PER_LOOK} imagens de até ${MAX_LOOK_IMAGE_BYTES / 1024 ** 2} MB cada.` },
      });
    }

    if (exceedsLookUploadBudget(files)) {
      return reply(413, { ok: false, message: LOOK_UPLOAD_LIMIT_MESSAGE, fieldErrors: { images: LOOK_UPLOAD_LIMIT_MESSAGE } });
    }
    const result = await executeCreateLookPost({
      supabase,
      clientIpKey: '',
      rawMetadata,
      rawImages: await Promise.all(files.map(async (file) => ({
        bytes: new Uint8Array(await file.arrayBuffer()),
      }))),
    });
    return reply(result.ok ? 201 : result.fieldErrors ? 400 : 502, result);
  } catch (error) {
    if (error instanceof AppError) {
      if (error.code === 'VALIDATION_ERROR') {
        return reply(error.statusCode, { ok: false, fieldErrors: { images: error.message } });
      }
      return reject(error.statusCode, error.message);
    }
    return reject(500, 'Não foi possível publicar o look. Tente novamente.');
  }
}
