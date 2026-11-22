import Link from 'next/link';
import { Settings } from 'lucide-react';
import { readLooks, readProfile, readFollowState, socialViewer, type SocialQuery } from '@/modules/social/server/social-reader';
import { FollowControls } from '@/modules/social/ui/interactions';
import { SocialLooks, Monogram } from '@/modules/social/ui/social-looks';
import { ProfileEditor } from '@/modules/profiles/ui/profile-editor';
import { profileMediaUrl } from '@/modules/profiles/domain/media-url';
import Image from 'next/image';
export const metadata = {title: 'Perfil social · LookRoom'};

export default async function Profile({params, searchParams}: {params: Promise<{username: string}>; searchParams: Promise<SocialQuery>}) {
  const {username}=await params;
  const relationship=await readFollowState(username);
  const path = '/perfil/' + encodeURIComponent(username);
  const counts = relationship && <div className="pd-social-counts">
    <Link href={path+'/seguidores'}><b>{relationship.followers}</b> seguidores</Link>
    <Link href={path+'/seguindo'}><b>{relationship.following}</b> seguindo</Link>
  </div>;
  if(relationship && !relationship.visible) return <section className="pd-profile-page"><header className="pd-card pd-profile">
    <div className="pd-cover"/><Monogram name={relationship.display_name}/><h1>{relationship.display_name}</h1><small>@{relationship.username}</small>
    {counts}<p>Perfil privado. Os looks são visíveis para seguidores aprovados.</p>
    <FollowControls handle={relationship.username} status={relationship.status}/>
  </header></section>;
  const profile = await readProfile(username);
  const page = await readLooks(await searchParams, profile.id);
  const {session} = await socialViewer();
  const avatar=profileMediaUrl(profile.id,'avatar',profile.avatar_path);
  const banner=profileMediaUrl(profile.id,'banner',profile.banner_path);
  return <section className="pd-profile-page"><header className="pd-card pd-profile"><div className="pd-cover">{banner && <Image unoptimized src={banner} width={1000} height={220} alt="Banner do perfil"/>}</div>
    <Monogram name={profile.display_name} src={avatar}/><h1>{profile.display_name}</h1><small>@{profile.username}</small>
    {profile.bio && <p>{profile.bio}</p>}
    {relationship ? <>
      {counts}
      {profile.id!==session.userId && <FollowControls handle={username} status={relationship.status}/>}
    </> : <small>Seguidores aguardam atualização do banco.</small>}
    {session.userId === profile.id && <div className="pd-owner-actions"><ProfileEditor owner={profile.id} name={profile.display_name} bio={profile.bio??""} revision={profile.updated_at} avatar={avatar} banner={banner} mediaReady={Object.hasOwn(profile,"avatar_path") && Object.hasOwn(profile,"banner_path")}/>
      <Link className="pd-settings" href="/conta" aria-label="Configurações" title="Configurações"><Settings size={18} aria-hidden="true"/></Link>
    </div>}
    </header>
    {profile.id===session.userId && relationship && relationship.requests.length>0 && <section className="pd-card pd-requests">
      <h2>Solicitações recebidas</h2>
      {relationship.requests.map(handle=><FollowControls key={handle} handle={handle} status="pending" request/>)}
    </section>}
    <div className="pd-heading"><h2>Galeria de looks</h2><span>{profile.count} {profile.count === 1 ? 'publicação' : 'publicações'}</span></div>
    <SocialLooks page={page} viewerId={session.userId} path={'/perfil/' + profile.username} gallery/></section>;
}
