// Workflow 1: login/logout for each role, Viewer read-only, Admin cannot do operational actions (AC 7).
import { test, expect } from '@playwright/test';
import { USERS, loginAs, forcedPost } from './helpers.ts';

test.describe('login and logout', () => {
  for (const u of USERS) {
    test(`${u.username} (${u.role}) can sign in, sees role badge, and sign out returns to login`, async ({ browser }) => {
      const { ctx, page } = await loginAs(browser, u.username);
      await expect(page.locator('.role-badge')).toContainText(u.role);
      await expect(page.locator('body')).toContainText(/DEMO/i);
      await Promise.all([page.waitForURL(/\/login/), page.getByRole('button', { name: 'Sign out' }).click()]);
      // After sign out, a protected page redirects to login
      await page.goto('/shipments');
      await expect(page).toHaveURL(/\/login/);
      await ctx.close();
    });
  }

  test('wrong password is refused with a message and no session', async ({ page }) => {
    await page.goto('/login');
    await page.fill('#username', 'demo.supervisor');
    await page.fill('#password', 'not-the-password');
    await page.click('button[type=submit].btn--primary');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('[role=alert]').first()).toBeVisible();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('unauthenticated API call gets 401', async ({ request }) => {
    const res = await request.get('/api/v1/kpis');
    expect([401, 302, 303]).toContain(res.status());
    expect(res.status()).toBe(401);
  });
});

test.describe('Viewer is read-only', () => {
  test('no write controls and forced POSTs return 403', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.viewer');
    await page.goto('/shipments');
    await expect(page.getByRole('link', { name: /new shipment/i })).toHaveCount(0);
    await page.goto('/shipments/SH-1042');
    const acts = page.locator('[id^="act-"]');
    const n = await acts.count();
    for (let i = 0; i < n; i++) await expect(acts.nth(i)).toHaveAttribute('aria-disabled', 'true');
    // forced POSTs
    for (const path of ['/shipments/SH-1042/actions/mark-ready', '/shipments/SH-1042/actions/start-packing', '/shipments/SH-1042/ship', '/shipments/new', '/inventory/receipts/new', '/inventory/move', '/inventory/cycle-counts/new', '/quality/errors/new']) {
      const res = await forcedPost(page, path, {});
      expect(res.status(), `Viewer POST ${path}`).toBe(403);
    }
    await ctx.close();
  });
});

test.describe('Admin cannot perform operational actions', () => {
  test('forced operational POSTs return 403 for Admin', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.admin');
    await page.goto('/shipments/SH-1042');
    for (const path of ['/shipments/SH-1042/actions/mark-ready', '/shipments/SH-1042/ship', '/shipments/new', '/inventory/receipts/new', '/inventory/move', '/inventory/cycle-counts/new', '/quality/errors/new']) {
      const res = await forcedPost(page, path, {});
      expect(res.status(), `Admin POST ${path}`).toBe(403);
    }
    await ctx.close();
  });
});
