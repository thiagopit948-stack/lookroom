import { redirect } from 'next/navigation';
import { SurfaceCard } from '@/components/ui/surface-card';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { OnboardingForm } from '@/modules/auth/ui/onboarding-form';

export default async function OnboardingPage() {
  const [dict, session] = await Promise.all([
    getDictionary(DEFAULT_LOCALE),
    getAuthenticatedSessionContext(),
  ]);

  if (session.status === 'unauthenticated' || session.status === 'unconfirmed_email') {
    redirect('/entrar?next=/onboarding');
  }

  if (session.status === 'active' || session.status === 'suspended') {
    redirect(session.status === 'active' ? '/feed' : '/conta');
  }

  return (
    <div className="mx-auto max-w-md">
      <SurfaceCard className="space-y-6 p-6 sm:p-8">
        <div className="space-y-1.5 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {dict.auth.onboarding.title}
          </h1>
          <p className="text-sm text-muted">{dict.auth.onboarding.subtitle}</p>
        </div>

        <OnboardingForm copy={dict.auth} initialValues={session.pendingMetadata} />
      </SurfaceCard>
    </div>
  );
}
