import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { MAX_DECLARED_AGE_YEARS } from '../domain/birth-date';
import { CURRENT_TERMS_VERSION, displayNameSchema, emailSchema, usernameSchema } from '../domain/schemas';
import { MIN_SOCIAL_ELIGIBILITY_AGE } from '../domain/types';

const pendingSignupSchema = z.object({
  email: emailSchema,
  username: usernameSchema,
  displayName: displayNameSchema,
  declaredAgeYears: z.number().int().min(MIN_SOCIAL_ELIGIBILITY_AGE).max(MAX_DECLARED_AGE_YEARS),
});

export const clearedPendingSignup = {
  pending_username: null,
  pending_display_name: null,
  pending_declared_age_years: null,
  pending_terms_version: null,
  pending_signup_proof: null,
};

export function signPendingSignup(data: z.infer<typeof pendingSignupSchema>): string | undefined {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || key.length < 16) return undefined;

  return createHmac('sha256', key).update(JSON.stringify([
    'lookroom:pending-signup:v1', CURRENT_TERMS_VERSION,
    data.email, data.username, data.displayName, data.declaredAgeYears,
  ])).digest('hex');
}

export function verifyPendingSignup(email: string | undefined, metadata: Record<string, unknown>) {
  const { pending_terms_version: version, pending_signup_proof: proof } = metadata;
  if (version !== CURRENT_TERMS_VERSION || typeof proof !== 'string' || !/^[0-9a-f]{64}$/.test(proof)) return null;

  const parsed = pendingSignupSchema.safeParse({
    email,
    username: metadata.pending_username,
    displayName: metadata.pending_display_name,
    declaredAgeYears: metadata.pending_declared_age_years,
  });
  if (!parsed.success) return null;

  // Os metadados de Auth são editáveis pelo usuário. A prova confirma a validação da idade no servidor.
  const expected = signPendingSignup(parsed.data);
  return expected && timingSafeEqual(Buffer.from(proof, 'hex'), Buffer.from(expected, 'hex'))
    ? parsed.data
    : null;
}
