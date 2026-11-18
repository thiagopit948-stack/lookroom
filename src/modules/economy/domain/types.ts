export const VIRTUAL_CURRENCY_CODE = 'LC' as const;
export type VirtualCurrencyCode = typeof VIRTUAL_CURRENCY_CODE;

export type WalletTransactionType =
  | 'daily_reward_credit'
  | 'mission_reward_credit'
  | 'level_milestone_credit'
  | 'achievement_reward_credit'
  | 'subscription_grant_credit'
  | 'package_purchase_credit'
  | 'rewarded_ad_credit'
  | 'shop_purchase_debit'
  | 'refund_reversal_debit';

/**
 * Representa um registro imutável do livro-razão (append-only ledger) de LookCoins.
 * Saldos nunca são controlados pelo cliente; toda mutação exige chave de idempotência no servidor.
 */
export interface WalletLedgerRecord {
  readonly id: string;
  readonly userId: string;
  readonly currency: VirtualCurrencyCode;
  readonly transactionType: WalletTransactionType;
  readonly amountSigned: number;
  readonly balanceAfter: number;
  readonly referenceType: string;
  readonly referenceId: string;
  readonly idempotencyKey: string;
  readonly createdAt: string;
}
