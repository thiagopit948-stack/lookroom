import Link from 'next/link';
import { LogOut, UserCheck } from 'lucide-react';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { Button } from '@/components/ui/button';
import type { AppDictionary } from '@/i18n';
import { signOutAction } from '@/modules/auth/actions/auth-actions';

export interface SiteHeaderProps {
  readonly dict: AppDictionary;
  readonly authenticatedUsername?: string | null;
}

export function SiteHeader({ dict, authenticatedUsername = null }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-subtle bg-surface/85 backdrop-blur-md">
      <nav
        aria-label={dict.a11y.mainNavigation}
        className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8"
      >
        <Link href="/" className="rounded-md font-serif text-3xl italic tracking-tight text-foreground">{dict.brand.name}</Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <ThemeToggle
            switchToDarkLabel={dict.theme.switchToDark}
            switchToLightLabel={dict.theme.switchToLight}
            lightShortLabel={dict.theme.lightShort}
            darkShortLabel={dict.theme.darkShort}
          />

          {authenticatedUsername ? (
            <>
              <Link
                href="/conta"
                className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand-primary/40 sm:text-sm"
              >
                <UserCheck className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                <span>@{authenticatedUsername}</span>
              </Link>
              <form action={signOutAction}>
                <Button type="submit" variant="ghost" size="sm" aria-label={dict.nav.signOut}>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">{dict.nav.signOut}</span>
                </Button>
              </form>
            </>
          ) : (
            <>
              <Link
                href="/entrar"
                className="rounded-xl px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-elevated sm:text-sm"
              >
                {dict.nav.signIn}
              </Link>
              <Link
                href="/criar-conta"
                className="rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-primary-hover sm:text-sm"
              >
                {dict.nav.signUp}
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
