import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { RecoverPasswordForm } from '@/modules/auth/ui/recover-password-form';

export default async function RecoverPasswordPage() {
  const dict = await getDictionary(DEFAULT_LOCALE);

  return (
    <section aria-labelledby="recover-heading" className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 id="recover-heading" className="text-2xl font-bold tracking-tight text-foreground">
          {dict.auth.recoverPassword.title}
        </h1>
        <p className="text-sm text-muted">{dict.auth.recoverPassword.subtitle}</p>
      </div>

      <RecoverPasswordForm copy={dict.auth} />
    </section>
  );
}
