import Link from 'next/link';
import {notFound} from 'next/navigation';
import {category, discoveryHref, searchTerm} from '@/modules/social/domain/discovery';
import {DirectoryResults,LookGrid} from '@/modules/social/ui/discovery-results';
import type {SocialQuery} from '@/modules/social/server/social-reader';

const labels={todos:'Todos',looks:'Looks',pessoas:'Pessoas',hashtags:'Hashtags'};
export default async function Search({searchParams}:{searchParams:Promise<SocialQuery>}) {
  const query=await searchParams;
  const parsed=searchTerm.safeParse(query.q ?? '');
  const selected=category.safeParse(query.categoria ?? 'todos');
  const after=query.apos;
  if(!selected.success || (after!==undefined && typeof after!=='string')) notFound();
  if(!parsed.success) return <p role="alert">Use até 80 caracteres de texto na busca.</p>;
  const q=parsed.data, active=selected.data;
  if(!q || q==='@' || q==='#') return <section className="pd-discovery"><h1>Busca</h1><p>Digite um nome, uma hashtag ou parte da legenda na busca acima.</p></section>;
  return <section className="pd-discovery"><h1>Resultados para “{q}”</h1>
    <nav className="pd-feed-tabs" aria-label="Categorias da busca">{category.options.map(key=><Link key={key}
      href={discoveryHref('/busca',{q,categoria:key})} aria-current={active===key?'page':undefined}>{labels[key]}</Link>)}</nav>
    {(active==='todos' || active==='looks') && <section><h2>Looks</h2>
      <LookGrid path="/busca" query={query} params={{q,categoria:'looks'}} term={q}/></section>}
    {(['pessoas','hashtags'] as const).filter(key=>active==='todos'||active===key).map(kind=><section className="pd-card" key={kind}>
      <h2>{labels[kind]}</h2><DirectoryResults kind={kind} term={q} after={after ?? ''}/></section>)}
  </section>;
}
