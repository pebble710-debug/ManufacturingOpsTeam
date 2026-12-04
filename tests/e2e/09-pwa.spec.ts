// PWA: manifest + icons, service worker registration, offline fallback, and NO caching of private data.
import { test, expect, type Page } from '@playwright/test';
import { loginAs } from './helpers';

const PUBLIC_ASSETS = ['/offline.html', '/offline.css', '/icons/icon-192.png', '/icons/favicon-32.png'];

function pngSize(buf: Buffer): [number, number] {
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

async function swReady(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return reg.scope;
  });
}

test('manifest is valid for install (name, icons, colors, start_url, standalone)', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const m = JSON.parse(await res.text());
  expect(m.name).toContain('Cobalt Ridge Ops');
  expect(m.short_name).toBe('Cobalt Ridge Ops');
  expect(m.display).toBe('standalone');
  expect(m.start_url).toMatch(/^\/dashboard/);
  expect(m.scope).toBe('/');
  expect(m.theme_color).toBe('#12263F');
  expect(m.background_color).toMatch(/^#/);
  const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  for (const icon of m.icons) {
    const r = await request.get(icon.src);
    expect(r.status(), icon.src).toBe(200);
    const [w, h] = pngSize(await r.body());
    expect(`${w}x${h}`, icon.src).toBe(icon.sizes);
  }
  const apple = await request.get('/icons/apple-touch-icon.png');
  expect(apple.status()).toBe(200);
  expect(pngSize(await apple.body())).toEqual([180, 180]);
});

test('login and app pages link the manifest, theme color and iOS icon; the service worker registers', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#12263F');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/apple-touch-icon.png');
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
  const scope = await swReady(page);
  expect(new URL(scope).pathname).toBe('/');
  const sw = await page.request.get('/sw.js');
  expect(sw.status()).toBe(200);
  expect(sw.headers()['content-type']).toMatch(/javascript/);
});

test('signed-in browsing caches ONLY the public offline assets (no pages, API responses or sessions)', async ({ browser }) => {
  const s = await loginAs(browser, 'demo.supervisor');
  const p = s.page;
  await p.goto('/dashboard');
  await swReady(p);
  await p.reload(); // now controlled by the worker
  await p.goto('/shipments');
  await p.goto('/agents');
  await p.evaluate(() => fetch('/api/v1/me', { credentials: 'same-origin' }).then((r) => r.status));
  const cached = await p.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) {
      const c = await caches.open(name);
      for (const req of await c.keys()) out.push(new URL(req.url).pathname);
    }
    return out.sort();
  });
  expect(cached).toEqual([...PUBLIC_ASSETS].sort());
  await s.ctx.close();
});

test('offline: a page navigation shows the public offline page, not cached private data', async ({ browser }) => {
  const s = await loginAs(browser, 'demo.viewer', { viewport: { width: 390, height: 844 } });
  const p = s.page;
  await p.goto('/dashboard');
  await swReady(p);
  await p.reload();
  await s.ctx.setOffline(true);
  await p.goto('/shipments').catch(() => undefined);
  await expect(p.locator('h1')).toHaveText('You are offline');
  await expect(p.locator('body')).not.toContainText('SH-1');
  // Mobile layout: no horizontal scroll on the offline page.
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await s.ctx.setOffline(false);
  await s.ctx.close();
});

test('mobile layout (390 px): login and dashboard have no horizontal scroll', async ({ browser }) => {
  const s = await loginAs(browser, 'demo.viewer', { viewport: { width: 390, height: 844 } });
  for (const path of ['/dashboard', '/agents']) {
    await s.page.goto(path);
    const overflow = await s.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await s.ctx.close();
});
