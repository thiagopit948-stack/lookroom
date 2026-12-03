import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import HomePage from '@/app/page';
import SignInPage from '@/app/(auth)/entrar/page';
import OnboardingPage from '@/app/(platform)/onboarding/page';
import SocialLayout from '@/app/(social)/layout';
import { GET as authCallback } from '@/app/api/auth/callback/route';
import AboutPage from '@/app/sobre/page';
import { CURRENT_TERMS_VERSION } from '@/modules/auth/domain/schemas';
import { signPendingSignup } from '@/modules/auth/server/pending-signup';

const mocks = vi.hoisted(() => ({ session: vi.fn(), serverClient: vi.fn(), callbackClient: vi.fn(), adminClient: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ getAuthenticatedSessionContext: mocks.session }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: mocks.serverClient,
  createSupabaseCallbackClient: mocks.callbackClient,
}));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseRestrictedAdminClient: mocks.adminClient }));
vi.mock('@/lib/env', () => ({ isSupabaseRuntimeConfigured: () => true }));
vi.mock('@/modules/auth/ui/sign-in-form', () => ({ SignInForm: () => null }));
vi.mock('@/modules/auth/ui/onboarding-form', () => ({ OnboardingForm: () => null }));
vi.mock('@/modules/social/ui/social-shell', () => ({ SocialShell: () => null }));
vi.mock('@/modules/social/server/post-service', () => ({ fetchCursorPaginatedLooks: vi.fn() }));

describe('Entrada e login', () => {
  it.each([
    ['unauthenticated', '/entrar'],
    ['unconfirmed_email', '/entrar'],
    ['active', '/feed'],
    ['needs_onboarding', '/onboarding'],
    ['suspended', '/conta'],
  ])('redireciona / no estado %s para %s', async (status, destination) => {
    mocks.session.mockResolvedValue({ status });
    await expect(HomePage({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({ digest: expect.stringContaining(`;${destination};`) });
  });

  it.each([
    ['active', '/feed'],
    ['needs_onboarding', '/onboarding'],
    ['suspended', '/conta'],
  ])('redireciona /entrar no estado %s para %s', async (status, destination) => {
    mocks.session.mockResolvedValue({ status });
    await expect(SignInPage({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({
      digest: expect.stringContaining(`;${destination};`),
    });
  });

  it.each(['unauthenticated', 'unconfirmed_email'])('renderiza /entrar no estado %s', async (status) => {
    mocks.session.mockResolvedValue({ status });
    await expect(SignInPage({ searchParams: Promise.resolve({ erro: 'confirmacao' }) })).resolves.toMatchObject({
      type: 'section',
    });
  });
});

describe('Feed, onboarding e página pública', () => {
  it.each([
    ['unauthenticated', '/entrar'],
    ['unconfirmed_email', '/entrar'],
    ['needs_onboarding', '/onboarding'],
    ['suspended', '/conta'],
  ])('protege /feed e seu layout no estado %s', async (status, destination) => {
    mocks.session.mockResolvedValue({ status });
    await expect(SocialLayout({ children: null })).rejects.toMatchObject({
      digest: expect.stringContaining(`;${destination};`),
    });
  });

  it('entrega o layout do feed para uma conta ativa', async () => {
    const profile = { username: 'aurora', display_name: 'Aurora' };
    mocks.session.mockResolvedValue({ status: 'active', userId: 'user', profile });
    mocks.serverClient.mockResolvedValue({});
    await expect(SocialLayout({ children: 'Conteúdo do feed' })).resolves.toMatchObject({
      props: { username: 'aurora', displayName: 'Aurora', children: 'Conteúdo do feed' },
    });
  });

  it.each([
    ['unauthenticated', '/entrar?next=/onboarding'],
    ['unconfirmed_email', '/entrar?next=/onboarding'],
    ['active', '/feed'],
    ['suspended', '/conta'],
  ])('redireciona /onboarding no estado %s para %s', async (status, destination) => {
    mocks.session.mockResolvedValue({ status });
    await expect(OnboardingPage()).rejects.toMatchObject({
      digest: expect.stringContaining(`;${destination};`),
    });
  });

  it('renderiza o onboarding para uma conta confirmada sem perfil', async () => {
    mocks.session.mockResolvedValue({ status: 'needs_onboarding', pendingMetadata: {} });
    await expect(OnboardingPage()).resolves.toMatchObject({ type: 'div' });
  });

  it('mantém /sobre público sem consultar o estado da sessão', async () => {
    mocks.session.mockClear();
    await expect(AboutPage()).resolves.toMatchObject({ type: 'div' });
    expect(mocks.session).not.toHaveBeenCalled();
  });
});

describe('Callback de autenticação', () => {
  const email = 'aurora@example.com';
  const getUser = vi.fn();
  const verifiedOtp = vi.fn();
  const exchangeCode = vi.fn();
  const rpc = vi.fn();
  const updateUser = vi.fn();
  const request = (query: string) => new NextRequest(`https://lookroom.test/api/auth/callback?${query}`);

  beforeEach(() => {
    getUser.mockReset();
    rpc.mockReset().mockResolvedValue({ error: null });
    updateUser.mockReset().mockResolvedValue({ error: null });
    verifiedOtp.mockReset().mockResolvedValue({ data: { session: {} }, error: null });
    exchangeCode.mockReset().mockResolvedValue({ data: { session: {}, redirectType: null }, error: null });
    mocks.adminClient.mockClear().mockReturnValue({ rpc });
    mocks.callbackClient.mockReturnValue({
      auth: { getUser, verifyOtp: verifiedOtp, exchangeCodeForSession: exchangeCode, updateUser },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    });
  });

  it('preserva a recuperação por token ou PKCE', async () => {
    const token = await authCallback(request('token_hash=reset&type=recovery'));
    const pkce = await authCallback(request('code=reset&next=/atualizar-senha'));
    expect(token.headers.get('location')).toBe('https://lookroom.test/atualizar-senha');
    expect(pkce.headers.get('location')).toBe('https://lookroom.test/atualizar-senha');
    expect(verifiedOtp).toHaveBeenCalledWith({ token_hash: 'reset', type: 'recovery' });
    expect(exchangeCode).toHaveBeenCalledWith('reset');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('mantém o erro de confirmação se o token for rejeitado', async () => {
    verifiedOtp.mockResolvedValue({ error: new Error('Token inválido') });
    const result = await authCallback(request('token_hash=invalid&type=signup'));
    expect(result.headers.get('location')).toBe('https://lookroom.test/entrar?erro=confirmacao');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('conclui cadastro assinado e encaminha dados antigos ou alterados ao onboarding', async () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', 'local-signature-test-key');
    try {
      const proof = signPendingSignup({ email, username: 'aurora', displayName: 'Aurora', declaredAgeYears: 16 });
      const metadata = {
        pending_username: 'aurora', pending_display_name: 'Aurora', pending_declared_age_years: 16,
        pending_terms_version: CURRENT_TERMS_VERSION, pending_signup_proof: proof,
      };
      const user = (user_metadata: unknown, accountEmail = email) => ({
        data: { user: { id: 'id', email: accountEmail, email_confirmed_at: 'confirmed', user_metadata } },
      });
      getUser.mockResolvedValueOnce(user(metadata))
        .mockResolvedValueOnce(user({ ...metadata, pending_declared_age_years: 19 }))
        .mockResolvedValueOnce(user({ ...metadata, pending_signup_proof: undefined }))
        .mockResolvedValueOnce(user(metadata, 'other@example.com'));

      const signed = await authCallback(request('code=signup&next=/onboarding'));
      expect(signed.headers.get('location')).toBe('https://lookroom.test/feed');
      expect(rpc).toHaveBeenCalledWith('complete_account_onboarding_server', {
        p_actor_id: 'id',
        p_username: 'aurora', p_display_name: 'Aurora', p_declared_age_years: 16, p_terms_version: CURRENT_TERMS_VERSION,
      });
      expect(updateUser).toHaveBeenCalledWith({ data: expect.objectContaining({ pending_signup_proof: null }) });
      for (const callback of ['tampered', 'legacy', 'other-account']) {
        const result = await authCallback(request(`code=${callback}&next=/onboarding`));
        expect(result.headers.get('location')).toBe('https://lookroom.test/onboarding');
      }
      expect(rpc).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
