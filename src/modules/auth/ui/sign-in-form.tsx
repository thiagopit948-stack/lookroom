'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import type { AppDictionary } from '@/i18n';
import { signInAction } from '@/modules/auth/actions/auth-actions';
import { signInInputSchema } from '@/modules/auth/domain/schemas';
import { PreparedOAuthSlots } from './oauth-slots';

export interface SignInFormProps {
  readonly copy: AppDictionary['auth'];
  readonly nextPath?: string | undefined;
  readonly hasCallbackError?: boolean;
  readonly hasAccountDeletedNotice?: boolean;
}

export function SignInForm({
  copy,
  nextPath,
  hasCallbackError = false,
  hasAccountDeletedNotice = false,
}: SignInFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);

    const payload = {
      email,
      password,
      ...(nextPath ? { nextPath } : {}),
    };

    const parsed = signInInputSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (field === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    startTransition(async () => {
      const result = await signInAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors) {
          setErrors({
            ...(result.fieldErrors.email ? { email: result.fieldErrors.email } : {}),
            ...(result.fieldErrors.password ? { password: result.fieldErrors.password } : {}),
          });
        }
        if (result.message) {
          setServerError(result.message);
        }
        return;
      }

      if (result.redirectTo) {
        router.push(result.redirectTo);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      {hasAccountDeletedNotice ? (
        <Alert variant="success">{copy.accountDeletedNotice}</Alert>
      ) : null}

      {hasCallbackError ? (
        <Alert variant="error">{copy.callbackErrorNotice}</Alert>
      ) : null}



      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField id="signin-email" label={copy.signIn.emailLabel} error={errors.email}>
          <Input
            id="signin-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={copy.signIn.emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            hasError={Boolean(errors.email)}
            aria-describedby={errors.email ? 'signin-email-error' : undefined}
          />
        </FormField>

        <FormField id="signin-password" label={copy.signIn.passwordLabel} error={errors.password}>
          <Input
            id="signin-password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder={copy.signIn.passwordPlaceholder}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hasError={Boolean(errors.password)}
            aria-describedby={errors.password ? 'signin-password-error' : undefined}
          />
        </FormField>

        <div className="flex justify-end">
          <Link
            href="/recuperar-senha"
            className="text-xs font-semibold text-brand-secondary hover:underline"
          >
            {copy.signIn.forgotPasswordLink}
          </Link>
        </div>

        {serverError ? <Alert variant="error">{serverError}</Alert> : null}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          isLoading={isPending}
          className="w-full"
        >
          {copy.signIn.submitButton}
        </Button>
      </form>

      <PreparedOAuthSlots
        sectionLabel={copy.oauthSectionLabel}
        googleLabel={copy.googleComingSoon}
        discordLabel={copy.discordComingSoon}
        dividerLabel={copy.emailDivider}
        availabilityLabel={copy.oauthAvailability}
      />

      <p className="text-center text-xs text-muted">
        {copy.signIn.noAccountPrompt}{' '}
        <Link href="/criar-conta" className="font-semibold text-brand-primary hover:underline">
          {copy.signIn.createAccountLink}
        </Link>
      </p>
    </div>
  );
}
