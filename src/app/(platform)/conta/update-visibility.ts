'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';

export async function updateVisibility(form: FormData) {
  const session = await getAuthenticatedSessionContext();
  const visibility = form.get('visibility');
  if (session.status !== 'active' || session.safety?.declared_age_tier !== 'adult_18_plus' ||
      (visibility !== 'public' && visibility !== 'followers_only')) redirect('/conta?privacidade=erro');

  const db = await createSupabaseServerClient();
  const {data,error} = await db.from('profiles').update({visibility})
    .eq('id',session.userId).eq('is_suspended',false).select('visibility').single();
  if (error || data?.visibility !== visibility) redirect('/conta?privacidade=erro');

  revalidatePath('/conta');
  revalidatePath('/feed');
  revalidatePath('/perfil/[username]', 'page');
  redirect('/conta?privacidade=salva');
}
