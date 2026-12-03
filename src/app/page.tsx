import { redirect } from 'next/navigation';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';

export default async function HomePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly code?: string | string[] }>;
}) {
  const { code } = await searchParams;
  if (typeof code === 'string' && code) {
    // O Supabase pode devolver o código à Site URL quando o callback não é selecionado.
    redirect('/api/auth/callback?' + new URLSearchParams({ code }).toString());
  }

  const session = await getAuthenticatedSessionContext();
  if (session.status === 'active') redirect('/feed');
  if (session.status === 'needs_onboarding') redirect('/onboarding');
  if (session.status === 'suspended') redirect('/conta');
  redirect('/entrar');
}
