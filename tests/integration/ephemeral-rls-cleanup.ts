import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export const AUTHORIZED_DEV_PROJECT_REF = 'tvmhswzivyayvcnrpxxc' as const;
export const AUTHORIZED_DEV_SUPABASE_URL =
  `https://${AUTHORIZED_DEV_PROJECT_REF}.supabase.co` as const;
export const EPHEMERAL_SUITE_TAG = 'proc_2_7_rls' as const;

export const EPHEMERAL_EMAIL_REGEX =
  /^ephemeral-rls-[0-9a-f]{8}-[ab]@lookroom2\.invalid$/;

const JOURNAL_FILE_PATH = path.resolve(
  process.cwd(),
  '.supabase',
  'ephemeral-rls-journal.json',
);

interface EphemeralJournalData {
  readonly projectRef: typeof AUTHORIZED_DEV_PROJECT_REF;
  readonly pendingUserIds: string[];
}

/**
 * Trava rígida de destino: recusa qualquer execução fora de `tvmhswzivyayvcnrpxxc`.
 * Não interpola valores sensíveis em mensagens de erro.
 */
export function assertAuthorizedDevTarget(rawUrl: string | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('ABORTED: NEXT_PUBLIC_SUPABASE_URL is not set.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('ABORTED: Invalid NEXT_PUBLIC_SUPABASE_URL format.');
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== `${AUTHORIZED_DEV_PROJECT_REF}.supabase.co` ||
    rawUrl.replace(/\/$/, '') !== AUTHORIZED_DEV_SUPABASE_URL
  ) {
    throw new Error(
      `ABORTED: Real RLS operations are strictly restricted to project ${AUTHORIZED_DEV_PROJECT_REF}.`,
    );
  }

  return AUTHORIZED_DEV_SUPABASE_URL;
}

/**
 * Dupla trava de identificação: uma conta só é reconhecida como efêmera de teste se
 * possuir SIMULTANEAMENTE o e-mail sintético `.invalid` E os carimbos `app_metadata`
 * graváveis exclusivamente via Admin API.
 */
export function isVerifiedSyntheticEphemeralUser(
  candidate: Pick<User, 'id' | 'email' | 'app_metadata'> | null | undefined,
): boolean {
  if (!candidate || !candidate.id || typeof candidate.email !== 'string') {
    return false;
  }

  if (!EPHEMERAL_EMAIL_REGEX.test(candidate.email)) {
    return false;
  }

  const appMeta = candidate.app_metadata as Record<string, unknown> | undefined;
  return (
    appMeta?.lookroom_ephemeral_rls_test === true &&
    appMeta?.suite === EPHEMERAL_SUITE_TAG
  );
}

export function buildEphemeralAppMetadata() {
  return {
    lookroom_ephemeral_rls_test: true,
    suite: EPHEMERAL_SUITE_TAG,
    project_ref: AUTHORIZED_DEV_PROJECT_REF,
  } as const;
}

function readJournal(journalPath: string = JOURNAL_FILE_PATH): string[] {
  try {
    if (!fs.existsSync(journalPath)) {
      return [];
    }
    const raw = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as Partial<EphemeralJournalData>;
    if (
      raw.projectRef !== AUTHORIZED_DEV_PROJECT_REF ||
      !Array.isArray(raw.pendingUserIds)
    ) {
      return [];
    }
    return raw.pendingUserIds.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

function writeJournal(userIds: readonly string[], journalPath: string = JOURNAL_FILE_PATH): void {
  const uniqueIds = Array.from(new Set(userIds));
  if (uniqueIds.length === 0) {
    if (fs.existsSync(journalPath)) {
      fs.unlinkSync(journalPath);
    }
    return;
  }

  fs.mkdirSync(path.dirname(journalPath), { recursive: true });
  const payload: EphemeralJournalData = {
    projectRef: AUTHORIZED_DEV_PROJECT_REF,
    pendingUserIds: uniqueIds,
  };
  fs.writeFileSync(journalPath, JSON.stringify(payload, null, 2), 'utf8');
}

export function recordPendingEphemeralUser(
  userId: string,
  journalPath: string = JOURNAL_FILE_PATH,
): void {
  const current = readJournal(journalPath);
  current.push(userId);
  writeJournal(current, journalPath);
}

export function unrecordCleanedEphemeralUser(
  userId: string,
  journalPath: string = JOURNAL_FILE_PATH,
): void {
  const current = readJournal(journalPath).filter((id) => id !== userId);
  writeJournal(current, journalPath);
}

/**
 * Varredura segura de recuperação contra interrupções abruptas (antes do `afterAll`).
 * Inspeciona o journal local + listagem administrativa, removendo EXCLUSIVAMENTE contas
 * que passem em `isVerifiedSyntheticEphemeralUser`. Nunca altera `public.audit_logs`.
 */
export async function sweepSyntheticEphemeralUsers(params: {
  readonly adminClient: SupabaseClient<Database>;
  readonly targetUrl: string | undefined;
  readonly journalPath?: string;
}): Promise<{ readonly deletedUserIds: readonly string[]; readonly skippedCount: number }> {
  assertAuthorizedDevTarget(params.targetUrl);
  const journalPath = params.journalPath ?? JOURNAL_FILE_PATH;

  const candidateMap = new Map<string, Pick<User, 'id' | 'email' | 'app_metadata'>>();

  // 1. Verifica IDs pendentes deixados em journal local por eventual execução interrompida
  const journalIds = readJournal(journalPath);
  for (const id of journalIds) {
    const { data } = await params.adminClient.auth.admin.getUserById(id);
    if (data?.user) {
      candidateMap.set(data.user.id, data.user);
    }
  }

  // 2. Complementa com varredura administrativa para capturar órfãos mesmo sem arquivo journal
  const { data: listed } = await params.adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 100,
  });
  for (const user of listed?.users ?? []) {
    candidateMap.set(user.id, user);
  }

  const deletedUserIds: string[] = [];
  let skippedCount = 0;

  for (const candidate of candidateMap.values()) {
    if (!isVerifiedSyntheticEphemeralUser(candidate)) {
      skippedCount += 1;
      continue;
    }

    const { error } = await params.adminClient.auth.admin.deleteUser(candidate.id);
    if (!error) {
      deletedUserIds.push(candidate.id);
    }
  }

  // Limpa do journal todos os IDs já processados/inexistentes
  const remainingIds: string[] = [];
  for (const id of journalIds) {
    if (!deletedUserIds.includes(id)) {
      const { data } = await params.adminClient.auth.admin.getUserById(id);
      if (data?.user && isVerifiedSyntheticEphemeralUser(data.user)) {
        remainingIds.push(id);
      }
    }
  }
  writeJournal(remainingIds, journalPath);

  return { deletedUserIds, skippedCount };
}
