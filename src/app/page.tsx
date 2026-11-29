import { redirect } from 'next/navigation';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';

export default async function HomePage() {
  const session = await getAuthenticatedSessionContext();
  if (session.status === 'active') redirect('/feed');
  if (session.status === 'needs_onboarding') redirect('/onboarding');
  if (session.status === 'suspended') redirect('/conta');
  redirect('/entrar');
}
