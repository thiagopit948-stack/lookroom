import { redirect } from 'next/navigation';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { UpdatePasswordForm } from '@/modules/auth/ui/update-password-form';

export default async function UpdatePasswordPage() {
  const [dict, session] = await Promise.all([
    getDictionary(DEFAULT_LOCALE),
    getAuthenticatedSessionContext(),
  ]);

  if (session.status === 'unauthenticated') {
    redirect('/entrar?next=/atualizar-senha');
  }

  return (
    <section aria-labelledby="update-pwd-heading" className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 id="update-pwd-heading" className="text-2xl font-bold tracking-tight text-foreground">
          {dict.auth.updatePassword.title}
        </h1>
        <p className="text-sm text-muted">{dict.auth.updatePassword.subtitle}</p>
      </div>

      <UpdatePasswordForm copy={dict.auth.updatePassword} />
    </section>
  );
}
