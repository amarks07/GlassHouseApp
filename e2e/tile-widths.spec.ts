import type { Locator } from '@playwright/test';

import { expect, goTab, openDemo, test } from './fixtures';

/** Every tile is as wide as the first one, whatever row it's in. */
async function expectSameWidth(tiles: Locator) {
  await expect(tiles.first()).toBeVisible();
  await expect
    .poll(async () => {
      const widths = await tiles.evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetWidth));
      return widths.length > 1 && Math.max(...widths) - Math.min(...widths) <= 1;
    })
    .toBe(true);
}

test('tiles keep one width, even in a last row that is not full', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Edit layout' }).click();
  await page.getByRole('button', { name: 'Add widget', exact: true }).click();
  const list = page.getByRole('heading', { name: 'Add widget' }).locator('xpath=../../following-sibling::div[1]');
  await expectSameWidth(list.getByRole('button'));
});

test('room cards keep one width', async ({ page }) => {
  await openDemo(page);
  await goTab(page, 'Rooms');
  await expectSameWidth(page.getByRole('button', { name: /(lights?|devices?|doors?|outlets?)\b.*/ }).filter({ hasText: /Living Room|Kitchen|Hallway|Office|Garage|Outside/ }));
});
