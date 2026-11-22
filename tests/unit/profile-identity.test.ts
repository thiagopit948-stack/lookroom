import {beforeEach,describe,expect,it,vi} from 'vitest';
import sharp from 'sharp';
import {saveIdentity} from '@/modules/profiles/server/save-identity';
import {GET} from '@/app/api/perfil/[owner]/[kind]/route';
import {resetRateLimitBucketsForTesting} from '@/lib/security/rate-limit';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Phase3Database} from '@/modules/social/server/db-overlay.types';

const mocks=vi.hoisted(()=>({admin:vi.fn(),viewer:vi.fn(),author:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({createSupabaseRestrictedAdminClient:mocks.admin}));
vi.mock('@/modules/social/server/social-reader',()=>({socialViewer:mocks.viewer,socialAuthor:mocks.author}));
const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const old=owner+'/'+other+'.png';
const revision='2026-11-20T12:00:00Z';

function setup(){
  const profile={id:owner,avatar_path:old,banner_path:null,updated_at:revision};
  const query={eq:vi.fn().mockReturnThis(),update:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),
    maybeSingle:vi.fn().mockResolvedValue({data:profile}),single:vi.fn().mockResolvedValue({data:profile})};
  const storage={upload:vi.fn().mockResolvedValue({}),remove:vi.fn().mockResolvedValue({}),download:vi.fn().mockResolvedValue({data:new Blob(['image'])})};
  const db={auth:{getUser:async()=>({data:{user:{id:owner,email_confirmed_at:revision}}})},
    from:()=>query} as unknown as SupabaseClient<Phase3Database>;
  mocks.admin.mockReturnValue({from:()=>query,storage:{from:()=>storage}});
  mocks.viewer.mockResolvedValue({db});
  mocks.author.mockResolvedValue(true);
  const form=new FormData();
  form.set('displayName','Nome novo');form.set('bio','Bio');form.set('revision',revision);
  return {db,profile,form,query,storage};
}
beforeEach(()=>{vi.resetAllMocks();resetRateLimitBucketsForTesting()});
describe('identidade do perfil',()=>{
  it('atualiza somente nome e bio com a sessão, identidade e revisão corretas',async()=>{
    const {db,form,query}=setup();
    expect(await saveIdentity(db,owner,form)).toBe('Perfil atualizado.');
    expect(query.update).toHaveBeenCalledWith({display_name:'Nome novo',bio:'Bio'});
    expect(query.eq).toHaveBeenCalledWith('id',owner);
    expect(query.eq).toHaveBeenCalledWith('updated_at',revision);
    expect(mocks.admin).not.toHaveBeenCalled();
  });
  it('recusa outro titular e campos inválidos',async()=>{
    const {db,form,query}=setup();
    await expect(saveIdentity(db,other,form)).rejects.toMatchObject({statusCode:403});
    form.set('displayName','A');
    await expect(saveIdentity(db,owner,form)).rejects.toMatchObject({statusCode:400});
    form.set('displayName','Ana');form.set('bio','x'.repeat(281));
    await expect(saveIdentity(db,owner,form)).rejects.toMatchObject({statusCode:400});
    expect(query.update).not.toHaveBeenCalled();
  });
  it.each(['avatar','banner'])('reencoda, vincula e permite remover %s',async(kind)=>{
    const {form,db,storage,profile,query}=setup();
    const png=await sharp({create:{width:100,height:100,channels:3,background:'#ffddee'}}).png().withMetadata().toBuffer();
    form.set(kind,new Blob([new Uint8Array(png)],{type:'text/plain'}),'nome.jpg');
    await saveIdentity(db,owner,form);
    const [path,bytes]=storage.upload.mock.calls[0]!;
    expect(path).toMatch(/\.png$/);
    const metadata = await sharp(bytes).metadata();
    expect(metadata.exif).toBeUndefined();
    expect(metadata.width / metadata.height).toBe(kind === 'avatar' ? 1 : 4);
    expect(query.update).toHaveBeenCalledWith(expect.objectContaining({[kind+'_path']:path}));
    Object.assign(profile,{[kind+'_path']:path});
    form.set(kind,'remove');
    await saveIdentity(db,owner,form);
    expect(query.update).toHaveBeenCalledWith(expect.objectContaining({[kind+'_path']:null}));
    expect(storage.remove).toHaveBeenCalledWith([path]);
  });
  it.each(['avatar','banner'])('persiste o extremo escolhido do recorte de %s',async(kind)=>{
    const {db,form,storage}=setup();
    const width=200, height=100;
    const pixels=Buffer.alloc(width*height*3);
    for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
      const end=kind==='avatar' ? x>=100 : y>=50;
      pixels[(y*width+x)*3+(end?2:0)]=255;
    }
    const png=await sharp(pixels,{raw:{width,height,channels:3}}).png().toBuffer();
    form.set(kind,new Blob([new Uint8Array(png)]),'teste.png');
    for(const position of [0,100]) {
      form.set(kind+'Position',String(position));
      await saveIdentity(db,owner,form);
      const bytes=storage.upload.mock.calls.at(-1)![1];
      const pixel=await sharp(bytes).extract({left:0,top:0,width:1,height:1}).raw().toBuffer();
      expect([...pixel]).toEqual(position===0?[255,0,0]:[0,0,255]);
    }
  });
  it('recusa conteúdo falso e posicionamento inválido antes do Storage',async()=>{
    const {db,form,storage}=setup();
    form.set('banner',new Blob(['arquivo inválido'],{type:'image/png'}),'banner.png');
    await expect(saveIdentity(db,owner,form)).rejects.toMatchObject({statusCode:400});
    form.set('bannerPosition','101');
    await expect(saveIdentity(db,owner,form)).rejects.toMatchObject({statusCode:400});
    expect(storage.upload).not.toHaveBeenCalled();
  });
  it('falha de upload conserva a referência anterior',async()=>{
    const {form,db,storage,query}=setup();
    const png=await sharp({create:{width:96,height:96,channels:3,background:'red'}}).png().toBuffer();
    form.set('avatar',new Blob([new Uint8Array(png)]),'novo.png');
    storage.upload.mockResolvedValueOnce({error:{message:'offline'}});
    await expect(saveIdentity(db,owner,form)).rejects.toMatchObject({statusCode:500});
    expect(query.update).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalledWith([old]);
  });
  it('serve apenas a versão atual após autorização social',async()=>{
    const {profile,storage}=setup();
    const request=new Request('https://local.test/api/perfil/'+owner+'/avatar?v='+other+'.png');
    const params={params:Promise.resolve({owner,kind:'avatar'})};
    mocks.author.mockResolvedValueOnce(false);
    expect((await GET(request,params)).status).toBe(404);
    expect(storage.download).not.toHaveBeenCalled();
    expect((await GET(request,params)).headers.get('Cache-Control')).toContain('no-store');
    profile.avatar_path=owner+'/'+owner+'.png';
    expect((await GET(request,params)).status).toBe(404);
    expect(storage.download).toHaveBeenCalledTimes(1);
  });
  it('preserva imagem vinculada quando o resultado da gravação é indeterminado',async()=>{
    const {db,form,query,storage}=setup();
    query.maybeSingle.mockResolvedValueOnce({data:{id:owner}}).mockResolvedValueOnce({error:{message:'offline'}});
    form.set('avatar','remove');
    await expect(saveIdentity(db,owner,form)).rejects.toMatchObject({statusCode:503});
    expect(storage.remove).not.toHaveBeenCalled();
  });
  it('distingue atualização confirmada de falha na limpeza',async()=>{
    const {db,form,storage}=setup();
    storage.remove.mockResolvedValueOnce({error:{message:'offline'}});
    form.set('avatar','remove');
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    try {expect(await saveIdentity(db,owner,form)).toContain('limpeza');}
    finally {log.mockRestore();}
    expect(storage.remove).toHaveBeenCalledWith([old]);
  });
});
