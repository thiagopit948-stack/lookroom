import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { Database } from '@/lib/supabase/database.types';
import {
  assertAuthorizedDevTarget,
  sweepSyntheticEphemeralUsers,
} from './ephemeral-rls-cleanup';

const shouldSweepOnly = process.env.RUN_EPHEMERAL_CLEANUP_ONLY === 'true';

describe.runIf(shouldSweepOnly)(
  'Standalone Crash-Recovery Sweeper — lookroom2-dev (tvmhswzivyayvcnrpxxc)',
  () => {
    it('removes exclusively verified synthetic ephemeral test accounts left by interrupted runs', async () => {
      const verifiedUrl = assertAuthorizedDevTarget(process.env.NEXT_PUBLIC_SUPABASE_URL);
      const secretKey = process.env.SUPABASE_SECRET_KEY;

      if (!secretKey || secretKey.length < 16) {
        throw new Error('ABORTED: Missing SUPABASE_SECRET_KEY in local environment.');
      }

      const adminClient = createClient<Database>(verifiedUrl, secretKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const result = await sweepSyntheticEphemeralUsers({
        adminClient,
        targetUrl: verifiedUrl,
      });

      expect(Array.isArray(result.deletedUserIds)).toBe(true);
    });
  },
);
