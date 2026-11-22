import {z} from 'zod';
import {isSameOriginRequest} from '@/lib/security/request-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {enforceRateLimit} from '@/lib/security/rate-limit';
import {AppError} from '@/lib/errors';
import {getAuthenticatedSessionContext} from '@/modules/auth/server/session';
import {usernameSchema} from '@/modules/auth/domain/schemas';
import {createSupabaseServerClient} from '@/lib/supabase/server';
import type {Phase3Database} from '@/modules/social/server/db-overlay.types';

const command=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('like'),post:z.uuid(),desired:z.boolean()}).strict(),
  z.object({kind:z.literal('follow'),handle:usernameSchema,action:z.enum(['follow','withdraw','accept','decline'])}).strict(),
]);
function fail(status:number,message:string){return Response.json({message},{status});}

export async function POST(request:Request) {
  if(!isSameOriginRequest(request)) return fail(403,'Origem inválida.');
  const session=await getAuthenticatedSessionContext();
  if(session.status!=='active') return fail(403,'Entre com uma conta ativa.');
  try {
    const input=command.parse(await readBoundedJson(request,2048));
    enforceRateLimit({key:'social:interactions:'+session.userId,maxRequests:90,windowMs:60000});
    const db=await createSupabaseServerClient<Phase3Database>();
    if(input.kind==='follow' && input.handle===session.profile.username) return fail(400,'Escolha outro perfil.');
    const result=input.kind==='like'
      ? await db.rpc('social_set_like',{target:input.post,desired:input.desired})
      : await db.rpc('social_follow',{handle:input.handle,action:input.action});
    if(result.error?.code==='PGRST202') return fail(503,'Interações aguardam a atualização do banco.');
    if(result.error) return fail(result.error.code==='42501'?403:503,'Não foi possível concluir a interação.');
    if(input.kind==='follow' && input.action==='follow') {
      const state=await db.rpc('social_profile_state',{handle:input.handle});
      const parsed=z.object({status:z.enum(['pending','accepted'])}).safeParse(state.data);
      return Response.json({ok:true,status:parsed.success?parsed.data.status:null});
    }
    return Response.json(input.kind==='like'?result.data?.[0]??null:{ok:true});
  } catch(error) {
    if(error instanceof AppError) return fail(error.statusCode,error.message);
    if(error instanceof z.ZodError || error instanceof SyntaxError || error instanceof RangeError) return fail(400,'Pedido inválido.');
    return fail(503,'Interação indisponível.');
  }
}
