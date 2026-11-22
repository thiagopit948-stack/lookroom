import { AppError } from '@/lib/errors';
import { isSameOriginRequest } from '@/lib/security/request-origin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { saveIdentity } from '@/modules/profiles/server/save-identity';

const limit = 4_000_000;
export async function POST(req: Request, {params}: {params: Promise<{owner:string}>}) {
  try {
    if (!isSameOriginRequest(req)) throw new AppError('FORBIDDEN','Origem inválida.',403);
    const db = await createSupabaseServerClient<Phase3Database>();
    const {owner} = await params;
    const {data,error} = await db.auth.getClaims();
    if (error || !data?.claims.sub || data.claims.sub !== owner) throw new AppError('FORBIDDEN','Sessão inválida para este perfil.',403);
    const type = req.headers.get('content-type') || '';
    if (!type.startsWith('multipart/form-data;')) throw new AppError('VALIDATION_ERROR','Formulário inválido.',415);
    let bytes = 0;
    const reader = req.body?.getReader();
    if (!reader) throw new AppError('VALIDATION_ERROR','Formulário vazio.');
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) {
        await reader.cancel();
        throw new AppError('VALIDATION_ERROR','Envie imagens menores ou salve uma por vez (4 MB no total).',413);
      }
      chunks.push(new Uint8Array(value));
    }
    const form = await new Response(new Blob(chunks),{headers:{'Content-Type':type}}).formData();
    const message = await saveIdentity(db,owner,form);
    return Response.json({ok:true,message});
  } catch (error) {
    return Response.json({ok:false,message:error instanceof AppError ? error.message : 'Não foi possível salvar o perfil.'},
      {status:error instanceof AppError ? error.statusCode : 500});
  }
}
