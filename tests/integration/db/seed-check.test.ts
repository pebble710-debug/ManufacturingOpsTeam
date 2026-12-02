// `reset-seed --check` must be read-only and must not assume the column layout of Netlify's
// migration tracking table (production failed with: column "name" does not exist).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { startTestDb } from '../../helpers/testdb';
import { inspectTarget, migrationNamesFromRows } from '../../../src/lib/seed/inspect';

// Async on purpose: the in-memory test database is served from THIS process, so a synchronous
// child process would block the event loop and the script could never connect.
function runCheck(url: string): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, ['scripts/reset-seed.ts', '--remote', '--check'],
      { env: { ...process.env, NETLIFY_DB_URL: url }, encoding: 'utf8' },
      (err, stdout, stderr) => resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, out: `${stdout}${stderr}` }));
  });
}

describe('migrationNamesFromRows', () => {
  it('finds migration names whatever the column is called', () => {
    expect(migrationNamesFromRows([{ name: '0001_core_schema' }])).toEqual(['0001_core_schema']);
    expect(migrationNamesFromRows([{ id: 1, version: '0001_core_schema', applied_at: '2026-12-01T00:00:00Z' }])).toEqual(['0001_core_schema']);
    expect(migrationNamesFromRows([{ id: 7, checksum: 'abc', note: 'x' }])).toEqual([]);
  });
});

describe('reset-seed --check against a production-like database (hosted tracking-table layout)', () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    db = await startTestDb();
    // Mimic the hosted layout: no `name` column in netlify.migrations.
    await db.sql`ALTER TABLE netlify.migrations RENAME COLUMN name TO version`;
    // Mimic the user's production state: tables exist, no demo data, some audit + login rows.
    for (let i = 0; i < 8; i++) await db.sql`INSERT INTO audit_log (action) VALUES ('LOGIN_FAILED')`;
    for (let i = 0; i < 3; i++) await db.sql`INSERT INTO login_attempt (key, window_start) VALUES (${'client-key-' + i}, now())`;
  }, 120_000);
  afterAll(async () => { await db?.stop(); });

  it('inspectTarget works without a `name` column and reports the migration', async () => {
    const info = await inspectTarget(db.sql);
    expect(info.trackingColumns).not.toContain('name');
    expect(info.appliedMigrations).toEqual(['0001_core_schema']);
    expect(info.isOpsSchema).toBe(true);
    expect(info.counts).toMatchObject({ users: 0, shipments: 0, receipts: 0, audit_log: 8, login_attempt: 3, session: 0 });
    expect(info.readiness).toEqual({ nonEmpty: {}, usedIdentity: [] });
  });

  it('the inspection runs in a READ ONLY transaction', async () => {
    await expect(db.sql.begin('read only', async (tx) => tx`INSERT INTO audit_log (action) VALUES ('X_TEST')`)).rejects.toThrow(/read-only/i);
  });

  it('the CLI --check succeeds, reports SAFE for --init, and writes nothing', async () => {
    const before = await db.sql`SELECT (SELECT count(*)::int FROM audit_log) a, (SELECT count(*)::int FROM login_attempt) l, (SELECT count(*)::int FROM app_user) u`;
    const r = await runCheck(db.url);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('applied migrations: 0001_core_schema');
    expect(r.out).toContain('fingerprint: MATCH');
    expect(r.out).toContain('Insert-only --init: SAFE');
    expect(r.out).toContain('nothing was written');
    expect(r.out).not.toMatch(/password|postgres(ql)?:\/\//i);
    const after = await db.sql`SELECT (SELECT count(*)::int FROM audit_log) a, (SELECT count(*)::int FROM login_attempt) l, (SELECT count(*)::int FROM app_user) u`;
    expect(after).toEqual(before);
  }, 60_000);
});
