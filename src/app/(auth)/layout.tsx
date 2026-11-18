import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/layout/site-header';
import { SurfaceCard } from '@/components/ui/surface-card';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';

export default async function AuthLayout({ children }: { readonly children: ReactNode }) {
  const dict = await getDictionary(DEFAULT_LOCALE);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader dict={dict} />
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6"
      >
        <SurfaceCard className="p-6 sm:p-8">{children}</SurfaceCard>
      </main>
    </div>
  );
}
