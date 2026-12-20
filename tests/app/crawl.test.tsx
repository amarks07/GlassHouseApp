/// <reference types="jest" />
/**
 * Presses every control on every tab (one level deep), then backs out, at phone and wall sizes.
 * Catches crashes in handlers and keeps every screen's wiring exercised.
 */
import { screen } from '@testing-library/react-native';

import { controls, go, goTab, wakeUp, pressBack, pressTarget, renderApp, type Size } from '../utils/app';

jest.setTimeout(90000);

const HREF: Record<string, string> = { Home: '/', Rooms: '/rooms', Cameras: '/cameras', Calendar: '/calendar', Security: '/security', Apps: '/apps', Settings: '/settings' };

const SKIP = /^(Close|Swipe down to close)$/;

const TABS = ['Home', 'Rooms', 'Cameras', 'Calendar', 'Security', 'Apps', 'Settings'];
const cases: [Size, string][] = [];
for (const size of ['phone', 'wall'] as const) for (const tab of TABS) cases.push([size, tab]);

test.each(cases)('%s: every control on %s', async (size, tab) => {
  await renderApp({ size });
  if (tab !== 'Home') await goTab(tab);
  const targets = controls().filter((t) => !SKIP.test(t.name));
  for (const t of targets) {
    if (!screen.queryByRole('tab', { name: tab, selected: true })) await goTab(tab);
    await pressTarget(t);
    // back out of whatever opened (sheet, settings page, confirm)
    for (let i = 0; i < 3 && !screen.queryByRole('tab', { name: tab, selected: true }); i++) await pressBack();
    await pressBack();
    if (!screen.queryByRole('tab', { name: tab })) await wakeUp();
    if (!screen.queryByRole('tab', { name: tab })) await go(HREF[tab]);
    if (!screen.queryByRole('tab', { name: tab })) throw new Error(`lost the tab bar after pressing ${t.role} "${t.name}"`);
  }
});
