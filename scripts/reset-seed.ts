// npm run db:reset-seed  -- TRUNCATE + deterministic seed in ONE transaction (seed-plan section 12, ADR-003 D-13).
//
// Target database, in order: NETLIFY_DB_URL, then .netlify/state.json (written by `astro dev`).
// A non-local host is refused unless --remote is given. With --remote (or any non-local host) the seed uses the
// 'deployed' credential branch: demo.admin gets DEMO_ADMIN_PASSWORD (at least 16 characters) or is created inactive.
// Passwords are never printed; only the database host is.
//
// Production safety (added 2026-12-02):
//   --check            read-only: report target host/database, migration status and row counts; writes nothing.
//   --allow-overwrite  required (with --remote) when the target already contains ANY rows in the tables a reset
//                      truncates (incl. audit_log, login_attempt, session); otherwise a remote reset refuses.
//   --init             insert-only first-time initialization: no TRUNCATE, settings untouched; preserves existing
//                      audit_log / login_attempt / session rows. Refuses unless all seeded tables are empty and unused.
import { existsSync, readFileSync } from 'node:fs';
import postgres from 'postgres';
import { resetAndSeed, initReadiness } from '../src/lib/seed/index.ts';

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
  let readiness: Awaited<ReturnType<typeof initReadiness>> | null = null;
  if (t.settings) {
    const [c] = await sql<{ users: number; shipments: number; receipts: number; audit_log: number; login_attempt: number; session: number }[]>`
      SELECT (SELECT count(*)::int FROM app_user) AS users, (SELECT count(*)::int FROM shipment) AS shipments,
             (SELECT count(*)::int FROM receipt) AS receipts, (SELECT count(*)::int FROM audit_log) AS audit_log,
             (SELECT count(*)::int FROM login_attempt) AS login_attempt, (SELECT count(*)::int FROM session) AS session`;
    counts = c;
    readiness = await initReadiness(sql);
  }
  // Fingerprint that this is the ManufacturingOpsTeam schema (not some other app's database).
  const [fp] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN ('shipment','packaging_error','inventory_transaction','cycle_count','app_user','setting')`;
  return { database: db.name, version: db.ver, schemaPresent: !!t.settings, appliedMigrations: applied, counts, readiness, isOpsSchema: fp.n === 6 };
}

try {
  const info = await inspect();
  console.log(`Target host "${host}", database "${info.database}" (Postgres ${info.version}), ${remote ? 'REMOTE' : 'local'}.`);
  console.log(`Schema present: ${info.schemaPresent ? 'yes' : 'NO'}; applied migrations: ${info.appliedMigrations.length ? info.appliedMigrations.join(', ') : '(none recorded)'}.`);
  console.log(`ManufacturingOpsTeam schema fingerprint: ${info.isOpsSchema ? 'MATCH (6/6 core tables)' : 'NO MATCH'}.`);
  if (info.counts) console.log(`Current rows: ${JSON.stringify(info.counts)}`);
  const resetWouldErase = !!info.counts && Object.values(info.counts).some((n) => n > 0);
  if (info.counts) {
    console.log(`A full reset (--allow-overwrite) would ${resetWouldErase ? 'ERASE existing rows listed above (incl. audit_log/login_attempt/session)' : 'not erase any rows'}.`);
  }
  if (info.readiness) {
    const ok = !Object.keys(info.readiness.nonEmpty).length && !info.readiness.usedIdentity.length;
    console.log(`Insert-only --init: ${ok ? 'SAFE (all seeded tables empty and unused; audit_log/login_attempt/session preserved)' : 'NOT POSSIBLE'}.`);
    if (Object.keys(info.readiness.nonEmpty).length) console.log(`  non-empty seeded tables: ${JSON.stringify(info.readiness.nonEmpty)}`);
    if (info.readiness.usedIdentity.length) console.log(`  identity counters already used: ${info.readiness.usedIdentity.join(', ')}`);
  }
  if (!info.isOpsSchema) {
    console.error('Refusing: this database does not look like the ManufacturingOpsTeam schema.');
    process.exit(1);
  }
  if (process.argv.includes('--check')) {
    console.log('--check: read-only inspection complete; nothing was written.');
    process.exit(0);
  }
  if (!info.schemaPresent) {
    console.error('Refusing to seed: the schema is missing. Apply migrations first (for production: redeploy so Netlify applies them).');
    process.exit(1);
  }
  const initialize = process.argv.includes('--init');
  if (initialize && process.argv.includes('--allow-overwrite')) {
    console.error('Use either --init (insert-only) or --allow-overwrite (full reset), not both.');
    process.exit(1);
  }
  if (initialize && info.readiness && (Object.keys(info.readiness.nonEmpty).length || info.readiness.usedIdentity.length)) {
    console.error('Refusing --init: the seeded tables are not empty/unused (see above). Nothing was written.');
    process.exit(1);
  }
  if (!initialize && remote && resetWouldErase && !process.argv.includes('--allow-overwrite')) {
    console.error('Refusing to reset: the remote database already contains rows that a reset would erase. Use --init for an insert-only first load, or --allow-overwrite only if you intend to replace everything.');
    process.exit(1);
  }
  console.log(`${initialize ? 'Initializing (insert-only)' : 'Resetting and seeding'} database on host "${host}" (${remote ? 'remote/deployed credential mode' : 'local credential mode'}) ...`);
  const s = await resetAndSeed(
    sql,
    { remote, env: process.env, nowIso: new Date().toISOString(), actorUserId: null, initialize },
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
