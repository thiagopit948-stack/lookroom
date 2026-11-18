export type SubscriptionPlanTier = 'free' | 'plus';

export type SubscriptionStatus =
  | 'active'
  | 'past_due_grace'
  | 'canceled_pending_expiry'
  | 'expired'
  | 'refunded_revoked';

/**
 * Identificadores neutros de provedores para manter desacoplamento arquitetural.
 * Mercado Pago é a primeira hipótese de avaliação comercial e técnica para a Fase 7.
 */
export type PaymentProviderKey = 'mercadopago' | 'sandbox_test';

export interface VerifiedPaymentWebhookEvent {
  readonly provider: PaymentProviderKey;
  readonly providerEventId: string;
  readonly orderReferenceId: string;
  readonly eventType: 'payment.succeeded' | 'payment.refunded' | 'payment.chargeback' | 'subscription.updated';
  readonly occurredAt: string;
}

export interface PaymentGatewayPort {
  readonly providerKey: PaymentProviderKey;
  verifyWebhookSignature(rawBody: string, headers: ReadonlyMap<string, string>): Promise<VerifiedPaymentWebhookEvent>;
}
