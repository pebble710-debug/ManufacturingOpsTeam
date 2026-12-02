// Workflow 7: security spot checks (SEC-01 path normalisation, CSRF, content type, method, unauthenticated).
import { test, expect } from '@playwright/test';
import { loginAs, forcedPost } from './helpers.ts';

test.describe('security spot checks', () => {
  test('SEC-01: encoded admin paths are not served to a Viewer', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.viewer');
    for (const p of ['/admin/audit%2Dlog', '/%61dmin/settings', '/admin/audit-log', '/admin/settings', '/admin/lookups/parts', '/%61dmin/audit-log']) {
      const res = await page.request.get(p, { maxRedirects: 0 });
      expect(res.status(), `Viewer GET ${p}`).not.toBe(200);
      const body = await res.text();
      expect(body, `Viewer GET ${p} must not leak audit/settings content`).not.toMatch(/SHIPMENT_CREATE|Audit log<\/caption>|target_on_time_pct/);
    }
    await ctx.close();
  });

  test('unauthenticated requests are redirected to login or 401', async ({ request }) => {
    for (const p of ['/dashboard', '/shipments', '/admin/settings', '/reports/R1']) {
      const res = await request.get(p, { maxRedirects: 0 });
      expect([302, 303, 401, 403], `GET ${p}`).toContain(res.status());
    }
    expect((await request.get('/api/v1/shipments')).status()).toBe(401);
  });

  test('POST without a CSRF token is refused with 403', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.shipper1');
    await page.goto('/shipments/SH-1042');
    const res = await forcedPost(page, '/shipments/SH-1042/actions/mark-ready', {}, false);
    expect(res.status()).toBe(403);
    const bad = await forcedPost(page, '/shipments/SH-1042/actions/mark-ready', { _csrf: 'wrong-token' }, false);
    expect(bad.status()).toBe(403);
    await ctx.close();
  });

  test('cross-origin POST is refused with 403', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.shipper1');
    const res = await page.request.post('/logout', { headers: { origin: 'https://evil.example.com' }, form: {}, maxRedirects: 0 });
    expect(res.status()).toBe(403);
    await ctx.close();
  });

  test('JSON POST to a form route returns 415', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.shipper1');
    const res = await page.request.post('/shipments/new', { data: { customer_po: 'x' }, headers: { 'content-type': 'application/json', origin: new URL(page.url()).origin }, maxRedirects: 0 });
    expect(res.status()).toBe(415);
    await ctx.close();
  });

  test('GET /logout is not a way to sign out (405)', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.viewer');
    const res = await page.request.get('/logout', { maxRedirects: 0 });
    expect(res.status()).toBe(405);
    await ctx.close();
  });

  test('responses carry security headers and no session cookie leaks to JS', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.viewer');
    const res = await page.request.get('/dashboard');
    const h = res.headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['content-security-policy'] ?? h['content-security-policy-report-only']).toBeTruthy();
    const cookies = await ctx.cookies();
    const session = cookies.find((c) => /session|sid/i.test(c.name));
    expect(session?.httpOnly).toBe(true);
    expect(session?.sameSite).not.toBe('None');
    await ctx.close();
  });
});
