import AxeBuilder from '@axe-core/playwright';

import { expect, goTab, openDemo, TABS, test } from './fixtures';

for (const tab of TABS) {
  test(`${tab} has no serious accessibility violations`, async ({ page }) => {
    await openDemo(page);
    await goTab(page, tab);
    await page.waitForTimeout(500);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });
}
