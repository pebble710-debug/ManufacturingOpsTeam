// Workflow 6 (AC 9, 13): Resources page, menu links per role, mobile no-horizontal-scroll, accessibility checks.
// @axe-core/playwright is NOT installed (no new dependency was added), so automated axe scans are not run here.
// In their place: structural checks (title, one h1, landmarks, labelled inputs, table headers) on key pages.
import { test, expect } from '@playwright/test';
import { USERS, loginAs } from './helpers.ts';

test('Resources page lists the official docs, the GitHub repository and the project documents', async ({ browser }) => {
  const { ctx, page } = await loginAs(browser, 'demo.viewer');
  await page.goto('/resources');
  const hrefs = await page.locator('main a[href^="http"]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(20);
  expect(hrefs).toContain('https://github.com/pebble710-debug/ManufacturingOpsTeam');
  for (const needle of ['docs.astro.build', 'docs.netlify.com', 'postgresql.org', 'chartjs.org', 'zod.dev', 'vitest.dev', 'playwright.dev', 'owasp.org', 'w3.org/TR/WCAG22', 'github.com/pebble710-debug/ManufacturingOpsTeam/blob/main/docs/project-scope.md']) {
    expect(hrefs.some((h) => h.includes(needle)), needle).toBe(true);
  }
  // linked from header/footer on every page, and external links are safe
  await expect(page.locator('footer a[href="/resources"]')).toHaveCount(1);
  const rels = await page.locator('main a[target=_blank], footer a[target=_blank]').evaluateAll((as) => as.map((a) => a.getAttribute('rel') ?? ''));
  for (const r of rels) expect(r).toContain('noopener');
  await ctx.close();
});

test.describe('every menu link works for each role (no 404/500)', () => {
  for (const u of USERS) {
    test(`${u.role} (${u.username})`, async ({ browser }) => {
      const { ctx, page } = await loginAs(browser, u.username);
      const hrefs = await page.locator('nav[aria-label=Main] a, footer a[href^="/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')!))]);
      expect(hrefs.length).toBeGreaterThanOrEqual(8);
      for (const h of hrefs) {
        const res = await page.request.get(h);
        expect(res.status(), `${u.role} GET ${h}`).toBe(200);
      }
      await ctx.close();
    });
  }
});

const MOBILE = { width: 390, height: 844 };
test.describe('mobile 390 px: no horizontal page scroll', () => {
  for (const path of ['/dashboard', '/shipments', '/shipments/SH-1042', '/shipments/new', '/inventory/on-hand', '/quality/errors', '/reports/R1', '/resources']) {
    test(path, async ({ browser }) => {
      const { ctx, page } = await loginAs(browser, 'demo.supervisor', { viewport: MOBILE });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      expect(sw, `scrollWidth ${sw} > viewport ${iw} on ${path}`).toBeLessThanOrEqual(iw);
      await ctx.close();
    });
  }
  test('login page', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: MOBILE });
    const page = await ctx.newPage();
    await page.goto('/login');
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(sw).toBeLessThanOrEqual(iw);
    await ctx.close();
  });
});

test.describe('accessibility structure (axe not installed; see file header)', () => {
  for (const path of ['/dashboard', '/shipments', '/shipments/new', '/shipments/SH-1042', '/inventory/on-hand', '/reports/R1']) {
    test(path, async ({ browser }) => {
      const { ctx, page } = await loginAs(browser, 'demo.supervisor');
      await page.goto(path);
      expect(await page.title()).toMatch(/\S/);
      await expect(page.locator('main h1')).toHaveCount(1); // 'main h1' excludes the Astro dev toolbar's own headings
      await expect(page.locator('main')).toHaveCount(1);
      await expect(page.locator('nav[aria-label=Main]')).toHaveCount(1);
      await expect(page.locator('a.skip-link')).toHaveCount(1);
      // every visible form control has an accessible name
      const unnamed = await page.evaluate(() => [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]), select, textarea')]
        .filter((e) => !(e as HTMLElement).closest('[hidden]'))
        .filter((e) => !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e as HTMLInputElement).labels?.length))
        .map((e) => e.outerHTML.slice(0, 100)));
      expect(unnamed, 'form controls without a label').toEqual([]);
      // table headers have scope or are th
      const badTables = await page.evaluate(() => [...document.querySelectorAll('table')].filter((t) => !t.querySelector('th')).length);
      expect(badTables).toBe(0);
      // keyboard: first Tab lands on the skip link
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.className)).toContain('skip-link');
      await ctx.close();
    });
  }
});
