import 'server-only';

import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { sanitizeInternalRedirectPath } from '@/lib/security/redirect';
import type { Database } from '@/lib/supabase/database.types';
import {
  CURRENT_TERMS_VERSION,
  deleteAccountInputSchema,
  onboardingInputSchema,
  passwordResetRequestSchema,
  passwordUpdateSchema,
  signInInputSchema,
  signUpInputSchema,
} from '@/modules/auth/domain/schemas';
import { clearedPendingSignup, signPendingSignup } from './pending-signup';
import { completeAccountOnboardingForUser } from './complete-account-onboarding';

export interface AuthOperationResult {
  readonly ok: boolean;
  readonly message?: string;
  readonly redirectTo?: string;
  readonly requiresEmailConfirmation?: boolean;
  readonly fieldErrors?: Record<string, string>;
}

function formatZodFieldErrors(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const firstKey = issue.path[0];
    if (typeof firstKey === 'string' && !fieldErrors[firstKey]) {
      fieldErrors[firstKey] = issue.message;
    }
  }
  return fieldErrors;
}

export function computeAnonymizedActorHash(userId: string): string {
  return crypto.createHash('sha256').update(userId, 'utf8').digest('hex');
}

/**
 * Cadastro inicial via Supabase Auth (com confirmação de e-mail obrigatória)
 * e integração com o onboarding atômico.
 */
export async function executeSignUp(params: {
  readonly supabase: SupabaseClient<Database>;
  readonly appBaseUrl: string;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<AuthOperationResult> {
  enforceRateLimit({
    key: `auth:signup:${params.clientIpKey}`,
    maxRequests: 5,
    windowMs: 60_000,
  });

  const parsed = signUpInputSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: formatZodFieldErrors(parsed.error.issues),
    };
  }

  const { email, password, username, displayName, declaredAgeYears } = parsed.data;
  const proof = signPendingSignup({ email, username, displayName, declaredAgeYears });
  const callbackUrl = new URL('/api/auth/callback', params.appBaseUrl);
  callbackUrl.searchParams.set('next', '/onboarding');

  const { data, error } = await params.supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: callbackUrl.toString(),
      data: {
        pending_username: username,
        pending_display_name: displayName,
        ...(proof ? {
          pending_declared_age_years: declaredAgeYears,
          pending_terms_version: CURRENT_TERMS_VERSION,
          pending_signup_proof: proof,
        } : {}),
      },
    },
  });

  if (error) {
    return {
      ok: false,
      message: 'Não foi possível concluir o cadastro com os dados informados.',
    };
  }

  // Caso o servidor Auth já retorne sessão com e-mail confirmado, executa onboarding imediatamente
  if (data.session && data.user?.email_confirmed_at) {
    const { data: sessionData, error: sessionError } = await params.supabase.auth.getUser();
    const user = sessionData?.user;
    if (sessionError || !user || user.id !== data.user.id) {
      return { ok: true, redirectTo: '/onboarding' };
    }

    const { error: onboardingError } = await completeAccountOnboardingForUser(user, parsed.data);
    if (onboardingError) {
      return {
        ok: true,
        redirectTo: '/onboarding',
      };
    }

    await params.supabase.auth.updateUser({ data: clearedPendingSignup });
    return {
      ok: true,
      redirectTo: '/feed',
    };
  }

  return {
    ok: true,
    requiresEmailConfirmation: true,
    message:
      'Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme seu endereço para ativar seu perfil.',
  };
}

/**
 * Login por e-mail e senha com proteção contra enumeração e roteamento inteligente pós-login.
 */
export async function executeSignIn(params: {
  readonly supabase: SupabaseClient<Database>;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<AuthOperationResult> {
  enforceRateLimit({
    key: `auth:signin:${params.clientIpKey}`,
    maxRequests: 8,
    windowMs: 60_000,
  });

  const parsed = signInInputSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: formatZodFieldErrors(parsed.error.issues),
    };
  }

  const { email, password, nextPath } = parsed.data;
  const { data, error } = await params.supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user || data.user.is_anonymous === true) {
    return {
      ok: false,
      message: 'E-mail ou senha incorretos, ou endereço de e-mail ainda não confirmado.',
    };
  }

  if (!data.user.email_confirmed_at) {
    await params.supabase.auth.signOut();
    return {
      ok: false,
      message: 'Confirme seu endereço de e-mail antes de acessar sua conta.',
    };
  }

  const { data: profile } = await params.supabase
    .from('profiles')
    .select('id')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!profile) {
    return {
      ok: true,
      redirectTo: '/onboarding',
    };
  }

  return {
    ok: true,
    redirectTo: sanitizeInternalRedirectPath(nextPath, '/feed'),
  };
}

/**
 * Conclusão explícita e atômica do onboarding pós-confirmação de e-mail.
 */
export async function executeCompleteOnboarding(params: {
  readonly supabase: SupabaseClient<Database>;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<AuthOperationResult> {
  enforceRateLimit({
    key: `auth:onboarding:${params.clientIpKey}`,
    maxRequests: 6,
    windowMs: 60_000,
  });

  const parsed = onboardingInputSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: formatZodFieldErrors(parsed.error.issues),
    };
  }

  const { data: userData, error: userError } = await params.supabase.auth.getUser();
  const user = userData?.user;

  if (userError || !user || user.is_anonymous === true) {
    return {
      ok: false,
      redirectTo: '/entrar',
      message: 'Sua sessão expirou. Faça login novamente.',
    };
  }

  if (!user.email_confirmed_at) {
    return {
      ok: false,
      message: 'É necessário confirmar seu endereço de e-mail antes de concluir o perfil.',
    };
  }

  const { error: rpcError } = await completeAccountOnboardingForUser(user, parsed.data);

  if (rpcError) {
    if (rpcError.code === '23505') {
      if (rpcError.message.includes('already been completed')) {
        return {
          ok: true,
          redirectTo: '/feed',
        };
      }
      return {
        ok: false,
        fieldErrors: {
          username: 'Este @username já está sendo usado por outra pessoa. Escolha outro.',
        },
      };
    }

    return {
      ok: false,
      message: 'Não foi possível concluir o perfil. Verifique os dados informados.',
    };
  }

  // Limpa metadados provisórios após persistência atômica no banco
  await params.supabase.auth.updateUser({ data: clearedPendingSignup });

  return {
    ok: true,
    redirectTo: '/feed',
  };
}

/**
 * Solicitação de recuperação de senha (resposta neutra anti-enumeração).
 */
export async function executePasswordResetRequest(params: {
  readonly supabase: SupabaseClient<Database>;
  readonly appBaseUrl: string;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<AuthOperationResult> {
  enforceRateLimit({
    key: `auth:reset:${params.clientIpKey}`,
    maxRequests: 4,
    windowMs: 60_000,
  });

  const parsed = passwordResetRequestSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: formatZodFieldErrors(parsed.error.issues),
    };
  }

  const redirectUrl = new URL('/api/auth/callback', params.appBaseUrl);
  redirectUrl.searchParams.set('next', '/atualizar-senha');

  const { error } = await params.supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: redirectUrl.toString(),
  });

  if (error) {
    const isEmailRateLimited =
      error.status === 429 || error.code === 'over_email_send_rate_limit';

    return {
      ok: false,
      message: isEmailRateLimited
        ? 'O serviço de e-mail atingiu o limite temporário de envios. Tente novamente mais tarde.'
        : 'Não foi possível solicitar a recuperação agora. Tente novamente mais tarde.',
    };
  }

  return {
    ok: true,
    message:
      'Se houver uma conta associada a este e-mail, enviaremos um link seguro para redefinir sua senha.',
  };
}

/**
 * Redefinição efetiva de senha para sessão autenticada via link de recuperação.
 */
export async function executePasswordUpdate(params: {
  readonly supabase: SupabaseClient<Database>;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<AuthOperationResult> {
  enforceRateLimit({
    key: `auth:pwdupdate:${params.clientIpKey}`,
    maxRequests: 5,
    windowMs: 60_000,
  });

  const parsed = passwordUpdateSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: formatZodFieldErrors(parsed.error.issues),
    };
  }

  const { data: userData, error: userError } = await params.supabase.auth.getUser();
  if (userError || !userData?.user || userData.user.is_anonymous === true) {
    return {
      ok: false,
      redirectTo: '/entrar',
      message: 'Sessão inválida ou expirada. Solicite um novo link de recuperação.',
    };
  }

  const { error } = await params.supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      ok: false,
      message: 'Não foi possível atualizar sua senha. Escolha uma senha diferente da anterior.',
    };
  }

  return {
    ok: true,
    redirectTo: '/conta',
    message: 'Senha atualizada com sucesso.',
  };
}

/**
 * Exclusão permanente da própria conta (LGPD):
 * 1. Valida sessão ativa não-anônima (`getUser()`).
 * 2. Exige frase explícita ("EXCLUIR MINHA CONTA") + reautenticação por senha atual.
 * 3. Registra evento forense sem PII em `audit_logs`.
 * 4. Revoga sessões (`signOut({ scope: 'global' })`) antes da exclusão em `auth.users`.
 * 5. Executa `auth.admin.deleteUser(user.id)` disparando cascata em `profiles`,
 *    `user_safety_settings` e `user_roles` e anonimização `SET NULL` em `audit_logs`.
 */
export async function executeDeleteOwnAccount(params: {
  readonly supabase: SupabaseClient<Database>;
  readonly adminClient: SupabaseClient<Database>;
  readonly clientIpKey: string;
  readonly rawInput: unknown;
}): Promise<AuthOperationResult> {
  enforceRateLimit({
    key: `auth:delete:${params.clientIpKey}`,
    maxRequests: 3,
    windowMs: 60_000,
  });

  const parsed = deleteAccountInputSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: formatZodFieldErrors(parsed.error.issues),
    };
  }

  const { data: userData, error: userError } = await params.supabase.auth.getUser();
  const user = userData?.user;

  if (userError || !user || !user.email || user.is_anonymous === true) {
    throw new AppError('UNAUTHORIZED', 'Autenticação válida é obrigatória para excluir a conta.', 401);
  }

  // Reautenticação obrigatória com a senha atual para impedir exclusão por sessão sequestrada
  const { error: reauthError } = await params.supabase.auth.signInWithPassword({
    email: user.email,
    password: parsed.data.currentPassword,
  });

  if (reauthError) {
    return {
      ok: false,
      fieldErrors: {
        currentPassword: 'Senha atual incorreta. A exclusão foi cancelada.',
      },
    };
  }

  const actorHash = computeAnonymizedActorHash(user.id);

  // Registra auditoria pré-exclusão sem qualquer dado pessoal identificável em metadata
  const { error: auditError } = await params.adminClient.from('audit_logs').insert({
    actor_user_id: user.id,
    actor_anonymized_hash: actorHash,
    action: 'account.deleted_by_owner',
    target_type: 'auth_user',
    target_id: user.id,
    metadata: {
      reason: 'user_self_service_lgpd_erasure',
    },
  });

  if (auditError) {
    throw new AppError(
      'INTERNAL_ERROR',
      'Não foi possível registrar a operação de exclusão com segurança.',
      500,
    );
  }

  // Revoga sessões ativas antes de remover o registro em auth.users
  await params.supabase.auth.signOut({ scope: 'global' });

  const { error: deleteError } = await params.adminClient.auth.admin.deleteUser(user.id);
  if (deleteError) {
    throw new AppError(
      'INTERNAL_ERROR',
      'Ocorreu um erro ao concluir a exclusão permanente da conta.',
      500,
    );
  }

  return {
    ok: true,
    redirectTo: '/entrar?conta_excluida=1',
  };
}
