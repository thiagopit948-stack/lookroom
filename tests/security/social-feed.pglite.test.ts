import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('visibilidade social com as migrations aplicadas em memória', () => {
  const author = 'aaaaaaaa-1111-4111-8111-111111111111';
  const viewer = 'bbbbbbbb-1111-4111-8111-111111111111';
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth; grant usage on schema auth to authenticated, anon, service_role;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, is_anonymous boolean default false);
      create function auth.jwt() returns jsonb language sql stable as $$
        select current_setting('request.jwt.claims', true)::jsonb $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      create schema storage;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(bucket_id text, name text);
      create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
    `);
    for (const file of readdirSync('supabase/migrations').filter(s => s.endsWith('.sql')).sort()) {
      await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    }
    for (const [id, name, age] of [[author, 'autor', 15], [viewer, 'leitor', 25]]) {
      await db.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${id}', '${name}@example.test', now());
        set role service_role; select public.complete_account_onboarding_server('${id}', '${name}', '${name}', ${age}, 'v1'); reset role;`);
    }
    await db.exec(`begin;
      insert into public.posts(author_id,caption,is_hidden_by_moderation)
      values ('${author}','visível',false), ('${author}','moderado',true);
      insert into public.post_images(post_id,storage_path,mime_type,width,height,byte_size,sort_order,is_server_validated)
      select id,author_id::text || '/' || id::text || '.webp','image/webp',128,128,100,0,true from public.posts;
      commit;`);
  });
  it('reserva o onboarding ao serviço e mantém a RPC antiga fechada para papéis da API', async () => {
    const roles = await db.query(`
      select role,
             has_function_privilege(role, 'public.complete_account_onboarding(text,text,integer,text)', 'EXECUTE') as legacy,
             has_function_privilege(role, 'public.complete_account_onboarding_server(uuid,text,text,integer,text)', 'EXECUTE') as server
      from (values ('anon'), ('authenticated'), ('service_role')) as api(role)
      order by role
    `);
    expect(roles.rows).toEqual([
      { role: 'anon', legacy: false, server: false },
      { role: 'authenticated', legacy: false, server: false },
      { role: 'service_role', legacy: false, server: true },
    ]);
  });

  it('preserva a proteção do menor e evita reclassificar perfil existente', async () => {
    const safety = await db.query(`
      select p.visibility, s.declared_age_tier, s.age_verification_status,
        s.real_money_purchases_allowed, s.rewarded_ads_allowed
      from public.profiles p join public.user_safety_settings s on s.user_id = p.id
      where p.id = $1
    `, [author]);
    expect(safety.rows).toEqual([{
      visibility: 'followers_only', declared_age_tier: 'minor_protected_13_17',
      age_verification_status: 'unverified', real_money_purchases_allowed: false, rewarded_ads_allowed: false,
    }]);
    await db.exec('begin; set local role service_role');
    try {
      await expect(db.query(
        "select public.complete_account_onboarding_server($1, 'autor', 'Autor', 18, 'v1')",
        [author],
      )).rejects.toMatchObject({ code: '23505' });
    } finally {
      await db.exec('rollback');
    }
  });

  it.each([
    { confirmed: false, anonymous: false, age: 18, error: '42501' },
    { confirmed: true, anonymous: true, age: 18, error: '42501' },
    { confirmed: true, anonymous: false, age: 12, error: '23514' },
    { confirmed: true, anonymous: false, age: 121, error: '23514' },
  ])('recusa identidade ou idade inelegível no banco: %j', async ({ confirmed, anonymous, age, error }) => {
    const actor = 'ffffffff-1111-4111-8111-111111111111';
    await db.exec('begin');
    try {
      await db.query(`
        insert into auth.users (id,email,email_confirmed_at,is_anonymous)
        values ($1,'ineligible@example.test',case when $2 then now() else null end,$3)
      `, [actor, confirmed, anonymous]);
      await db.exec('set local role service_role');
      await expect(db.query(
        "select public.complete_account_onboarding_server($1, 'inelegivel', 'Inelegível', $2, 'v1')",
        [actor, age],
      )).rejects.toMatchObject({ code: error });
    } finally {
      await db.exec('rollback');
    }
  });
  it('classifica apenas engajamento acessível, fixa empates e invalida cursor alterado', async()=>{
    await db.exec('begin');
    try {
      const a='00000000-0000-4000-8000-000000000010', b='00000000-0000-4000-8000-000000000020';
      await db.exec(`insert into posts(id,author_id,caption,created_at) values
        ('${a}','${viewer}','primeiro',now()),('${b}','${viewer}','segundo',now());
        insert into post_likes values ('${a}','${viewer}'),('${b}','${author}');
        insert into tags(slug,display_label) values ('moda','Moda'),('rosa','Rosa'),('orfao','Orfao');
        insert into post_tags select p.id,t.id from posts p,tags t where
          (t.slug='moda' and p.author_id='${viewer}') or (t.slug='rosa' and p.id='${a}')
          or (t.slug='orfao' and p.author_id='${author}');
        set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}';set local role authenticated`);
      const looks=()=>db.query<{id:string;score:number;revision:string}>('select * from trending_looks(now(),null,null,null,null,12)');
      const rows=(await looks()).rows;
      expect(rows.map(r=>[r.id,Number(r.score)])).toEqual([[a,1],[b,0]]);
      const next=()=>db.query('select id from trending_looks(now(),1,now(),$1,$2,1)',[a,rows[0]!.revision]);
      expect((await next()).rows).toEqual([{id:b}]);
      const tags=()=>db.query<{slug:string}>('select slug,looks::int,authors::int from trending_topics(now(),1,null,null,null,12)');
      expect((await tags()).rows).toEqual([{slug:'moda',looks:2,authors:1},{slug:'rosa',looks:1,authors:1}]);
      expect((await db.query("select slug from trending_topics(now(),1,2,1,'moda',12,(select revision from trending_topics(now(),1,null,null,null,1)))")).rows).toEqual([{slug:'rosa'}]);
      const people=()=>db.query("select * from suggested_profiles('',12)");
      await db.exec(`reset role;update profiles set is_suspended=true where id='${author}';set local role authenticated`);
      expect((await people()).rows).toEqual([]);
      await db.exec(`reset role;update profiles set is_suspended=false where id='${author}';set local role authenticated`);
      expect((await people()).rows).toEqual([{username:'autor',display_name:'autor'}]);
      await db.exec("select social_follow('autor','follow')");
      expect((await people()).rows).toEqual([]);
      await db.exec(`reset role;update follows set status='accepted';set local role authenticated`);
      expect((await people()).rows).toEqual([]);
      expect((await next()).rows).toEqual([]);
      expect((await looks()).rows.slice(0,2).map(r=>r.id)).toEqual([b,a]);
      for(const [src,dst] of [[author,viewer],[viewer,author]]) {
        await db.exec(`reset role;delete from follows;insert into user_blocks values ('${src}','${dst}',now());set local role authenticated`);
        expect((await people()).rows).toEqual([]);
        expect((await tags()).rows.map(r=>r.slug)).not.toContain('orfao');
        await db.exec('reset role;delete from user_blocks;set local role authenticated');
      }
      await db.exec(`reset role;update profiles set is_suspended=true where id='${viewer}';set local role authenticated`);
      expect((await people()).rows).toEqual([]);
      expect((await looks()).rows).toEqual([]);
      expect((await tags()).rows).toEqual([]);
    } finally {await db.exec('rollback');}
  });
  it('limita janelas antes de contar, desempata hashtags por autor e slug, restringe execução', async()=>{
    await db.exec('begin');
    try {
      await db.exec(`insert into follows(follower_id,following_id,status) values ('${viewer}','${author}','accepted');
        insert into posts(author_id,caption,created_at) values ('${viewer}','recente',now()),('${viewer}','ontem',now()-interval '2 days'),
          ('${viewer}','antigo',now()-interval '8 days'),('${author}','recente2',now());
        insert into tags(slug,display_label) values ('azul','Azul'),('verde','Verde'),('lilas','Lilas');
        insert into post_tags select p.id,t.id from posts p,tags t where p.caption in ('ontem','antigo','recente2')
          or (p.caption='recente' and t.slug='verde') or (p.author_id='${author}' and p.caption<>'recente2' and t.slug<>'verde');
        set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}';set local role authenticated`);
      const tags=await db.query<{slug:string;looks:number;authors:number}>('select slug,looks::int,authors::int from trending_topics(now(),1,null,null,null,12)');
      expect(tags.rows).toEqual([{slug:'verde',looks:2,authors:2},{slug:'azul',looks:2,authors:1},{slug:'lilas',looks:2,authors:1}]);
      const ranked=await db.query<{caption:string}>('select caption from trending_looks(now(),null,null,null,null,25)');
      expect(ranked.rows.map(row=>row.caption)).toContain('ontem');
      expect(ranked.rows.map(row=>row.caption)).not.toContain('antigo');
      expect((await db.query("select * from suggested_profiles('autor',5)")).rows).toEqual([]);
      await db.exec(`set local request.jwt.claims='{"sub":"${author}","is_anonymous":false}';select social_follow('leitor','follow')`);
      expect((await db.query("select social_profile_state('leitor')->>'status' as status")).rows).toEqual([{status:'accepted'}]);
      await db.exec('reset role;set local role anon');
      const perms=await db.query<{allowed:boolean;safe:boolean}>(`select has_function_privilege(current_user,p.oid,'execute') as allowed,
        p.prosecdef and p.proowner<>(select oid from pg_roles where rolname='authenticated') as safe from pg_proc p
        where p.proname in ('trending_looks','trending_topics','suggested_profiles')`);
      expect(perms.rows).toEqual(Array(3).fill({allowed:false,safe:true}));
      await db.exec('reset role;set local enable_seqscan=off');
      const plan=await db.query("explain select id from posts where not is_hidden_by_moderation and created_at>=now()-interval '7 days' order by created_at desc,id desc");
      expect(JSON.stringify(plan.rows)).toContain('posts_feed_cursor_idx');
    } finally {await db.exec('rollback');}
  });
  it('audita tópicos exclusivos por leitor, moderação, bloqueio, suspensão e exclusão', async()=>{
    await db.exec('begin');
    try {
      await db.exec(`insert into tags(slug,display_label) values ('privado','Privado'),('moderado','Moderado'),('orfao','Orfao');
        insert into post_tags select p.id,t.id from posts p join tags t on t.slug=case when p.is_hidden_by_moderation then 'moderado' else 'privado' end;
        set local role authenticated;set local request.jwt.claims='{"sub":"${author}","is_anonymous":false}'`);
      const topics=async()=>(await db.query('select slug from trending_topics(now(),1,null,null,null,25)')).rows;
      expect(await topics()).toEqual([{slug:'privado'}]);
      await db.exec(`set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
      expect(await topics()).toEqual([]);
      await db.exec(`reset role;insert into follows(follower_id,following_id,status) values('${viewer}','${author}','accepted');set local role authenticated`);
      expect(await topics()).toEqual([{slug:'privado'}]);
      for(const [a,b] of [[viewer,author],[author,viewer]]) {
        await db.exec(`reset role;insert into user_blocks(blocker_id,blocked_id) values('${a}','${b}');set local role authenticated`);
        expect(await topics()).toEqual([]);
        await db.exec('reset role;delete from user_blocks;set local role authenticated');
      }
      await db.exec(`reset role;update profiles set is_suspended=true where id='${author}';set local role authenticated`);
      expect(await topics()).toEqual([]);
      await db.exec(`reset role;update profiles set is_suspended=false where id='${author}';delete from posts where author_id='${author}';set local role authenticated`);
      expect(await topics()).toEqual([]);
    } finally {await db.exec('rollback');}
  });
  it('recusa cursores incompletos e distingue o total social da pontuação por audiência', async()=>{
    await db.exec('begin');
    try {
      await db.exec(`insert into posts(author_id,caption) values ('${viewer}','teste');
        insert into post_likes select id,'${author}' from posts where author_id='${viewer}';
        set local role authenticated;set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
      expect((await db.query(`select t.score::int,s.total::int from trending_looks(now(),null,null,null,null,10) t
        cross join lateral social_like_states(array[t.id]) s`)).rows).toEqual([{score:0,total:1}]);
      expect((await db.query(`select * from trending_looks(now(),10,null,null,(select revision from trending_looks(now(),null,null,null,null,1)),10)`)).rows).toEqual([]);
      await db.exec("reset role;insert into tags(slug,display_label) values('teste','Teste');insert into post_tags select p.id,t.id from posts p,tags t where t.slug='teste';set local role authenticated");
      expect((await db.query("select * from trending_topics(now(),1,5,null,null,10)")).rows).toEqual([]);
      expect((await db.query("select * from trending_topics(now(),1,'-9223372036854775808',1,'teste',10,(select revision from trending_topics(now(),1,null,null,null,1)))")).rows).toEqual([]);
      const acl=await db.query(`select has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute')
        and not has_function_privilege('service_role',oid,'execute') and prosecdef and provolatile='s'
        and proconfig @> array['search_path=""'] and proowner=(select proowner from pg_proc where proname='discover_looks') as ok
        from pg_proc where proname in ('trending_looks','trending_topics','suggested_profiles')`);
      expect(acl.rows).toEqual(Array(3).fill({ok:true}));
    } finally {await db.exec('rollback');}
  });
  afterAll(async () => { await db.close(); });

  it('filtra seguidores aceitos antes do cursor e respeita bloqueio e suspensão', async () => {
    const low='11111111-1111-4111-8111-111111111111';
    const high='22222222-1111-4111-8111-111111111111';
    await db.exec('begin');
    try {
      await db.exec(`insert into posts(id,author_id,created_at) values
        ('${low}','${author}','2040-01-01'),('${high}','${author}','2040-01-01');
        insert into posts(author_id,created_at) values ('${viewer}','2041-01-01');
        insert into follows(follower_id,following_id,status) values ('${viewer}','${author}','pending');
        set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
      async function page(cursor:string|null=null) {
        await db.exec('set local role authenticated');
        const rows=await db.query(`select p.id from posts p
          join profiles a on a.id=p.author_id
          join follows f on f.following_id=a.id
          where f.follower_id=auth.uid() and f.status='accepted' and not a.is_suspended
          and not p.is_hidden_by_moderation and ($1::uuid is null or (p.created_at,p.id)<('2040-01-01'::timestamptz,$1))
          order by p.created_at desc,p.id desc limit 1`,[cursor]);
        await db.exec('reset role');
        return rows.rows;
      }
      expect(await page()).toEqual([]);
      await db.exec("update follows set status='accepted'");
      expect(await page()).toEqual([{id:high}]);
      expect(await page(high)).toEqual([{id:low}]);
      await db.exec(`insert into user_blocks(blocker_id,blocked_id) values ('${viewer}','${author}')`);
      expect(await page()).toEqual([]);
      await db.exec(`delete from user_blocks; update profiles set is_suspended=true where id='${author}'`);
      expect(await page()).toEqual([]);
      await db.exec(`update profiles set is_suspended=false where id='${author}'; delete from follows`);
      expect(await page()).toEqual([]);
    } finally { await db.exec('rollback'); }
  });

  it('descobre texto literal e hashtags somente com looks autorizados antes do cursor', async () => {
    await db.exec('begin');
    try {
      await db.exec(`update posts set caption='Vestido 100%_rosa' where author_id='${author}';
        update profiles set display_name='Estrela Rosa' where id='${author}';
        insert into tags(slug,display_label) values ('moda','Moda'),('orfao','Orfao'),('oculto','Oculto');
        insert into post_tags(post_id,tag_id) select p.id,t.id from posts p join tags t
        on t.slug=case when p.is_hidden_by_moderation then 'oculto' else 'moda' end;
        set local role authenticated; set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
      const looks=()=>db.query<{id:string;created_at:string}>("select id,created_at::text from discover_looks('%_','moda',null,null,null,12)");
      const tags=()=>db.query("select slug from discover_tags('o','',12)");
      expect((await db.query("select * from social_directory('AUT',12)")).rows).toEqual([{username:'autor',display_name:'Estrela Rosa'}]);
      expect((await db.query("select * from social_directory('estrela',12)")).rows).toEqual([{username:'autor',display_name:'Estrela Rosa'}]);
      expect((await looks()).rows).toEqual([]);
      expect((await tags()).rows).toEqual([]);
      expect((await db.query("select slug from tags")).rows).toEqual([]);
      await db.exec(`reset role; insert into user_roles(user_id,role) values ('${viewer}','moderator');set local role authenticated`);
      expect((await looks()).rows).toEqual([]);
      expect((await tags()).rows).toEqual([]);
      expect((await db.query("select slug from tags")).rows).toEqual([]);
      await db.exec(`reset role; delete from user_roles where user_id='${viewer}';set local role authenticated`);
      await db.exec(`reset role; insert into follows(follower_id,following_id,status) values ('${viewer}','${author}','accepted');set local role authenticated`);
      const rows=(await looks()).rows;
      expect(rows).toHaveLength(1);
      expect((await tags()).rows).toEqual([{slug:'moda'}]);
      expect((await db.query("select * from discover_tags('o','moda',12)")).rows).toEqual([]);
      expect((await db.query("select * from discover_looks('','moda',null,$1,$2,12)",[rows[0]!.created_at,rows[0]!.id])).rows).toEqual([]);
      await db.exec(`reset role; insert into user_blocks(blocker_id,blocked_id) values ('${author}','${viewer}');set local role authenticated`);
      expect((await tags()).rows).toEqual([]);
      expect((await looks()).rows).toEqual([]);
      await db.exec("reset role; delete from user_blocks; update profiles set is_suspended=true where username='autor';set local role authenticated");
      expect((await looks()).rows).toEqual([]);
    } finally {await db.exec('rollback');}
  });

  it('alinha catálogo, sessão suspensa e RPCs e esconde tags após exclusão', async () => {
    await db.exec('begin');
    try {
      await db.exec(`insert into posts(author_id,caption) values ('${viewer}','look público');
        insert into tags(slug,display_label) values ('publica','Publica');
        insert into post_tags(post_id,tag_id) select p.id,t.id from posts p,tags t
          where p.author_id='${viewer}' and t.slug='publica';
        set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}';
        set local role authenticated`);
      await db.exec("reset role; set local request.jwt.claims='{}'; set local role anon");
      expect((await db.query("select slug from tags where slug='publica'")).rows).toEqual([{slug:'publica'}]);
      expect((await db.query("select has_function_privilege(current_user,'public.discover_tags(text,text,integer)','EXECUTE') as allowed")).rows).toEqual([{allowed:false}]);
      await db.exec(`reset role;set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}';set local role authenticated`);
      const direct = () => db.query("select slug from tags where slug='publica'");
      const search = () => db.query("select slug from discover_tags('publica','',12)");
      expect((await direct()).rows).toEqual([{slug:'publica'}]);
      expect((await search()).rows).toEqual([{slug:'publica'}]);
      await db.exec(`reset role; update profiles set is_suspended=true where id='${viewer}'; set local role authenticated`);
      expect((await search()).rows).toEqual([]);
      expect((await direct()).rows).toEqual([]);
      await db.exec(`reset role; update profiles set is_suspended=false where id='${viewer}';
        delete from posts where author_id='${viewer}'; set local role authenticated`);
      expect((await search()).rows).toEqual([]);
      expect((await direct()).rows).toEqual([]);
    } finally { await db.exec('rollback'); }
  });
  it('preserva tags no fluxo de criar, ler, editar e excluir via RPC', async () => {
    await db.exec('begin');
    try {
      const path = viewer+'/'+author+'.webp';
      await db.query("insert into storage.objects(bucket_id,name) values ('look-media-validated',$1)",[path]);
      await db.exec('set local role service_role');
      const images=JSON.stringify([{storagePath:path,mimeType:'image/webp',width:128,height:128,byteSize:100}]);
      const {rows:[post]}=await db.query<{id:string}>("select create_validated_look_post($1,'look',$2,array['azul']) as id",[viewer,images]);
      async function cardTags() {
        await db.exec(`reset role; set local role authenticated; set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
        const result = await db.query('select t.slug from post_tags pt join tags t on t.id=pt.tag_id where pt.post_id=$1',[post!.id]);
        await db.exec('reset role;set local role service_role');
        return result.rows;
      }
      expect(await cardTags()).toEqual([{slug:'azul'}]);
      await db.query("select update_owned_look_post($1,$2,'editado',array['rosa'])",[viewer,post!.id]);
      expect(await cardTags()).toEqual([{slug:'rosa'}]);
      await db.query('select delete_owned_look_post($1,$2)',[viewer,post!.id]);
      expect(await cardTags()).toEqual([]);
      await db.exec('reset role;set local role authenticated');
      expect((await db.query("select slug from discover_tags('rosa','',12)")).rows).toEqual([]);
    } finally { await db.exec('rollback'); }
  });

  it('pagina looks empatados e rejeita cursor parcial e bloqueio reverso', async()=>{
    await db.exec('begin');
    try {
      const ids=['11111111-1111-4111-8111-111111111111','22222222-1111-4111-8111-111111111111'];
      const time='2040-01-01T00:00:00Z';
      for(const id of ids) await db.query("insert into posts(id,author_id,caption,created_at) values($1,$2,'empate',$3)",[id,author,time]);
      await db.exec(`insert into follows(follower_id,following_id,status) values ('${viewer}','${author}','accepted');
        set local role authenticated;set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
      const page=(date:string|null,id:string|null)=>db.query("select id from discover_looks('empate',null,null,$1,$2,1)",[date,id]);
      expect((await page(null,null)).rows).toEqual([{id:ids[1]}]);
      expect((await page(time,ids[1]!)).rows).toEqual([{id:ids[0]}]);
      expect((await page('2041-01-01',null)).rows).toEqual([]);
      await db.exec(`reset role;insert into user_blocks(blocker_id,blocked_id) values ('${viewer}','${author}');set local role authenticated`);
      expect((await page(null,null)).rows).toEqual([]);
    } finally { await db.exec('rollback'); }
  });
  it('aplica o catálogo anônimo somente a tags com publicação pública ativa', async () => {
    await db.exec('begin');
    try {
      await db.exec(`insert into posts(author_id,caption) values ('${viewer}','publico');
        insert into tags(slug,display_label) select v,v from unnest(array['aberta','privada','moderada','orfa']) v;
        insert into post_tags(post_id,tag_id) select p.id,t.id from posts p join tags t
          on t.slug=case when p.is_hidden_by_moderation then 'moderada' when p.author_id='${viewer}' then 'aberta' else 'privada' end;
        insert into user_blocks(blocker_id,blocked_id) values ('${author}','${viewer}');
        set local request.jwt.claims='{}'; set local role anon`);
      expect((await db.query('select slug from tags order by slug')).rows).toEqual([{slug:'aberta'}]);
      await db.exec(`reset role;update profiles set is_suspended=true where id='${viewer}';set local role anon`);
      expect((await db.query('select slug from tags')).rows).toEqual([]);
    } finally {await db.exec('rollback');}
  });

  it('exige EXECUTE do auxiliar para avaliar RLS e só informa visibilidade', async () => {
    await db.exec('begin');
    try {
      await db.exec(`insert into tags(slug,display_label) values ('privada','Privada');
        insert into post_tags(post_id,tag_id) select p.id,t.id from posts p,tags t where not p.is_hidden_by_moderation and t.slug='privada'`);
      const id=(await db.query<{id:string}>("select id from tags where slug='privada'")).rows[0]!.id;
      await db.exec(`set local role authenticated;set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
      for(const key of [id,viewer]) expect((await db.query('select private.discovery_tag_visible($1) as visible',[key])).rows).toEqual([{visible:false}]);
      await db.exec(`reset role;revoke execute on function private.discovery_tag_visible(uuid) from authenticated;set local role authenticated`);
      await expect(db.query('select slug from tags')).rejects.toMatchObject({code:'42501'});
    } finally {await db.exec('rollback');}
  });
  it('inicia adultos públicos e menores privados e mantém pedidos pendentes ao alternar', async () => {
    expect((await db.query('select visibility from profiles where id=$1',[viewer])).rows).toEqual([{visibility:'public'}]);
    expect((await db.query('select visibility from profiles where id=$1',[author])).rows).toEqual([{visibility:'followers_only'}]);
    await db.exec('begin');
    try {
      await db.exec(`set local role authenticated; set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}';
        update profiles set visibility='followers_only' where id='${viewer}';
        set local request.jwt.claims='{"sub":"${author}","is_anonymous":false}';
        select social_follow('leitor','follow');
        set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}';
        update profiles set visibility='public' where id='${viewer}'`);
      expect((await db.query('select status from follows')).rows).toEqual([{status:'pending'}]);
    } finally { await db.exec('rollback'); }
  });

  it('conta a curtida privada igualmente para dois leitores autorizados sem divulgar quem curtiu', async () => {
    await db.exec('begin');
    try {
      const post = (await db.query<{id:string}>('select id from posts where not is_hidden_by_moderation')).rows[0]!.id;
      const third='eeeeeeee-1111-4111-8111-111111111111';
      await db.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${third}','third@example.test',now());
        set local role service_role; select public.complete_account_onboarding_server('${third}', 'terceiro','Terceiro',25,'v1');
        reset role;
        update profiles set visibility='followers_only' where id='${viewer}';
        insert into follows(follower_id,following_id,status) values ('${viewer}','${author}','accepted'),('${third}','${author}','accepted');
        set local role authenticated; set local request.jwt.claims='{"sub":"${viewer}","is_anonymous":false}'`);
      expect((await db.query('select * from social_set_like($1,true)',[post])).rows).toEqual([{post_id:post,total:1,liked:true}]);
      await db.exec(`set local request.jwt.claims='{"sub":"${third}","is_anonymous":false}'`);
      expect((await db.query('select * from social_like_states(array[$1::uuid])',[post])).rows).toEqual([{post_id:post,total:1,liked:false}]);
      await expect(db.query('select user_id from post_likes')).rejects.toMatchObject({code:'42501'});
    } finally { await db.exec('rollback'); }
  });

  it('executa o ciclo de pedidos, curtidas e contadores com duas sessões', async()=>{
    const post=(await db.query<{id:string}>('select id from posts where not is_hidden_by_moderation')).rows[0]!.id;
    const hidden=(await db.query<{id:string}>('select id from posts where is_hidden_by_moderation')).rows[0]!.id;
    async function rpc(actor:string,sql:string,args:unknown[]=[]){
      return db.transaction(async tx=>{
        await tx.exec(`set local role authenticated;set local request.jwt.claims='{"sub":"${actor}","is_anonymous":false}'`);
        return (await tx.query(sql,args)).rows;
      });
    }
    const follow=(actor:string,handle:string,action:string)=>rpc(actor,'select social_follow($1,$2)',[handle,action]);
    const state=(actor:string,handle:string)=>rpc(actor,'select social_profile_state($1) as s',[handle]);
    const like=(actor:string,id:string,value:boolean)=>rpc(actor,'select * from social_set_like($1,$2)',[id,value]);
    const denied={code:'42501'};
    await expect(db.transaction(async tx=>{
      await tx.exec('set local role anon');
      await tx.query('select social_set_like($1,true)',[post]);
    })).rejects.toMatchObject(denied);
    await expect(follow(author,'autor','follow')).rejects.toMatchObject(denied);
    await expect(like(viewer,post,true)).rejects.toMatchObject(denied);
    await follow(viewer,'autor','follow');
    expect(await state(viewer,'autor')).toEqual([{s:{username:'autor',display_name:'autor',status:'pending',visible:false,followers:0,following:0,requests:[]}}]);
    expect(await state(author,'autor')).toMatchObject([{s:{requests:['leitor'],followers:0}}]);
    await follow(viewer,'autor','withdraw');
    await follow(viewer,'autor','follow');
    await follow(author,'leitor','decline');
    expect(await state(viewer,'autor')).toMatchObject([{s:{status:'none'}}]);
    await follow(viewer,'autor','follow');
    await follow(author,'leitor','accept');
    expect(await state(viewer,'autor')).toMatchObject([{s:{status:'accepted',visible:true,followers:1}}]);
    expect(await state(viewer,'leitor')).toMatchObject([{s:{following:1}}]);
    for(let i=0;i<2;i++) expect(await like(viewer,post,true)).toMatchObject([{total:1,liked:true}]);
    await expect(like(viewer,hidden,true)).rejects.toMatchObject(denied);
    await db.query('insert into user_blocks(blocker_id,blocked_id) values($1,$2)',[author,viewer]);
    expect(await state(viewer,'autor')).toEqual([{s:null}]);
    await expect(like(viewer,post,true)).rejects.toMatchObject(denied);
    await expect(follow(viewer,'autor','follow')).rejects.toMatchObject(denied);
    expect(await rpc(viewer,'select * from social_like_states(array[$1::uuid])',[post])).toEqual([]);
    await db.exec('delete from user_blocks');
    expect(await like(viewer,post,false)).toMatchObject([{total:0,liked:false}]);
    await follow(viewer,'autor','withdraw');
    await db.query("update profiles set visibility='public' where id=$1",[viewer]);
    await follow(author,'leitor','follow');
    expect(await state(author,'leitor')).toMatchObject([{s:{status:'accepted',followers:1}}]);
    await follow(author,'leitor','withdraw');
    await expect(rpc(viewer,"insert into follows(follower_id,following_id,status) values ($1,$2,'accepted')",[viewer,author])).rejects.toMatchObject(denied);
  });

  it('separa o total aceito da lista segura e do acesso aos looks', async () => {
    const observer = 'cccccccc-1111-4111-8111-111111111111';
    await db.exec('begin');
    try {
      await db.exec(`insert into auth.users(id,email,email_confirmed_at)
        values ('${observer}','observador@example.test',now());
        set local role service_role; select public.complete_account_onboarding_server('${observer}', 'observador','observador',24,'v1');
        reset role;
        update profiles set visibility='public' where id='${viewer}';
        insert into follows(follower_id,following_id,status) values ('${author}','${viewer}','accepted')`);
      async function check(actor: string, expected: boolean, count: number, follower = author) {
        await db.exec(`set local role authenticated;
          set local request.jwt.claims='{"sub":"${actor}","is_anonymous":false}'`);
        const result = await db.query(`select
          exists(select from public.follows where follower_id=$1 and following_id=$2) as direct,
          private.social_edge_visible($1,$2) as helper,
          (public.social_profile_state('leitor')->>'followers')::int as followers`, [follower, viewer]);
        expect(result.rows).toEqual([{direct:expected,helper:expected,followers:count}]);
        await db.exec('reset role');
      }
      const policy = await db.query(`select qual from pg_policies where schemaname='public'
        and tablename='follows' and policyname='follows_select_visible'`);
      expect(policy.rows).toEqual([{qual:'private.social_edge_visible(follower_id, following_id)'}]);
      await db.exec(`update profiles set visibility='public' where id='${observer}';
        insert into follows(follower_id,following_id,status) values ('${observer}','${viewer}','accepted')`);
      await check(author,true,2,observer); // ambos os extremos públicos
      await db.exec(`delete from follows where follower_id='${observer}'`);
      await check(observer,true,1); // perfil privado identificável sem acesso aos looks
      await db.exec(`set local role authenticated; set local request.jwt.claims='{"sub":"${observer}","is_anonymous":false}'`);
      const identity = [{username:'autor',display_name:'autor'}];
      expect((await db.query("select * from social_directory('aut',12)")).rows).toEqual(identity);
      expect((await db.query("select * from social_directory('',12,'leitor','followers')")).rows).toEqual(identity);
      expect((await db.query("select * from social_directory('',12,'autor','following')")).rows).toEqual([{username:'leitor',display_name:'leitor'}]);
      expect((await db.query("select * from social_directory('',12,'leitor','followers','autor')")).rows).toEqual([]);
      await db.exec(`reset role; update profiles set is_suspended=true where id='${author}'; set local role authenticated`);
      expect((await db.query("select * from social_directory('',12,'leitor','followers')")).rows).toEqual([]);
      await db.exec(`reset role; update profiles set is_suspended=false where id='${author}'; set local role authenticated`);
      expect((await db.query('select id from profiles where id=$1',[author])).rows).toEqual([]);
      expect((await db.query('select id from posts where author_id=$1',[author])).rows).toEqual([]);
      expect((await db.query('select storage_path from post_images')).rows).toEqual([]);
      await db.exec('reset role');
      await db.exec(`insert into follows(follower_id,following_id,status)
        values ('${observer}','${author}','accepted')`);
      await check(observer,true,1);
      await db.exec(`insert into user_blocks(blocker_id,blocked_id) values ('${author}','${observer}')`);
      await check(observer,false,1);
      await db.exec('set local role authenticated');
      expect((await db.query("select * from social_directory('',12,'leitor','followers')")).rows).toEqual([]);
      expect((await db.query("select * from social_directory('autor',12)")).rows).toEqual([]);
      await db.exec('reset role; delete from user_blocks');
      await db.exec(`update follows set status='pending' where follower_id='${author}'`);
      await check(observer,false,0);
      await db.exec('set local role authenticated');
      expect((await db.query("select * from social_directory('',12,'leitor','followers')")).rows).toEqual([]);
      await db.exec('reset role');
      await check(viewer,true,0);
      await check(author,true,0);
      await db.exec(`insert into user_blocks(blocker_id,blocked_id) values ('${viewer}','${author}')`);
      await check(viewer,false,0);
      await db.exec('set local role anon');
      await expect(db.query('select * from public.follows')).rejects.toMatchObject({code:'42501'});
    } finally {
      await db.exec('rollback');
    }
  });
  it('permite vincular mídia própria apenas ao servidor', async () => {
    const path = author+'/'+viewer+'.webp';
    await expect(db.transaction(async tx=>{
      await tx.exec(`set local role authenticated; set local request.jwt.claims='{"sub":"${author}"}';`);
      await tx.query('update profiles set avatar_path=$1 where id=$2',[path,author]);
    })).rejects.toMatchObject({code:'42501'});
    await expect(db.query('update profiles set banner_path=$1 where id=$2',[path,viewer])).rejects.toMatchObject({code:'23514'});
    await db.transaction(async tx=>{
      await tx.exec('set local role service_role');
      const updated = await tx.query('update profiles set avatar_path=$1 where id=$2 returning avatar_path',[path,author]);
      expect(updated.rows).toEqual([{avatar_path:path}]);
    });
  });

  it('as RPCs recusam terceiros e retornam os objetos do titular na exclusão', async () => {
    const {rows:[post]}=await db.query<{id:string}>('select id from posts where not is_hidden_by_moderation');
    const id=post!.id;
    await expect(db.query("select update_owned_look_post($1,$2,'nova','{}')",[viewer,id])).rejects.toMatchObject({code:'42501'});
    await expect(db.query('select delete_owned_look_post($1,$2)',[viewer,id])).rejects.toMatchObject({code:'42501'});
    await db.exec('begin');
    try {
      await db.exec('set local role service_role');
      await db.query("select update_owned_look_post($1,$2,'nova',array['rosa'])",[author,id]);
      expect((await db.query('select caption from posts where id=$1',[id])).rows).toEqual([{caption:'nova'}]);
      expect((await db.query('select delete_owned_look_post($1,$2) as paths',[author,id])).rows).toEqual([{paths:[author+'/'+id+'.webp']}]);
      expect((await db.query('select id from posts where id=$1',[id])).rows).toEqual([]);
    } finally {await db.exec('rollback')}
  });

  async function gallery(setup: string, reader = viewer) {
    return db.transaction(async tx => {
      await tx.exec(setup);
      await tx.exec(`set local role authenticated;
        set local request.jwt.claims = '{"sub":"${reader}","is_anonymous":false}';`);
      return (await tx.query<{caption:string}>(`select caption from public.posts
        where author_id = '${author}' and is_hidden_by_moderation = false order by created_at desc,id desc`)).rows;
    });
  }

  it('o titular vê o próprio look e a galeria exclui conteúdo moderado', async () => {
    expect(await gallery('select 1', author)).toEqual([{caption:'visível'}]);
  });
  it('perfil de menor exige seguimento aceito e bloqueios prevalecem nos dois sentidos', async () => {
    expect(await gallery('select 1')).toEqual([]);
    expect(await gallery(`insert into follows(follower_id,following_id) values ('${viewer}','${author}')`)).toEqual([]);
    expect(await gallery(`update follows set status='accepted'`)).toEqual([{caption:'visível'}]);
    expect(await gallery(`insert into user_blocks values ('${viewer}','${author}',now())`)).toEqual([]);
    expect(await gallery(`delete from user_blocks; insert into user_blocks values ('${author}','${viewer}',now())`)).toEqual([]);
    expect(await gallery(`delete from user_blocks; update profiles set is_suspended=true where id='${author}'`)).toEqual([]);
  });
});
