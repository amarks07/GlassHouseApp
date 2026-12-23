/// <reference types="jest" />
/** The Android Auto session: connecting without React, drawing rows, running taps. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { registerCar } from '@/car/register.android';
import { SETTINGS_KEY } from '@/state/settings';
import { ERR_CANNOT_CONNECT, ERR_INVALID_AUTH, ha } from '../utils/fakeHa';

jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);

type Item = { title: { text: string }; detailedText: { text: string }; onPress?: () => void };
type ListConfig = { sections?: { items: Item[] } };
type Button = { title: string; onPress: () => void };
const mockCar = {
  listeners: {} as Record<string, () => void>,
  lists: [] as { config: { onPopped?: () => void }; rows: Item[] | undefined; pushed: boolean }[],
  messages: [] as { message: { text: string }; actions: { android: Button[] } }[],
};
jest.mock('@iternio/react-native-auto-play', () => {
  return {
    HybridAutoPlay: {
      addListener: (ev: string, cb: () => void) => {
        mockCar.listeners[ev] = cb;
        return () => {};
      },
      popTemplate: jest.fn(async () => undefined),
    },
    ListTemplate: class {
      me;
      constructor(config: ListConfig) {
        this.me = { config, rows: config.sections?.items, pushed: false };
        mockCar.lists.push(this.me as never);
      }
      setRootTemplate = async () => undefined;
      push = async () => {
        this.me.pushed = true;
      };
      updateSections = async (s: { items: Item[] }) => {
        this.me.rows = s.items;
      };
    },
    MessageTemplate: class {
      constructor(config: never) {
        mockCar.messages.push(config);
      }
      push = async () => undefined;
    },
  };
});

const tick = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const save = (s: object) => AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
const row = (list: number, title: string) => mockCar.lists[list].rows!.find((r) => r.title.text === title)!;
const services = () => ha.conn!.sent.filter((m) => m.type === 'call_service').map((m) => `${m.domain}.${m.service}`);

beforeAll(() => registerCar());
beforeEach(async () => {
  jest.useFakeTimers();
  ha.reset();
  mockCar.lists = [];
  mockCar.messages = [];
  await save({ haUrl: 'http://192.168.1.5:8123', haRemoteUrl: 'https://home.example.org', haToken: 'token' });
});
afterEach(() => {
  mockCar.listeners.didDisconnect();
  jest.useRealTimers();
});

test('shows the car spinner, then the house, and disconnects with the car', async () => {
  mockCar.listeners.didConnect();
  expect(mockCar.lists[0].rows).toBeUndefined();
  await tick();
  expect(mockCar.lists[0].rows!.length).toBeGreaterThan(0);
  const conn = ha.conn!;
  mockCar.listeners.didDisconnect();
  expect(conn.closed).toBe(true);
});

test('a closed garage door asks, then opens', async () => {
  const door = Object.values(ha.entities).find((x) => x.entity_id === 'cover.garage_door')!;
  ha.push([{ ...door, state: 'closed' }]);
  mockCar.listeners.didConnect();
  await tick();
  row(0, String(door.attributes.friendly_name)).onPress!();
  expect(services()).toEqual([]);
  const [open, cancel] = mockCar.messages[0].actions.android;
  expect([open.title, cancel.title]).toEqual(['Open', 'Cancel']);
  cancel.onPress();
  await tick();
  expect(services()).toEqual([]);
  open.onPress();
  await tick();
  expect(services()).toEqual(['cover.open_cover']);
});

test('the alarm opens its modes, and a refused change says so', async () => {
  ha.push([{ ...Object.values(ha.entities)[0], entity_id: 'alarm_control_panel.home', state: 'disarmed', attributes: {} }]);
  mockCar.listeners.didConnect();
  await tick();
  row(0, 'Alarm').onPress!();
  expect(mockCar.lists[1].pushed).toBe(true);
  row(1, 'Away').onPress!();
  await tick();
  expect(services()).toEqual(['alarm_control_panel.alarm_arm_away']);
  ha.handlers.call_service = () => {
    throw new Error('code required');
  };
  row(1, 'Night').onPress?.();
  await tick();
  jest.advanceTimersByTime(11_000); // the first change's "Working…" ends
  row(1, 'Night').onPress!();
  await tick();
  expect(mockCar.messages.at(-1)!.message.text).toMatch(/code/);
  mockCar.lists[1].config.onPopped!();
});

test('no signal: says so, keeps trying, then recovers; dead spots keep the last states', async () => {
  ha.connectError = ERR_CANNOT_CONNECT;
  mockCar.listeners.didConnect();
  await tick();
  expect(mockCar.lists[0].rows!.map((r) => r.title.text)).toEqual(["Can't reach home"]);
  ha.connectError = null;
  jest.advanceTimersByTime(15_000);
  await tick();
  expect(mockCar.lists[0].rows![0].title.text).not.toBe("Can't reach home");
  ha.conn!.fire('disconnected');
  expect(mockCar.lists[0].rows![0].detailedText.text).toMatch(/^Offline · last known/);
  ha.conn!.fire('ready');
  expect(mockCar.lists[0].rows![0].detailedText.text).not.toMatch(/Offline/);
  ha.conn!.fire('reconnect-error', ERR_INVALID_AUTH);
  expect(mockCar.lists[0].rows![0].title.text).toBe('Signed out');
});

test('explains a missing sign-in, a missing away address and a revoked sign-in', async () => {
  const first = async () => {
    mockCar.lists = [];
    mockCar.listeners.didConnect();
    await tick();
    return mockCar.lists[0].rows![0];
  };
  await save({ haUrl: '', haToken: '' });
  expect((await first()).title.text).toBe('Not signed in');
  await save({ haUrl: 'http://192.168.1.5:8123', haToken: 'token' });
  ha.connectError = ERR_CANNOT_CONNECT;
  const r = await first();
  expect(r.detailedText.text).toMatch(/away-from-home address/);
  ha.connectError = ERR_INVALID_AUTH;
  r.onPress!();
  await tick();
  expect(mockCar.lists[0].rows![0].title.text).toBe('Signed out');
});
