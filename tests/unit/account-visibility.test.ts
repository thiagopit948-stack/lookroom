import {beforeEach, expect, it, vi} from 'vitest';
import { updateVisibility } from '@/app/(platform)/conta/update-visibility';
const m = vi.hoisted(() => ({
  session:vi.fn(), update:vi.fn(), eq:vi.fn(), select:vi.fn(), single:vi.fn(), revalidate:vi.fn(),
}));
vi.mock('@/modules/auth/server/session',()=>({getAuthenticatedSessionContext:m.session}));
vi.mock('@/lib/supabase/server',()=>({createSupabaseServerClient:async()=>({from:()=>({update:m.update})})}));
vi.mock('next/cache',()=>({revalidatePath:m.revalidate}));
vi.mock('next/navigation',()=>({usePathname:()=>'/feed',useRouter:()=>({refresh:vi.fn()}),redirect:(url:string)=>{throw new Error(url)}}));
function submit(value:string) {
  const form = new FormData();
  form.set('visibility',value);
  return updateVisibility(form);
}
beforeEach(()=>{
  vi.resetAllMocks();
  m.session.mockResolvedValue({status:'active',userId:'owner',safety:{declared_age_tier:'adult_18_plus'}});
  m.update.mockReturnValue(m);
  m.eq.mockReturnValue(m);
  m.select.mockReturnValue(m);
});
it.each(['public','followers_only'])('salva %s apenas para o titular ativo e atualiza a interface', async visibility=>{
  m.single.mockResolvedValue({data:{visibility},error:null});
  await expect(submit(visibility)).rejects.toThrow('/conta?privacidade=salva');
  expect(m.update).toHaveBeenCalledWith({visibility});
  expect(m.eq.mock.calls).toEqual([['id','owner'],['is_suspended',false]]);
  expect(m.revalidate).toHaveBeenCalledWith('/conta');
});
it('encaminha falha do banco para a mensagem de erro',async()=>{
  m.single.mockResolvedValue({data:null,error:{code:'42501'}});
  await expect(submit('public')).rejects.toThrow('/conta?privacidade=erro');
  expect(m.revalidate).not.toHaveBeenCalled();
});
it('recusa a mudança de conta protegida antes da escrita', async()=>{
  m.session.mockResolvedValue({status:'active',safety:{declared_age_tier:'minor_protected_13_17'}});
  await expect(submit('public')).rejects.toThrow('/conta?privacidade=erro');
  expect(m.update).not.toHaveBeenCalled();
});

vi.mock('@/modules/auth/ui/delete-account-panel',()=>({DeleteAccountPanel:()=>null}));
vi.mock('@/modules/profiles/ui/profile-editor',()=>({ProfileEditor:()=>null}));
vi.mock('@/modules/social/server/social-reader',()=>({
  readFollowState:async()=>({visible:true,username:"teste",followers:2,following:1,requests:[]}),
  readRelations:async()=>({people:[{username:"autor",display_name:"Autor"}],next:"autor"}),
  readProfile:async()=>({id:'owner',username:'teste',display_name:'Teste',count:0}),
  readLooks:async()=>({items:[],nextCursor:null}),
  socialViewer:async()=>({session:await m.session()}),
}));
it.each([['owner',true],['other',false]] as const)('renderiza o atalho de conta conforme a sessão %s',async(userId,owns)=>{
  m.session.mockResolvedValue({status:'active',userId});
  const {default:Profile}=await import('@/app/(social)/perfil/[username]/page');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const html=renderToStaticMarkup(await Profile({params:Promise.resolve({username:'teste'}),searchParams:Promise.resolve({})}));
  expect(html.includes('aria-label="Configurações"')).toBe(owns);
  expect(html.includes('href="/conta"')).toBe(owns);
  expect(html).toContain('href="/perfil/teste/seguidores"');
  expect(html).toContain('href="/perfil/teste/seguindo"');
});
it.each([['salva','Privacidade atualizada.'],['erro','Não foi possível alterar a privacidade.']])('renderiza a seleção persistida e o retorno %s',async(privacidade,message)=>{
  m.session.mockResolvedValue({status:'active',profile:{username:'teste',display_name:'Teste',visibility:'followers_only'},safety:{declared_age_tier:'adult_18_plus'}});
  const {default:Account}=await import('@/app/(platform)/conta/page');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const html=renderToStaticMarkup(await Account({searchParams:Promise.resolve({privacidade})}));
  expect(html).toContain(message);
  expect(html).toMatch(/value="followers_only" selected/);
});

it.each(['seguidores','seguindo'])('abre o painel %s com perfil e continuação',async lista=>{
  const {default:Relations}=await import('@/app/(social)/perfil/[username]/[lista]/page');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const html=renderToStaticMarkup(await Relations({params:Promise.resolve({username:'teste',lista}),searchParams:Promise.resolve({})}));
  expect(html).toContain('href="/perfil/autor"');
  expect(html).toContain('@autor');
  expect(html).toContain('href="/perfil/teste/'+lista+'?apos=autor"');
});
it('mantém o perfil como acesso às configurações na navegação principal',async()=>{
  const {SocialShell}=await import('@/modules/social/ui/social-shell');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const html=renderToStaticMarkup(SocialShell({username:'teste',displayName:'Teste',children:null}));
  expect(html).not.toContain('href="/conta"');
  expect(html).toContain('href="/perfil/teste"');
});
