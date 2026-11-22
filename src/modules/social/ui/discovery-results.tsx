import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { usernameSchema } from '@/modules/auth/domain/schemas';
import { discoveryHref, DiscoveryUnavailable } from '../domain/discovery';
import { readLooks,socialViewer,type SocialQuery } from '../server/social-reader';
import { tagSlugSchema } from '../domain/schemas';

type Props = {path:string; query:SocialQuery; params:Record<string,string>};
const pending = <p role="status">A descoberta de looks e hashtags aguarda a atualização do banco.</p>;

export async function LookGrid({path,query,params,term='',tag}:Props & {term?:string;tag?:string}) {
  let page;
  try {
    page=await readLooks(query,undefined,false,{term,...(tag ? {tag} : {})});
  } catch (error) {
    if (error instanceof DiscoveryUnavailable) return pending;
    throw error;
  }
  return <>
    {page.items.length===0 && <p>Nenhum look encontrado.</p>}
    <div className="pd-gallery">{page.items.map(post=><article key={post.id}>
      <Link className="pd-tile" href={'/explorar/look/'+post.id}>
        {post.imageUrls[0] && <Image unoptimized width={320} height={400} src={post.imageUrls[0]} alt={post.imageDescriptions[0] || 'Look de '+post.authorDisplayName}/>}
        <span className="pd-tile-label">{post.caption.trim() || 'Abrir look de '+post.authorDisplayName}</span>
      </Link>
      <Link className="pd-author" href={'/perfil/'+encodeURIComponent(post.authorUsername)}>@{post.authorUsername}</Link>
    </article>)}</div>
    {page.nextCursor && <Link className="pd-more" href={discoveryHref(path,{...params,data:page.nextCursor.createdAt,id:page.nextCursor.id})}>Mais looks</Link>}
  </>;
}

export async function DirectoryResults({kind,term,after}: {kind:'pessoas'|'hashtags';term:string;after:string}) {
  const {db}=await socialViewer();
  const limit=12;
  if (after && !(kind==='pessoas'?usernameSchema:tagSlugSchema).safeParse(after).success) notFound();
  const next=(key:string)=>discoveryHref('/busca',{q:term,categoria:kind,apos:key});
  if(kind==='pessoas'){
    const {data,error}=await db.rpc('social_directory',{term:term.replace(/^@/,''),page_size:limit+1,after_handle:after});
    if(error || !data) throw new Error('Falha ao buscar pessoas.');
    return <>{!data.length && <p>Nenhuma pessoa encontrada.</p>}<ul>{data.slice(0,limit).map(person=>
      <li key={person.username}><Link href={'/perfil/'+encodeURIComponent(person.username)}><strong>{person.display_name}</strong> @{person.username}</Link></li>)}</ul>
      {data.length>limit && <Link className="pd-more" href={next(data[limit-1]!.username)}>Mais pessoas</Link>}</>;
  }
  const {data,error}=await db.rpc('discover_tags',{term:term.replace(/^#/,''),after_slug:after,page_size:limit+1});
  if(error?.code==='PGRST202') return pending;
  if(error || !data) throw new Error('Falha ao buscar hashtags.');
  return <>{!data.length && <p>Nenhuma hashtag encontrada.</p>}<ul>{data.slice(0,limit).map(tag=>
    <li key={tag.slug}><Link href={'/hashtags/'+tag.slug}>#{tag.slug}</Link></li>)}</ul>
    {data.length>limit && <Link className="pd-more" href={next(data[limit-1]!.slug)}>Mais hashtags</Link>}</>;
}
