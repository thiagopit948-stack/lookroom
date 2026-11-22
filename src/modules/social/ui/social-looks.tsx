import { Monogram } from './monogram';
import { LookManagement } from './look-management';
import { DeletionNotice } from './deletion-notice';
import Link from 'next/link';
import { Camera } from 'lucide-react';
import type { CursorPaginatedResult } from '../domain/types';
import type { EnrichedLookPost } from '../server/post-service';
import { LookPhotos } from './look-photos';
import { GalleryTile } from './gallery-tile';
import { LikeButton } from './interactions';

export { Monogram } from './monogram';

export function SocialLooks({ page, path, viewerId, gallery = false, ranked = false, tab }: {
  page: CursorPaginatedResult<EnrichedLookPost>; path: string; viewerId?:string; gallery?: boolean; ranked?:boolean; tab?: "recentes" | "seguindo";
}) {
  const cursor = page.nextCursor;
  return <>
    <DeletionNotice/>
    {!page.items.length && <section className="pd-card pd-empty"><Camera aria-hidden="true" />
      <h2>{gallery ? 'Nenhum look visível nesta página' : tab === 'seguindo' ? 'Nenhum look das contas que você segue' : 'Nenhum look por aqui ainda'}</h2>
      {!gallery && tab !== "seguindo" && <Link href="/looks/novo">Criar um look</Link>}
    </section>}
    <div className={gallery ? 'pd-gallery' : 'pd-stream'}>{page.items.map(post => {
      const article = <article key={post.id} className="pd-card pd-post">
        <header><Link className="pd-author" href={`/perfil/${encodeURIComponent(post.authorUsername)}`}>
          <Monogram name={post.authorDisplayName} src={post.avatarUrl} /><span><strong>{post.authorDisplayName}</strong>
          <span className="pd-byline-meta"><small>@{post.authorUsername}</small><span aria-hidden="true">·</span>
          <time dateTime={post.createdAt}>{new Intl.DateTimeFormat('pt-BR', {dateStyle:'short', timeStyle:'short', timeZone:'America/Sao_Paulo'}).format(new Date(post.createdAt))}</time></span></span></Link>
          {viewerId && viewerId===post.authorId && <LookManagement id={post.id} caption={post.caption} tags={post.tags}/>}
        </header>
        <LookPhotos urls={post.imageUrls} descriptions={post.imageDescriptions} sizes={post.imageSizes} author={post.authorDisplayName} />
        <div className="pd-copy">
        {post.caption && <p>{post.caption}</p>}
        {post.tags.length > 0 && <ul aria-label="Hashtags" className="pd-tags">{post.tags.map(tag => <li key={tag}><Link href={'/hashtags/'+encodeURIComponent(tag)}>#{tag}</Link></li>)}</ul>}
        </div>
        {post.reaction ? <LikeButton ranked={ranked} key={post.id+':'+post.reaction.liked+':'+post.reaction.total} post={post.id} initial={post.reaction}/> :
          <small className="pd-reaction-note">Curtidas aguardam atualização do banco.</small>}
      </article>;
      return gallery ? <GalleryTile key={post.id} cover={post.imageUrls[0]}
        alt={post.imageDescriptions[0] || `Look de ${post.authorDisplayName}`}
        label={post.caption.trim().split('\n')[0] || `Look de ${post.authorDisplayName}`}
        count={post.imageUrls.length}>{article}</GalleryTile> : article;
    })}</div>
    {cursor && <Link className="pd-more" href={path + '?' + new URLSearchParams({...tab && {tab}, data: cursor.createdAt, id: cursor.id})}>Looks anteriores →</Link>}
  </>;
}
