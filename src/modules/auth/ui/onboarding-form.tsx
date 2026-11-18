'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import type { AppDictionary } from '@/i18n';
import { completeOnboardingAction } from '@/modules/auth/actions/auth-actions';
import { onboardingInputSchema } from '@/modules/auth/domain/schemas';
import { evaluateAgeEligibility } from '@/modules/auth/domain/types';

export interface OnboardingFormProps {
  readonly copy: AppDictionary['auth'];
  readonly initialValues?: {
    readonly username?: string;
    readonly displayName?: string;
    readonly declaredAgeYears?: number;
  };
}

interface OnboardingFieldErrors {
  username?: string;
  displayName?: string;
  declaredAgeYears?: string;
  acceptedTermsAndPrivacy?: string;
}

export function OnboardingForm({ copy, initialValues }: OnboardingFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [username, setUsername] = useState(initialValues?.username ?? '');
  const [displayName, setDisplayName] = useState(initialValues?.displayName ?? '');
  const [ageRaw, setAgeRaw] = useState(
    initialValues?.declaredAgeYears ? String(initialValues.declaredAgeYears) : '',
  );
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<OnboardingFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const parsedAge = ageRaw.trim() !== '' ? Number.parseInt(ageRaw, 10) : null;
  const liveEligibility =
    parsedAge !== null && !Number.isNaN(parsedAge) && parsedAge > 0
      ? evaluateAgeEligibility(parsedAge)
      : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);

    const parsed = onboardingInputSchema.safeParse({
      username,
      displayName,
      declaredAgeYears: parsedAge ?? 0,
      acceptedTermsAndPrivacy: acceptedTerms,
    });

    if (!parsed.success) {
      const nextErrors: OnboardingFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'username' && !nextErrors.username) nextErrors.username = issue.message;
        if (field === 'displayName' && !nextErrors.displayName)
          nextErrors.displayName = issue.message;
        if (field === 'declaredAgeYears' && !nextErrors.declaredAgeYears)
          nextErrors.declaredAgeYears = issue.message;
        if (field === 'acceptedTermsAndPrivacy' && !nextErrors.acceptedTermsAndPrivacy)
          nextErrors.acceptedTermsAndPrivacy = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    startTransition(async () => {
      const result = await completeOnboardingAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors) {
          setErrors(result.fieldErrors as OnboardingFieldErrors);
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
        id="onboarding-username"
        label={copy.signUp.usernameLabel}
        hint={copy.signUp.usernameHint}
        error={errors.username}
      >
        <Input
          id="onboarding-username"
          name="username"
          type="text"
          autoComplete="username"
          placeholder={copy.signUp.usernamePlaceholder}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          hasError={Boolean(errors.username)}
        />
      </FormField>

      <FormField
        id="onboarding-displayname"
        label={copy.signUp.displayNameLabel}
        error={errors.displayName}
      >
        <Input
          id="onboarding-displayname"
          name="displayName"
          type="text"
          autoComplete="name"
          placeholder={copy.signUp.displayNamePlaceholder}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          hasError={Boolean(errors.displayName)}
        />
      </FormField>

      <FormField
        id="onboarding-age"
        label={copy.signUp.ageLabel}
        hint={copy.signUp.ageHint}
        error={errors.declaredAgeYears}
      >
        <Input
          id="onboarding-age"
          name="declaredAgeYears"
          type="number"
          min={1}
          max={120}
          inputMode="numeric"
          value={ageRaw}
          onChange={(e) => setAgeRaw(e.target.value)}
          hasError={Boolean(errors.declaredAgeYears)}
        />
      </FormField>

      {liveEligibility?.declaredTier === 'minor_protected_13_17' ? (
        <Alert variant="warning">{copy.signUp.minorProtectionNotice}</Alert>
      ) : null}

      {liveEligibility?.declaredTier === 'blocked_under_13' ? (
        <Alert variant="error">{copy.signUp.underAgeErrorNotice}</Alert>
      ) : null}

      <div className="space-y-1.5">
        <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
          <input
            id="onboarding-terms"
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-subtle accent-brand-primary"
          />
          <span>{copy.signUp.termsLabel}</span>
        </label>
        {errors.acceptedTermsAndPrivacy ? (
          <p role="alert" className="text-xs font-medium text-red-500">
            {errors.acceptedTermsAndPrivacy}
          </p>
        ) : null}
      </div>

      {serverError ? <Alert variant="error">{serverError}</Alert> : null}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        isLoading={isPending}
        disabled={liveEligibility?.declaredTier === 'blocked_under_13'}
        className="w-full"
      >
        {copy.onboarding.submitButton}
      </Button>
    </form>
  );
}
