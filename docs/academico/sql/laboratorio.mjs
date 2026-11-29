import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

const sql = (name) => readFile(new URL(name, import.meta.url), 'utf8');
const migrations = new URL('../../../supabase/migrations/', import.meta.url);
const db = new PGlite();
const outputs = new Map();

function table(rows, fields) {
  const lines = [fields.map(({ name }) => name), ...rows.map(Object.values)];
  const widths = lines[0].map((_, i) => Math.max(...lines.map((line) => String(line[i]).length)));
  const format = (line) => line.map((value, i) => String(value).padEnd(widths[i])).join(' | ').trimEnd();
  return [format(lines[0]), widths.map((width) => '-'.repeat(width)).join('-+-'),
    ...lines.slice(1).map(format), `(${rows.length} linhas)`].join('\n');
}

try {
  // Contratos mínimos de Auth e Storage, equivalentes aos usados nos testes locais.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE ROLE supabase_auth_admin;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon, service_role;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, is_anonymous boolean DEFAULT false);
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT current_setting('request.jwt.claims', true)::jsonb $$;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT (auth.jwt()->>'sub')::uuid $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects (bucket_id text, name text);
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1, '/') $$;
    SET TIME ZONE 'UTC';
  `);
  const files = (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort();
  for (const file of files) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  await db.exec(await sql('seed.sql'));
  const [{ version }] = (await db.query('SELECT version()')).rows;
  const [{ total, visiveis }] = (await db.query(`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE NOT is_hidden_by_moderation)::int AS visiveis
    FROM public.posts
  `)).rows;
  assert.equal(total, 50000);
  assert.equal(visiveis, 45000);

  const actor = 'aaaaaaaa-1111-4111-8111-111111111111';
  const path = actor + '/aaaaaaaa-1111-4111-8111-111111111112.webp';
  await db.query("INSERT INTO storage.objects (bucket_id, name) VALUES ('look-media-validated', $1)", [path]);
  await db.exec('SET ROLE service_role');
  const originalCaption = 'Look fictício para a defesa';
  const updatedCaption = 'Look fictício revisado para a defesa';
  const [{ id }] = (await db.query('SELECT public.create_validated_look_post($1, $2, $3::jsonb, $4::text[]) AS id', [
    actor, originalCaption, JSON.stringify([{ storagePath: path, mimeType: 'image/webp', width: 128, height: 128, byteSize: 100 }]),
    ['pinkdream'],
  ])).rows;
  await db.exec('RESET ROLE');
  const read = () => db.query('SELECT caption FROM public.posts WHERE id = $1 AND author_id = $2', [id, actor]);
  const created = (await read()).rows;
  assert.deepEqual(created, [{ caption: originalCaption }]);
  await db.exec('SET ROLE service_role');
  await db.query('SELECT public.update_owned_look_post($1, $2, $3, $4::text[])', [actor, id, updatedCaption, ['lacos']]);
  await db.exec('RESET ROLE');
  const edited = (await read()).rows;
  assert.deepEqual(edited, [{ caption: updatedCaption }]);
  await db.exec('SET ROLE service_role');
  const [{ paths }] = (await db.query('SELECT public.delete_owned_look_post($1, $2) AS paths', [actor, id])).rows;
  assert.deepEqual(paths, [path]);
  await db.exec('RESET ROLE');
  const deleted = (await read()).rows;
  assert.deepEqual(deleted, []);
  outputs.set('E2-CRUD-laboratorio.txt', [
    version,
    'CRUD das RPCs no PGlite. Metadados de Storage fictícios. Leitura SQL administrativa.',
    `posts.id: ${id}`,
    `Após criação e nova consulta: ${created[0].caption}`,
    `Após edição e nova consulta: ${edited[0].caption}`,
    `Após exclusão e nova consulta: ${deleted.length} linhas`,
    `Caminho retornado pela RPC para limpeza: ${paths[0]}`,
    '',
  ].join('\n'));

  for (const name of ['01-looks-com-autoria.sql', '02-looks-por-hashtag.sql']) {
    const query = await sql(name);
    const { rows, fields } = await db.query(query);
    assert.equal(rows.length, name.startsWith('01') ? 5 : 2);
    outputs.set('E3-' + name.replace(/\.sql$/, '.txt'), `${query.trim()}\n\n${table(rows, fields)}\n`);
  }

  const [{ indexdef }] = (await db.query(`
    SELECT indexdef FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'posts' AND indexname = 'posts_feed_cursor_idx'
  `)).rows;
  const query = await sql('03-feed-explain.sql');
  const explain = 'EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)\n' + query;
  const metadata = `${version}\nPGlite em memória | UTC | ${total} posts fictícios, ${visiveis} não ocultos\n`;
  await db.exec('BEGIN; DROP INDEX public.posts_feed_cursor_idx; ANALYZE public.posts;');
  const before = await db.query(explain);
  const original = await db.query(query);
  await db.exec(indexdef);
  const after = await db.query(explain);
  const optimized = await db.query(query);
  assert.equal(original.rows.length, 12);
  assert.deepEqual(original.rows, optimized.rows);
  await db.exec('ROLLBACK');

  for (const [phase, plan] of [['antes', before], ['depois', after]]) {
    const lines = plan.rows.map((row) => row['QUERY PLAN']).join('\n');
    outputs.set(`E4-explain-${phase}.txt`, `${metadata}\n${explain.trim()}\n\n${lines}\n`);
  }
  outputs.set('E4-metadados.txt', `${metadata}\nMigrations aplicadas:\n${files.join('\n')}\n\n${indexdef};\n\nAs mesmas 12 linhas retornaram nas duas fases.\n`);

  const destination = process.argv[2]
    ? resolve(process.argv[2])
    : await mkdtemp(join(tmpdir(), 'lookroom-sql-'));
  await mkdir(destination, { recursive: true });
  for (const [name, content] of outputs) {
    await writeFile(resolve(destination, name), content);
  }
  console.log(`${files.length} migrations validadas. ${outputs.size} evidências SQL gravadas em ${destination}`);
} catch (error) {
  console.error(error.message);
  if (error.where) console.error(error.where);
  process.exitCode = 1;
} finally {
  await db.close();
}
