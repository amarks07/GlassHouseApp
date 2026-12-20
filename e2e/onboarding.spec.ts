import { expect, openDemo, test } from './fixtures';

test('first launch offers Home Assistant sign-in and, in test builds, the demo house', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in with Home Assistant' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Explore the demo house instead' })).toBeVisible();
});

test('demo house opens the dashboard and survives a reload', async ({ page }) => {
  await openDemo(page);
  await expect(page.getByRole('button', { name: /Notifications/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Home' })).toBeVisible();
});
