// npm run db:reset-seed  -- TRUNCATE + deterministic seed in ONE transaction (seed-plan section 12, ADR-003 D-13).
//
// Target database, in order: NETLIFY_DB_URL, then .netlify/state.json (written by `astro dev`).
// A non-local host is refused unless --remote is given. With --remote (or any non-local host) the seed uses the
// 'deployed' credential branch: demo.admin gets DEMO_ADMIN_PASSWORD (at least 16 characters) or is created inactive.
// Passwords are never printed; only the database host is.
//
// Production safety (added 2026-12-02):
//   --check            read-only: report target host/database, migration status and row counts; writes nothing.
//   --allow-overwrite  required (with --remote) when the target already contains demo/business data;
//                      without it a remote run refuses, so a populated production database is never wiped by accident.
import { existsSync, readFileSync } from 'node:fs';
import postgres from 'postgres';
import { resetAndSeed } from '../src/lib/seed/index.ts';

function resolveUrl(): string {
  const fromEnv = process.env.NETLIFY_DB_URL;
  if (fromEnv) return fromEnv;
  if (existsSync('.netlify/state.json')) {
    const state = JSON.parse(readFileSync('.netlify/state.json', 'utf8')) as { dbConnectionString?: string };
    if (state.dbConnectionString) return state.dbConnectionString;
  }
  console.error('No database found. Start the local emulator first (`npm run dev`) or set NETLIFY_DB_URL.');
  process.exit(1);
}

const url = resolveUrl();
const host = new URL(url).hostname;
const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
const remoteFlag = process.argv.includes('--remote');
if (!isLocal && !remoteFlag) {
  console.error(`Refusing to reset non-local host "${host}" without --remote.`);
  process.exit(1);
}
const remote = remoteFlag || !isLocal;
if (!remote) process.env.APP_ENV = 'local';

const sql = postgres(url, { max: 1, onnotice: () => {} });

/** Read-only inspection of the target. Never prints credentials. */
async function inspect() {
  const [db] = await sql<{ name: string; ver: string }[]>`SELECT current_database() AS name, current_setting('server_version') AS ver`;
  const [t] = await sql<{ settings: string | null; tracking: string | null }[]>`
    SELECT to_regclass('public.setting')::text AS settings, to_regclass('netlify.migrations')::text AS tracking`;
  const applied = t.tracking ? (await sql<{ name: string }[]>`SELECT name FROM netlify.migrations ORDER BY name`).map((r) => r.name) : [];
  let counts: Record<string, number> | null = null;
  if (t.settings) {
    const [c] = await sql<{ users: number; shipments: number; receipts: number }[]>`
      SELECT (SELECT count(*)::int FROM app_user) AS users, (SELECT count(*)::int FROM shipment) AS shipments,
             (SELECT count(*)::int FROM receipt) AS receipts`;
    counts = c;
  }
  return { database: db.name, version: db.ver, schemaPresent: !!t.settings, appliedMigrations: applied, counts };
}

try {
  const info = await inspect();
  console.log(`Target host "${host}", database "${info.database}" (Postgres ${info.version}), ${remote ? 'REMOTE' : 'local'}.`);
  console.log(`Schema present: ${info.schemaPresent ? 'yes' : 'NO'}; applied migrations: ${info.appliedMigrations.length ? info.appliedMigrations.join(', ') : '(none recorded)'}.`);
  if (info.counts) console.log(`Current rows: ${JSON.stringify(info.counts)}`);
  if (process.argv.includes('--check')) {
    console.log('--check: read-only inspection complete; nothing was written.');
    process.exit(0);
  }
  if (!info.schemaPresent) {
    console.error('Refusing to seed: the schema is missing. Apply migrations first (for production: redeploy so Netlify applies them).');
    process.exit(1);
  }
  const populated = !!info.counts && (info.counts.users > 0 || info.counts.shipments > 0 || info.counts.receipts > 0);
  if (remote && populated && !process.argv.includes('--allow-overwrite')) {
    console.error('Refusing to reset: the remote database already contains data. Re-run with --allow-overwrite only if you intend to replace it.');
    process.exit(1);
  }
  console.log(`Seeding database on host "${host}" (${remote ? 'remote/deployed credential mode' : 'local credential mode'}) ...`);
  const s = await resetAndSeed(
    sql,
    { remote, env: process.env, nowIso: new Date().toISOString(), actorUserId: null },
    () => performance.now(),
  );
  console.log(`done in ${(s.elapsedMs / 1000).toFixed(1)} s; checksum ${s.checksum}; demo.admin: ${s.admin}`);
  console.log('rows:', JSON.stringify(s.counts));
  console.log('stories:', JSON.stringify(s.meta.stories));
  const warn = Object.entries(s.meta.calibration).filter(([k]) => k.startsWith('WARN'));
  if (warn.length) console.warn('calibration warnings:', JSON.stringify(warn));
} catch (err) {
  console.error('seed failed (transaction rolled back):', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
