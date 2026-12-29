import AxeBuilder from '@axe-core/playwright';

import { expect, openDemo, settled, test } from './fixtures';

const MANIFEST = 'http://127.0.0.1:8099/apps/shopping-list/glasshouse-app.json';

test('the shopping list installs from its link and works', async ({ page }) => {
  await openDemo(page);
  await page.goto('/settings?section=apps');
  await page.getByPlaceholder(/glasshouse-app\.json/).fill(MANIFEST);
  await page.getByRole('button', { name: 'Check app' }).click();
  await page.getByRole('button', { name: 'Install', exact: true }).click();
  await page.goto('/apps/com.hausmarks.shopping-list');

  const list = page.frameLocator('iframe[title="Shopping"]');
  await expect(list.getByText('4 things to buy')).toBeVisible();
  // the page around the frame is still sliding in, and a click aimed inside the frame would miss
  await settled(page);
  // several pasted lines become several items, without their bullets
  await list.getByRole('textbox', { name: 'Add to the list' }).fill('- 2 onions\n\n• 1 1/2 cups rice');
  await list.getByRole('button', { name: 'Add' }).click();
  await expect(list.getByRole('checkbox', { name: '1 1/2 cups rice' })).toBeVisible();
  await expect(list.getByText('6 things to buy')).toBeVisible();

  await list.getByRole('checkbox', { name: 'Milk' }).click();
  await expect(list.getByRole('list', { name: 'In the cart' }).getByRole('checkbox', { name: 'Milk' })).toBeChecked();
  await list.getByRole('button', { name: 'Remove Eggs' }).click();
  await list.getByRole('button', { name: 'Clear these' }).click();
  await expect(list.getByText('In the cart')).toBeHidden();
  await expect(list.getByText('4 things to buy')).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).include('iframe[title="Shopping"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: `test-results/shopping-${test.info().project.name}.png` });
});
