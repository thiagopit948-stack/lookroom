import 'server-only';

import { createClient } from '@supabase/supabase-js';
import { getValidatedPublicEnv } from '@/lib/env';
import { getValidatedServerFeatureEnv } from '@/lib/env.server';
import { AppError } from '@/lib/errors';
import type { Database } from './database.types';

/**
 * Cliente administrativo de privilégio restrito (Service Role / Secret Key).
 * NUNCA deve ser usado em leituras/mutações comuns de usuário (onde o RLS é obrigatório).
 * Reservado exclusivamente para webhooks autenticados e expurgo LGPD de conta.
 */
export function createSupabaseRestrictedAdminClient() {
  const publicEnv = getValidatedPublicEnv();
  const serverEnv = getValidatedServerFeatureEnv();

  if (!serverEnv.SUPABASE_SECRET_KEY) {
    throw new AppError(
      'INTERNAL_ERROR',
      'Operação administrativa indisponível no ambiente atual.',
      500,
    );
  }

  return createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, serverEnv.SUPABASE_SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
