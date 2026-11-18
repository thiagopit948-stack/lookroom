import { createBrowserClient } from '@supabase/ssr';
import { getValidatedPublicEnv } from '@/lib/env';
import type { Database } from './database.types';

/**
 * Cliente Supabase para uso em Client Components.
 * Utiliza exclusivamente a chave publicável e está sujeito integralmente ao RLS.
 */
export function createSupabaseBrowserClient() {
  const env = getValidatedPublicEnv();

  return createBrowserClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
