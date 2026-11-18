/**
 * Contrato isolado para futura avaliação de anúncios recompensados (Fase 8).
 * Módulo permanece desativado por padrão (FEATURE_REWARDED_ADS_ENABLED=false)
 * e jamais aceita confirmações originadas exclusivamente no navegador sem SSV assinado.
 */
export interface VerifiedRewardedAdCallback {
  readonly providerName: string;
  readonly providerTransactionId: string;
  readonly userId: string;
  readonly rewardLookCoins: number;
  readonly cryptographicSignatureValid: boolean;
  readonly verifiedAt: string;
}
