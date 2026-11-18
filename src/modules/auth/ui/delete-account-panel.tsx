'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import type { AppDictionary } from '@/i18n';
import { deleteOwnAccountAction } from '@/modules/auth/actions/auth-actions';
import {
  ACCOUNT_DELETION_CONFIRMATION_PHRASE,
  deleteAccountInputSchema,
} from '@/modules/auth/domain/schemas';

export interface DeleteAccountPanelProps {
  readonly copy: AppDictionary['auth']['account'];
}

export function DeleteAccountPanel({ copy }: DeleteAccountPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isExpanded, setIsExpanded] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [errors, setErrors] = useState<{
    currentPassword?: string;
    confirmationPhrase?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);

    const parsed = deleteAccountInputSchema.safeParse({
      currentPassword,
      confirmationPhrase,
    });

    if (!parsed.success) {
      const nextErrors: { currentPassword?: string; confirmationPhrase?: string } = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'currentPassword' && !nextErrors.currentPassword)
          nextErrors.currentPassword = issue.message;
        if (field === 'confirmationPhrase' && !nextErrors.confirmationPhrase)
          nextErrors.confirmationPhrase = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    startTransition(async () => {
      const result = await deleteOwnAccountAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors) {
          setErrors(result.fieldErrors);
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
    <div className="space-y-4 rounded-2xl border border-red-500/35 bg-red-500/5 p-6">
      <div className="space-y-1.5">
        <h2 className="text-base font-bold text-foreground">{copy.dangerZoneTitle}</h2>
        <p className="text-xs leading-relaxed text-muted">{copy.dangerZoneDescription}</p>
      </div>

      {!isExpanded ? (
        <Button
          type="button"
          variant="danger"
          size="md"
          onClick={() => setIsExpanded(true)}
          data-testid="open-delete-account"
        >
          {copy.openDeleteButton}
        </Button>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4 pt-2">
          <FormField
            id="delete-current-password"
            label={copy.currentPasswordLabel}
            error={errors.currentPassword}
          >
            <Input
              id="delete-current-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              hasError={Boolean(errors.currentPassword)}
            />
          </FormField>

          <FormField
            id="delete-confirmation-phrase"
            label={copy.confirmationPhraseLabel}
            error={errors.confirmationPhrase}
          >
            <Input
              id="delete-confirmation-phrase"
              name="confirmationPhrase"
              type="text"
              placeholder={copy.confirmationPhrasePlaceholder}
              value={confirmationPhrase}
              onChange={(e) => setConfirmationPhrase(e.target.value)}
              hasError={Boolean(errors.confirmationPhrase)}
            />
          </FormField>

          {serverError ? <Alert variant="error">{serverError}</Alert> : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="danger"
              size="md"
              isLoading={isPending}
              disabled={confirmationPhrase !== ACCOUNT_DELETION_CONFIRMATION_PHRASE}
            >
              {copy.confirmDeleteSubmit}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isPending}
              onClick={() => {
                setIsExpanded(false);
                setCurrentPassword('');
                setConfirmationPhrase('');
                setErrors({});
                setServerError(null);
              }}
            >
              {copy.cancelDeleteButton}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
