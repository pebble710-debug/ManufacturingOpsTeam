// Workflow 3 (AC 4, 5): receipt -> on-hand -> transfer -> blind cycle count -> approval rules -> accuracy; lot trace.
import { test, expect, type Page } from '@playwright/test';
import { loginAs, alerts, forcedPost, tileText, type Session } from './helpers.ts';

const mainText = async (p: Page) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');

async function fillCounts(page: Page, value = '0') {
  for (let round = 0; round < 3; round++) {
    const ins = page.locator('input[name$="[counted_qty]"], input[name$="[recount_qty]"]');
    const n = await ins.count();
    if (!n) break;
    for (let i = 0; i < n; i++) await ins.nth(i).fill(value);
    await Promise.all([page.waitForLoadState(), page.getByRole('button', { name: /Save counts/ }).click()]);
  }
}

test.describe.serial('inventory workflow', () => {
  let rcv: Session, sup: Session;
  let cc1 = '', cc2 = '', accBefore = '';
  const LOT = 'L2650-902';

  test.beforeAll(async ({ browser }) => { rcv = await loginAs(browser, 'demo.receiver'); sup = await loginAs(browser, 'demo.supervisor');
    await sup.page.goto('/dashboard');
    accBefore = await tileText(sup.page, 'inventory_accuracy_pct');
  });
  test.afterAll(async () => { await rcv?.ctx.close(); await sup?.ctx.close(); });

  test('receipt with invalid quantity is refused, valid receipt appears in on-hand', async () => {
    const p = rcv.page;
    await p.goto('/inventory/receipts/new');
    await p.selectOption('#supplier_id', { index: 1 });
    await p.fill('#supplier_po', 'PO-E2E-001');
    await p.selectOption('#part_id', { index: 1 });
    await p.fill('#qty_received', '0');
    await p.fill('#lot_number', LOT);
    await p.selectOption('#location_id', { index: 1 });
    await p.click('text=Record receipt');
    expect(await alerts(p)).toMatch(/quantity|greater|problem/i);
    await p.fill('#qty_received', '25');
    await Promise.all([p.waitForURL(/\/inventory\/receipts$/), p.click('text=Record receipt')]);
    await p.goto(`/inventory/on-hand?lot_number=${LOT}`);
    await expect(p.locator('tbody tr')).toHaveCount(1);
    expect(await mainText(p)).toContain('25');
  });

  test('transfer moves stock and is posted', async () => {
    const p = rcv.page;
    await p.goto('/inventory/move');
    await p.selectOption('#t_part_id', { index: 1 });
    await p.fill('#t_lot_number', LOT);
    await p.fill('#t_qty', '5');
    await p.selectOption('#t_from_location_id', { index: 1 });
    await p.selectOption('#t_to_location_id', { index: 2 });
    await p.click('text=Post transfer');
    await p.waitForLoadState();
    await p.goto(`/inventory/on-hand?lot_number=${LOT}`);
    await expect(p.locator('tbody tr')).toHaveCount(2); // 20 in the receiving location, 5 in the new one
    await p.goto('/inventory/transactions');
    expect(await mainText(p)).toMatch(/transfer/i);
  });

  test('lot trace for the seeded lot shows supplier receipt and customer shipments (AC4)', async () => {
    await rcv.page.goto('/inventory/lot-trace?lot=L2640-001');
    const t = await mainText(rcv.page);
    expect(t).toMatch(/RC-\d+/);
    expect(t).toMatch(/SH-\d+/);
  });

  test('blind count: counter sees no system quantity, submits; Supervisor approves with a reason', async () => {
    const s = sup.page;
    await s.goto('/inventory/cycle-counts/new');
    await s.selectOption('#location_id', { index: 2 }); // small scope: the transfer destination
    await Promise.all([s.waitForURL(/cycle-counts\/CC-/), s.click('text=Create count')]);
    cc1 = s.url().split('/').pop()!;
    const p = rcv.page;
    await p.goto(`/inventory/cycle-counts/${cc1}`);
    await expect(p.locator('th:has-text("System")')).toHaveCount(0); // blind
    await fillCounts(p);
    await Promise.all([p.waitForLoadState(), p.getByRole('button', { name: /Submit count for approval/ }).click()]);
    await s.goto(`/inventory/cycle-counts/${cc1}`);
    await s.selectOption('#reason_code_id', { index: 1 });
    await Promise.all([s.waitForLoadState(), s.getByRole('button', { name: 'Approve count' }).click()]);
    await s.goto(`/inventory/cycle-counts/${cc1}`);
    expect(await mainText(s)).toMatch(/Approved/);
  });

  test('inventory accuracy tile changes after the approved count (AC5)', async () => {
    await sup.page.goto('/dashboard');
    const after = await tileText(sup.page, 'inventory_accuracy_pct');
    expect(accBefore).toMatch(/\d/);
    expect(after).toMatch(/\d/);
    expect(after, 'accuracy tile text after approval').not.toBe(accBefore);
  });

  test('approver who counted/submitted is refused (UI and forced POST)', async () => {
    const s = sup.page;
    await s.goto('/inventory/cycle-counts/new');
    await s.selectOption('#location_id', { index: 1 }); // another small scope
    await Promise.all([s.waitForURL(/cycle-counts\/CC-/), s.click('text=Create count')]);
    cc2 = s.url().split('/').pop()!;
    await fillCounts(s);
    await Promise.all([s.waitForLoadState(), s.getByRole('button', { name: /Submit count for approval/ }).click()]);
    await s.goto(`/inventory/cycle-counts/${cc2}`);
    expect(await mainText(s)).toMatch(/cannot approve|You entered|counted/i);
    const res = await forcedPost(s, `/inventory/cycle-counts/${cc2}/approve`, { reason_code_id: '1' });
    expect([403, 409]).toContain(res.status());
    expect(res.status(), 'forced approve by the counter').toBe(403);
  });

  test('Receiving cannot approve or create counts (403)', async () => {
    const p = rcv.page;
    await p.goto(`/inventory/cycle-counts/${cc2}`);
    expect((await forcedPost(p, `/inventory/cycle-counts/${cc2}/approve`, {})).status()).toBe(403);
    expect((await forcedPost(p, '/inventory/cycle-counts/new', { abc_class: 'C' })).status()).toBe(403);
  });
});
