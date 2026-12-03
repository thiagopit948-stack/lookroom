import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';
import { getValidatedPublicEnv } from '@/lib/env';
import type { Database } from './database.types';

/** Grava a sessão diretamente na resposta de redirecionamento do callback. */
export function createSupabaseCallbackClient(request: NextRequest, response: NextResponse) {
  const env = getValidatedPublicEnv();
  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          for (const [name, value] of Object.entries(headers)) {
            response.headers.set(name, value);
          }
        },
      },
    },
  );
}

/**
 * Cliente Supabase SSR para Server Components, Server Actions e Route Handlers.
 * Opera sempre sob a identidade autenticada do usuário e respeita o RLS.
 */
export async function createSupabaseServerClient<DB = Database>() {
  const env = getValidatedPublicEnv();
  const cookieStore = await cookies();

  return createServerClient<DB>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Em Server Components puros, cookies são somente-leitura;
            // a renovação da sessão é persistida pelo Middleware/Proxy SSR.
          }
        },
      },
    },
  );
}
