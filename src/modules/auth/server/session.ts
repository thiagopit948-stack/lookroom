import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseRuntimeConfigured } from '@/lib/env';
import type { Database, Tables } from '@/lib/supabase/database.types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { UserSystemRole } from '@/modules/moderation/domain/types';

export type SessionAccountState =
  | { readonly status: 'unauthenticated' }
  | {
      readonly status: 'unconfirmed_email';
      readonly userId: string;
      readonly email: string | null;
    }
  | {
      readonly status: 'needs_onboarding';
      readonly userId: string;
      readonly email: string | null;
      readonly pendingMetadata: {
        readonly username?: string;
        readonly displayName?: string;
        readonly declaredAgeYears?: number;
      };
    }
  | {
      readonly status: 'suspended';
      readonly userId: string;
      readonly email: string | null;
      readonly profile: Tables<'profiles'>;
    }
  | {
      readonly status: 'active';
      readonly userId: string;
      readonly email: string | null;
      readonly profile: Tables<'profiles'>;
      readonly safety: Tables<'user_safety_settings'> | null;
      readonly roles: readonly UserSystemRole[];
    };

/**
 * Resolve e valida no servidor o estado real da conta junto ao Supabase Auth (`getUser()`)
 * e às tabelas protegidas por RLS (`profiles`, `user_safety_settings`, `user_roles`).
 */
export async function resolveAuthenticatedSessionContext(
  supabase: SupabaseClient<Database>,
): Promise<SessionAccountState> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData?.user;

  if (userError || !user || user.is_anonymous === true) {
    return { status: 'unauthenticated' };
  }

  if (!user.email_confirmed_at) {
    return {
      status: 'unconfirmed_email',
      userId: user.id,
      email: user.email ?? null,
    };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile) {
    const rawMeta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const pendingUsername =
      typeof rawMeta.pending_username === 'string' ? rawMeta.pending_username : undefined;
    const pendingDisplayName =
      typeof rawMeta.pending_display_name === 'string' ? rawMeta.pending_display_name : undefined;
    const pendingAge =
      typeof rawMeta.pending_declared_age_years === 'number'
        ? rawMeta.pending_declared_age_years
        : undefined;

    return {
      status: 'needs_onboarding',
      userId: user.id,
      email: user.email ?? null,
      pendingMetadata: {
        ...(pendingUsername !== undefined ? { username: pendingUsername } : {}),
        ...(pendingDisplayName !== undefined ? { displayName: pendingDisplayName } : {}),
        ...(pendingAge !== undefined ? { declaredAgeYears: pendingAge } : {}),
      },
    };
  }

  if (profile.is_suspended) {
    return {
      status: 'suspended',
      userId: user.id,
      email: user.email ?? null,
      profile,
    };
  }

  const [{ data: safety }, { data: roleRows, error: rolesError }] = await Promise.all([
    supabase.from('user_safety_settings').select('*').eq('user_id', user.id).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', user.id),
  ]);

  if (rolesError) throw new Error('Não foi possível verificar as permissões da conta.');
  const roles: UserSystemRole[] = ['user'];
  for (const row of roleRows ?? []) {
    if (row.role === 'moderator' || row.role === 'admin') {
      roles.push(row.role);
    }
  }

  return {
    status: 'active',
    userId: user.id,
    email: user.email ?? null,
    profile,
    safety: safety ?? null,
    roles,
  };
}

export async function getAuthenticatedSessionContext(): Promise<SessionAccountState> {
  if (!isSupabaseRuntimeConfigured()) {
    return { status: 'unauthenticated' };
  }

  const supabase = await createSupabaseServerClient();
  return resolveAuthenticatedSessionContext(supabase);
}
