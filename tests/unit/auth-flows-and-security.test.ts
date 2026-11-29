import { birthDateReferenceYear } from '@/modules/auth/domain/birth-date';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enforceRateLimit,
  resetRateLimitBucketsForTesting,
} from '@/lib/security/rate-limit';
import { sanitizeInternalRedirectPath } from '@/lib/security/redirect';
import type { Database } from '@/lib/supabase/database.types';
import {
  isGuestOnlyRoutePath,
  isProtectedRoutePath,
} from '@/lib/supabase/proxy';
import { assertOAuthProviderEnabled, OAUTH_PROVIDER_REGISTRY } from '@/modules/auth/domain/oauth';
import { ACCOUNT_DELETION_CONFIRMATION_PHRASE } from '@/modules/auth/domain/schemas';
import {
  computeAnonymizedActorHash,
  executeCompleteOnboarding,
  executeDeleteOwnAccount,
  executeSignIn,
  executeSignUp,
} from '@/modules/auth/server/auth-service';
import { resolveAuthenticatedSessionContext } from '@/modules/auth/server/session';

const adminClient = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseRestrictedAdminClient: adminClient }));

describe('Auth SSR, Session Context, Route Guards, Onboarding & LGPD Account Deletion', () => {
  beforeEach(() => {
    resetRateLimitBucketsForTesting();
    adminClient.mockReset();
  });

  it('prevents Open Redirect attacks in sanitizeInternalRedirectPath', () => {
    expect(sanitizeInternalRedirectPath('https://evil.example.com/phish')).toBe('/conta');
    expect(sanitizeInternalRedirectPath('//evil.example.com')).toBe('/conta');
    expect(sanitizeInternalRedirectPath('/\\evil.example.com')).toBe('/conta');
    expect(sanitizeInternalRedirectPath('javascript:alert(1)')).toBe('/conta');
    expect(sanitizeInternalRedirectPath('/onboarding?from=confirm')).toBe(
      '/onboarding?from=confirm',
    );
  });

  it('keeps Google and Discord OAuth prepared in registry but strictly disabled', () => {
    expect(OAUTH_PROVIDER_REGISTRY.google.enabled).toBe(false);
    expect(OAUTH_PROVIDER_REGISTRY.discord.enabled).toBe(false);
    expect(() => assertOAuthProviderEnabled('google')).toThrow(/ainda não está habilitado/);
    expect(() => assertOAuthProviderEnabled('discord')).toThrow(/ainda não está habilitado/);
  });

  it('classifies protected routes and guest-only routes accurately', () => {
    expect(isProtectedRoutePath('/conta')).toBe(true);
    expect(isProtectedRoutePath('/onboarding')).toBe(true);
    expect(isProtectedRoutePath('/atualizar-senha')).toBe(true);
    expect(isProtectedRoutePath('/admin/reports')).toBe(true);
    expect(isProtectedRoutePath('/')).toBe(false);

    expect(isGuestOnlyRoutePath('/entrar')).toBe(false);
    expect(isGuestOnlyRoutePath('/criar-conta')).toBe(true);
    expect(isGuestOnlyRoutePath('/recuperar-senha')).toBe(false);
  });

  it('enforces sliding-window rate limits on repeated attempts', () => {
    enforceRateLimit({ key: 'test-ip', maxRequests: 2, windowMs: 60_000 });
    enforceRateLimit({ key: 'test-ip', maxRequests: 2, windowMs: 60_000 });
    expect(() =>
      enforceRateLimit({ key: 'test-ip', maxRequests: 2, windowMs: 60_000 }),
    ).toThrow(/Muitas tentativas/);
  });

  it('requires email confirmation on sign-up when session is not yet confirmed', async () => {
    const signUpMock = vi.fn().mockResolvedValue({
      data: {
        user: { id: '11111111-1111-4111-8111-111111111111', email_confirmed_at: null },
        session: null,
      },
      error: null,
    });

    const mockSupabase = {
      auth: { signUp: signUpMock },
    } as unknown as SupabaseClient<Database>;

    const result = await executeSignUp({
      supabase: mockSupabase,
      appBaseUrl: 'http://localhost:3000',
      clientIpKey: '127.0.0.1',
      rawInput: {
        username: 'aurora_couture',
        displayName: 'Aurora Couture',
        email: 'aurora@example.com',
        password: 'StrongPassword123',
        birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 16) },
        acceptedTermsAndPrivacy: true,
      },
    });

    expect(result.ok).toBe(true);
    expect(result.requiresEmailConfirmation).toBe(true);
    expect(signUpMock).toHaveBeenCalledOnce();
  });

  it('calcula a idade no servidor e envia ao Supabase apenas a idade provisória assinada', async () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', 'local-signature-test-key');
    const signUp = vi.fn().mockResolvedValue({ data: { session: null, user: null }, error: null });
    const supabase = { auth: { signUp } } as unknown as SupabaseClient<Database>;
    const input = {
      username: 'aurora',
      displayName: 'Aurora',
      email: 'aurora@example.com',
      password: 'StrongPassword123',
      birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 16) },
      acceptedTermsAndPrivacy: true,
    };
    const params = { supabase, appBaseUrl: 'http://localhost:3000', clientIpKey: 'birth-date-test' };
    try {
      expect(await executeSignUp({ ...params, rawInput: { ...input, declaredAgeYears: 19 } }))
        .toMatchObject({ ok: false });
      expect(signUp).not.toHaveBeenCalled();

      expect(await executeSignUp({ ...params, rawInput: input }))
        .toMatchObject({ ok: true, requiresEmailConfirmation: true });
      expect(signUp).toHaveBeenCalledWith({
        email: input.email,
        password: input.password,
        options: {
          emailRedirectTo: 'http://localhost:3000/api/auth/callback?next=%2Fonboarding',
          data: {
            pending_username: 'aurora',
            pending_display_name: 'Aurora',
            pending_declared_age_years: 16,
            pending_terms_version: expect.any(String),
            pending_signup_proof: expect.stringMatching(/^[0-9a-f]{64}$/),
          },
        },
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('blocks unconfirmed email login and routes confirmed users without profile to /onboarding', async () => {
    const signOutMock = vi.fn().mockResolvedValue({ error: null });
    const unconfirmedSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              email_confirmed_at: null,
              is_anonymous: false,
            },
          },
          error: null,
        }),
        signOut: signOutMock,
      },
    } as unknown as SupabaseClient<Database>;

    const blockedLogin = await executeSignIn({
      supabase: unconfirmedSupabase,
      clientIpKey: '127.0.0.1',
      rawInput: { email: 'aurora@example.com', password: 'StrongPassword123' },
    });

    expect(blockedLogin.ok).toBe(false);
    expect(signOutMock).toHaveBeenCalledOnce();

    // Usuário confirmado ainda sem linha em profiles é encaminhado para /onboarding
    const confirmedNoProfileSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              email_confirmed_at: '2026-11-18T00:00:00Z',
              is_anonymous: false,
            },
          },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient<Database>;

    const needsOnboardingLogin = await executeSignIn({
      supabase: confirmedNoProfileSupabase,
      clientIpKey: '127.0.0.2',
      rawInput: {
        email: 'aurora@example.com',
        password: 'StrongPassword123',
        nextPath: 'https://evil.com',
      },
    });

    expect(needsOnboardingLogin).toEqual({
      ok: true,
      redirectTo: '/onboarding',
    });
  });

  it('executes complete_account_onboarding RPC and handles username collisions safely', async () => {
    const rpcMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint "profiles_username_unique"' },
      })
      .mockResolvedValueOnce({
        data: '11111111-1111-4111-8111-111111111111',
        error: null,
      });

    const updateUserMock = vi.fn().mockResolvedValue({ data: {}, error: null });

    const mockSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              email_confirmed_at: '2026-11-18T00:00:00Z',
              is_anonymous: false,
            },
          },
          error: null,
        }),
        updateUser: updateUserMock,
      },
    } as unknown as SupabaseClient<Database>;
    adminClient.mockReturnValue({ rpc: rpcMock });

    const duplicateResult = await executeCompleteOnboarding({
      supabase: mockSupabase,
      clientIpKey: '127.0.0.1',
      rawInput: {
        username: 'taken_name',
        displayName: 'Aurora',
        birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 19) },
        acceptedTermsAndPrivacy: true,
      },
    });

    expect(duplicateResult.ok).toBe(false);
    expect(duplicateResult.fieldErrors?.username).toContain('já está sendo usado');

    const successResult = await executeCompleteOnboarding({
      supabase: mockSupabase,
      clientIpKey: '127.0.0.1',
      rawInput: {
        username: 'unique_aurora',
        displayName: 'Aurora',
        birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 19) },
        acceptedTermsAndPrivacy: true,
      },
    });

    expect(successResult).toEqual({ ok: true, redirectTo: '/feed' });
    expect(rpcMock).toHaveBeenLastCalledWith('complete_account_onboarding_server', expect.objectContaining({
      p_actor_id: '11111111-1111-4111-8111-111111111111',
      p_declared_age_years: 19,
    }));
    expect(updateUserMock).toHaveBeenCalledOnce();
  });

  it('rejeita ID, idade e visibilidade fornecidos diretamente e não instancia o cliente privilegiado', async () => {
    const getUser = vi.fn();
    const supabase = { auth: { getUser } } as unknown as SupabaseClient<Database>;
    const birthDate = { day: '1', month: '1', year: String(birthDateReferenceYear() - 16) };
    const input = { username: 'aurora', displayName: 'Aurora', birthDate, acceptedTermsAndPrivacy: true };
    const params = { supabase, clientIpKey: 'onboarding-invalid' };

    for (const invalidInput of [
      { ...input, userId: '22222222-2222-4222-8222-222222222222' },
      { ...input, declaredAgeYears: 18 },
      { ...input, visibility: 'public' },
      { ...input, birthDate: { ...birthDate, day: '31', month: '4' } },
      { ...input, birthDate: { ...birthDate, year: String(birthDateReferenceYear() + 1) } },
    ]) {
      expect(await executeCompleteOnboarding({ ...params, rawInput: invalidInput })).toMatchObject({ ok: false });
    }
    expect(getUser).not.toHaveBeenCalled();
    expect(adminClient).not.toHaveBeenCalled();
  });

  it('não conclui o cadastro imediato se a sessão verificada pertence a outra conta', async () => {
    const supabase = {
      auth: {
        signUp: vi.fn().mockResolvedValue({
          data: { session: {}, user: { id: 'new-user', email_confirmed_at: 'confirmed' } }, error: null,
        }),
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'other-user', email_confirmed_at: 'confirmed' } }, error: null,
        }),
      },
    } as unknown as SupabaseClient<Database>;
    const result = await executeSignUp({
      supabase, appBaseUrl: 'http://localhost:3000', clientIpKey: 'signup-identity-mismatch',
      rawInput: {
        username: 'aurora', displayName: 'Aurora', email: 'aurora@example.com', password: 'StrongPassword123',
        birthDate: { day: '1', month: '1', year: String(birthDateReferenceYear() - 16) },
        acceptedTermsAndPrivacy: true,
      },
    });
    expect(result).toEqual({ ok: true, redirectTo: '/onboarding' });
    expect(adminClient).not.toHaveBeenCalled();
  });

  it('resolves suspended and anonymous session contexts accurately', async () => {
    const anonSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'anon-1', is_anonymous: true } },
          error: null,
        }),
      },
    } as unknown as SupabaseClient<Database>;

    expect(await resolveAuthenticatedSessionContext(anonSupabase)).toEqual({
      status: 'unauthenticated',
    });

    const suspendedSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'user-susp',
              email: 'susp@example.com',
              email_confirmed_at: '2026-11-18T00:00:00Z',
              is_anonymous: false,
            },
          },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'user-susp',
                username: 'suspended_user',
                display_name: 'Suspended',
                is_suspended: true,
                visibility: 'followers_only',
              },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient<Database>;

    const resolved = await resolveAuthenticatedSessionContext(suspendedSupabase);
    expect(resolved.status).toBe('suspended');
  });

  it('enforces password re-authentication, anonymized audit trail, global sign-out, and admin deletion on LGPD account erasure', async () => {
    const userId = '77777777-7777-4777-8777-777777777777';
    const signOutMock = vi.fn().mockResolvedValue({ error: null });
    const signInMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { user: null }, error: { message: 'Invalid credentials' } })
      .mockResolvedValueOnce({ data: { user: { id: userId } }, error: null });

    const auditInsertMock = vi.fn().mockResolvedValue({ error: null });
    const deleteUserMock = vi.fn().mockResolvedValue({ data: {}, error: null });

    const userSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: userId,
              email: 'erase@example.com',
              email_confirmed_at: '2026-11-18T00:00:00Z',
              is_anonymous: false,
            },
          },
          error: null,
        }),
        signInWithPassword: signInMock,
        signOut: signOutMock,
      },
    } as unknown as SupabaseClient<Database>;

    const adminSupabase = {
      from: vi.fn().mockReturnValue({
        insert: auditInsertMock,
      }),
      auth: {
        admin: {
          deleteUser: deleteUserMock,
        },
      },
    } as unknown as SupabaseClient<Database>;

    // 1. Senha incorreta cancela a exclusão antes de tocar em audit_logs ou deleteUser
    const wrongPwdAttempt = await executeDeleteOwnAccount({
      supabase: userSupabase,
      adminClient: adminSupabase,
      clientIpKey: '127.0.0.1',
      rawInput: {
        currentPassword: 'WrongPassword999',
        confirmationPhrase: ACCOUNT_DELETION_CONFIRMATION_PHRASE,
      },
    });
    expect(wrongPwdAttempt.ok).toBe(false);
    expect(auditInsertMock).not.toHaveBeenCalled();
    expect(deleteUserMock).not.toHaveBeenCalled();

    // 2. Senha correta + frase exata executa auditoria anonimizada, revogação global e exclusão
    const validDeletion = await executeDeleteOwnAccount({
      supabase: userSupabase,
      adminClient: adminSupabase,
      clientIpKey: '127.0.0.1',
      rawInput: {
        currentPassword: 'CorrectPassword123',
        confirmationPhrase: ACCOUNT_DELETION_CONFIRMATION_PHRASE,
      },
    });

    expect(validDeletion).toEqual({
      ok: true,
      redirectTo: '/entrar?conta_excluida=1',
    });
    expect(auditInsertMock).toHaveBeenCalledWith({
      actor_user_id: userId,
      actor_anonymized_hash: computeAnonymizedActorHash(userId),
      action: 'account.deleted_by_owner',
      target_type: 'auth_user',
      target_id: userId,
      metadata: { reason: 'user_self_service_lgpd_erasure' },
    });
    expect(signOutMock).toHaveBeenCalledWith({ scope: 'global' });
    expect(deleteUserMock).toHaveBeenCalledWith(userId);
  });
});
