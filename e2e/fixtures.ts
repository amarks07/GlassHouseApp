import { test as base, expect, type Page } from '@playwright/test';

/** Fails the test on any uncaught page error. */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await use(errors);
      expect(errors, 'uncaught page errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const TABS = ['Home', 'Rooms', 'Cameras', 'Calendar', 'Security', 'Apps', 'Settings'] as const;

/** Opens the app fresh and enters the demo house from onboarding. */
export async function openDemo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore the demo house instead' }).click();
  await expect(page.getByRole('tab', { name: 'Home' })).toBeVisible();
}

export async function goTab(page: Page, name: (typeof TABS)[number]) {
  await page.getByRole('tab', { name }).click();
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
}

/** Waits until every entry animation (<Enter>: a fade with a scale, up to 0.84 s with its stagger) has finished. */
export async function settled(page: Page) {
  await expect
    .poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[style*="scale("]')].filter((e) => e.style.opacity !== '' && Number(e.style.opacity) < 1).length))
    .toBe(0);
}
