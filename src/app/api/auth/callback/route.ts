import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseRuntimeConfigured } from '@/lib/env';
import { sanitizeInternalRedirectPath } from '@/lib/security/redirect';
import { createSupabaseCallbackClient } from '@/lib/supabase/server';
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

  const response = NextResponse.redirect(errorRedirect, {
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
  if (!isSupabaseRuntimeConfigured()) {
    return response;
  }

  const supabase = createSupabaseCallbackClient(request, response);
  let isRecovery = rawType === 'recovery' || safeNext === '/atualizar-senha';

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data?.session) return response;
    // O SDK sinaliza a recuperação no storage PKCE, mesmo sem next ou type na URL.
    isRecovery ||= 'redirectType' in data && data.redirectType === 'recovery';
  } else if (tokenHash && isAllowedOtpType(rawType)) {
    const { data, error } = await supabase.auth.verifyOtp({
      type: rawType,
      token_hash: tokenHash,
    });
    if (error || !data?.session) return response;
  } else {
    return response;
  }

  // Fluxo de redefinição de senha segue diretamente para a tela protegida de nova senha
  if (isRecovery) {
    response.headers.set('Location', new URL('/atualizar-senha', request.nextUrl.origin).href);
    return response;
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData?.user;

  if (userError || !user || user.is_anonymous === true || !user.email_confirmed_at) {
    return response;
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

        response.headers.set('Location', new URL('/feed', request.nextUrl.origin).href);
        return response;
      }
    }

    response.headers.set('Location', new URL('/onboarding', request.nextUrl.origin).href);
    return response;
  }

  response.headers.set('Location', new URL(safeNext, request.nextUrl.origin).href);
  return response;
}
