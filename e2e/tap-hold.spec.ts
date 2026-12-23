import type { Locator, Page } from '@playwright/test';

import { expect, openDemo, test } from './fixtures';

test.beforeEach(async ({ page }) => openDemo(page));

async function hold(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await target.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

test('garage door: a hold opens its details, a tap opens the door', async ({ page }) => {
  const tile = page.getByRole('button').filter({ hasText: /Garage.*Closed ·/ }).first();
  await hold(page, tile);
  const open = page.getByRole('button', { name: 'Open Garage', exact: true });
  await expect(open).toBeVisible();
  await expect(page.getByText(/^Opening/)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(open).toBeHidden();
  await tile.click();
  await expect(page.getByText(/^Opening/).first()).toBeVisible();
});

test('lock: a tap unlocks it, a hold on the tile only opens its details', async ({ page }) => {
  const tile = page.getByRole('button').filter({ hasText: /Front Door.*Locked/ }).first();
  await hold(page, tile);
  const unlock = page.getByRole('button', { name: 'Unlock Front Door', exact: true });
  await expect(unlock).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(unlock).toBeHidden();
  await tile.click();
  await expect(page.getByRole('button').filter({ hasText: /Front Door.*Unlocked/ }).first()).toBeVisible();
});

test('holding a switch inside a widget opens details without switching it', async ({ page }) => {
  const sw = page.getByRole('switch', { name: 'Hallway' }).first();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await hold(page, sw);
  await expect(page.getByRole('button', { name: /^Automations for/ })).toBeVisible();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
});
