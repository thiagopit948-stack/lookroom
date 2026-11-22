import Image from 'next/image';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { Suspense } from 'react';
import { Clock3, Compass, Crown, Flame, Plus, Sparkles, Users } from 'lucide-react';
import { profileMediaUrl } from '@/modules/profiles/domain/media-url';
import { readFollowState, readLooks, readProfile, socialViewer, type SocialQuery } from '@/modules/social/server/social-reader';
import { DiscoveryPanels, PopularLooks } from '@/modules/social/ui/discovery-panels';
import { Monogram, SocialLooks } from '@/modules/social/ui/social-looks';

export const metadata = { title: 'Feed · LookRoom' };

const tabs = [
  { key: 'para-voce', label: 'Para você', icon: Crown, href: '/feed' },
  { key: 'seguindo', label: 'Seguindo', icon: Users, href: '/feed?tab=seguindo' },
  { key: 'tendencias', label: 'Tendências', icon: Flame, href: '/feed?tab=tendencias' },
  { key: 'recentes', label: 'Mais recentes', icon: Clock3, href: '/feed?tab=recentes' },
] as const;

function unavailable(error: unknown) {
  unstable_rethrow(error);
  return null;
}

async function ProfileCard() {
  const { session } = await socialViewer();
  const handle = session.profile.username;
  const [me, relations] = await Promise.all([
    readProfile(handle).catch(unavailable),
    readFollowState(handle).catch(unavailable),
  ]);
  const displayName = me?.display_name ?? session.profile.display_name;
  const banner = profileMediaUrl(session.userId, 'banner', me?.banner_path);
  const profilePath = '/perfil/' + encodeURIComponent(handle);
  const metrics = [
    { label: 'Looks', value: me?.count },
    { label: 'Seguidores', value: relations?.followers },
    { label: 'Seguindo', value: relations?.following },
  ];
  return <section className="pd-card pd-profile-summary" aria-labelledby="feed-profile-name">
    <div className="pd-summary-cover">{banner && <Image unoptimized src={banner} alt="" width={540} height={180}/>}</div>
    <div className="pd-summary-identity">
      <Monogram name={displayName} src={profileMediaUrl(session.userId, 'avatar', me?.avatar_path)}/>
      <div><h2 id="feed-profile-name">{displayName}</h2><small>@{handle}</small></div>
    </div>
    <dl className="pd-metrics">{metrics.map(({ label, value }) => <div key={label}>
      <dt>{label}</dt><dd>{value ?? <><span aria-hidden="true">—</span><span className="sr-only">Indisponível</span></>}</dd>
    </div>)}</dl>
    <Link className="pd-more" href={profilePath}>Ver meu perfil</Link>
  </section>;
}

async function Timeline({ query, tab }: { query: SocialQuery; tab: typeof tabs[number]['key'] }) {
  if (tab === 'tendencias') return <PopularLooks path="/feed" query={query}/>;
  const { session } = await socialViewer();
  const page = await readLooks(query, undefined, tab === 'seguindo');
  return <SocialLooks page={page} viewerId={session.userId} path="/feed"
    {...(tab === 'seguindo' || tab === 'recentes' ? { tab } : {})}/>;
}

export default async function Feed({ searchParams }: { searchParams: Promise<SocialQuery> }) {
  const query = await searchParams;
  const active = tabs.find(tab => tab.key === query.tab)?.key ?? 'para-voce';
  return <div className="pd-columns pd-feed">
    <h1 className="sr-only">Feed de looks</h1>
    <nav aria-label="Seleção do feed" className="pd-feed-tabs">{tabs.map(({ key, label, href, icon: Icon }) =>
      <Link key={key} href={href} aria-current={active === key ? 'page' : undefined}><Icon aria-hidden="true"/>{label}</Link>
    )}</nav>
    <Link className="pd-create pd-feed-create" href="/looks/novo"><Plus aria-hidden="true"/>Criar novo look<Sparkles aria-hidden="true"/></Link>
    <a className="pd-mobile-discovery" href="#feed-discovery" aria-label="Descobrir hashtags em alta e quem seguir"><Compass size={17} aria-hidden="true"/>Descobrir</a>
    <section aria-label="Publicações" className="pd-timeline">
      <Suspense key={JSON.stringify([active, query.data, query.id, query.ranking])}
        fallback={<p className="pd-card pd-empty" role="status">Carregando looks…</p>}>
        <Timeline query={query} tab={active}/>
      </Suspense>
    </section>
    <aside id="feed-discovery" className="pd-side" aria-label="Perfil e descoberta">
      <Suspense fallback={<p className="pd-card pd-empty" role="status">Carregando perfil…</p>}><ProfileCard/></Suspense>
      <DiscoveryPanels path="/feed" query={query}/>
    </aside>
  </div>;
}
