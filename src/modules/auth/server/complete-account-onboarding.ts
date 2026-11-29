import 'server-only';

import type { User } from '@supabase/supabase-js';
import { createSupabaseRestrictedAdminClient } from '@/lib/supabase/admin';
import { CURRENT_TERMS_VERSION } from '@/modules/auth/domain/schemas';

interface ValidatedProfile {
  readonly username: string;
  readonly displayName: string;
  readonly declaredAgeYears: number;
}

// O chamador fornece o usuário retornado pelo Auth.getUser(), nunca pelo formulário.
export async function completeAccountOnboardingForUser(user: User, profile: ValidatedProfile) {
  if (!user.id || !user.email_confirmed_at || user.is_anonymous === true) {
    return { error: { code: '42501', message: 'A confirmed non-anonymous account is required.' } };
  }

  return createSupabaseRestrictedAdminClient().rpc('complete_account_onboarding_server', {
    p_actor_id: user.id,
    p_username: profile.username,
    p_display_name: profile.displayName,
    p_declared_age_years: profile.declaredAgeYears,
    p_terms_version: CURRENT_TERMS_VERSION,
  });
}
