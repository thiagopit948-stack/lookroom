'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import type { AppDictionary } from '@/i18n';
import { signUpAction } from '@/modules/auth/actions/auth-actions';
import { signUpInputSchema } from '@/modules/auth/domain/schemas';
import { calculateBirthDateAge, EMPTY_BIRTH_DATE } from '../domain/birth-date';
import { BirthDateField } from './birth-date-field';
import { evaluateAgeEligibility } from '@/modules/auth/domain/types';
import { PreparedOAuthSlots } from './oauth-slots';

export interface SignUpFormProps {
  readonly copy: AppDictionary['auth'];
}

interface SignUpFieldErrors {
  username?: string;
  displayName?: string;
  email?: string;
  password?: string;
  birthDate?: string;
  acceptedTermsAndPrivacy?: string;
}

export function SignUpForm({ copy }: SignUpFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [birthDate, setBirthDate] = useState(EMPTY_BIRTH_DATE);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<SignUpFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);

  const age = calculateBirthDateAge(birthDate);
  const liveEligibility = age === null ? null : evaluateAgeEligibility(age);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    setConfirmationMessage(null);

    const input = {
      username,
      displayName,
      email,
      password,
      birthDate,
      acceptedTermsAndPrivacy: acceptedTerms,
    };
    const parsed = signUpInputSchema.safeParse(input);

    if (!parsed.success) {
      const nextErrors: SignUpFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'username' && !nextErrors.username) nextErrors.username = issue.message;
        if (field === 'displayName' && !nextErrors.displayName)
          nextErrors.displayName = issue.message;
        if (field === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (field === 'password' && !nextErrors.password) nextErrors.password = issue.message;
        if (field === 'birthDate' && !nextErrors.birthDate)
          nextErrors.birthDate = issue.message;
        if (field === 'acceptedTermsAndPrivacy' && !nextErrors.acceptedTermsAndPrivacy)
          nextErrors.acceptedTermsAndPrivacy = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    startTransition(async () => {
      const result = await signUpAction(input);
      if (!result.ok) {
        if (result.fieldErrors) {
          setErrors(result.fieldErrors as SignUpFieldErrors);
        }
        if (result.message) {
          setServerError(result.message);
        }
        return;
      }

      if (result.redirectTo) {
        router.push(result.redirectTo);
        router.refresh();
        return;
      }

      if (result.requiresEmailConfirmation && result.message) {
        setConfirmationMessage(result.message);
      }
    });
  }

  if (confirmationMessage) {
    return (
      <div className="space-y-6">
        <Alert variant="success" title={copy.signUp.checkEmailTitle}>
          {confirmationMessage}
        </Alert>
        <p className="text-center text-xs text-muted">
          <Link href="/entrar" className="font-semibold text-brand-primary hover:underline">
            {copy.signUp.signInLink}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">


      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField
          id="signup-username"
          label={copy.signUp.usernameLabel}
          hint={copy.signUp.usernameHint}
          error={errors.username}
        >
          <Input
            id="signup-username"
            name="username"
            type="text"
            autoComplete="username"
            placeholder={copy.signUp.usernamePlaceholder}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            hasError={Boolean(errors.username)}
            aria-describedby={
              errors.username ? 'signup-username-hint signup-username-error' : 'signup-username-hint'
            }
          />
        </FormField>

        <FormField
          id="signup-displayname"
          label={copy.signUp.displayNameLabel}
          error={errors.displayName}
        >
          <Input
            id="signup-displayname"
            name="displayName"
            type="text"
            autoComplete="name"
            placeholder={copy.signUp.displayNamePlaceholder}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            hasError={Boolean(errors.displayName)}
            aria-describedby={errors.displayName ? 'signup-displayname-error' : undefined}
          />
        </FormField>

        <FormField id="signup-email" label={copy.signUp.emailLabel} error={errors.email}>
          <Input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={copy.signUp.emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            hasError={Boolean(errors.email)}
            aria-describedby={errors.email ? 'signup-email-error' : undefined}
          />
        </FormField>

        <FormField
          id="signup-password"
          label={copy.signUp.passwordLabel}
          hint={copy.signUp.passwordHint}
          error={errors.password}
        >
          <Input
            id="signup-password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder={copy.signUp.passwordPlaceholder}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hasError={Boolean(errors.password)}
            aria-describedby={
              errors.password ? 'signup-password-hint signup-password-error' : 'signup-password-hint'
            }
          />
        </FormField>

        <BirthDateField
          id="signup-birth"
          copy={copy.signUp}
          value={birthDate}
          onChange={setBirthDate}
          error={errors.birthDate}
        />

        {liveEligibility?.declaredTier === 'minor_protected_13_17' ? (
          <Alert variant="warning" data-testid="minor-protection-alert">
            {copy.signUp.minorProtectionNotice}
          </Alert>
        ) : null}

        {liveEligibility?.declaredTier === 'blocked_under_13' ? (
          <Alert variant="error" data-testid="underage-blocked-alert">
            {copy.signUp.underAgeErrorNotice}
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
            <input
              id="signup-terms"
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
          {copy.signUp.submitButton}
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
        {copy.signUp.alreadyHaveAccountPrompt}{' '}
        <Link href="/entrar" className="font-semibold text-brand-primary hover:underline">
          {copy.signUp.signInLink}
        </Link>
      </p>
    </div>
  );
}
