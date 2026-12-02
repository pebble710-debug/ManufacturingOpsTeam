// Workflow 5 (AC 11): reports R1, R3, R4, R7 render and export CSV; formula-injection guard.
import { test, expect } from '@playwright/test';
import { loginAs, createShipment, passAll, shipIt } from './helpers.ts';

const REPORTS: [string, string][] = [['R1', ''], ['R3', ''], ['R4', ''], ['R7', '?lot_number=L2640-001']];

test.describe('reports', () => {
  for (const [id, q] of REPORTS) {
    test(`${id} renders a table and the CSV download is text/csv`, async ({ browser }) => {
      const { ctx, page } = await loginAs(browser, 'demo.viewer');
      const res = await page.goto(`/reports/${id}${q}`);
      expect(res!.status()).toBe(200);
      await expect(page.locator('main table').first()).toBeVisible();
      expect(await page.locator('main tbody tr').count()).toBeGreaterThan(0);
      const href = await page.getByRole('link', { name: 'Download CSV' }).getAttribute('href');
      expect(href).toContain('format=csv');
      const csv = await page.request.get(href!);
      expect(csv.status()).toBe(200);
      expect(csv.headers()['content-type']).toContain('text/csv');
      expect(csv.headers()['content-disposition']).toContain('attachment');
      const lines = (await csv.text()).trim().split(/\r?\n/);
      expect(lines.length).toBeGreaterThan(1);
      // the browser download works too
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download CSV' }).click()]);
      expect(dl.suggestedFilename()).toMatch(/\.csv$/);
      await ctx.close();
    });
  }

  test('CSV formula-injection guard: a shipped PO starting with "=" is neutralised in R1', async ({ browser }) => {
    const s1 = await loginAs(browser, 'demo.shipper1');
    const s2 = await loginAs(browser, 'demo.shipper2');
    const no = await createShipment(s1.page, '=2+2-E2E', '2026-12-20');
    await s1.page.click('#act-mark-ready');
    await s1.page.click('#act-start-packing');
    await s2.page.goto(`/shipments/${no}/pack-verify`);
    await passAll(s2.page);
    await s2.page.click('button:has-text("Mark Verified")');
    await shipIt(s1.page, no, false);
    const csv = await (await s1.page.request.get('/api/v1/reports/R1?format=csv')).text();
    expect(csv).toContain('2+2-E2E');
    for (const line of csv.split(/\r?\n/)) {
      for (const cell of line.split(',')) {
        expect(cell.replace(/^"/, ''), `unguarded formula cell: ${cell}`).not.toMatch(/^[=+@\t\r]/);
      }
    }
    expect(csv).toMatch(/'=2\+2-E2E/);
    await s1.ctx.close();
    await s2.ctx.close();
  });

  test('R7 without a lot asks for one instead of failing', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.viewer');
    const res = await page.goto('/reports/R7');
    expect(res!.status()).toBeLessThan(500);
    await ctx.close();
  });

  test('unknown report id is a 404 page', async ({ browser }) => {
    const { ctx, page } = await loginAs(browser, 'demo.viewer');
    const res = await page.goto('/reports/R9');
    expect(res!.status()).toBe(404);
    await ctx.close();
  });
});
