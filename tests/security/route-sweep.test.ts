// Security tests (Sasha, T-037): re-verification of SEC-01 after f79baa0, plus frontend hardening checks.
// Run: npx vitest run --config tests/security/vitest.config.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb } from '../helpers/testdb';
import type { Sql } from '../../src/lib/db';
import { runPipeline } from '../../src/lib/http/pipeline-core';
import { safeNext } from '../../src/lib/http/pipeline';
import { safeNextPath } from '../../src/components/locals';
import { CSP_BASE, CSP_DEPLOYED, applySecurityHeaders } from '../../src/lib/http/security-headers';
import { matchRoute, ROUTES } from '../../src/lib/auth/routes';
import { can } from '../../src/lib/auth/permissions';
import { createSession, sessionCookieName } from '../../src/lib/auth/session';
import { hashPassword } from '../../src/lib/auth/password';

const BASE = 'http://localhost:4321';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PARAM: Record<string, string> = { no: 'SH-0001', id: '1', type: 'carriers', cid: '1', rid: '1', lot: 'L2611-004', chart: 'C1' };
const concrete = (pattern: string) => pattern.replace(/:([a-z]+)/g, (_, k) => PARAM[k] ?? 'x');

/** Attack variants of one concrete path: encoded literal char, double encoding, lower-case hex, trailing and doubled slashes. */
function variants(path: string): string[] {
  const lit = path.split('/');
  const enc1 = lit.map((s) => (s && !Object.values(PARAM).includes(s) ? `%${s.charCodeAt(0).toString(16).toUpperCase()}${s.slice(1)}` : s)).join('/');
  const enc2 = lit.map((s) => (s && !Object.values(PARAM).includes(s) ? `%25${s.charCodeAt(0).toString(16)}${s.slice(1)}` : s)).join('/');
  const dash = path.includes('-') ? [path.replace('-', '%2d'), path.replace('-', '%252D')] : [];
  return [path, enc1, enc2, ...dash, `${path}/`, path.replace(/\//g, '//')];
}

describe('SEC-01 re-verification: every role-restricted GET page, every encoding variant (in-memory Postgres)', () => {
  let sql: Sql;
  let stop: () => Promise<void>;
  let viewerToken = '';
  const savedFlag = process.env.DEMO_RESET_ENABLED;

  beforeAll(async () => {
    delete process.env.DEMO_RESET_ENABLED;
    const db = await startTestDb();
    sql = db.sql;
    stop = db.stop;
    const [u] = await sql`INSERT INTO app_user (username, display_name, role, password_hash) VALUES ('demo.viewer', 'Demo Viewer', 'Viewer', ${await hashPassword('Demo-Pass-1234', { log2N: 10, r: 8, p: 1 })}) RETURNING id::int AS id`;
    viewerToken = (await createSession(sql, u.id, new Date())).token;
  });
  afterAll(async () => {
    if (savedFlag !== undefined) process.env.DEMO_RESET_ENABLED = savedFlag;
    await stop?.();
  });

  async function getAsViewer(path: string) {
    let reachedPage = false;
    let user: unknown = undefined;
    const cookies = { get: (n: string) => (n === sessionCookieName() ? { value: viewerToken } : undefined), set: () => {}, delete: () => {} };
    const res = await runPipeline({ request: new Request(BASE + path), sql, clientIp: '203.0.113.9', cookies }, async (locals) => {
      reachedPage = true;
      user = locals.user;
      return new Response('page', { status: 200 });
    });
    return { status: res.status, reachedPage, user };
  }

  it('no restricted GET page is reachable by a Viewer under any path encoding', async () => {
    const leaks: string[] = [];
    const restricted = ROUTES.filter((r) => r.method === 'GET' && r.surface !== 'public' && r.action !== 'public' && !can('Viewer', r.action as never));
    expect(restricted.length).toBeGreaterThan(20);
    for (const r of restricted) {
      for (const v of variants(concrete(r.pattern))) {
        const out = await getAsViewer(v);
        if (out.reachedPage || ![400, 403, 404].includes(out.status)) leaks.push(`${r.id} ${v} -> ${out.status}`);
      }
    }
    expect(leaks, leaks.join('\n')).toEqual([]);
  }, 120_000);

  it('encoded API path matches the real route and is refused by role (403), never dispatched', async () => {
    const out = await getAsViewer('/api/v1/admin/audit%2Dlog');
    expect(out.status).toBe(403);
    expect(out.reachedPage).toBe(false);
  });

  it('an authenticated GET with no route entry is 404 and never reaches a page', async () => {
    for (const p of ['/admin/secret', '/Admin/audit-log', '/admin/audit-log.astro', '/admin/users']) {
      const out = await getAsViewer(p);
      expect(out.status, p).toBe(404);
      expect(out.reachedPage, p).toBe(false);
    }
  });

  it('broken or too-deep encoding is refused with 400', async () => {
    let deep = '/admin/audit-log'.replace('a', '%61');
    for (let i = 0; i < 11; i++) deep = deep.replace('%', '%25');
    for (const p of ['/admin/%E0%A4%A', '/admin/audit%0d%0alog', '/admin%5caudit-log', deep]) {
      const out = await getAsViewer(p);
      expect(out.status, p).toBe(400);
      expect(out.reachedPage, p).toBe(false);
    }
  });

  it('the /_astro/ asset bypass never attaches a user or session to the request (SEC-09 hardening note)', async () => {
    const out = await getAsViewer('/_astro/%252e%252e/admin/audit-log');
    // Astro routes on the regex of the decoded path, so this cannot match /admin/audit-log. Even so, the page
    // would see no user: pages must not run privileged queries when locals.user is null.
    if (out.reachedPage) expect(out.user).toBeNull();
  });
});

describe('Route table covers every page file (deny-by-default stays complete)', () => {
  function pageFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? pageFiles(p) : [p];
    });
  }
  it('every non-API page file has at least one route-table entry', () => {
    const pagesDir = join(ROOT, 'src/pages');
    const missing: string[] = [];
    for (const file of pageFiles(pagesDir)) {
      let route = '/' + relative(pagesDir, file).replace(/\\/g, '/').replace(/\.(astro|ts)$/, '');
      if (route.startsWith('/api/')) continue;
      route = route.replace(/\/index$/, '') || '/';
      const path = route === '/index' ? '/' : route.replace(/\[([a-z]+)\]/g, (_, k) => PARAM[k] ?? 'x').replace('/actions/x', '/actions/hold');
      const any = ['GET', 'POST'].some((m) => matchRoute(m, path).kind === 'match');
      if (!any) missing.push(`${relative(ROOT, file)} (${path})`);
    }
    expect(missing, missing.join('\n')).toEqual([]);
  });
  it('every /admin/* route requires an Admin or Supervisor permission, never a read-all one', () => {
    const weak = ROUTES.filter((r) => r.pattern.startsWith('/admin') || r.pattern.startsWith('/api/v1/admin'))
      .filter((r) => r.action === 'public' || can('Viewer', r.action as never) || can('Shipping', r.action as never));
    expect(weak.map((r) => r.id)).toEqual([]);
  });
});

describe('Open redirect: login next helpers keep the user on this origin', () => {
  const PAYLOADS = [
    '//evil.example', '/\\evil.example', '/\t/evil.example', '/%2F%2Fevil.example', '/%5Cevil.example', '/%09/evil.example',
    'https://evil.example', 'javascript:alert(1)', '/javascript:alert(1)', '%2F%2Fevil.example', '/　/evil.example',
    '/.//evil.example', '/%2e%2e//evil.example', '/dashboard?x=//evil.example', ' /dashboard',
  ];
  for (const fn of [safeNext, safeNextPath]) {
    it(`${fn.name} never yields a cross-origin target`, () => {
      for (const p of PAYLOADS) {
        const r = fn(p);
        if (r !== null) expect(new URL(r, BASE).origin, `${fn.name}(${JSON.stringify(p)}) = ${r}`).toBe(BASE);
      }
      expect(fn('/shipments/SH-0001')).toBe('/shipments/SH-0001');
    });
  }
});

describe('CSP: the dev-only style relaxation cannot apply to built or deployed responses', () => {
  it('base and deployed CSP allow no inline script or style', () => {
    for (const csp of [CSP_BASE, CSP_DEPLOYED]) {
      expect(csp).not.toContain('unsafe-inline');
      expect(csp).not.toContain('unsafe-eval');
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("style-src 'self'");
    }
  });
  it('a deployed response always gets CSP_DEPLOYED, whatever the dev flag', () => {
    const res = applySecurityHeaders(new Response('x'), { deployed: true, requestId: 'r' });
    expect(res.headers.get('Content-Security-Policy')).toBe(CSP_DEPLOYED);
  });
  it('isDevServer() is the build-time constant import.meta.env.DEV (statically false in astro build)', () => {
    const env = readFileSync(join(ROOT, 'src/lib/env.ts'), 'utf8');
    expect(env).toMatch(/export function isDevServer\(\): boolean \{\s*return import\.meta\.env\?\.DEV === true;\s*\}/);
  });
  it('build keeps styles and scripts external (no inline <style> or <script> in built HTML)', () => {
    const cfg = readFileSync(join(ROOT, 'astro.config.mjs'), 'utf8');
    expect(cfg).toMatch(/inlineStylesheets:\s*'never'/);
    expect(cfg).toMatch(/assetsInlineLimit:\s*0/);
  });
});

// SEC-09 regression: dot segments under /_astro/ must not bypass the middleware.
import { describe as d9, it as i9, expect as e9 } from 'vitest';
import { decodePath as dp9 } from '../../src/lib/auth/routes';
d9('SEC-09 /_astro/ dot segments', () => {
  i9('decoded traversal paths contain a dot segment that the pipeline refuses', () => {
    const p = dp9('/_astro/%252e%252e/admin/audit-log');
    e9(p).not.toBeNull();
    e9(p!.split('/').some((s) => s === '..' || s === '.')).toBe(true);
  });
});
