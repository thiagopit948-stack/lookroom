import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Suíte Adversarial Local (PGlite / PostgreSQL WebAssembly) — Migração 0001
 * Valida sintaxe DDL, bijeção 1:1 (INSERT/UPDATE/DELETE), atualização legítima com
 * avanço automático de `updated_at`, compatibilidade de papéis Supabase (`anon`,
 * `authenticated`, `service_role`, `supabase_auth_admin`), cascata LGPD em `auth.users`
 * e trava global de monetização/anúncios recompensados.
 */
describe('Foundation Migration 0001 — Final Pre-Apply Verification Suite', () => {
  let db: PGlite;

  const ADULT_USER_A_ID = '11111111-1111-4111-8111-111111111111';
  const MINOR_USER_B_ID = '22222222-2222-4222-8222-222222222222';
  const DELETABLE_USER_C_ID = '66666666-6666-4666-8666-666666666666';
  const UNCONFIRMED_USER_ID = '33333333-3333-4333-8333-333333333333';
  const UNDERAGE_USER_ID = '44444444-4444-4444-8444-444444444444';
  const ANON_JWT_USER_ID = '55555555-5555-4555-8555-555555555555';
  const MODERATOR_ID = '88888888-8888-4888-8888-888888888888';
  const ADMIN_ID = '99999999-9999-4999-8999-999999999999';

  beforeAll(async () => {
    db = new PGlite();

    // Simula papéis reais do ecossistema Supabase (incluindo service_role sem superuser e supabase_auth_admin)
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create role supabase_auth_admin nologin;

      grant usage on schema public to anon, authenticated, service_role;

      create schema auth authorization supabase_auth_admin;
      grant usage on schema auth to postgres, anon, authenticated, service_role, supabase_auth_admin;

      create table auth.users (
        id uuid primary key,
        email text unique not null,
        email_confirmed_at timestamptz
      );
      alter table auth.users owner to supabase_auth_admin;
      grant select, insert, update, delete, references on auth.users to postgres, supabase_auth_admin;

      create or replace function auth.jwt()
      returns jsonb
      language sql
      stable
      as $$
        select coalesce(
          nullif(current_setting('request.jwt.claims', true), '')::jsonb,
          '{}'::jsonb
        );
      $$;

      create or replace function auth.uid()
      returns uuid
      language sql
      stable
      as $$
        select nullif(auth.jwt() ->> 'sub', '')::uuid;
      $$;

      grant execute on function auth.jwt() to anon, authenticated, service_role;
      grant execute on function auth.uid() to anon, authenticated, service_role;
    `);

    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/20261118031815_foundation_identity_rbac_audit.sql',
    );
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.exec(migrationSql);

    await db.exec(`
      insert into auth.users (id, email, email_confirmed_at) values
        ('${ADULT_USER_A_ID}', 'aurora@example.com', now()),
        ('${MINOR_USER_B_ID}', 'luna@example.com', now()),
        ('${DELETABLE_USER_C_ID}', 'temp@example.com', now()),
        ('${UNCONFIRMED_USER_ID}', 'unconfirmed@example.com', null),
        ('${UNDERAGE_USER_ID}', 'kid@example.com', now()),
        ('${ANON_JWT_USER_ID}', 'anonjwt@example.com', now()),
        ('${MODERATOR_ID}', 'mod@example.com', now()),
        ('${ADMIN_ID}', 'admin@example.com', now());
    `);

    await runAsRole('authenticated', { sub: MODERATOR_ID, is_anonymous: false }, `
      select public.complete_account_onboarding('mod_guardian', 'Mod Guardian', 25, 'v1.0');
    `);
    await runAsRole('authenticated', { sub: ADMIN_ID, is_anonymous: false }, `
      select public.complete_account_onboarding('sys_curator', 'Sys Curator', 30, 'v1.0');
    `);
    await runAsRole('service_role', null, `
      insert into public.user_roles (user_id, role) values
        ('${MODERATOR_ID}', 'moderator'),
        ('${ADMIN_ID}', 'admin');
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  async function runAsRole<T = Record<string, unknown>>(
    role: 'anon' | 'authenticated' | 'service_role' | 'supabase_auth_admin',
    claims: Record<string, unknown> | null,
    sql: string,
  ) {
    await db.exec('begin;');
    try {
      await db.exec(`set local role ${role};`);
      const claimsJson = claims ? JSON.stringify(claims).replace(/'/g, "''") : '';
      await db.exec(`select set_config('request.jwt.claims', '${claimsJson}', true);`);
      const res = await db.query<T>(sql);
      await db.exec('commit;');
      return res;
    } catch (err) {
      await db.exec('rollback;');
      throw err;
    }
  }

  it('completes atomic onboarding with unverified age and disabled monetization/ads', async () => {
    await runAsRole(
      'authenticated',
      { sub: ADULT_USER_A_ID, is_anonymous: false },
      `select public.complete_account_onboarding('  Aurora_Gamer ', 'Aurora Gamer', 22, 'v1.0');`,
    );

    await runAsRole(
      'authenticated',
      { sub: MINOR_USER_B_ID, is_anonymous: false },
      `select public.complete_account_onboarding('luna_couture', 'Luna Couture', 15, 'v1.0');`,
    );

    await runAsRole(
      'authenticated',
      { sub: DELETABLE_USER_C_ID, is_anonymous: false },
      `select public.complete_account_onboarding('ephemeral_look', 'Ephemeral Look', 19, 'v1.0');`,
    );

    const adultSafety = await runAsRole<{
      declared_age_tier: string;
      age_verification_status: string;
      real_money_purchases_allowed: boolean;
      rewarded_ads_allowed: boolean;
    }>(
      'authenticated',
      { sub: ADULT_USER_A_ID, is_anonymous: false },
      `select declared_age_tier, age_verification_status, real_money_purchases_allowed, rewarded_ads_allowed
       from public.user_safety_settings where user_id = '${ADULT_USER_A_ID}';`,
    );

    expect(adultSafety.rows[0]).toEqual({
      declared_age_tier: 'adult_18_plus',
      age_verification_status: 'unverified',
      real_money_purchases_allowed: false,
      rewarded_ads_allowed: false,
    });
  });

  it('[Check 1] allows legitimate profile updates on permitted columns and automatically advances updated_at', async () => {
    const beforeRes = await runAsRole<{ created_at: string; updated_at: string }>(
      'authenticated',
      { sub: ADULT_USER_A_ID, is_anonymous: false },
      `select created_at::text, updated_at::text from public.profiles where id = '${ADULT_USER_A_ID}';`,
    );
    const beforeRow = beforeRes.rows[0]!;

    // Aguarda avanço real de relógio entre transações para comprovar que `updated_at` avança sozinho
    await new Promise((resolve) => setTimeout(resolve, 35));

    // Usuário autenticado atualiza todas as 6 colunas permitidas sem ter GRANT UPDATE em `updated_at`
    const updateRes = await runAsRole<{
      username: string;
      display_name: string;
      bio: string;
      avatar_url: string;
      banner_url: string;
      visibility: string;
      is_suspended: boolean;
      created_at: string;
      updated_at: string;
    }>(
      'authenticated',
      { sub: ADULT_USER_A_ID, is_anonymous: false },
      `update public.profiles
       set username = 'aurora_runway',
           display_name = 'Aurora Runway',
           bio = 'Criadora de looks sci-fi & couture',
           avatar_url = 'https://fictional.supabase.co/storage/v1/object/public/avatars/a.webp',
           banner_url = 'https://fictional.supabase.co/storage/v1/object/public/banners/b.webp',
           visibility = 'public'
       where id = '${ADULT_USER_A_ID}'
       returning username, display_name, bio, avatar_url, banner_url, visibility, is_suspended, created_at::text, updated_at::text;`,
    );

    const afterRow = updateRes.rows[0]!;
    expect(afterRow.username).toBe('aurora_runway');
    expect(afterRow.display_name).toBe('Aurora Runway');
    expect(afterRow.bio).toBe('Criadora de looks sci-fi & couture');
    expect(afterRow.visibility).toBe('public');
    expect(afterRow.is_suspended).toBe(false);
    // `created_at` permanece idêntico, enquanto `updated_at` avança automaticamente via trigger!
    expect(afterRow.created_at).toBe(beforeRow.created_at);
    expect(new Date(afterRow.updated_at).getTime()).toBeGreaterThan(
      new Date(beforeRow.updated_at).getTime(),
    );

    // Colunas protegidas continuam bloqueadas por privilégio de coluna
    await expect(
      runAsRole(
        'authenticated',
        { sub: ADULT_USER_A_ID, is_anonymous: false },
        `update public.profiles set is_suspended = true where id = '${ADULT_USER_A_ID}';`,
      ),
    ).rejects.toThrow(/permission denied for table profiles/);

    await expect(
      runAsRole(
        'authenticated',
        { sub: ADULT_USER_A_ID, is_anonymous: false },
        `update public.profiles set updated_at = now() where id = '${ADULT_USER_A_ID}';`,
      ),
    ).rejects.toThrow(/permission denied for table profiles/);
  });

  it('[Check 2] blocks isolated/admin deletions of profiles or user_safety_settings, while allowing clean LGPD auth.users cascade', async () => {
    // 1. Tentativa administrativa (service_role) de excluir isoladamente `user_safety_settings` falha no COMMIT!
    await expect(
      runAsRole(
        'service_role',
        null,
        `delete from public.user_safety_settings where user_id = '${DELETABLE_USER_C_ID}';`,
      ),
    ).rejects.toThrow(/cannot be deleted while auth\.users exists/);

    // 2. Tentativa administrativa de excluir isoladamente `profiles` falha no COMMIT!
    await expect(
      runAsRole(
        'service_role',
        null,
        `delete from public.profiles where id = '${DELETABLE_USER_C_ID}';`,
      ),
    ).rejects.toThrow(/cannot be deleted while auth\.users exists/);

    // 3. Tentativa administrativa de excluir AMBOS mantendo `auth.users` (o que permitiria refazer onboarding) também falha!
    await expect(
      (async () => {
        await db.exec('begin; set local role service_role;');
        try {
          await db.exec(`
            delete from public.user_safety_settings where user_id = '${DELETABLE_USER_C_ID}';
            delete from public.profiles where id = '${DELETABLE_USER_C_ID}';
          `);
          await db.exec('commit;');
        } catch (err) {
          await db.exec('rollback;');
          throw err;
        }
      })(),
    ).rejects.toThrow(/cannot be deleted while auth\.users exists/);

    // 4. Tentativa administrativa de reatribuir PK `user_id` em `user_safety_settings` falha!
    await expect(
      runAsRole(
        'service_role',
        null,
        `update public.user_safety_settings set user_id = '${UNDERAGE_USER_ID}' where user_id = '${DELETABLE_USER_C_ID}';`,
      ),
    ).rejects.toThrow(/primary identity key cannot be reassigned/);

    // 5. Exclusão legítima de conta em `auth.users` pelo GoTrue (`supabase_auth_admin`) faz cascata limpa
    //    E anonimiza `audit_logs.actor_user_id` para NULL preservando o hash forense sem violar append-only!
    await runAsRole(
      'supabase_auth_admin',
      null,
      `delete from auth.users where id = '${DELETABLE_USER_C_ID}';`,
    );

    const remainingProfile = await db.query(
      `select 1 from public.profiles where id = '${DELETABLE_USER_C_ID}';`,
    );
    const remainingSafety = await db.query(
      `select 1 from public.user_safety_settings where user_id = '${DELETABLE_USER_C_ID}';`,
    );
    expect(remainingProfile.rows).toHaveLength(0);
    expect(remainingSafety.rows).toHaveLength(0);

    const preservedAudit = await runAsRole<{
      actor_user_id: string | null;
      actor_anonymized_hash: string;
      action: string;
    }>(
      'authenticated',
      { sub: ADMIN_ID, is_anonymous: false },
      `select actor_user_id, actor_anonymized_hash, action
       from public.audit_logs
       where target_id = '${DELETABLE_USER_C_ID}';`,
    );
    expect(preservedAudit.rows).toHaveLength(1);
    expect(preservedAudit.rows[0]?.actor_user_id).toBeNull();
    expect(preservedAudit.rows[0]?.actor_anonymized_hash).toHaveLength(64);
    expect(preservedAudit.rows[0]?.action).toBe('account.onboarding_completed');

    // E tentativa manual de anular `actor_user_id` enquanto o usuário ainda existe em auth.users é bloqueada!
    await expect(
      db.query(
        `update public.audit_logs set actor_user_id = null where target_id = '${ADULT_USER_A_ID}';`,
      ),
    ).rejects.toThrow(/audit_logs is append-only/);
  });

  it('[Check 3 & 4] confirms Supabase role compatibility and keeps real-money purchases & rewarded ads globally locked', async () => {
    // Mesmo que `service_role` tente marcar um adulto como `verified_adult` e habilitar compras ou anúncios,
    // a trava `user_safety_phase2_monetization_disabled_chk` impede até existir fluxo aprovado!
    await expect(
      runAsRole(
        'service_role',
        null,
        `update public.user_safety_settings
         set age_verification_status = 'verified_adult',
             age_verified_at = now(),
             age_verification_method = 'manual_test',
             real_money_purchases_allowed = true
         where user_id = '${ADULT_USER_A_ID}';`,
      ),
    ).rejects.toThrow(/user_safety_phase2_monetization_disabled_chk/);

    await expect(
      runAsRole(
        'service_role',
        null,
        `update public.user_safety_settings
         set age_verification_status = 'verified_adult',
             age_verified_at = now(),
             age_verification_method = 'manual_test',
             rewarded_ads_allowed = true
         where user_id = '${ADULT_USER_A_ID}';`,
      ),
    ).rejects.toThrow(/user_safety_phase2_monetization_disabled_chk/);

    // `service_role` não tem permissão de UPDATE nem DELETE em `audit_logs`
    await expect(
      runAsRole('service_role', null, `delete from public.audit_logs;`),
    ).rejects.toThrow(/permission denied for table audit_logs/);

    // Contas não confirmadas, menores de 13, `anon`, sessões `is_anonymous=true` e auto-atribuição de role permanecem bloqueados
    await expect(
      runAsRole(
        'authenticated',
        { sub: UNCONFIRMED_USER_ID, is_anonymous: false },
        `select public.complete_account_onboarding('unconf', 'Unconf', 20, 'v1.0');`,
      ),
    ).rejects.toThrow(/Email confirmation is required/);

    await expect(
      runAsRole(
        'authenticated',
        { sub: UNDERAGE_USER_ID, is_anonymous: false },
        `select public.complete_account_onboarding('kid_12', 'Kid', 12, 'v1.0');`,
      ),
    ).rejects.toThrow(/Minimum age eligibility requirement/);

    await expect(
      runAsRole(
        'authenticated',
        { sub: ANON_JWT_USER_ID, is_anonymous: true },
        `select public.complete_account_onboarding('anon_jwt', 'Anon', 20, 'v1.0');`,
      ),
    ).rejects.toThrow(/Verified non-anonymous authentication is required/);

    await expect(
      runAsRole(
        'authenticated',
        { sub: ADULT_USER_A_ID, is_anonymous: false },
        `insert into public.user_roles (user_id, role) values ('${ADULT_USER_A_ID}', 'admin');`,
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('enforces suspension lockdown for both regular users and compromised moderators', async () => {
    await runAsRole(
      'service_role',
      null,
      `update public.profiles set is_suspended = true where id in ('${ADULT_USER_A_ID}', '${MODERATOR_ID}');`,
    );

    const suspendedSelfEdit = await runAsRole<{ id: string }>(
      'authenticated',
      { sub: ADULT_USER_A_ID, is_anonymous: false },
      `update public.profiles set bio = 'Blocked edit' where id = '${ADULT_USER_A_ID}' returning id;`,
    );
    expect(suspendedSelfEdit.rows).toHaveLength(0);

    const suspendedModView = await runAsRole<{ username: string }>(
      'authenticated',
      { sub: MODERATOR_ID, is_anonymous: false },
      `select username from public.profiles where id = '${MINOR_USER_B_ID}';`,
    );
    expect(suspendedModView.rows).toHaveLength(0);
  });
});
