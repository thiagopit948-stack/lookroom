import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowUpRight, Flame, Hash, Sparkles, TrendingUp } from 'lucide-react';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { readVisibleAvatars, socialViewer, type SocialQuery } from '../server/social-reader';
import { enrichLookRows } from '../server/post-service';
import { SuggestedPeople } from './suggested-people';
import { SocialLooks } from './social-looks';

type PanelProps = {query: SocialQuery; path: string};
const instant = z.iso.datetime({offset:true});
const count = z.number().int().nonnegative();
const lookCursor = z.object({at:instant,score:count,time:instant,id:z.uuid(),version:z.string().regex(/^[a-f0-9]{32}$/)});
const topicCursor = z.object({at:instant,looks:count,authors:count,slug:z.string().max(80),version:z.string().regex(/^[a-f0-9]{32}$/)});

function decode<T>(value: SocialQuery[string], schema: z.ZodType<T>) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.length > 1024) throw new Error('Cursor inválido');
  return schema.parse(JSON.parse(value));
}
function pageLink({query,path}: PanelProps,key:string,value?:string) {
  const params = new URLSearchParams();
  for(const [name,item] of Object.entries(query)) {
    if (name!==key && typeof item==='string') params.set(name,item);
  }
  if(value) params.set(key,value);
  return path + (params.size ? '?'+params : '');
}
function Retry({href,missing=false}:{href:string;missing?:boolean}) {
  return <p className="pd-panel-state" role="status">{missing?'Disponível após a atualização do banco.':'Não foi possível carregar esta lista.'}{' '}
    <a className="pd-more" href={href}>Tentar novamente</a></p>;
}
async function attempt<T>(load:()=>Promise<T>) {
  try {return {ok:true as const,value:await load()};}
  catch(error) {return {ok:false as const,missing:typeof error==='object' && error!==null && 'code' in error && error.code==='PGRST202'};}
}
export async function PopularLooks(props:PanelProps) {
  const {db,session}=await socialViewer();
  const restart=pageLink(props,'ranking');
  const loaded=await attempt(async()=>{
    const cursor=decode(props.query.ranking,lookCursor);
    const at=cursor?.at ?? new Date().toISOString();
    const result=await db.rpc('trending_looks',{as_of:at,before_score:cursor?.score??null,before_time:cursor?.time??null,
      before_id:cursor?.id??null,version:cursor?.version??null,page_size:13});
    if(result.error) throw result.error;
    const rows=result.data.slice(0,12);
    const scores=new Map(rows.map(row=>[row.id,row]));
    const items=(await enrichLookRows(db,rows)).map(post=>{
      const row=scores.get(post.id)!;
      return {...post,reaction:{post_id:post.id,total:row.score,liked:row.liked}};
    });
    return {items,rows,at,cursor,hasMore:result.data.length>12};
  });
  if(!loaded.ok) return <Retry href={restart} missing={loaded.missing}/>;
  const {items,rows,at,cursor,hasMore}=loaded.value;
  if(!rows.length) return <p className="pd-card pd-empty">{cursor?'A classificação mudou ou terminou.':'Nenhum look disponível nos últimos sete dias.'}
      {cursor && <Link href={restart}>Ver classificação atual</Link>}</p>;
    const last=rows[rows.length-1]!;
    return <><SocialLooks path="/feed" viewerId={session.userId} ranked page={{items,nextCursor:null}}/>
      {hasMore && <Link className="pd-more" href={pageLink(props,'ranking',JSON.stringify({
        at,score:last.score,time:last.created_at,id:last.id,version:last.revision}))}>Mais looks em tendência</Link>}</>;

}
async function Topics(props:PanelProps) {
  const {db}=await socialViewer();
  const restart=pageLink(props,'topics');
  const loaded=await attempt(async()=>{
    const cursor=decode(props.query.topics,topicCursor);
    const at=cursor?.at??new Date().toISOString();
    const limit=props.path==='/explorar'?12:4;
    const result=await db.rpc('trending_topics',{as_of:at,period_days:1,before_looks:cursor?.looks??null,
      before_authors:cursor?.authors??null,after_slug:cursor?.slug??null,version:cursor?.version??null,page_size:limit+1});
    if(result.error) throw result.error;
    return {rows:result.data.slice(0,limit),hasMore:result.data.length>limit,cursor,at};
  });
  if(!loaded.ok) return <Retry href={restart} missing={loaded.missing}/>;
  const {rows,hasMore,cursor,at}=loaded.value;
  const last=rows.at(-1);
  return <>{rows.length ? <ol className="pd-topics">{rows.map(row => <li key={row.slug}>
      <Link href={'/hashtags/' + encodeURIComponent(row.slug)}>
        <span className="pd-topic-icon" aria-hidden="true"><Hash size={18}/></span>
        <span><strong>#{row.slug}</strong><small>{row.looks} {row.looks === 1 ? 'look' : 'looks'}</small></span>
        <TrendingUp size={16} aria-hidden="true"/>
      </Link></li>)}</ol> :
      <p className="pd-panel-state"><Hash size={20} aria-hidden="true"/>
        {cursor ? 'Você chegou ao fim desta lista.' : 'Ainda não há hashtags em alta nas últimas 24 horas.'}</p>}
      {props.path === '/feed' && <Link className="pd-panel-link" href="/explorar">Ver no Explorar <ArrowUpRight size={15} aria-hidden="true"/></Link>}
      {cursor && <Link className="pd-panel-link" href={restart}>Início da lista</Link>}
      {last && hasMore && <Link className="pd-panel-link" href={pageLink(props,'topics',JSON.stringify({at,looks:last.looks,authors:last.authors,slug:last.slug,version:last.revision}))}>Mais hashtags</Link>}</>;
}

async function People(props: PanelProps) {
  const { db } = await socialViewer();
  const after = props.query.people;
  const restart = pageLink(props, 'people');
  if (after !== undefined && (typeof after !== 'string' || after.length > 24)) return <Retry href={restart}/>;
  const loaded = await attempt(async () => {
    const result = await db.rpc('suggested_profiles', { after_handle: after ?? '', page_size: 5 });
    if (result.error) throw result.error;
    return result.data;
  });
  if (!loaded.ok) return <Retry href={restart} missing={loaded.missing}/>;
  const rows = loaded.value.slice(0, 4);
  const avatars = rows.length ? await readVisibleAvatars(rows.map(row => row.username)).catch(error => {
    unstable_rethrow(error);
    return new Map<string, string>();
  }) : new Map<string, string>();
  return <><SuggestedPeople rows={rows.map(person => ({ ...person, avatar: avatars.get(person.username) }))}/>
    {after && <Link className="pd-panel-link" href={restart}>Início da lista</Link>}
    {loaded.value.length > 4 && <Link className="pd-panel-link" href={pageLink(props, 'people', rows[3]!.username)}>Mais perfis</Link>}</>;
}

export function DiscoveryPanels(props: PanelProps) {
  return <div className="pd-rankings">
    <section className="pd-card"><h2><Flame aria-hidden="true"/>Hashtags em alta</h2><small>Últimas 24 horas</small>
      <Suspense key={String(props.query.topics)} fallback={<p className="pd-panel-state" role="status">Carregando hashtags…</p>}><Topics {...props}/></Suspense></section>
    {props.path === '/feed' && <section className="pd-card"><h2><Sparkles aria-hidden="true"/>Quem seguir</h2>
      <Suspense key={String(props.query.people)} fallback={<p className="pd-panel-state" role="status">Buscando perfis…</p>}><People {...props}/></Suspense></section>}
  </div>;
}
