/// <reference types="jest" />
/**
 * The dashboard's one rule: a tap does the widget's action, press-and-hold opens its details
 * and does nothing else — on the tile itself and on the switches and buttons inside it.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { WidgetConfig } from '@/state/dashboards';
import { WIDGETS } from '@/widgets/registry';
import { settle } from '../utils/app';
import { renderInApp } from '../utils/harness';

jest.setTimeout(60000);

/** Press, then let just the demo house's round trip pass (a door takes 3 s more to finish moving). */
async function tap(el: Parameters<typeof fireEvent.press>[0], event = 'press') {
  await act(async () => {
    fireEvent(el, event);
  });
  await settle(450);
}

async function show(cfg: Partial<WidgetConfig> & { type: WidgetConfig['type'] }, w = 2, h = 2) {
  const Comp = WIDGETS[cfg.type].component;
  const config = { id: 'w1', ...cfg } as WidgetConfig;
  await renderInApp(() => <Comp config={config} w={w} h={h} width={w * 160} height={h * 160} editing={false} />, { size: 'wall' });
}
const closeButton = () => screen.queryAllByRole('button', { name: 'Close' });

test.each([
  [1, 1],
  [2, 1],
  [2, 2],
])('lock %ix%i: tap unlocks and locks again, hold only opens details', async (w, h) => {
  await show({ type: 'lock', entityId: 'lock.front_door' }, w, h);
  await tap(screen.getByText(/^Locked/), 'longPress');
  await screen.findByRole('button', { name: /^Unlock / });
  expect(screen.queryByText(/^Unlocked/)).toBeNull();
  await tap(closeButton()[0]);
  await settle(500);
  await tap(screen.getByText(/^Locked/));
  await waitFor(() => expect(screen.getByText(/^Unlocked/)).toBeTruthy());
  await settle(500);
  await tap(screen.getByText(/^Unlocked/));
  await waitFor(() => expect(screen.getByText(/^Locked/)).toBeTruthy());
});

test.each([
  [1, 1],
  [2, 1],
  [2, 2],
])('garage door %ix%i: hold only opens details, tap opens it, a second tap while moving is ignored', async (w, h) => {
  await show({ type: 'cover', entityId: 'cover.garage_door', title: 'Garage' }, w, h);
  await tap(screen.getByText(/^Closed/), 'longPress');
  await screen.findByRole('button', { name: 'Open Garage' });
  expect(screen.queryByText(/^Opening/)).toBeNull();
  await tap(closeButton()[0]);
  await settle(500);
  await tap(screen.getByText(/^Closed/));
  await waitFor(() => expect(screen.getAllByText(/^Opening/).length).toBeGreaterThan(0));
  await tap(screen.getAllByText(/^Opening/)[0]);
  await settle(500);
  expect(screen.queryByText(/^Closing/)).toBeNull();
  await settle(3500);
  await waitFor(() => expect(screen.getByText(/^Open ·|^Open$/)).toBeTruthy());
});

test('the details of a garage door open and close it', async () => {
  await show({ type: 'cover', entityId: 'cover.garage_door', title: 'Garage' });
  await tap(screen.getByText(/^Closed/), 'longPress');
  await tap(await screen.findByRole('button', { name: 'Open Garage' }));
  await settle(4000);
  await tap(screen.getByRole('button', { name: 'Close Garage' }));
  await waitFor(() => expect(screen.getAllByText(/^Closing/).length).toBeGreaterThan(0));
});

test('holding the switch inside a tile opens details without switching it', async () => {
  await show({ type: 'outlet', entityId: 'switch.garage_freezer_plug' });
  await tap(screen.getByRole('switch', { name: 'Freezer Plug' }), 'longPress');
  await screen.findByLabelText(/^Automations for Freezer Plug/);
  expect(screen.getAllByRole('switch', { name: 'Freezer Plug' })[0].props.accessibilityState.checked).toBe(true);
});

test('list rows: tapping the name acts, holding the name or the button opens details', async () => {
  await show({ type: 'buttonList', entityIds: ['lock.front_door', 'cover.garage_door'] }, 2, 4);
  await tap(screen.getByRole('button', { name: /^Unlock / }), 'longPress');
  await screen.findByText('Last changed');
  await tap(closeButton()[0]);
  await settle(500);
  await tap(screen.getByText(/^Locked/));
  await waitFor(() => expect(screen.getByText(/^Unlocked/)).toBeTruthy());
});

test('group buttons: a door opens on a tap, a panel button holds into the widget settings', async () => {
  const buttons = [
    { id: 'a', action: 'entity', entityId: 'lock.front_door', label: 'Front' },
    { id: 'b', action: 'entity', entityId: 'scene.movie', label: 'Movie' },
  ] as WidgetConfig['buttons'];
  await show({ type: 'group', buttons });
  await tap(screen.getByText('Movie'), 'longPress');
  await screen.findByText('Run scene');
  await tap(closeButton()[0]);
  await settle(500);
  await tap(screen.getByText('Front'));
  await waitFor(() => expect(screen.getByText(/^Unlocked/)).toBeTruthy());
});

test('light sliders: tap a light to switch it, hold it for its controls', async () => {
  await show({ type: 'lightFaders', entityIds: ['light.kitchen'] }, 2, 3);
  const before = screen.getByRole('switch', { name: 'Kitchen' }).props.accessibilityState.checked;
  await tap(screen.getByText('Kitchen'), 'longPress');
  await screen.findByLabelText(/^Automations for /);
  await tap(closeButton()[0]);
  await settle(500);
  expect(screen.getByRole('switch', { name: 'Kitchen' }).props.accessibilityState.checked).toBe(before);
  await tap(screen.getByText('Kitchen'));
  await waitFor(() => expect(screen.getByRole('switch', { name: 'Kitchen' }).props.accessibilityState.checked).toBe(!before));
});

test('a sensor has nothing to switch, but holding it shows its details', async () => {
  await show({ type: 'entity', entityId: 'sensor.indoor_temperature' }, 1, 1);
  await tap(screen.getByText('Inside'), 'longPress');
  await screen.findByText('Last changed');
});
