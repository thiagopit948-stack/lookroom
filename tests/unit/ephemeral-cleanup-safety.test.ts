import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@/lib/supabase/database.types';
import {
  assertAuthorizedDevTarget,
  AUTHORIZED_DEV_SUPABASE_URL,
  buildEphemeralAppMetadata,
  isVerifiedSyntheticEphemeralUser,
  recordPendingEphemeralUser,
  sweepSyntheticEphemeralUsers,
} from '../integration/ephemeral-rls-cleanup';

describe('Real RLS Ephemeral Account Target Guard & Crash-Recovery Sweeper Safety', () => {
  it('blocks any Supabase URL outside tvmhswzivyayvcnrpxxc', () => {
    expect(assertAuthorizedDevTarget(AUTHORIZED_DEV_SUPABASE_URL)).toBe(
      AUTHORIZED_DEV_SUPABASE_URL,
    );

    expect(() => assertAuthorizedDevTarget(undefined)).toThrow(/ABORTED/);
    expect(() =>
      assertAuthorizedDevTarget('https://jmogtvxmtqkpwmjkxxbq.supabase.co'),
    ).toThrow(/strictly restricted to project tvmhswzivyayvcnrpxxc/);
    expect(() =>
      assertAuthorizedDevTarget('https://production-lookroom.supabase.co'),
    ).toThrow(/strictly restricted to project tvmhswzivyayvcnrpxxc/);
    expect(() =>
      assertAuthorizedDevTarget('http://tvmhswzivyayvcnrpxxc.supabase.co'),
    ).toThrow(/strictly restricted to project tvmhswzivyayvcnrpxxc/);
  });

  it('requires BOTH synthetic .invalid email AND server-stamped app_metadata before classifying a user as ephemeral', () => {
    const validSynthetic = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'ephemeral-rls-a1b2c3d4-a@lookroom2.invalid',
      app_metadata: buildEphemeralAppMetadata(),
    };
    expect(isVerifiedSyntheticEphemeralUser(validSynthetic)).toBe(true);

    // Usuário real nunca é classificado como efêmero, mesmo que tivesse metadata
    expect(
      isVerifiedSyntheticEphemeralUser({
        id: '22222222-2222-4222-8222-222222222222',
        email: 'creator@gmail.com',
        app_metadata: buildEphemeralAppMetadata(),
      }),
    ).toBe(false);

    // E-mail parecido sem o carimbo administrativo app_metadata nunca é tocado
    expect(
      isVerifiedSyntheticEphemeralUser({
        id: '33333333-3333-4333-8333-333333333333',
        email: 'ephemeral-rls-a1b2c3d4-a@lookroom2.invalid',
        app_metadata: {},
      }),
    ).toBe(false);
  });

  it('recovers and deletes ONLY verified synthetic orphans from interrupted runs without touching real accounts', async () => {
    const tempJournal = path.join(
      os.tmpdir(),
      `lookroom2-journal-test-${Date.now()}.json`,
    );

    const syntheticOrphan = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      email: 'ephemeral-rls-deadbeef-a@lookroom2.invalid',
      app_metadata: buildEphemeralAppMetadata(),
    };
    const realDeveloperAccount = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      email: 'dev@lookroom.com.br',
      app_metadata: { provider: 'email' },
    };

    // Simula que um processo anterior morreu deixando tanto um ID sintético quanto um ID real no journal
    recordPendingEphemeralUser(syntheticOrphan.id, tempJournal);
    recordPendingEphemeralUser(realDeveloperAccount.id, tempJournal);

    const deleteUserMock = vi.fn().mockResolvedValue({ data: {}, error: null });
    const getUserByIdMock = vi.fn().mockImplementation(async (id: string) => {
      if (id === syntheticOrphan.id) return { data: { user: syntheticOrphan }, error: null };
      if (id === realDeveloperAccount.id)
        return { data: { user: realDeveloperAccount }, error: null };
      return { data: { user: null }, error: null };
    });

    const mockAdmin = {
      auth: {
        admin: {
          getUserById: getUserByIdMock,
          listUsers: vi.fn().mockResolvedValue({
            data: { users: [syntheticOrphan, realDeveloperAccount] },
            error: null,
          }),
          deleteUser: deleteUserMock,
        },
      },
    } as unknown as SupabaseClient<Database>;

    const result = await sweepSyntheticEphemeralUsers({
      adminClient: mockAdmin,
      targetUrl: AUTHORIZED_DEV_SUPABASE_URL,
      journalPath: tempJournal,
    });

    // Deleta exclusivamente o órfão sintético e ignora a conta real
    expect(result.deletedUserIds).toEqual([syntheticOrphan.id]);
    expect(result.skippedCount).toBe(1);
    expect(deleteUserMock).toHaveBeenCalledTimes(1);
    expect(deleteUserMock).toHaveBeenCalledWith(syntheticOrphan.id);
    expect(fs.existsSync(tempJournal)).toBe(false);
  });
});
