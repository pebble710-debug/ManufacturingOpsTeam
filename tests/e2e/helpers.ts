// Shared e2e helpers (Quinn, T-036). Demo credentials come from the single seed source.
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DEMO_USERS, LOCAL_ADMIN_PASSWORD } from '../../src/lib/seed/demo-credentials.ts';

export const USERS = DEMO_USERS.map((u) => ({ username: u.username, role: u.role, password: u.password ?? LOCAL_ADMIN_PASSWORD }));
export const pw = (username: string) => USERS.find((u) => u.username === username)!.password;

export interface Session { ctx: BrowserContext; page: Page }

export async function loginAs(browser: Browser, username: string, opts: { viewport?: { width: number; height: number } } = {}): Promise<Session> {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:' + (process.env.E2E_PORT ?? 4321), acceptDownloads: true, viewport: opts.viewport });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.fill('#username', username);
  await page.fill('#password', pw(username));
  await Promise.all([page.waitForURL(/\/dashboard/), page.click('button[type=submit].btn--primary')]);
  return { ctx, page };
}

/** Text of alerts, status messages and error summaries on the current page. */
export async function alerts(page: Page): Promise<string> {
  return (await page.locator('[role=alert],[role=status],.error-summary,.alert').allInnerTexts()).join(' | ').replace(/\s+/g, ' ');
}

export async function csrf(page: Page): Promise<string> {
  return (await page.locator('input[name=_csrf]').first().getAttribute('value')) ?? '';
}

/** Forced POST from an authenticated page's cookie jar (no UI), same origin, with a valid CSRF token. */
export async function forcedPost(page: Page, path: string, form: Record<string, string> = {}, withCsrf = true) {
  const token = withCsrf ? await csrf(page) : '';
  return page.request.post(path, {
    form: withCsrf ? { _csrf: token, ...form } : form,
    headers: { origin: new URL(page.url()).origin },
    maxRedirects: 0,
  });
}

export async function tileText(page: Page, key: string): Promise<string> {
  return (await page.locator(`[data-kpi="${key}"]`).innerText()).replace(/\s+/g, ' ');
}

export async function createShipment(page: Page, po: string, promise: string): Promise<string> {
  await page.goto('/shipments/new');
  await page.click('button:has-text("Save shipment")');
  await expect(page.locator('.error-summary, [role=alert]').first()).toBeVisible(); // empty form refused
  await page.selectOption('#customer_id', { index: 1 });
  await page.fill('#customer_po', po);
  await page.fill('#order_date', '2026-11-10');
  await page.fill('#requested_date', promise);
  await page.fill('#promise_date', promise);
  await page.selectOption('#lines-0-part_id', '1'); // seeded part 1 with stock in lot L2639-001
  await page.fill('#lines-0-qty_ordered', '5');
  await page.fill('#lines-0-lot_number', 'L2639-001');
  await page.fill('#lines-1-lot_number', 'L2640-001');
  await page.selectOption('#lines-1-part_id', '2'); // seeded part 2, lot L2640-001
  await page.fill('#lines-1-qty_ordered', '2');
  // the form offers a spare blank third row; blank rows are ignored on save
  for (const d of ['doc_packing_slip', 'doc_bol', 'doc_coc', 'doc_labels']) await page.check(`input[name=${d}]`);
  await page.click('button:has-text("Save shipment")');
  await page.waitForURL(/\/shipments\/SH-\d+$/);
  return page.url().split('/').pop()!;
}


export const CHECKS = ['part_number', 'revision', 'quantity', 'lot', 'labels', 'packing_slip', 'packaging_method'];
export const passAll = async (page: Page) => {
  for (const k of CHECKS) await page.check(`input[name="checklist[${k}]"][value=pass]`);
  if (await page.locator('input[name="checklist[coc]"]').count()) await page.check('input[name="checklist[coc]"][value=pass]');
};

export async function shipIt(page: Page, no: string, lateReason: boolean) {
  await page.goto(`/shipments/${no}/ship`);
  await page.selectOption('#carrier_id', { index: 1 });
  await page.fill('#tracking_number', 'SLP' + Date.now().toString().slice(-9));
  await page.fill('#packages_count', '1');
  await page.fill('#total_weight_lb', '4.5');
  if (lateReason) {
    await page.click('button:has-text("Ship SH")');
    expect(await alerts(page)).toMatch(/late reason/i); // refused without a late reason
    await page.selectOption('#late_reason_id', { index: 1 });
  }
  await page.click('button:has-text("Ship SH")');
  await page.waitForURL(new RegExp(`/shipments/${no}$`));
}


export { expect };
