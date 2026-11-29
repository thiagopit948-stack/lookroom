import { birthDateReferenceYear } from '@/modules/auth/domain/birth-date';
import { describe, expect, it } from 'vitest';
import { signUpInputSchema } from '@/modules/auth/domain/schemas';
import { evaluateAgeEligibility } from '@/modules/auth/domain/types';

describe('Auth Eligibility & LGPD / ECA Digital Rules (Declared vs. Verified Age)', () => {
  it('blocks account creation for users under 13 years old', () => {
    const decision = evaluateAgeEligibility(12);
    expect(decision).toEqual({
      declaredTier: 'blocked_under_13',
      verificationStatus: 'unverified',
      canCreateAccount: false,
      requiresReinforcedMinorPrivacy: true,
      canAccessRealMoneyPurchases: false,
      canAccessRewardedAds: false,
      requiresAgeVerificationForMonetization: true,
    });
  });

  it('enables reinforced privacy and disables monetization/ads for ages 13 to 17 even if verified minor', () => {
    for (const age of [13, 15, 17]) {
      const unverifiedMinor = evaluateAgeEligibility(age, 'unverified');
      expect(unverifiedMinor).toEqual({
        declaredTier: 'minor_protected_13_17',
        verificationStatus: 'unverified',
        canCreateAccount: true,
        requiresReinforcedMinorPrivacy: true,
        canAccessRealMoneyPurchases: false,
        canAccessRewardedAds: false,
        requiresAgeVerificationForMonetization: true,
      });

      const verifiedMinor = evaluateAgeEligibility(age, 'verified_minor');
      expect(verifiedMinor.canAccessRealMoneyPurchases).toBe(false);
      expect(verifiedMinor.canAccessRewardedAds).toBe(false);
    }
  });

  it('keeps monetization and rewarded ads DISABLED for self-declared 18+ when unverified', () => {
    const selfDeclaredAdult = evaluateAgeEligibility(22, 'unverified');
    expect(selfDeclaredAdult).toEqual({
      declaredTier: 'adult_18_plus',
      verificationStatus: 'unverified',
      canCreateAccount: true,
      requiresReinforcedMinorPrivacy: false,
      canAccessRealMoneyPurchases: false,
      canAccessRewardedAds: false,
      requiresAgeVerificationForMonetization: true,
    });
  });

  it('allows monetization eligibility flags ONLY when adult age is verified', () => {
    const verifiedAdult = evaluateAgeEligibility(22, 'verified_adult');
    expect(verifiedAdult).toEqual({
      declaredTier: 'adult_18_plus',
      verificationStatus: 'verified_adult',
      canCreateAccount: true,
      requiresReinforcedMinorPrivacy: false,
      canAccessRealMoneyPurchases: true,
      canAccessRewardedAds: true,
      requiresAgeVerificationForMonetization: false,
    });
  });

  it('rejects reserved administrative usernames and weak passwords in signUpInputSchema', () => {
    const reservedAttempt = signUpInputSchema.safeParse({
      username: 'admin',
      displayName: 'Fake Admin',
      email: 'user@example.com',
      password: 'StrongPassword123',
      birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 19) },
      acceptedTermsAndPrivacy: true,
    });
    expect(reservedAttempt.success).toBe(false);

    const weakPasswordAttempt = signUpInputSchema.safeParse({
      username: 'bella_runway',
      displayName: 'Bella Runway',
      email: 'bella@example.com',
      password: 'short',
      birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 19) },
      acceptedTermsAndPrivacy: true,
    });
    expect(weakPasswordAttempt.success).toBe(false);

    const underageAttempt = signUpInputSchema.safeParse({
      username: 'kid_player',
      displayName: 'Kid Player',
      email: 'kid@example.com',
      password: 'StrongPassword123',
      birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 11) },
      acceptedTermsAndPrivacy: true,
    });
    expect(underageAttempt.success).toBe(false);
  });

  it('normalizes valid sign-up input cleanly', () => {
    const valid = signUpInputSchema.safeParse({
      username: '  Aurora_Style99 ',
      displayName: ' Aurora Couture ',
      email: '  AURORA@Example.com ',
      password: 'RunwayPassword2026',
      birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 16) },
      acceptedTermsAndPrivacy: true,
    });

    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.username).toBe('aurora_style99');
      expect(valid.data.email).toBe('aurora@example.com');
    }
  });
});
