import Link from 'next/link';
import { Crown, Heart, Search } from 'lucide-react';
import { Monogram } from './social-looks';
import { SocialNavigation } from './social-navigation';

export function SocialShell({ children, username, displayName, avatar }: {
  children: React.ReactNode; username: string; displayName: string; avatar?: string | undefined;
}) {
  const profile = '/perfil/' + encodeURIComponent(username);
  return <div className="pd-shell">
    <aside className="pd-rail">
      <Link href="/feed" className="pd-logo" aria-label="LookRoom"><Crown aria-hidden="true"/>
        LookRoom<Heart aria-hidden="true"/></Link>
      <SocialNavigation profile={profile}/>
      <div aria-hidden="true" className="pd-signature"><span>Pink Dream <Heart size={13}/></span></div>
      <div aria-hidden="true" className="pd-ribbon"/>
    </aside>
    <div className="pd-stage"><header className="pd-bar">
      <form className="pd-search" action="/busca" role="search">
        <button aria-label="Pesquisar"><Search size={18} aria-hidden="true"/></button>
        <input type="search" name="q" aria-label="Buscar looks, pessoas e hashtags" maxLength={80} placeholder="Buscar looks, pessoas e hashtags"/>
      </form>
      <Link href={profile} aria-label={'Perfil de @' + username}><Monogram name={displayName} src={avatar}/><span>@{username}</span></Link>
    </header><main id="main-content">{children}</main></div>
  </div>;
}
