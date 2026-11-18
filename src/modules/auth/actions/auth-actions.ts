'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getValidatedPublicEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { createSupabaseRestrictedAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  executeCompleteOnboarding,
  executeDeleteOwnAccount,
  executePasswordResetRequest,
  executePasswordUpdate,
  executeSignIn,
  executeSignUp,
  type AuthOperationResult,
} from '@/modules/auth/server/auth-service';

async function resolveClientIpKey(): Promise<string> {
  const hdrs = await headers();
  const forwarded = hdrs.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return hdrs.get('x-real-ip') ?? 'local-client';
}

function handleActionError(error: unknown): AuthOperationResult {
  if (error instanceof AppError) {
    return {
      ok: false,
      message: error.message,
    };
  }

  return {
    ok: false,
    message: 'Ocorreu um erro inesperado ao processar sua solicitação.',
  };
}

export async function signUpAction(rawInput: unknown): Promise<AuthOperationResult> {
  try {
    const env = getValidatedPublicEnv();
    const supabase = await createSupabaseServerClient();
    const clientIpKey = await resolveClientIpKey();

    const result = await executeSignUp({
      supabase,
      appBaseUrl: env.NEXT_PUBLIC_APP_URL,
      clientIpKey,
      rawInput,
    });

    if (result.ok) {
      revalidatePath('/', 'layout');
    }
    return result;
  } catch (err) {
    return handleActionError(err);
  }
}

export async function signInAction(rawInput: unknown): Promise<AuthOperationResult> {
  try {
    const supabase = await createSupabaseServerClient();
    const clientIpKey = await resolveClientIpKey();

    const result = await executeSignIn({
      supabase,
      clientIpKey,
      rawInput,
    });

    if (result.ok) {
      revalidatePath('/', 'layout');
    }
    return result;
  } catch (err) {
    return handleActionError(err);
  }
}

export async function completeOnboardingAction(rawInput: unknown): Promise<AuthOperationResult> {
  try {
    const supabase = await createSupabaseServerClient();
    const clientIpKey = await resolveClientIpKey();

    const result = await executeCompleteOnboarding({
      supabase,
      clientIpKey,
      rawInput,
    });

    if (result.ok) {
      revalidatePath('/', 'layout');
    }
    return result;
  } catch (err) {
    return handleActionError(err);
  }
}

export async function requestPasswordResetAction(rawInput: unknown): Promise<AuthOperationResult> {
  try {
    const env = getValidatedPublicEnv();
    const supabase = await createSupabaseServerClient();
    const clientIpKey = await resolveClientIpKey();

    return await executePasswordResetRequest({
      supabase,
      appBaseUrl: env.NEXT_PUBLIC_APP_URL,
      clientIpKey,
      rawInput,
    });
  } catch (err) {
    return handleActionError(err);
  }
}

export async function updatePasswordAction(rawInput: unknown): Promise<AuthOperationResult> {
  try {
    const supabase = await createSupabaseServerClient();
    const clientIpKey = await resolveClientIpKey();

    const result = await executePasswordUpdate({
      supabase,
      clientIpKey,
      rawInput,
    });

    if (result.ok) {
      revalidatePath('/', 'layout');
    }
    return result;
  } catch (err) {
    return handleActionError(err);
  }
}

export async function signOutAction(): Promise<void> {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Mesmo sem configuração ativa, redireciona de forma limpa para /entrar
  }
  revalidatePath('/', 'layout');
  redirect('/entrar');
}

export async function deleteOwnAccountAction(rawInput: unknown): Promise<AuthOperationResult> {
  try {
    const supabase = await createSupabaseServerClient();
    const adminClient = createSupabaseRestrictedAdminClient();
    const clientIpKey = await resolveClientIpKey();

    const result = await executeDeleteOwnAccount({
      supabase,
      adminClient,
      clientIpKey,
      rawInput,
    });

    if (result.ok) {
      revalidatePath('/', 'layout');
    }
    return result;
  } catch (err) {
    return handleActionError(err);
  }
}
