import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@/lib/supabase/database.types';
import {
  assertAuthorizedDevTarget,
  buildEphemeralAppMetadata,
  recordPendingEphemeralUser,
  sweepSyntheticEphemeralUsers,
  unrecordCleanedEphemeralUser,
} from './ephemeral-rls-cleanup';

const shouldRunRealRls = process.env.RUN_REAL_SUPABASE_RLS_TESTS === 'true';
const GLOBAL_SUITE_HARD_TIMEOUT_MS = 45_000;

/**
 * Suíte Controlada de Integração Real de RLS (GoTrue + PostgREST + PostgreSQL 17)
 * Exclusiva para o projeto autorizado `lookroom2-dev` (`tvmhswzivyayvcnrpxxc`).
 *
 * SEGURANÇA OPERACIONAL:
 * - Nunca imprime chaves, tokens JWT ou segredos em console/erros.
 * - Timeout global rígido de 45s para impedir processos travados.
 * - Identificação tripla + journal de recuperação para limpeza segura de contas efêmeras
 *   mesmo após interrupção abrupta, preservando integralmente `public.audit_logs`.
 */
describe.runIf(shouldRunRealRls)(
  'Real Supabase RLS Integration — lookroom2-dev (tvmhswzivyayvcnrpxxc)',
  () => {
    const runId = crypto.randomBytes(4).toString('hex');
    const password = `RlsTest!${crypto.randomBytes(8).toString('hex')}9`;
    const emailUserA = `ephemeral-rls-${runId}-a@lookroom2.invalid`;
    const emailUserB = `ephemeral-rls-${runId}-b@lookroom2.invalid`;
    const usernameA = `rls_a_${runId}`;
    const usernameB = `rls_b_${runId}`;

    let adminClient: SupabaseClient<Database>;
    let anonClient: SupabaseClient<Database>;
    let userAClient: SupabaseClient<Database>;
    let userBClient: SupabaseClient<Database>;
    let hardTimeoutTimer: ReturnType<typeof setTimeout> | null = null;

    let userAId = '';
    let userBId = '';

    beforeAll(async () => {
      hardTimeoutTimer = setTimeout(() => {
        process.exitCode = 124;
        throw new Error('ABORTED: Global timeout (45s) exceeded in real RLS test suite.');
      }, GLOBAL_SUITE_HARD_TIMEOUT_MS);
      hardTimeoutTimer.unref();

      const verifiedUrl = assertAuthorizedDevTarget(process.env.NEXT_PUBLIC_SUPABASE_URL);
      const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      const secretKey = process.env.SUPABASE_SECRET_KEY;

      if (!publishableKey || publishableKey.length < 16 || !secretKey || secretKey.length < 16) {
        throw new Error(
          'ABORTED: Required Supabase credentials are missing in local test environment.',
        );
      }

      const baseAuthOpts = { autoRefreshToken: false, persistSession: false };
      adminClient = createClient<Database>(verifiedUrl, secretKey, { auth: baseAuthOpts });
      anonClient = createClient<Database>(verifiedUrl, publishableKey, { auth: baseAuthOpts });
      userAClient = createClient<Database>(verifiedUrl, publishableKey, { auth: baseAuthOpts });
      userBClient = createClient<Database>(verifiedUrl, publishableKey, { auth: baseAuthOpts });

      // Varredura prévia para limpar eventuais órfãos sintéticos de execução anterior interrompida
      await sweepSyntheticEphemeralUsers({
        adminClient,
        targetUrl: verifiedUrl,
      });

      const resA = await adminClient.auth.admin.createUser({
        email: emailUserA,
        password,
        email_confirm: true,
        app_metadata: buildEphemeralAppMetadata(),
      });
      if (resA.error || !resA.data.user) {
        throw new Error('Failed to provision synthetic ephemeral User A.');
      }
      userAId = resA.data.user.id;
      recordPendingEphemeralUser(userAId);

      const resB = await adminClient.auth.admin.createUser({
        email: emailUserB,
        password,
        email_confirm: true,
        app_metadata: buildEphemeralAppMetadata(),
      });
      if (resB.error || !resB.data.user) {
        throw new Error('Failed to provision synthetic ephemeral User B.');
      }
      userBId = resB.data.user.id;
      recordPendingEphemeralUser(userBId);
    });

    afterAll(async () => {
      if (hardTimeoutTimer) {
        clearTimeout(hardTimeoutTimer);
      }
      if (adminClient) {
        await sweepSyntheticEphemeralUsers({
          adminClient,
          targetUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
        });
      }
    });

    it('authenticates via GoTrue, executes atomic onboarding RPC, and enforces privacy & unverified age defaults', async () => {
      const loginA = await userAClient.auth.signInWithPassword({
        email: emailUserA,
        password,
      });
      expect(loginA.error).toBeNull();

      const loginB = await userBClient.auth.signInWithPassword({
        email: emailUserB,
        password,
      });
      expect(loginB.error).toBeNull();

      const onboardA = await adminClient.rpc('complete_account_onboarding_server', {
        p_actor_id: loginA.data.user!.id,
        p_username: usernameA,
        p_display_name: 'Ephemeral Adult A',
        p_declared_age_years: 21,
        p_terms_version: 'v1.0-test',
      });
      expect(onboardA.error).toBeNull();

      const onboardB = await adminClient.rpc('complete_account_onboarding_server', {
        p_actor_id: loginB.data.user!.id,
        p_username: usernameB,
        p_display_name: 'Ephemeral Minor B',
        p_declared_age_years: 15,
        p_terms_version: 'v1.0-test',
      });
      expect(onboardB.error).toBeNull();

      const { data: safetyA } = await userAClient
        .from('user_safety_settings')
        .select(
          'declared_age_tier, age_verification_status, real_money_purchases_allowed, rewarded_ads_allowed',
        )
        .eq('user_id', userAId)
        .single();

      expect(safetyA).toEqual({
        declared_age_tier: 'adult_18_plus',
        age_verification_status: 'unverified',
        real_money_purchases_allowed: false,
        rewarded_ads_allowed: false,
      });
    });

    it('enforces PostgREST RLS isolation across anon, User A, and User B, plus column-level UPDATE locks', async () => {
      const anonInitial = await anonClient
        .from('profiles')
        .select('id')
        .in('id', [userAId, userBId]);
      expect(anonInitial.data ?? []).toHaveLength(0);

      const anonSafety = await anonClient.from('user_safety_settings').select('user_id');
      expect(anonSafety.error).not.toBeNull();

      const selfUpdate = await userAClient
        .from('profiles')
        .update({ bio: 'Ephemeral bio', visibility: 'public' })
        .eq('id', userAId)
        .select('visibility, bio')
        .single();
      expect(selfUpdate.error).toBeNull();
      expect(selfUpdate.data?.visibility).toBe('public');

      const anonAfter = await anonClient
        .from('profiles')
        .select('id')
        .in('id', [userAId, userBId]);
      expect(anonAfter.data?.map((r) => r.id)).toEqual([userAId]);

      const idorAttempt = await userAClient
        .from('profiles')
        .update({ display_name: 'Hacked By A' })
        .eq('id', userBId)
        .select('id');
      expect(idorAttempt.data ?? []).toHaveLength(0);

      const colProtected = await userAClient
        .from('profiles')
        .update({ is_suspended: true })
        .eq('id', userAId);
      expect(colProtected.error).not.toBeNull();

      const roleEscalation = await userAClient
        .from('user_roles')
        .insert({ user_id: userAId, role: 'admin' });
      expect(roleEscalation.error).not.toBeNull();

      const crossSafety = await userAClient
        .from('user_safety_settings')
        .select('user_id')
        .eq('user_id', userBId);
      expect(crossSafety.data ?? []).toHaveLength(0);

      const userAudit = await userAClient.from('audit_logs').select('id');
      expect(userAudit.data ?? []).toHaveLength(0);
    });

    it('verifies clean LGPD cascade deletion while preserving immutable anonymized audit_logs', async () => {
      const delA = await adminClient.auth.admin.deleteUser(userAId);
      expect(delA.error).toBeNull();
      unrecordCleanedEphemeralUser(userAId);

      const { data: leftoverProfile } = await adminClient
        .from('profiles')
        .select('id')
        .eq('id', userAId);
      const { data: leftoverSafety } = await adminClient
        .from('user_safety_settings')
        .select('user_id')
        .eq('user_id', userAId);

      expect(leftoverProfile ?? []).toHaveLength(0);
      expect(leftoverSafety ?? []).toHaveLength(0);

      // Apenas consulta de leitura em audit_logs: preserva integralmente a imutabilidade append-only
      const { data: anonymizedLog } = await adminClient
        .from('audit_logs')
        .select('actor_user_id, actor_anonymized_hash, action')
        .eq('target_id', userAId)
        .single();

      expect(anonymizedLog?.actor_user_id).toBeNull();
      expect(anonymizedLog?.actor_anonymized_hash).toHaveLength(64);
    });
  },
);
