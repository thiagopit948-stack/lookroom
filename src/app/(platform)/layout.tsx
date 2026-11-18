import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/layout/site-header';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';

export default async function PlatformLayout({ children }: { readonly children: ReactNode }) {
  const [dict, session] = await Promise.all([
    getDictionary(DEFAULT_LOCALE),
    getAuthenticatedSessionContext(),
  ]);

  const activeUsername =
    session.status === 'active' || session.status === 'suspended'
      ? session.profile.username
      : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader dict={dict} authenticatedUsername={activeUsername} />
      <main
        id="main-content"
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8"
      >
        {children}
      </main>
    </div>
  );
}
