import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { isSameOriginRequest } from '@/lib/security/request-origin';
import { assertActiveMediaProfile } from '@/modules/social/server/media-storage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { executeUpdateLookPost, executeDeleteOwnLookPost } from '@/modules/social/server/post-service';

async function mutate(request:Request,{params}:{params:Promise<{postId:string}>}) {
  try {
    if (!isSameOriginRequest(request)) throw new AppError('FORBIDDEN','Origem inválida.',403);
    const {postId} = await params;
    if (!z.uuid().safeParse(postId).success) throw new AppError('NOT_FOUND','Look indisponível.',404);
    const supabase = await createSupabaseServerClient<Phase3Database>();
    const {data} = await supabase.auth.getUser();
    if (!data.user?.email_confirmed_at || data.user.is_anonymous) throw new AppError('UNAUTHORIZED','Entre novamente.',401);
    await assertActiveMediaProfile(supabase,data.user.id);
    const own = await supabase.from('posts').select('id').eq('id',postId).eq('author_id',data.user.id).eq('is_hidden_by_moderation',false).maybeSingle();
    if (own.error) throw new AppError('INTERNAL_ERROR','Falha ao verificar publicação.',503);
    if (!own.data) throw new AppError('NOT_FOUND','Look indisponível.',404);
    const common = {supabase,clientIpKey:''};
    let result;
    if (request.method === 'DELETE') result = await executeDeleteOwnLookPost({...common,postId});
    else {
      const input = await readBoundedJson(request,16384);
      const parsed = z.object({caption:z.string(),tags:z.array(z.string())}).strict().parse(input);
      result = await executeUpdateLookPost({...common,rawInput:{...parsed,postId}});
    }
    return Response.json(result,{status:result.ok ? 200 : result.fieldErrors ? 400 : 502});
  } catch(error) {
    return Response.json({ok:false,message:error instanceof AppError ? error.message : 'Não foi possível processar a alteração.'},
      {status:error instanceof AppError ? error.statusCode : error instanceof RangeError ? 413 : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 500});
  }
}
export {mutate as PATCH,mutate as DELETE};
