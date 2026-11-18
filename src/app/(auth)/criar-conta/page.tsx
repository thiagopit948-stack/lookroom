import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { SignUpForm } from '@/modules/auth/ui/sign-up-form';

export default async function SignUpPage() {
  const dict = await getDictionary(DEFAULT_LOCALE);

  return (
    <section aria-labelledby="signup-heading" className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 id="signup-heading" className="text-2xl font-bold tracking-tight text-foreground">
          {dict.auth.signUp.title}
        </h1>
        <p className="text-sm text-muted">{dict.auth.signUp.subtitle}</p>
      </div>

      <SignUpForm copy={dict.auth} />
    </section>
  );
}
