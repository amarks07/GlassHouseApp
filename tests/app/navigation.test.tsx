/// <reference types="jest" />
import { fireEvent, screen } from '@testing-library/react-native';

import * as EnterModule from '@/components/Enter';

import { go, goTab, pressBack, renderApp, settle, tap, type Size } from '../utils/app';

jest.setTimeout(240000);

const pinned = { pinnedPanels: [{ urlPath: 'energy', title: 'Energy', icon: 'mdi:lightning-bolt' }] };
const selected = () => screen.getAllByRole('tab', { selected: true }).map((t) => t.props.accessibilityLabel);

describe.each<Size>(['phone', 'tablet', 'wall'])('%s', (size) => {
  test('after opening an app from the tab bar, the next tab stays open', async () => {
    await renderApp({ size, settings: pinned });
    await settle(2500);
    for (const next of ['Rooms', 'Calendar', 'Apps', 'Settings', 'Home']) {
      await goTab('Energy');
      await settle(1000);
      await goTab(next);
      await settle(1500);
      expect(selected()).toEqual([next]);
    }
  });

  test('after opening an app from the Apps page, the next tab stays open', async () => {
    await renderApp({ size });
    await settle(2500);
    await goTab('Apps');
    await tap(screen.getAllByText('Opens full page')[0]);
    await settle(1000);
    await goTab('Security');
    await settle(1500);
    expect(selected()).toEqual(['Security']);
  });

  test('the page being left stays hidden until the next one is on screen', async () => {
    await renderApp({ size });
    await settle(2500);
    const at: string[][] = [];
    const real = EnterModule.playEntry;
    const spy = jest.spyOn(EnterModule, 'playEntry').mockImplementation((kind) => {
      at.push(selected());
      real(kind);
    });
    for (const next of ['Rooms', 'Home']) {
      // not tap(): it lets seconds pass before React gets to show the next page
      await fireEvent.press(screen.getByRole('tab', { name: next }));
      for (let i = 0; i < 10; i++) await settle(50);
    }
    spy.mockRestore();
    expect(at).toEqual([['Rooms'], ['Home']]);
  });

  test('tapping two tabs quickly opens the last one, visible', async () => {
    await renderApp({ size });
    await settle(2500);
    await tap(screen.getByRole('tab', { name: 'Rooms' }));
    await tap(screen.getByRole('tab', { name: 'Security' }));
    await settle(1500);
    expect(selected()).toEqual(['Security']);
  });

  test('a page that was already opened another way while leaving is not left blank', async () => {
    await renderApp({ size });
    await settle(2500);
    const real = EnterModule.playEntry;
    const spy = jest.spyOn(EnterModule, 'playEntry').mockImplementation(real);
    await tap(screen.getByRole('tab', { name: 'Rooms' }));
    await go('/rooms');
    expect(selected()).toEqual(['Rooms']);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  test('Back from an app goes Home', async () => {
    await renderApp({ size, settings: pinned });
    await settle(2500);
    await goTab('Energy');
    await settle(1000);
    await pressBack();
    await settle(1000);
    expect(selected()).toEqual(['Home']);
  });
});
