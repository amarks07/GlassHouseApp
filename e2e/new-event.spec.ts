import { expect, goTab, openDemo, test } from './fixtures';

const long = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

test('new event has a start and an end date, picked on a calendar', async ({ page }) => {
  // late in the evening the default one-hour event would end tomorrow
  await page.clock.install({ time: new Date(2026, 11, 14, 10, 5) });
  const day = (n: number) => long(new Date(2026, 11, 14 + n));
  await openDemo(page);
  await goTab(page, 'Calendar');
  await page.getByRole('button', { name: /^(Add event|New event|Event)/ }).first().click();
  await page.getByPlaceholder('Title').fill('Ski trip');
  await expect(page.getByText('Length')).toHaveCount(0);

  await page.getByRole('button', { name: `Starts ${day(0)}` }).click();
  await page.getByRole('button', { name: day(2), exact: true }).click();
  // the end moved along with the start
  await page.getByRole('button', { name: `Ends ${day(2)}` }).click();
  await expect(page.getByRole('button', { name: day(1), exact: true })).toBeDisabled();
  await page.getByRole('button', { name: day(4), exact: true }).click();
  await expect(page.getByRole('button', { name: `Ends ${day(4)}` })).toBeVisible();

  await page.getByRole('switch', { name: 'All day' }).click();
  await expect(page.getByRole('button', { name: /15 minutes later/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add event', exact: true }).last().click();
  await expect(page.getByPlaceholder('Title')).toHaveCount(0);
  // on the agenda for each of its days
  await expect(page.getByText('Ski trip')).toHaveCount(3);
});
