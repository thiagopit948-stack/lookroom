// Standalone browser check. All network requests resolve to this local fixture.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { build } from 'vite';

const output = process.argv[2] || path.join(tmpdir(), 'lookroom-pink-dream');
await mkdir(output, { recursive: true });
const fixture = `
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import {SocialShell} from '/src/modules/social/ui/social-shell';
  import {DiscoveryPanels} from '/src/modules/social/ui/discovery-panels';
  import Feed from '/src/app/(social)/feed/page';
  import Profile from '/src/app/(social)/perfil/[username]/page';
  import Relations from '/src/app/(social)/perfil/[username]/[lista]/page';
  import Account from '/src/app/(platform)/conta/page';
  import Composer from '/src/app/(platform)/looks/novo/page';
  import Platform from '/src/app/(platform)/layout';
  import '/src/app/globals.css';
  import '/src/app/(social)/pink-dream.css';
  const root=createRoot(document.querySelector('main'));
  // Resolve the server-only components before passing their output to the client fixture.
  async function resolvePage(node) {
    if (Array.isArray(node)) return Promise.all(node.map(resolvePage));
    if (!React.isValidElement(node)) return node;
    if (node.type === DiscoveryPanels || node.type?.constructor?.name === 'AsyncFunction') {
      return resolvePage(await node.type(node.props));
    }
    if (node.props.children === undefined) return node;
    return React.cloneElement(node, {}, await resolvePage(node.props.children));
  }
  async function render(){
  if(['/conta','/looks/novo'].includes(location.pathname)){
    root.render(await Platform({children:location.pathname==='/conta'?await Account({searchParams:Promise.resolve({})}):await Composer()}));return;
  }
  const page = location.pathname === '/feed' ? await Feed({searchParams:Promise.resolve(Object.fromEntries(new URLSearchParams(location.search)))})
    : location.pathname.split('/')[3] ? await Relations({params:Promise.resolve({username:'teste',lista:location.pathname.split('/')[3]}),searchParams:Promise.resolve({})})
    : await Profile({params:Promise.resolve({username:'teste'}),searchParams:Promise.resolve({})});
  root.render(React.createElement(SocialShell,
    {username:'teste',displayName:'Teste visual'},await resolvePage(page)));
  }
  window.addEventListener('fixture-refresh',render);
  await render();
`;
const reader = `
  const profile = {username:'teste',display_name:'Teste visual',id:'1',count:1,avatar_path:null,banner_path:null,updated_at:'2026-11-20T12:00:00Z'};
  const item = {id:'1',authorId:'1',authorUsername:'teste',authorDisplayName:'Teste visual',
    caption:'Teste de enquadramento',tags:['teste'],createdAt:'2026-11-20T12:00:00Z',
    imageUrls:['/api/looks/media/portrait','/api/looks/media/landscape'],
    imageDescriptions:['Formato vertical','Formato horizontal'],
    imageSizes:[{width:360,height:720},{width:720,height:360}]};
  export async function socialViewer(){return {db:{rpc:async(name)=>{
    const s=await state();
    if(s.panelError)return {error:{code:'TEMP'},data:null};
    if(name==='trending_topics')return {error:null,data:s.empty?[]:[{slug:'enquadramento',looks:1,position:1}]};
    if(name==='suggested_profiles')return {error:null,data:s.empty||s.follow!=='none'?[]:[{username:'perfil_teste',display_name:'Perfil de teste'}]};
    return {error:null,data:[]};
  }},session:{profile,userId:location.search==='?visitante'?'2':'1'}}}
  const state=async()=> (await fetch('/fixture-state')).json();
  export async function readFollowState(){const s=await state();return {visible:true,username:'teste',status:s.follow,followers:Number(s.follow==='accepted'),following:0,requests:[]}}
  export async function readVisibleAvatars(){return new Map()}
  export async function readRelations(){return {people:[],next:null}}
  export async function readProfile(){const s=await state();return {...profile,bio:s.bio,count:s.deleted?0:1}}
  export async function readLooks(){const s=await state();return {items:s.deleted?[]:[{...item,...s.look,reaction:{liked:s.liked,total:Number(s.liked)}}],nextCursor:null}}
`;
const virtual = {
  '../server/post-service': "export async function enrichLookRows(){return []}",
  './update-visibility': "export function updateVisibility(){throw Error('Disabled in visual tests')}",
  'next/navigation': "export function usePathname(){return location.pathname} export function unstable_rethrow(){} export function notFound(){throw Error('Not found')} export function redirect(){throw Error('Unexpected redirect')} export function useRouter(){return {refresh(){window.dispatchEvent(new Event('fixture-refresh'))}}}",
  '@/modules/auth/server/session': "export async function getAuthenticatedSessionContext(){return {status:location.search==='?suspensa'?'suspended':'active',safety:{declared_age_tier:'adult_18_plus'},profile:{id:'1',username:'teste',display_name:'Teste visual',visibility:'followers_only'}}}",
  '@/modules/auth/actions/auth-actions': "export function signOutAction(){} export function deleteOwnAccountAction(){throw Error('Disabled in visual tests')}",
  '@/lib/env.server': "export function getGroqCaptionConfig(){return {}}",
  '@/modules/social/domain/media-security': "export const ALLOWED_IMAGE_MIME_TYPES=['image/png'];export const MAX_LOOK_IMAGE_BYTES=5242880;",
  '@/modules/social/server/social-reader': reader,
  'next/link': "import React from 'react';export default function Link(p){return React.createElement('a',p)}",
  'next/image': "import React from 'react';export default function Image({unoptimized,...p}){return React.createElement('img',p)}",
};
const result = await build({
  configFile:false, logLevel:'error',
  resolve:{alias:[{find:'../server/social-reader',replacement:'fixture:@/modules/social/server/social-reader'},{find:'../server/post-service',replacement:'fixture:../server/post-service'},...Object.keys(virtual).filter(id=>id.startsWith('@/')).map(id=>({find:id,replacement:'fixture:'+id})),{find:/^@\//,replacement:path.resolve('src')+'/'}]},
  plugins:[{name:'local-social-fixture',enforce:'pre',
    resolveId(id){const key=id.replace(/^fixture:/,'');if(key==='visual-entry'||Object.hasOwn(virtual,key))return '\0'+key},
    load(id){if(id==='\0visual-entry')return fixture;if(id.startsWith('\0'))return virtual[id.slice(1)]},
  }],
  build:{write:false,target:'esnext',rolldownOptions:{input:'visual-entry'}},
});
const assets = new Map(result.output.map(asset => ['/'+asset.fileName,asset]));
const script = result.output.find(asset=>asset.type==='chunk' && asset.isEntry);
const css = result.output.find(asset=>asset.fileName.endsWith('.css'));
const base = 'http://lookroom.test';
async function serve(route){
  const url = new URL(route.request().url());
  if(url.origin!==base)return route.abort();
  const asset=assets.get(url.pathname);
  if(asset)return route.fulfill({contentType:asset.type==='chunk'?'application/javascript':'text/css',body:asset.code??asset.source});
  if (['banner-perfil','fundo-brilhos','laco-cetim'].some(name => url.pathname === '/assets/pink-dream/web/' + name + '.webp')) {
    return route.fulfill({path: path.join('public', url.pathname), contentType:'image/webp'});
  }
  if (url.pathname.startsWith('/api/looks/media/')) {
    const portrait=url.pathname.endsWith('portrait');
    const photo=portrait?'download.jpg':'fec4bb20-aaf6-4ac0-83b8-b010c278a12a.jpg';
    const bytes=await sharp(path.join('public/auth',photo)).resize(portrait?360:720,portrait?720:360).jpeg().toBuffer();
    return route.fulfill({contentType:'image/jpeg',body:bytes});
  }
  return route.fulfill({contentType:'text/html',body:`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/${css.fileName}"><main></main><script type="module" src="/${script.fileName}"></script>`});
}
let browser;
try {
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : {executablePath:edge});
  for(const [name,width,height] of [['desktop',1440,900],['notebook',1280,800],['tablet',820,1000],['mobile',360,780]]) {
    const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
    page.on('pageerror',error=>console.error(error.message));
    await page.route('**/*', serve);
    const state={bio:'',look:{},deleted:false,liked:false,follow:'none'};
    await page.route('**/api/social/interacoes',route=>{
      const input=route.request().postDataJSON();
      if(input.kind==='follow'){
        state.follow=input.action==='follow'?(state.nextFollow ?? 'accepted'):'none';
        return route.fulfill({json:{ok:true,status:state.follow}});
      }
      state.liked=input.desired;
      return route.fulfill({json:{liked:state.liked,total:Number(state.liked)}});
    });
    await page.route('**/fixture-state',route=>route.fulfill({json:state}));
    await page.route('**/api/looks/1',route=>{
      if(route.request().method()==='DELETE')state.deleted=true;
      else state.look=route.request().postDataJSON();
      return route.fulfill({json:{ok:true,message:'Alteração confirmada'}});
    });
    await page.goto(base+'/feed?tab=recentes');
    const tabs=page.getByRole('navigation',{name:'Seleção do feed'});
    assert.equal(await tabs.getByText('Mais recentes').getAttribute('aria-current'),'page');
    await tabs.getByText('Seguindo').click();
    assert.equal(await tabs.getByText('Seguindo').getAttribute('aria-current'),'page');
    await page.goto(base+'/feed?visitante');
    await page.locator('.pd-post').waitFor();
    await page.getByRole('button',{name:'Curtir',exact:true}).click();
    await page.reload();
    await page.getByRole('button',{name:'Descurtir',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Opções da publicação'}).count(),0);
    await page.goto(base+'/perfil/teste?visitante');
    await page.getByRole('button',{name:'Seguir',exact:true}).click();
    await page.getByRole('button',{name:'Seguindo · deixar de seguir'}).click();
    await page.getByRole('button',{name:'Seguir',exact:true}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Configurações',exact:true}).count(),0);
    await page.goto(base+'/perfil/teste');
    for(const label of ['seguidores','seguindo']){
      const link=page.locator('.pd-social-counts a').filter({hasText:label});
      await link.focus(); await page.keyboard.press('Enter');
      await page.locator('.pd-directory h1').waitFor();
      await page.getByText('Voltar ao perfil de @teste').click();
    }
    const gear=page.getByRole('link',{name:'Configurações',exact:true});
    const box=await gear.boundingBox();
    const edit=await page.getByRole('button',{name:'Editar perfil'}).boundingBox();
    assert.ok(box && edit && box.width<=48 && Math.abs(box.y-edit.y)<6);
    await gear.click();
    await page.locator('.pd-account h1').waitFor();
    await page.screenshot({path:path.join(output,name+'-conta.png')});
    await page.locator('.pd-account button').last().click();
    await page.locator('.pd-account input[type=password]').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(base+'/conta?suspensa');
    await page.locator('.pd-account [role=alert]').first().waitFor();
    await page.getByRole('link',{name:'Criar look',exact:true}).first().click();
    await page.getByLabel('Imagens do look').waitFor();
    await page.locator('#look-description').fill('Prévia do editor');
    if (name === 'desktop') {
      const picker = page.getByLabel('Imagens do look');
      const mimeType = 'image/png';
      await picker.setInputFiles({name:'grande.png',mimeType,buffer:Buffer.alloc(4 * 1024 ** 2 + 1)});
      await page.getByText(/devem somar até 4 MiB/).waitFor();
      const valid = await sharp({create:{width:96,height:64,channels:3,background:'#c989ad'}}).png().toBuffer();
      await picker.setInputFiles({name:'look.png',mimeType,buffer:valid});
      await page.route('**/api/looks/publish', route => route.abort('internetdisconnected'));
      await page.getByRole('button',{name:'Publicar look'}).click();
      await page.getByText(/Falha na conexão.*rascunho/).waitFor();
      assert.equal(await page.locator('#look-description').inputValue(),'Prévia do editor');
      await page.getByText('look.png',{exact:true}).waitFor();
      await page.unroute('**/api/looks/publish');
    }
    await page.screenshot({path:path.join(output,name+'-criar.png')});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(base+'/feed');
    const options = page.getByRole('button',{name:'Opções da publicação'});
    await options.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'Editar publicação');
    await page.keyboard.press('Escape');
    assert.ok(await options.evaluate(el=>el===document.activeElement));
    const image = page.locator('.pd-photos img');
    for(const ratio of [0.5,2]){
      if(ratio===2) await page.getByRole('button',{name:'Próxima foto'}).click();
      await image.waitFor();
      await page.waitForFunction(expected => { const img = document.querySelector(".pd-photos img"); return img.complete && img.naturalWidth / img.naturalHeight === expected; }, ratio);
      const bounds = await image.boundingBox();
      assert.ok(Math.abs(bounds.width/bounds.height-ratio)<0.02, JSON.stringify({name,ratio,bounds}));
      const copy=await page.locator('.pd-copy').boundingBox();
      assert.ok(copy.y >= bounds.y + bounds.height - 1, 'A legenda deve ficar abaixo da foto');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'Largura do feed');
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:path.join(output,name+(ratio===0.5?'-feed':'-horizontal')+'.png')});
    }
    const sidebar=page.locator('#feed-discovery');
    assert.deepEqual(await sidebar.locator('.pd-metrics dt').allTextContents(), ['Looks','Seguidores','Seguindo']);
    await sidebar.getByRole('link',{name:'#enquadramento',exact:false}).waitFor();
    await sidebar.getByRole('button',{name:'Seguir',exact:true}).waitFor();
    await sidebar.screenshot({path:path.join(output,name+'-descoberta.png')});
    for (const status of ['pending','accepted']) {
      state.follow='none';
      state.nextFollow=status;
      await page.reload();
      await sidebar.getByRole('button',{name:'Seguir',exact:true}).click();
      const confirmation=status==='pending'?'Solicitação enviada para @perfil_teste':'Você está seguindo @perfil_teste';
      await sidebar.getByText(confirmation).waitFor();
      await sidebar.getByText(/Nenhuma sugestão disponível/).waitFor();
    }
    state.follow='none';
    state.nextFollow='accepted';
    state.look={caption:'Legenda extensa '.repeat(48),tags:['x'.repeat(60)]};
    await page.reload();
    await page.locator('.pd-tags').getByText('#'+'x'.repeat(60)).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Legenda longa e hashtag');
    state.look={};
    state.empty=true;
    await page.reload();
    await sidebar.getByText(/Ainda não há hashtags em alta/).waitFor();
    await sidebar.getByText(/Nenhuma sugestão disponível/).waitFor();
    await sidebar.screenshot({path:path.join(output,name+'-vazio.png')});
    state.empty=false;
    state.panelError=true;
    await page.reload();
    await sidebar.getByText('Tentar novamente').first().waitFor();
    state.panelError=false;
    await page.reload();
    assert.ok(await page.locator('.pd-logo').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.getByRole('link',{name:'Meu perfil',exact:true}).click();
    await page.locator('.pd-tile').waitFor();
    await page.getByRole('button',{name:'Editar perfil'}).click();
    const png=await sharp({create:{width:200,height:100,channels:3,background:'#ce79a4'}}).png().toBuffer();
    for(const kind of ['avatar','banner']){
      await page.locator('[data-kind='+kind+'] input[type=file]').setInputFiles({name:'local.png',mimeType:'image/png',buffer:png});
      await page.getByRole('slider',{name:'Posição do recorte do '+kind}).press('End');
      const preview=await page.locator('[data-kind='+kind+'] img').boundingBox();
      assert.ok(Math.abs(preview.width/preview.height-(kind==='avatar'?1:4))<0.02);
    }
    await page.getByLabel('Biografia').fill('Rascunho local');
    await page.route('**/api/perfil/1', route => route.fulfill({status:503,json:{ok:false,message:'Falha de teste'}}));
    await page.getByRole('button',{name:'Salvar perfil'}).click();
    await page.getByText('Falha de teste').waitFor();
    assert.equal(await page.getByLabel('Biografia').inputValue(),'Rascunho local');
    await page.unroute('**/api/perfil/1');
    await page.route('**/api/perfil/1',async route=>{
      const form=await new Response(route.request().postDataBuffer(),{headers:{'content-type':route.request().headers()['content-type']}}).formData();
      assert.equal(form.get('avatarPosition'),'100');
      assert.equal(form.get('bannerPosition'),'100');
      state.bio=form.get('bio');
      return route.fulfill({json:{ok:true,message:'Perfil atualizado.'}});
    });
    await page.getByRole('button',{name:'Salvar perfil'}).click();
    await page.locator('.pd-profile > p').filter({hasText:'Rascunho local'}).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(output,name+'-galeria.png')});
    await page.locator('.pd-tile').click();
    await page.getByRole('dialog').waitFor();
    await options.click();
    await page.getByRole('button',{name:'Editar publicação'}).click();
    await page.getByLabel('Descrição').fill('Detalhe local');
    await page.getByRole('button',{name:'Salvar alterações'}).click();
    await page.locator('.pd-copy p').filter({hasText:'Detalhe local'}).waitFor();
    await options.click();
    await page.getByRole('button',{name:'Excluir publicação'}).click();
    await page.getByRole('button',{name:'Confirmar exclusão'}).waitFor();
    assert.ok(await page.getByRole('button',{name:'Cancelar'}).evaluate(el=>el===document.activeElement));
    await page.getByRole('button',{name:'Cancelar'}).click();
    await page.getByRole('button',{name:'Próxima foto'}).click();
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('.pd-tile').evaluate(el=>el===document.activeElement));
    await page.getByRole('link',{name:'Feed',exact:true}).click();
    await page.locator('.pd-stream').waitFor();
    await options.click();
    await page.getByRole('button',{name:'Excluir publicação'}).click();
    await page.getByRole('button',{name:'Confirmar exclusão'}).click();
    await page.getByText('Nenhum look por aqui ainda').waitFor();
    await page.getByRole('link',{name:'Meu perfil',exact:true}).click();
    await page.getByText('0 publicações').waitFor();
    await page.close();
    console.log(name+' OK');
  }
} finally {await browser?.close()}
