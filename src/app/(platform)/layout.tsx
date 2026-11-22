import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/layout/site-header';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { SocialShell } from '@/modules/social/ui/social-shell';
import { signOutAction } from '@/modules/auth/actions/auth-actions';
import { profileMediaUrl } from '@/modules/profiles/domain/media-url';
import '../(social)/pink-dream.css';

export default async function PlatformLayout({ children }: { readonly children: ReactNode }) {
  const [dict, session] = await Promise.all([
    getDictionary(DEFAULT_LOCALE),
    getAuthenticatedSessionContext(),
  ]);

  if (session.status === 'active' || session.status === 'suspended') {
    const {profile} = session;
    const path = 'avatar_path' in profile && typeof profile.avatar_path === 'string' ? profile.avatar_path : null;
    return <SocialShell username={profile.username} displayName={profile.display_name}
      avatar={profileMediaUrl(profile.id,'avatar',path)}>
      <div className="pd-workspace">{children}
        <form action={signOutAction} className="pd-session-exit"><button>{dict.nav.signOut}</button></form>
      </div>
    </SocialShell>;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader dict={dict} />
      <main
        id="main-content"
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8"
      >
        {children}
      </main>
    </div>
  );
}
