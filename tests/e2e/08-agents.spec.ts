// Agents page: read-only roster of the 12 AI software agents, linked from navigation near Resources.
import { test, expect } from '@playwright/test';
import { loginAs } from './helpers';

const PEOPLE = ['Olivia', 'Priya', 'Marcus', 'Maya', 'Felix', 'Diego', 'Dana', 'Kenji', 'Quinn', 'Sasha', 'Theo', 'Ada'];

test('/agents renders all 12 agents with model, personality, responsibilities and the orchestration explanation', async ({ browser }) => {
  const s = await loginAs(browser, 'demo.viewer');
  const p = s.page;
  const res = await p.goto('/agents');
  expect(res?.status()).toBe(200);
  await expect(p.locator('main h1')).toHaveText('Agents');
  await expect(p.getByRole('heading', { name: 'How the orchestrator coordinates the team' })).toBeVisible();

  const cards = p.locator('[data-testid="agent-list"] > li');
  await expect(cards).toHaveCount(12);
  for (const name of PEOPLE) await expect(p.locator('[data-testid="agent-list"]')).toContainText(name);
  for (let i = 0; i < 12; i++) {
    const c = cards.nth(i);
    await expect(c).toContainText(/Model: (opus|sonnet)/);
    await expect(c).toContainText('Personality:');
    await expect(c.locator('ul li').first()).toBeVisible();
  }
  // Ordinary demo users can browse but cannot chat: no chat form, an explanation instead.
  await expect(p.locator('#agent-chat-form')).toHaveCount(0);
  await expect(p.locator('#agent-change-form')).toHaveCount(0);
  await expect(p.locator('[data-agent-chat-unavailable]')).toBeVisible();
  await expect(p.locator('main form')).toHaveCount(0);
  // Navigation link near Resources.
  await expect(p.locator('nav a[href="/agents"]').first()).toBeVisible();
  await s.ctx.close();
});

test('/agents requires sign-in', async ({ page }) => {
  await page.goto('/agents');
  await expect(page).toHaveURL(/\/login/);
});
