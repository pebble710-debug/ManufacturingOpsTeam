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

export { expect };
