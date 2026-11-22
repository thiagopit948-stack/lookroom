import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Palette, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { SiteHeader } from '@/components/layout/site-header';
import { Badge } from '@/components/ui/badge';
import { SurfaceCard } from '@/components/ui/surface-card';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';

export default async function HomePage() {
  const [dict, session] = await Promise.all([
    getDictionary(DEFAULT_LOCALE),
    getAuthenticatedSessionContext(),
  ]);
  if (session.status === 'active') redirect('/feed');
  if (session.status === 'needs_onboarding') redirect('/onboarding');
  if (session.status === 'suspended') redirect('/conta');
  const activeUsername = null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader dict={dict} authenticatedUsername={activeUsername} />

      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <section className="mx-auto max-w-3xl text-center">
          <Badge variant="brand">{dict.hero.eyebrow}</Badge>
          <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-foreground sm:text-5xl">
            {dict.hero.headline}
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted sm:text-lg">
            {dict.hero.subheadline}
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/criar-conta"
              className="inline-flex items-center justify-center rounded-xl bg-brand-primary px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-primary-hover"
            >
              {dict.hero.primaryAction}
            </Link>
            <a
              href="#pillars"
              className="inline-flex items-center justify-center rounded-xl border border-subtle bg-surface px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-elevated"
            >
              {dict.hero.secondaryAction}
            </a>
          </div>
        </section>

        <section id="pillars" aria-labelledby="pillars-heading" className="mt-16">
          <h2 id="pillars-heading" className="text-xl font-bold tracking-tight text-foreground">
            {dict.pillars.sectionTitle}
          </h2>

          <div className="mt-6 grid gap-6 md:grid-cols-3">
            <SurfaceCard>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary/15 text-brand-primary">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-bold text-foreground">
                {dict.pillars.social.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {dict.pillars.social.description}
              </p>
            </SurfaceCard>

            <SurfaceCard>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-secondary/15 text-brand-secondary">
                <Palette className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-bold text-foreground">
                {dict.pillars.customization.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {dict.pillars.customization.description}
              </p>
            </SurfaceCard>

            <SurfaceCard>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-coin/15 text-accent-coin">
                <Trophy className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-bold text-foreground">
                {dict.pillars.progression.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {dict.pillars.progression.description}
              </p>
            </SurfaceCard>
          </div>
        </section>

        <section id="trust" aria-labelledby="trust-heading" className="mt-12">
          <SurfaceCard className="bg-elevated/50">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-brand-secondary" aria-hidden="true" />
              <h2 id="trust-heading" className="text-base font-bold text-foreground">
                {dict.trust.sectionTitle}
              </h2>
            </div>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              {dict.trust.items.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-primary"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </SurfaceCard>
        </section>
      </main>

      <footer className="border-t border-subtle bg-surface py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-xs text-muted sm:flex-row sm:px-6 lg:px-8">
          <p>{dict.footer.copyright}</p>
          <Badge variant="neutral">{dict.footer.environmentNotice}</Badge>
        </div>
      </footer>
    </div>
  );
}
