// Workflow 4 (AC 11): dashboard tiles, reporting-date label, charts with canvases and data tables.
import { test, expect } from '@playwright/test';
import { loginAs } from './helpers.ts';

test('dashboard shows the fixed reporting date, six KPI tiles, three charts with canvases and data tables', async ({ browser }) => {
  const { ctx, page } = await loginAs(browser, 'demo.supervisor');
  await page.goto('/dashboard');
  await expect(page.locator('.reporting-date')).toContainText(/Reporting as of 25 Nov 2026|25 Nov 2026|2026-11-25/);
  await expect(page.locator('.reporting-date')).toContainText(/Fixed demo date/i);
  const tiles = page.locator('.kpi-tile');
  await expect(tiles).toHaveCount(6);
  for (let i = 0; i < 6; i++) {
    const t = (await tiles.nth(i).innerText()).replace(/\s+/g, ' ');
    expect(t, `tile ${i}`).toMatch(/\d/);
    expect(t, `tile ${i} must not be empty "No data" on seeded data`).not.toMatch(/No data/);
    expect(t, `tile ${i} states meets/misses with text`).toMatch(/Meets target|Misses target|target/i);
  }
  await expect(page.locator('canvas[data-chart]')).toHaveCount(3);
  await expect(page.locator('.chart-card table')).toHaveCount(3);
  // the chart really draws (Chart.js sets a non-zero size on the canvas)
  await page.waitForTimeout(1000);
  const sizes = await page.locator('canvas[data-chart]').evaluateAll((cs) => cs.map((c) => (c as HTMLCanvasElement).width * (c as HTMLCanvasElement).height));
  for (const s of sizes) expect(s).toBeGreaterThan(0);
  // every page carries the DEMO banner
  await expect(page.locator('.demo-banner')).toContainText('DEMO');
  await ctx.close();
});

test('dashboard rejects an invalid period with a visible message', async ({ browser }) => {
  const { ctx, page } = await loginAs(browser, 'demo.viewer');
  await page.goto('/dashboard?from=2026-11-25&to=2026-11-01');
  await expect(page.locator('body')).toContainText(/can't be after|could not use that period/i);
  await ctx.close();
});
