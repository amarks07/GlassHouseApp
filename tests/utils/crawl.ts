/// <reference types="jest" />
/**
 * Crawl helpers: press every control on a screen and, for each one that opens something
 * (a sheet, a settings page, a dialog), every new control inside it too, then back out.
 */
import { screen } from '@testing-library/react-native';

import { controls, fillInputs, go, pressBack, pressTarget, renderApp, wakeUp, type Size } from './app';

export const HREF: Record<string, string> = { Home: '/', Rooms: '/rooms', Cameras: '/cameras', Calendar: '/calendar', Security: '/security', Apps: '/apps', Settings: '/settings' };
const SKIP = /^(Close|Swipe down to close)$/;
type Target = ReturnType<typeof controls>[number];
const key = (t: Target) => `${t.role}|${t.name}|${t.index}`;

export async function crawl(size: Size, tab: string, opts: { only?: RegExp; part?: [number, number]; settings?: NonNullable<Parameters<typeof renderApp>[0]>['settings'] } = {}) {
  await renderApp({ size, settings: opts.settings });
  await go(HREF[tab]);
  const top = controls().filter((t) => !SKIP.test(t.name));
  const topKeys = new Set(top.map(key));
  const atTop = () => !!screen.queryByRole('tab', { name: tab, selected: true }) && controls().filter((c) => topKeys.has(key(c))).length >= topKeys.size * 0.8;
  const home = async () => {
    for (let i = 0; i < 4 && !atTop(); i++) await pressBack();
    if (!screen.queryByRole('tab', { name: tab })) await wakeUp();
    if (!atTop()) await go(HREF[tab]);
  };
  for (const [i, t] of top.entries()) {
    if (opts.only && !opts.only.test(t.name)) continue;
    // part [k, n]: only every n-th control starting at k, so a big screen can be split across files
    if (opts.part && i % opts.part[1] !== opts.part[0]) continue;
    await home();
    if (!(await pressTarget(t))) continue;
    await fillInputs();
    // identical buttons (one Move per room) run the same code, so press each name once
    const seen = new Set<string>();
    const inner = controls().filter((c) => !SKIP.test(c.name) && !topKeys.has(key(c)) && !seen.has(c.name) && !!seen.add(c.name));
    for (const c of inner) {
      await home();
      if (!(await pressTarget(t))) break;
      await pressTarget(c);
      await fillInputs();
    }
  }
  await home();
}
