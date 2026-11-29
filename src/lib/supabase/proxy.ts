import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getValidatedPublicEnv, isSupabaseRuntimeConfigured } from '@/lib/env';
import type { Database } from './database.types';

export const PROTECTED_ROUTE_PREFIXES = [
  '/conta',
  '/onboarding',
  '/atualizar-senha',
  '/admin',
  '/feed',
  '/explorar',
  '/busca',
  '/hashtags',
  '/perfil',
] as const;

// A página de login verifica a conta no servidor antes de redirecionar.
export const GUEST_ONLY_ROUTES = ['/criar-conta'] as const;

export function isProtectedRoutePath(pathname: string): boolean {
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function isGuestOnlyRoutePath(pathname: string): boolean {
  return GUEST_ONLY_ROUTES.some((route) => pathname === route);
}

/**
 * Atualiza a sessão SSR do Supabase no Proxy do Next.js 16 e aplica
 * guarda de rota fail-closed para caminhos protegidos.
 */
export async function updateSessionAndGuardRoutes(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const requiresAuth = isProtectedRoutePath(pathname);

  // Fail-closed: se o runtime Supabase não estiver configurado, bloqueia qualquer rota protegida
  if (!isSupabaseRuntimeConfigured()) {
    if (requiresAuth) {
      const signInUrl = request.nextUrl.clone();
      signInUrl.pathname = '/entrar';
      signInUrl.searchParams.set('next', `${pathname}${search}`);
      return NextResponse.redirect(signInUrl);
    }
    return NextResponse.next({ request });
  }

  const env = getValidatedPublicEnv();
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          supabaseResponse = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            supabaseResponse.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(headers)) {
            supabaseResponse.headers.set(key, value);
          }
        },
      },
    },
  );

  // Valida assinatura/expiração do JWT via WebCrypto/JWKS e renova cookies se necessário
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims ?? null;
  const isVerifiedUser =
    Boolean(claims?.sub) && claims?.is_anonymous !== true;

  if (requiresAuth && !isVerifiedUser) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = '/entrar';
    signInUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(signInUrl);
  }

  if (isGuestOnlyRoutePath(pathname) && isVerifiedUser) {
    const accountUrl = request.nextUrl.clone();
    accountUrl.pathname = '/feed';
    accountUrl.search = '';
    return NextResponse.redirect(accountUrl);
  }

  return supabaseResponse;
}
