import { AppError } from '@/lib/errors';
import type { PlannedOAuthProvider } from './types';

export interface OAuthProviderConfig {
  readonly id: PlannedOAuthProvider;
  readonly displayName: string;
  readonly enabled: boolean;
  readonly scopes: string;
}

/**
 * Registro arquitetural preparado para login social futuro (Google e Discord).
 * Ambos permanecem estritamente desativados nesta etapa conforme diretriz aprovada.
 */
export const OAUTH_PROVIDER_REGISTRY: Readonly<Record<PlannedOAuthProvider, OAuthProviderConfig>> = {
  google: {
    id: 'google',
    displayName: 'Google',
    enabled: false,
    scopes: 'openid email profile',
  },
  discord: {
    id: 'discord',
    displayName: 'Discord',
    enabled: false,
    scopes: 'identify email',
  },
};

export function assertOAuthProviderEnabled(provider: PlannedOAuthProvider): OAuthProviderConfig {
  const config = OAUTH_PROVIDER_REGISTRY[provider];
  if (!config || !config.enabled) {
    throw new AppError(
      'FEATURE_DISABLED',
      `O login com ${config?.displayName ?? provider} ainda não está habilitado nesta fase.`,
      403,
    );
  }
  return config;
}
