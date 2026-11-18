'use client';

import Link from 'next/link';
import { useState, useTransition, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import type { AppDictionary } from '@/i18n';
import { requestPasswordResetAction } from '@/modules/auth/actions/auth-actions';
import { passwordResetRequestSchema } from '@/modules/auth/domain/schemas';

export interface RecoverPasswordFormProps {
  readonly copy: AppDictionary['auth'];
}

export function RecoverPasswordForm({ copy }: RecoverPasswordFormProps) {
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    setSuccessMessage(null);

    const parsed = passwordResetRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }

    setError(undefined);
    startTransition(async () => {
      const result = await requestPasswordResetAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors?.email) {
          setError(result.fieldErrors.email);
        } else if (result.message) {
          setServerError(result.message);
        }
        return;
      }

      setSuccessMessage(result.message ?? null);
    });
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField id="recover-email" label={copy.recoverPassword.emailLabel} error={error}>
          <Input
            id="recover-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={copy.recoverPassword.emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            hasError={Boolean(error)}
            aria-describedby={error ? 'recover-email-error' : undefined}
          />
        </FormField>

        {serverError ? <Alert variant="error">{serverError}</Alert> : null}
        {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          isLoading={isPending}
          className="w-full"
        >
          {copy.recoverPassword.submitButton}
        </Button>
      </form>

      <p className="text-center text-xs text-muted">
        <Link href="/entrar" className="font-semibold text-brand-secondary hover:underline">
          {copy.recoverPassword.backToSignIn}
        </Link>
      </p>
    </div>
  );
}
