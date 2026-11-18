export const SUPPORTED_AUTH_PROVIDERS = ['email'] as const;
export const PLANNED_OAUTH_PROVIDERS = ['google', 'discord'] as const;

export type ActiveAuthProvider = (typeof SUPPORTED_AUTH_PROVIDERS)[number];
export type PlannedOAuthProvider = (typeof PLANNED_OAUTH_PROVIDERS)[number];
export type AuthProvider = ActiveAuthProvider | PlannedOAuthProvider;

export const MIN_SOCIAL_ELIGIBILITY_AGE = 13;
export const MIN_MONETIZATION_ELIGIBILITY_AGE = 18;

export type DeclaredAgeTier = 'blocked_under_13' | 'minor_protected_13_17' | 'adult_18_plus';

export type AgeVerificationStatus =
  | 'unverified'
  | 'pending_review'
  | 'verified_minor'
  | 'verified_adult'
  | 'rejected';

export interface AgeEligibilityDecision {
  readonly declaredTier: DeclaredAgeTier;
  readonly verificationStatus: AgeVerificationStatus;
  readonly canCreateAccount: boolean;
  readonly requiresReinforcedMinorPrivacy: boolean;
  readonly canAccessRealMoneyPurchases: boolean;
  readonly canAccessRewardedAds: boolean;
  readonly requiresAgeVerificationForMonetization: boolean;
}

/**
 * Avalia elegibilidade etária diferenciando estritamente idade AUTODECLARADA
 * de idade VERIFICADA (LGPD / ECA Digital).
 *
 * Regra crítica de segurança:
 * Declarar 18+ no cadastro NÃO habilita compras reais nem anúncios recompensados;
 * ambos exigem `verificationStatus === 'verified_adult'` validado no servidor.
 */
export function evaluateAgeEligibility(
  declaredAgeYears: number,
  verificationStatus: AgeVerificationStatus = 'unverified',
): AgeEligibilityDecision {
  if (!Number.isInteger(declaredAgeYears) || declaredAgeYears < MIN_SOCIAL_ELIGIBILITY_AGE) {
    return {
      declaredTier: 'blocked_under_13',
      verificationStatus,
      canCreateAccount: false,
      requiresReinforcedMinorPrivacy: true,
      canAccessRealMoneyPurchases: false,
      canAccessRewardedAds: false,
      requiresAgeVerificationForMonetization: true,
    };
  }

  if (declaredAgeYears < MIN_MONETIZATION_ELIGIBILITY_AGE || verificationStatus === 'verified_minor') {
    return {
      declaredTier: 'minor_protected_13_17',
      verificationStatus,
      canCreateAccount: true,
      requiresReinforcedMinorPrivacy: true,
      canAccessRealMoneyPurchases: false,
      canAccessRewardedAds: false,
      requiresAgeVerificationForMonetization: true,
    };
  }

  const isVerifiedAdult = verificationStatus === 'verified_adult';

  return {
    declaredTier: 'adult_18_plus',
    verificationStatus,
    canCreateAccount: true,
    requiresReinforcedMinorPrivacy: false,
    canAccessRealMoneyPurchases: isVerifiedAdult,
    canAccessRewardedAds: isVerifiedAdult,
    requiresAgeVerificationForMonetization: !isVerifiedAdult,
  };
}
