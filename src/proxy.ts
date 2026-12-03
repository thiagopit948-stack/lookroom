import type { NextRequest } from 'next/server';
import { updateSessionAndGuardRoutes } from '@/lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  return updateSessionAndGuardRoutes(request);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/auth/callback(?:/|$)|api/looks/publish(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
};
