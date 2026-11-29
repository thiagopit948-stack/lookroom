import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseRuntimeConfigured } from '@/lib/env';
import { sanitizeInternalRedirectPath } from '@/lib/security/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { completeAccountOnboardingForUser } from '@/modules/auth/server/complete-account-onboarding';
import { clearedPendingSignup, verifyPendingSignup } from '@/modules/auth/server/pending-signup';

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'email',
  'recovery',
  'invite',
  'magiclink',
  'email_change',
]);

function isAllowedOtpType(value: string | null): value is EmailOtpType {
  return value !== null && ALLOWED_OTP_TYPES.has(value as EmailOtpType);
}

/**
 * Callback SSR unificado para troca PKCE (`?code=`) e confirmação/recuperação (`?token_hash=&type=`).
 * Aplica proteção contra Open Redirect e tenta concluir o onboarding atômico automaticamente
 * quando os metadados validados de cadastro estão disponíveis.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const rawType = searchParams.get('type');
  const safeNext = sanitizeInternalRedirectPath(searchParams.get('next'), '/feed');

  const errorRedirect = request.nextUrl.clone();
  errorRedirect.pathname = '/entrar';
  errorRedirect.search = '?erro=confirmacao';

  if (!isSupabaseRuntimeConfigured()) {
    return NextResponse.redirect(errorRedirect);
  }

  const supabase = await createSupabaseServerClient();
  let authSucceeded = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authSucceeded = !error;
  } else if (tokenHash && isAllowedOtpType(rawType)) {
    const { error } = await supabase.auth.verifyOtp({
      type: rawType,
      token_hash: tokenHash,
    });
    authSucceeded = !error;
  }

  if (!authSucceeded) {
    return NextResponse.redirect(errorRedirect);
  }

  // Fluxo de redefinição de senha segue diretamente para a tela protegida de nova senha
  if (rawType === 'recovery' || safeNext === '/atualizar-senha') {
    const recoveryTarget = request.nextUrl.clone();
    recoveryTarget.pathname = '/atualizar-senha';
    recoveryTarget.search = '';
    return NextResponse.redirect(recoveryTarget);
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData?.user;

  if (userError || !user || user.is_anonymous === true || !user.email_confirmed_at) {
    return NextResponse.redirect(errorRedirect);
  }

  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle();

  if (!existingProfile) {
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const candidateOnboarding = verifyPendingSignup(user.email, meta);

    if (candidateOnboarding) {
      const { error: rpcError } = await completeAccountOnboardingForUser(user, candidateOnboarding);

      if (!rpcError) {
        await supabase.auth.updateUser({ data: clearedPendingSignup });

        const destination = request.nextUrl.clone();
        destination.pathname = '/feed';
        destination.search = '';
        return NextResponse.redirect(destination);
      }
    }

    const onboardingRedirect = request.nextUrl.clone();
    onboardingRedirect.pathname = '/onboarding';
    onboardingRedirect.search = '';
    return NextResponse.redirect(onboardingRedirect);
  }

  const destination = new URL(safeNext, request.nextUrl.origin);
  return NextResponse.redirect(destination);
}
