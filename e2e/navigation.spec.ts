import { expect, goTab, openDemo, TABS, test } from './fixtures';

test.beforeEach(async ({ page }) => openDemo(page));

for (const tab of TABS) {
  test(`${tab} screen opens`, async ({ page }) => {
    await goTab(page, tab);
    await expect(page.locator('body')).not.toContainText('Something went wrong');
  });
}

test('phone uses a bottom tab bar, tablet and wall a side menu', async ({ page }, info) => {
  const tabs = await page.getByRole('tab', { name: 'Home' }).boundingBox();
  const vp = page.viewportSize()!;
  if (info.project.name === 'phone') expect(tabs!.y).toBeGreaterThan(vp.height / 2);
  else expect(tabs!.x).toBeLessThan(vp.width / 4);
});

test('opening an app and then another tab stays on that tab', async ({ page }) => {
  await goTab(page, 'Apps');
  await page.getByText('Opens full page').first().click();
  await expect(page).toHaveURL(/\/panel\//);
  await goTab(page, 'Rooms');
  // it used to land here, then jump to Home a moment later
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(/\/rooms$/);
  await expect(page.getByRole('tab', { name: 'Rooms' })).toHaveAttribute('aria-selected', 'true');
});
