import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import UpdatePasswordPage from '@/app/(auth)/atualizar-senha/page';
import { GET as authCallback } from '@/app/api/auth/callback/route';
import HomePage from '@/app/page';
import { updateSessionAndGuardRoutes } from '@/lib/supabase/proxy';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { executePasswordResetRequest } from '@/modules/auth/server/auth-service';
import { config } from '@/proxy';

const mocks = vi.hoisted(() => ({ cookies: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('@/modules/auth/ui/update-password-form', () => ({ UpdatePasswordForm: () => null }));

const appUrl = 'https://lookroom.test';
const authUrl = 'https://auth.lookroom.test';
const user = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'aurora@example.test',
  email_confirmed_at: '2026-12-02T00:00:00Z',
};
const expiry = Math.floor(Date.now() / 1000) + 3600;
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const accessToken = [
  encode({ alg: 'HS256', typ: 'JWT' }),
  encode({ sub: user.id, exp: expiry, aud: user.aud, role: user.role }),
  Buffer.from('fake-signature').toString('base64url'),
].join('.');
const session = { access_token: accessToken, refresh_token: 'test-refresh', expires_in: 3600, user };

function applyCookies(url: string, source: NextResponse) {
  const incoming = new NextRequest(new URL(url, appUrl));
  for (const { name, value, maxAge } of source.cookies.getAll()) {
    if (maxAge !== 0) incoming.cookies.set(name, value);
  }
  return incoming;
}

function authError(code: string, status = 400) {
  return Response.json({ code, msg: 'Falha simulada' }, { status });
}

describe('Recuperação de senha SSR', () => {
  let cookieResponse: NextResponse;
  let challenge: string | undefined;
  let redirectTo: string | null;
  let codeConsumed: boolean;
  let tokenConsumed: boolean;
  let rejectEmail: boolean;
  let ipSequence = 0;

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', appUrl);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', authUrl);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_local_test');
    cookieResponse = NextResponse.next();
    mocks.cookies.mockReset().mockResolvedValue(cookieResponse.cookies);
    challenge = undefined;
    redirectTo = null;
    codeConsumed = false;
    tokenConsumed = false;
    rejectEmail = false;

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin !== authUrl) throw new Error('Somente transporte Supabase simulado é permitido');
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};

      switch (url.pathname) {
        case '/auth/v1/recover':
          challenge = body.code_challenge;
          redirectTo = url.searchParams.get('redirect_to');
          return rejectEmail ? authError('over_email_send_rate_limit', 429) : Response.json({});
        case '/auth/v1/token': {
          const expected = createHash('sha256').update(body.code_verifier ?? '').digest('base64url');
          if (codeConsumed || body.auth_code === 'expired-code') return authError('flow_state_expired');
          if (body.auth_code !== 'valid-code' || challenge !== expected) return authError('bad_code_verifier');
          codeConsumed = true;
          return Response.json(session);
        }
        case '/auth/v1/verify':
          if (tokenConsumed || body.type !== 'recovery' || body.token_hash !== 'valid-hash') {
            return authError('otp_expired');
          }
          tokenConsumed = true;
          return Response.json(session);
        case '/auth/v1/user':
          return new Headers(init?.headers).get('authorization') === 'Bearer ' + accessToken
            ? Response.json(user)
            : authError('session_not_found', 401);
        case '/rest/v1/profiles':
          return Response.json([{ id: user.id, is_suspended: false }]);
        case '/rest/v1/user_safety_settings':
          return Response.json([]);
        case '/rest/v1/user_roles':
          return Response.json([]);
        default:
          throw new Error('Rota de autenticação inesperada no transporte simulado');
      }
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function requestReset() {
    return executePasswordResetRequest({
      supabase: await createSupabaseServerClient(),
      appBaseUrl: appUrl,
      clientIpKey: 'recovery-ssr-' + ipSequence++,
      rawInput: { email: user.email },
    });
  }

  async function expectRecoverySession(response: NextResponse) {
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(appUrl + '/atualizar-senha');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.getSetCookie()).not.toHaveLength(0);

    const redirected = applyCookies('/atualizar-senha', response);
    expect((await updateSessionAndGuardRoutes(redirected)).headers.get('location')).toBeNull();
    mocks.cookies.mockResolvedValue(redirected.cookies);
    await expect(UpdatePasswordPage()).resolves.toMatchObject({ type: 'section' });
  }

  it('reconhece recuperação PKCE quando a Site URL recebe o código sem next ou type', async () => {
    expect(await requestReset()).toMatchObject({ ok: true });
    expect(redirectTo).toBe(appUrl + '/api/auth/callback?next=%2Fatualizar-senha');

    await expect(HomePage({ searchParams: Promise.resolve({ code: 'valid-code' }) }))
      .rejects.toMatchObject({
        digest: expect.stringContaining(';/api/auth/callback?code=valid-code;'),
      });

    const response = await authCallback(applyCookies('/api/auth/callback?code=valid-code', cookieResponse));
    await expectRecoverySession(response);
  });

  it('conclui a recuperação PKCE no callback configurado e rejeita a reutilização do código', async () => {
    await requestReset();
    const callback = '/api/auth/callback?next=/atualizar-senha&code=valid-code';
    const response = await authCallback(applyCookies(callback, cookieResponse));
    await expectRecoverySession(response);

    const reused = await authCallback(applyCookies(callback, cookieResponse));
    expect(reused.headers.get('location')).toBe(appUrl + '/entrar?erro=confirmacao');
    expect(reused.cookies.getAll().every((cookie) => cookie.maxAge === 0)).toBe(true);
  });

  it('grava os cookies no redirecionamento de um token_hash de recuperação válido', async () => {
    const response = await authCallback(
      new NextRequest(appUrl + '/api/auth/callback?token_hash=valid-hash&type=recovery'),
    );
    await expectRecoverySession(response);
  });

  it.each(['invalid-code', 'expired-code'])('rejeita o código %s sem criar sessão', async (code) => {
    await requestReset();
    const response = await authCallback(applyCookies('/api/auth/callback?next=/atualizar-senha&code=' + code, cookieResponse));
    expect(response.headers.get('location')).toBe(appUrl + '/entrar?erro=confirmacao');
    expect(response.cookies.getAll().every((cookie) => cookie.maxAge === 0)).toBe(true);
  });

  it('rejeita código PKCE sem o verificador do navegador de origem', async () => {
    const response = await authCallback(new NextRequest(
      appUrl + '/api/auth/callback?code=valid-code&next=/atualizar-senha',
    ));
    expect(response.headers.get('location')).toBe(appUrl + '/entrar?erro=confirmacao');
    expect(response.cookies.getAll()).toHaveLength(0);
  });

  it('rejeita um token_hash de recuperação reutilizado', async () => {
    const url = appUrl + '/api/auth/callback?token_hash=valid-hash&type=recovery';
    expect((await authCallback(new NextRequest(url))).headers.get('location')).toBe(appUrl + '/atualizar-senha');
    const response = await authCallback(new NextRequest(url));
    expect(response.headers.get('location')).toBe(appUrl + '/entrar?erro=confirmacao');
    expect(response.cookies.getAll()).toHaveLength(0);
  });

  it('mantém Proxy e página protegidos quando falta a sessão', async () => {
    const request = new NextRequest(appUrl + '/atualizar-senha');
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: request.url })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: appUrl + '/api/auth/callback' })).toBe(false);
    const response = await updateSessionAndGuardRoutes(request);
    const destination = new URL(response.headers.get('location')!);
    expect(destination.pathname).toBe('/entrar');
    expect(destination.searchParams.get('next')).toBe('/atualizar-senha');
    await expect(UpdatePasswordPage()).rejects.toMatchObject({
      digest: expect.stringContaining(';/entrar?next=/atualizar-senha;'),
    });
  });

  it('mostra a mensagem de limite quando o Supabase responde 429', async () => {
    rejectEmail = true;
    await expect(requestReset()).resolves.toMatchObject({
      ok: false,
      message: expect.stringContaining('limite temporário de envios'),
    });
  });

  it('mantém o destino do login OAuth normal e inclui os cookies', async () => {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { skipBrowserRedirect: true, redirectTo: appUrl + '/api/auth/callback' },
    });
    expect(error).toBeNull();
    challenge = new URL(data.url!).searchParams.get('code_challenge') ?? undefined;
    expect(challenge).toBeTruthy();

    const response = await authCallback(applyCookies('/api/auth/callback?code=valid-code', cookieResponse));
    expect(response.headers.get('location')).toBe(appUrl + '/feed');
    expect(response.headers.getSetCookie()).not.toHaveLength(0);
  });
});
