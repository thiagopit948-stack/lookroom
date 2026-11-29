import { redirect } from 'next/navigation';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { sanitizeInternalRedirectPath } from '@/lib/security/redirect';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { SignInForm } from '@/modules/auth/ui/sign-in-form';

export interface SignInPageProps {
  readonly searchParams: Promise<{
    readonly next?: string;
    readonly erro?: string;
    readonly conta_excluida?: string;
  }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const session = await getAuthenticatedSessionContext();
  if (session.status === 'active') redirect('/feed');
  if (session.status === 'needs_onboarding') redirect('/onboarding');
  if (session.status === 'suspended') redirect('/conta');

  const [dict, params] = await Promise.all([getDictionary(DEFAULT_LOCALE), searchParams]);
  const safeNext = params.next ? sanitizeInternalRedirectPath(params.next, '/conta') : undefined;

  return (
    <section aria-labelledby="signin-heading" className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 id="signin-heading" className="text-2xl font-bold tracking-tight text-foreground">
          {dict.auth.signIn.title}
        </h1>
      </div>

      <SignInForm
        copy={dict.auth}
        nextPath={safeNext}
        hasCallbackError={params.erro === 'confirmacao'}
        hasAccountDeletedNotice={params.conta_excluida === '1'}
      />
    </section>
  );
}
