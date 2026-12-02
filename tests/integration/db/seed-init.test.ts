// Insert-only first-time initialization (--init) for production (2026-12-02).
// Reproduces the production state found by the user: migrations applied, no demo data, but some
// audit_log and login_attempt rows already present. Those rows must be preserved.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb } from '../../helpers/testdb';
import { resetAndSeed, initReadiness } from '../../../src/lib/seed/index';
import { loginWithPassword } from '../../../src/lib/services/auth';
import type { Sql } from '../../../src/lib/db';

const FAST = { log2N: 10, r: 8, p: 1 };
const PINNED_CHECKSUM = '2f9e05673e717b456f92bf7d947115a3';
const ADMIN_PW = 'Init-Test-Admin-Password-0001';

async function count(sql: Sql, t: string): Promise<number> {
  const [r] = await sql`SELECT count(*)::int AS n FROM ${sql(t)}`;
  return (r as { n: number }).n;
}

describe('seed --init (insert-only) on a fresh production-like database', () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let auditIdsBefore: number[] = [];

  beforeAll(async () => {
    db = await startTestDb();
    for (let i = 0; i < 8; i++) {
      await db.sql`INSERT INTO audit_log (user_id, action, changes) VALUES (NULL, 'LOGIN_FAILED', ${db.sql.json({ username: 'unknown' } as never)})`;
    }
    for (let i = 0; i < 3; i++) {
      await db.sql`INSERT INTO login_attempt (key, window_start, fail_count) VALUES (${'client-key-' + i}, now(), 1)`;
    }
    auditIdsBefore = (await db.sql`SELECT id::int AS id FROM audit_log ORDER BY id`).map((r) => (r as { id: number }).id);
  }, 120_000);
  afterAll(async () => { await db?.stop(); });

  it('reports the database as safe for --init', async () => {
    const r = await initReadiness(db.sql);
    expect(r.nonEmpty).toEqual({});
    expect(r.usedIdentity).toEqual([]);
  });

  it('loads the full demo data set without touching audit_log, login_attempt or settings', async () => {
    const [before] = await db.sql`SELECT md5(string_agg(key || '=' || coalesce(value, ''), ';' ORDER BY key)) AS h FROM setting WHERE key <> 'last_demo_reset_at'`;
    const s = await resetAndSeed(db.sql, { remote: true, env: { DEMO_ADMIN_PASSWORD: ADMIN_PW }, initialize: true, scryptParams: FAST });

    expect(s.counts.app_user).toBe(7);
    expect(s.counts.shipment).toBe(300);
    expect(s.counts.receipt).toBe(150);
    expect(s.counts.packaging_error).toBe(21);
    expect(s.counts.inventory_transaction).toBeGreaterThan(0);
    expect(s.checksum).toBe(PINNED_CHECKSUM); // identical data set to the normal seed
    expect(s.admin).toBe('active');

    // Pre-existing rows preserved; one DEMO_INIT audit row appended.
    const ids = (await db.sql`SELECT id::int AS id FROM audit_log WHERE action = 'LOGIN_FAILED' ORDER BY id`).map((r) => (r as { id: number }).id);
    expect(ids).toEqual(auditIdsBefore);
    expect(await count(db.sql, 'audit_log')).toBe(9);
    const [init] = await db.sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'DEMO_INIT'`;
    expect((init as { n: number }).n).toBe(1);
    expect(await count(db.sql, 'login_attempt')).toBe(3);

    // Config settings were not reset (only the last_demo_reset_at system timestamp may change).
    const [after] = await db.sql`SELECT md5(string_agg(key || '=' || coalesce(value, ''), ';' ORDER BY key)) AS h FROM setting WHERE key <> 'last_demo_reset_at'`;
    expect((after as { h: string }).h).toBe((before as { h: string }).h);
  }, 120_000);

  it('demo.supervisor can authenticate; demo.admin only with the supplied password', async () => {
    const sup = await loginWithPassword({ username: 'demo.supervisor', password: 'Demo-Supervisor-2026', clientKey: '203.0.113.10' }, { sql: db.sql });
    expect(sup.ok).toBe(true);
    const admin = await loginWithPassword({ username: 'demo.admin', password: ADMIN_PW, clientKey: '203.0.113.11' }, { sql: db.sql });
    expect(admin.ok).toBe(true);
    const adminLocalPw = await loginWithPassword({ username: 'demo.admin', password: 'Demo-Admin-Local-2026', clientKey: '203.0.113.12' }, { sql: db.sql });
    expect(adminLocalPw.ok).toBe(false);
  }, 60_000);

  it('refuses a second --init and leaves the data unchanged', async () => {
    const shipmentsBefore = await count(db.sql, 'shipment');
    await expect(resetAndSeed(db.sql, { remote: true, env: {}, initialize: true, scryptParams: FAST })).rejects.toThrow(/initialize refused/);
    expect(await count(db.sql, 'shipment')).toBe(shipmentsBefore);
    expect(await count(db.sql, 'app_user')).toBe(7);
  }, 120_000);
});

describe('seed --init refuses when an identity counter was already used', () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => { db = await startTestDb(); }, 120_000);
  afterAll(async () => { await db?.stop(); });

  it('detects a used counter on an empty table and refuses without writing', async () => {
    // Advance customer's identity counter with a rolled-back insert: the table stays empty.
    await db.sql.begin(async (tx) => {
      await tx`INSERT INTO customer (code, name) VALUES ('TMPX', 'Temporary')`;
      throw new Error('rollback');
    }).catch(() => undefined);
    expect(await count(db.sql, 'customer')).toBe(0);
    const r = await initReadiness(db.sql);
    expect(r.usedIdentity).toContain('customer');
    await expect(resetAndSeed(db.sql, { remote: true, env: {}, initialize: true, scryptParams: FAST })).rejects.toThrow(/identity counters already used/);
    expect(await count(db.sql, 'app_user')).toBe(0);
  }, 120_000);
});
