// Read-only inspection of a seed target (used by scripts/reset-seed.ts --check and before any write).
// Runs inside a READ ONLY transaction, so Postgres itself rejects any write. Never prints credentials.
//
// The migration tracking table `netlify.migrations` is owned by Netlify, and its column names differ
// between the local emulator (@netlify/database-dev uses `name`) and the hosted Netlify Database.
// So this module never assumes a column name: it reads each row as JSON and picks out values shaped
// like a migration directory name (`<digits>_<slug>`).
import type { Sql } from '../db';
import { initReadiness } from './write.ts';

const MIGRATION_NAME = /^\d+_[a-z0-9][a-z0-9_-]*$/;
const CORE_TABLES = ['shipment', 'packaging_error', 'inventory_transaction', 'cycle_count', 'app_user', 'setting'] as const;

export interface TargetInfo {
  database: string;
  version: string;
  schemaPresent: boolean;
  isOpsSchema: boolean;
  trackingTable: boolean;
  trackingColumns: string[];
  appliedMigrations: string[];
  migrationListNote: string | null;
  counts: { users: number; shipments: number; receipts: number; audit_log: number; login_attempt: number; session: number } | null;
  readiness: { nonEmpty: Record<string, number>; usedIdentity: string[] } | null;
}

/** Extract migration names from arbitrary tracking rows (any column layout). */
export function migrationNamesFromRows(rows: Array<Record<string, unknown>>): string[] {
  const names = new Set<string>();
  for (const row of rows) {
    for (const v of Object.values(row)) {
      if (typeof v === 'string' && MIGRATION_NAME.test(v)) names.add(v);
    }
  }
  return [...names].sort();
}

export async function inspectTarget(sql: Sql): Promise<TargetInfo> {
  return (await sql.begin('read only', async (tx) => {
    const t = tx as unknown as Sql;
    const [db] = await t<{ name: string; ver: string }[]>`SELECT current_database() AS name, current_setting('server_version') AS ver`;
    const [reg] = await t<{ settings: string | null; tracking: string | null }[]>`
      SELECT to_regclass('public.setting')::text AS settings, to_regclass('netlify.migrations')::text AS tracking`;

    let trackingColumns: string[] = [];
    let appliedMigrations: string[] = [];
    let migrationListNote: string | null = null;
    if (reg.tracking) {
      trackingColumns = (await t<{ c: string }[]>`
        SELECT column_name AS c FROM information_schema.columns
        WHERE table_schema = 'netlify' AND table_name = 'migrations' ORDER BY ordinal_position`).map((r) => r.c);
      try {
        // Savepoint so a permission/shape problem here cannot abort the rest of the read-only inspection.
        const rows = await tx.savepoint(async (sp) => (await (sp as unknown as Sql)<{ r: Record<string, unknown> }[]>`
          SELECT to_jsonb(m) AS r FROM netlify.migrations m`).map((x) => x.r));
        appliedMigrations = migrationNamesFromRows(rows as Array<Record<string, unknown>>);
        if (!appliedMigrations.length && rows.length) migrationListNote = `${rows.length} tracking row(s) found, but no value looked like a migration name`;
      } catch (e) {
        migrationListNote = `could not read netlify.migrations (${e instanceof Error ? e.message : 'unknown error'})`;
      }
    }

    const [fp] = await t<{ n: number }[]>`
      SELECT count(*)::int AS n FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ${t(CORE_TABLES as unknown as string[])}`;

    let counts: TargetInfo['counts'] = null;
    let readiness: TargetInfo['readiness'] = null;
    if (reg.settings) {
      const [c] = await t<NonNullable<TargetInfo['counts']>[]>`
        SELECT (SELECT count(*)::int FROM app_user) AS users, (SELECT count(*)::int FROM shipment) AS shipments,
               (SELECT count(*)::int FROM receipt) AS receipts, (SELECT count(*)::int FROM audit_log) AS audit_log,
               (SELECT count(*)::int FROM login_attempt) AS login_attempt, (SELECT count(*)::int FROM session) AS session`;
      counts = c;
      try {
        readiness = await tx.savepoint(async (sp) => initReadiness(sp as unknown as Sql));
      } catch (e) {
        migrationListNote = [migrationListNote, `could not verify identity counters for --init (${e instanceof Error ? e.message : 'unknown error'})`]
          .filter(Boolean).join('; ');
      }
    }

    return {
      database: db.name,
      version: db.ver,
      schemaPresent: !!reg.settings,
      isOpsSchema: fp.n === CORE_TABLES.length,
      trackingTable: !!reg.tracking,
      trackingColumns,
      appliedMigrations,
      migrationListNote,
      counts,
      readiness,
    };
  })) as TargetInfo;
}
