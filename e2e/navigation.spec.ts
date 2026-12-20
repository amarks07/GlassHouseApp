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
