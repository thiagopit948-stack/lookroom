import 'server-only';

import { z } from 'zod';

const serverFeatureEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SUPABASE_SECRET_KEY: z.string().min(16).optional(),
  FEATURE_REAL_MONEY_PAYMENTS_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((val) => val === 'true'),
  FEATURE_REWARDED_ADS_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((val) => val === 'true'),
});

export type ServerFeatureEnv = z.infer<typeof serverFeatureEnvSchema>;

/**
 * Valida flags e segredos exclusivos de servidor (blindado por `import 'server-only'`).
 * NUNCA exponha os valores retornados em logs, respostas HTTP ou payloads de cliente.
 */
export function getValidatedServerFeatureEnv(): ServerFeatureEnv {
  return serverFeatureEnvSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    FEATURE_REAL_MONEY_PAYMENTS_ENABLED: process.env.FEATURE_REAL_MONEY_PAYMENTS_ENABLED,
    FEATURE_REWARDED_ADS_ENABLED: process.env.FEATURE_REWARDED_ADS_ENABLED,
  });
}

const groqCaptionEnvSchema = z.object({
  apiKey: z.string().trim().min(1),
  model: z.string().trim().min(1).default('openai/gpt-oss-120b'),
});

export function getGroqCaptionConfig() {
  const result = groqCaptionEnvSchema.safeParse({
    apiKey: process.env.GROQ_API_KEY,
    model: process.env.GROQ_MODEL?.trim() || undefined,
  });
  return result.success ? result.data : null;
}
