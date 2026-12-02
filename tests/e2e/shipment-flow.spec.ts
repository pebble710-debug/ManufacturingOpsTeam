// Workflow 2 + 4 (AC 1, 2, 3, 12): the full shipment demo flow, ship gate, verifier != packer, lock + correction, KPIs change.
import { test, expect, type Page } from '@playwright/test';
import { loginAs, alerts, forcedPost, tileText, type Session } from './helpers.ts';

const CHECKS = ['part_number', 'revision', 'quantity', 'lot', 'labels', 'packing_slip', 'packaging_method'];
const passAll = async (page: Page) => {
  for (const k of CHECKS) await page.check(`input[name="checklist[${k}]"][value=pass]`);
  if (await page.locator('input[name="checklist[coc]"]').count()) await page.check('input[name="checklist[coc]"][value=pass]');
};

async function createShipment(page: Page, po: string, promise: string): Promise<string> {
  await page.goto('/shipments/new');
  await page.click('button:has-text("Save shipment")');
  await expect(page.locator('.error-summary, [role=alert]').first()).toBeVisible(); // empty form refused
  await page.selectOption('#customer_id', { index: 1 });
  await page.fill('#customer_po', po);
  await page.fill('#order_date', '2026-11-10');
  await page.fill('#requested_date', promise);
  await page.fill('#promise_date', promise);
  await page.selectOption('#lines-0-part_id', { index: 1 });
  await page.fill('#lines-0-qty_ordered', '5');
  await page.selectOption('#lines-1-part_id', { index: 2 });
  await page.fill('#lines-1-qty_ordered', '2');
  // the form offers a spare blank third row; blank rows are ignored on save
  for (const d of ['doc_packing_slip', 'doc_bol', 'doc_coc', 'doc_labels']) await page.check(`input[name=${d}]`);
  await page.click('button:has-text("Save shipment")');
  await page.waitForURL(/\/shipments\/SH-\d+$/);
  return page.url().split('/').pop()!;
}

async function shipIt(page: Page, no: string, lateReason: boolean) {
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

async function packAndVerify(packer: Session, verifier: Session, no: string) {
  await packer.page.goto(`/shipments/${no}`);
  await packer.page.click('#act-mark-ready').catch(() => {});
  await packer.page.goto(`/shipments/${no}`);
}

test.describe.serial('shipment demo flow', () => {
  let s1: Session, s2: Session, q: Session, sup: Session;
  let no = '', pe = '', kpiBefore = '', shippedBefore = '';
  const PO = '=PO-E2E-LATE'; // leading "=" doubles as a CSV formula-injection probe (see reports.spec)

  test.beforeAll(async ({ browser }) => {
    s1 = await loginAs(browser, 'demo.shipper1');
    s2 = await loginAs(browser, 'demo.shipper2');
    q = await loginAs(browser, 'demo.quality');
    sup = await loginAs(browser, 'demo.supervisor');
  });
  test.afterAll(async () => { for (const s of [s1, s2, q, sup]) await s?.ctx.close(); });

  test('dashboard baseline captured', async () => {
    await s1.page.goto('/dashboard');
    kpiBefore = await tileText(s1.page, 'on_time_pct');
    shippedBefore = await tileText(s1.page, 'otif_pct');
    expect(kpiBefore).toMatch(/\d/);
  });

  test('create shipment with two lines (late promise date), mark ready, start packing (shipper1)', async () => {
    const p = s1.page;
    no = await createShipment(p, PO, '2026-11-20');
    await expect(p.locator('body')).toContainText(no);
    await p.click('#act-mark-ready');
    await expect(p.locator('body')).toContainText('Ready to Pack');
    await p.click('#act-start-packing');
    await expect(p.locator('body')).toContainText('Packing');
  });

  test('AC3: verifier = packer refused (UI and forced POST)', async () => {
    const p = s1.page;
    await p.goto(`/shipments/${no}/pack-verify`);
    expect(await p.locator('main').innerText()).toMatch(/packer|another person|cannot verify/i);
    const form: Record<string, string> = {};
    for (const k of [...CHECKS, 'coc']) form[`checklist[${k}]`] = 'pass';
    const res = await forcedPost(p, `/shipments/${no}/pack-verify`, form);
    expect(res.status()).toBe(403);
    // still Packing
    await p.goto(`/shipments/${no}`);
    await expect(p.locator('body')).toContainText('Packing');
  });

  test('shipper2 fails verification (note required), status goes to Rework', async () => {
    const p = s2.page;
    await p.goto(`/shipments/${no}/pack-verify`);
    await passAll(p);
    await p.check('input[name="checklist[labels]"][value=fail]');
    await p.click('button:has-text("Fail verification")');
    expect(await alerts(p)).toMatch(/note|required|explain/i);
    await passAll(p); // the re-rendered form may not keep the answers
    await p.check('input[name="checklist[labels]"][value=fail]');
    await p.fill('#note', 'Label wrong');
    await p.click('button:has-text("Fail verification")');
    await p.waitForLoadState('load');
    await p.goto(`/shipments/${no}`);
    await expect(p.locator('body')).toContainText('Rework');
  });

  test('AC2: gates - ship and reopen refused with 409 before error + rework exist', async () => {
    const ship = await forcedPost(s1.page, `/shipments/${no}/ship`, { ship_date: '2026-11-25', carrier_id: '1', tracking_number: 'SLP123456789', packages_count: '1', total_weight_lb: '1' });
    expect(ship.status()).toBe(409);
    await q.page.goto(`/shipments/${no}`);
    const reopen = await forcedPost(q.page, `/shipments/${no}/actions/reopen`, {});
    expect(reopen.status()).toBe(409);
  });

  test('log packaging error (severity, category), start and complete rework', async () => {
    const p = s2.page;
    await p.goto(`/quality/errors/new?shipment=${no}`);
    await p.check('input[name=detected_by_role][value=Verifier]');
    await p.selectOption('#category', 'Incorrect label');
    await p.check('input[name=severity][value=Medium]');
    await p.fill('#description', 'Wrong label on box');
    await p.click('button:has-text("Save packaging error")');
    await p.waitForURL(/\/quality\/errors\/PE-\d+$/);
    pe = p.url().split('/').pop()!;
    await expect(p.locator('body')).toContainText('Medium');
    await p.goto(`/quality/errors/${pe}/rework/new`);
    await p.selectOption('#action', 'Relabel');
    await p.click('button:has-text("Save rework")');
    await p.locator('button:has-text("Complete rework")').first().click();
    await expect(p.locator('body')).toContainText(/completed|Relabel/i);
  });

  test('AC12c: reopen refused (403) for Shipping, allowed for Quality; then re-pack', async () => {
    const denied = await forcedPost(s2.page, `/shipments/${no}/actions/reopen`, {});
    expect(denied.status()).toBe(403);
    const contain = await forcedPost(s1.page, `/quality/errors/${pe}/contain`, {});
    expect(contain.status()).toBe(403);
    await q.page.goto(`/shipments/${no}`);
    await q.page.click('#act-reopen');
    await expect(q.page.locator('body')).toContainText('Packing');
    await s1.page.goto(`/shipments/${no}`);
    await s1.page.click('#act-start-packing');
    await expect(s1.page.locator('body')).toContainText('Packing');
  });

  test('re-verify passes (shipper2) and the shipment is Verified', async () => {
    const p = s2.page;
    await p.goto(`/shipments/${no}/pack-verify`);
    await passAll(p);
    await p.click('button:has-text("Mark Verified")');
    await p.goto(`/shipments/${no}`);
    await expect(p.locator('body')).toContainText('Verified');
  });

  test('AC12a: ship after promise date requires a late reason; then Shipped', async () => {
    await shipIt(s1.page, no, true);
    await expect(s1.page.locator('body')).toContainText('Shipped');
    await expect(s1.page.locator('body')).toContainText(/Late reason/i);
  });

  test('AC12b: Shipped is locked (edit page refuses, forced POST is 409, API is 409)', async () => {
    const p = s1.page;
    await p.goto(`/shipments/${no}/edit`);
    expect(await p.locator('main').innerText()).toMatch(/can't be edited|cannot be edited|locked/i);
    const res = await forcedPost(p, `/shipments/${no}/edit`, { customer_po: 'HACK' });
    expect(res.status(), 'forced POST edit on Shipped shipment').toBe(409);
    await p.goto(`/shipments/${no}`);
    await expect(p.locator('body')).toContainText(PO);
  });

  test('Supervisor correction needs a reason, works, and is audited', async ({ browser }) => {
    const p = sup.page;
    await p.goto(`/shipments/${no}/correct`);
    await p.fill('#reason', 'short');
    await p.click('button:has-text("Save correction")');
    expect(await alerts(p)).toMatch(/reason/i);
    await p.fill('#reason', 'Fix PO typo on customer paperwork');
    await p.fill('#customer_po', 'PO-E2E-FIXED');
    await p.click('button:has-text("Save correction")');
    await p.goto(`/shipments/${no}`);
    await expect(p.locator('body')).toContainText('PO-E2E-FIXED');
    // Shipping may not correct
    const denied = await forcedPost(s1.page, `/shipments/${no}/correct`, { reason: 'Fix PO typo on customer paperwork', customer_po: 'X' });
    expect(denied.status()).toBe(403);
    // Admin reads the audit log
    const admin = await loginAs(browser, 'demo.admin');
    await admin.page.goto('/admin/audit-log?action=SHIPMENT_CORRECT');
    const body = await admin.page.locator('main').innerText();
    expect(body).toContain('SHIPMENT_CORRECT');
    expect(body).toContain('PO-E2E-FIXED');
    await admin.ctx.close();
  });

  test('AC1/AC11: dashboard KPI changes after on-time shipment too', async () => {
    // second shipment, promise date after the reporting date so it ships on time
    const p = s1.page;
    const no2 = await createShipment(p, 'PO-E2E-ONTIME', '2026-12-15');
    await p.click('#act-mark-ready');
    await p.click('#act-start-packing');
    await s2.page.goto(`/shipments/${no2}/pack-verify`);
    await passAll(s2.page);
    await s2.page.click('button:has-text("Mark Verified")');
    await shipIt(p, no2, false);
    await expect(p.locator('body')).toContainText('Shipped');
    await p.goto('/dashboard');
    const after = await tileText(p, 'on_time_pct');
    const afterOtif = await tileText(p, 'otif_pct');
    expect(after, 'on-time tile changed after shipping').not.toBe(kpiBefore);
    expect(afterOtif).not.toBe(shippedBefore);
    // list shows both new shipments
    await p.goto('/shipments?status=Shipped&date_field=ship_date&from=2026-11-25&to=2026-11-25');
    await expect(p.locator('body')).toContainText(no);
    await expect(p.locator('body')).toContainText(no2);
  });
});
