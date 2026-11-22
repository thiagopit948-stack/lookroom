import {beforeEach,expect,it,vi} from 'vitest';
import {POST} from '@/app/api/social/interacoes/route';
const mocks=vi.hoisted(()=>({session:vi.fn(),rpc:vi.fn()}));
vi.mock('@/modules/auth/server/session',()=>({getAuthenticatedSessionContext:mocks.session}));
vi.mock('@/lib/supabase/server',()=>({createSupabaseServerClient:async()=>({rpc:mocks.rpc})}));
const id='11111111-1111-4111-8111-111111111111';
function send(body:object,origin='https://local.test'){
  return POST(new Request('https://local.test/api/social/interacoes',{
    method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body),
  }));
}
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({status:'active',userId:id,profile:{username:'leitor'}});
});
it('exige origem local e sessão ativa antes da RPC',async()=>{
  const input={kind:'like',post:id,desired:true};
  expect((await send(input,'https://other.test')).status).toBe(403);
  for(const status of ['unauthenticated','suspended']){
    mocks.session.mockResolvedValue({status});
    expect((await send(input)).status).toBe(403);
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it('recusa autofollow e identidade enviada pelo cliente',async()=>{
  expect((await send({kind:'follow',handle:'leitor',action:'follow'})).status).toBe(400);
  expect((await send({kind:'like',post:id,desired:false,user_id:id})).status).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it('devolve o estado confirmado pelo banco e distingue a migration ausente',async()=>{
  mocks.rpc.mockResolvedValueOnce({data:[{total:3,liked:true}]});
  const ok=await send({kind:'like',post:id,desired:true});
  expect(await ok.json()).toEqual({total:3,liked:true});
  expect(mocks.rpc).toHaveBeenCalledWith('social_set_like',{target:id,desired:true});
  mocks.rpc.mockResolvedValueOnce({error:{code:'PGRST202'}});
  expect((await send({kind:'follow',handle:'autor',action:'follow'})).status).toBe(503);
});
