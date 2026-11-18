import { z } from 'zod';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from '@/i18n/config';
import { AppError } from '@/lib/errors';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url().default('http://localhost:3000'),
  NEXT_PUBLIC_DEFAULT_LOCALE: z.enum(SUPPORTED_LOCALES).default(DEFAULT_LOCALE),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(16),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/**
 * Verifica de forma segura se variáveis públicas reais (não-placeholder) do Supabase estão presentes.
 */
export function isSupabaseRuntimeConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return false;
  }

  if (
    url.includes('fictional-project-ref') ||
    url.includes('ci-placeholder-only') ||
    key.includes('placeholder')
  ) {
    return false;
  }

  return publicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_DEFAULT_LOCALE: process.env.NEXT_PUBLIC_DEFAULT_LOCALE,
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  }).success;
}

/**
 * Valida estritamente as variáveis públicas do Supabase no momento em que
 * qualquer cliente de autenticação ou dados é instanciado (fail-closed).
 */
export function getValidatedPublicEnv(): PublicEnv {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_DEFAULT_LOCALE: process.env.NEXT_PUBLIC_DEFAULT_LOCALE,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });

  if (!parsed.success) {
    throw new AppError(
      'FEATURE_DISABLED',
      'Ambiente de autenticação ainda não configurado neste servidor.',
      503,
    );
  }

  return parsed.data;
}
