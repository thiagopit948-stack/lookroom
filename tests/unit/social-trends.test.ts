import { createElement, type ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import Feed from '@/app/(social)/feed/page';
import Explore from '@/app/(social)/explorar/page';
import { SocialShell } from '@/modules/social/ui/social-shell';

const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@/modules/social/server/social-reader',()=>({
  socialViewer:async()=>({db:{rpc},session:{userId:'viewer',profile:{username:'leitor'}}}),
  readProfile:async()=>({id:'viewer',username:'leitor',display_name:'Leitor',count:0}),
  readFollowState:async()=>({followers:3,following:1}),
  readVisibleAvatars:async()=>new Map(),
  readLooks:async()=>({items:[],nextCursor:null}),
}));
function Shell({children}:{children?:ReactNode}) {
  return SocialShell({username:'leitor',displayName:'Leitor',children});
}
async function render(path:'feed'|'explorar') {
  const query={searchParams:Promise.resolve({tab:'tendencias'})};
  const page=path==='feed'?await Feed(query):await Explore(query);
  const stream=await renderToReadableStream(createElement(Shell, null, page));
  await stream.allReady;
  return new Response(stream).text();
}
it('liga o feed ao Explorar e às hashtags, e mantém o estado vazio separado de falhas',async()=>{
  rpc.mockImplementation(async(name:string)=>({data:name==='trending_topics'?[{slug:'moda',looks:1,authors:1,position:1}]:[],error:null}));
  const feed=await render('feed');
  for(const href of ['/feed','/feed?tab=tendencias','/feed?tab=seguindo','/feed?tab=recentes','/explorar','/hashtags/moda']){
    expect(feed).toContain('href="'+href+'"');
  }
  expect(feed).toContain('<dt>Seguidores</dt><dd>3</dd>');
  expect(feed).toContain('<dt>Seguindo</dt><dd>1</dd>');
  expect(feed).toContain('Nenhum look disponível');
  expect(feed).toContain('Nenhuma sugestão disponível');
  expect(await render('explorar')).toContain('/hashtags/moda');
  rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}});
  expect(await render('feed')).toContain('Disponível após a atualização do banco');
});
