'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import type { AppDictionary } from '@/i18n';
import { updatePasswordAction } from '@/modules/auth/actions/auth-actions';
import { passwordUpdateSchema } from '@/modules/auth/domain/schemas';

export interface UpdatePasswordFormProps {
  readonly copy: AppDictionary['auth']['updatePassword'];
}

export function UpdatePasswordForm({ copy }: UpdatePasswordFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirmPassword?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);

    const parsed = passwordUpdateSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const nextErrors: { password?: string; confirmPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'password' && !nextErrors.password) nextErrors.password = issue.message;
        if (field === 'confirmPassword' && !nextErrors.confirmPassword)
          nextErrors.confirmPassword = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    startTransition(async () => {
      const result = await updatePasswordAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors) {
          setErrors(result.fieldErrors);
        }
        if (result.message) {
          setServerError(result.message);
        }
        if (result.redirectTo) {
          router.push(result.redirectTo);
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
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormField
        id="update-password"
        label={copy.passwordLabel}
        hint={copy.passwordHint}
        error={errors.password}
      >
        <Input
          id="update-password"
          name="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hasError={Boolean(errors.password)}
          aria-describedby={
            errors.password ? 'update-password-hint update-password-error' : 'update-password-hint'
          }
        />
      </FormField>

      <FormField
        id="update-confirm-password"
        label={copy.confirmPasswordLabel}
        error={errors.confirmPassword}
      >
        <Input
          id="update-confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          hasError={Boolean(errors.confirmPassword)}
          aria-describedby={errors.confirmPassword ? 'update-confirm-password-error' : undefined}
        />
      </FormField>

      {serverError ? <Alert variant="error">{serverError}</Alert> : null}

      <Button type="submit" variant="primary" size="lg" isLoading={isPending} className="w-full">
        {copy.submitButton}
      </Button>
    </form>
  );
}
