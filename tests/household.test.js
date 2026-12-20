import assert from 'node:assert/strict';
import { defaultSettings } from '../src/state/settings.tsx';
import { householdPeople, linkLegacyPeople, mergeDashboards, mergeShared, personalSnapshot, personalView, routePatch } from '../src/people/household.ts';
import { encodeHomeKeys, findHomeKeys } from '../src/account/logic.ts';
import { mergeHome } from '../src/account/ProfileSync.tsx';
import { stableJson } from '../src/account/profile.ts';

const base = { ...defaultSettings, theme: 'light', people: { pat: { name: 'Pat', theme: 'dark', glassStyle: 'frosted' } } };

describe('each person keeps their own look', () => {
  test('their values over the home\'s', () => {
    const v = personalView(base, 'pat');
    assert.equal(v.theme, 'dark');
    assert.equal(v.glassStyle, 'frosted');
    assert.equal(v.backgroundId, defaultSettings.backgroundId);
    assert.equal(personalView(base, null).theme, 'light');
    assert.equal(personalView(base, 'nobody').theme, 'light');
  });

  test('a photo background only shows on a device that has it', () => {
    const s = { ...base, customBackgrounds: ['file:///a.jpg'], people: { pat: { customBackgroundUri: 'file:///b.jpg' }, sam: { customBackgroundUri: 'file:///a.jpg' } } };
    assert.equal(personalView(s, 'pat').customBackgroundUri, null);
    assert.equal(personalView(s, 'sam').customBackgroundUri, 'file:///a.jpg');
  });

  test('changes to their look go to them; the rest goes to the home', () => {
    const next = routePatch(base, 'pat', { theme: 'system', calendarWeekStart: 1 });
    assert.equal(next.people.pat.theme, 'system');
    assert.equal(next.people.pat.name, 'Pat');
    assert.equal(next.theme, 'light');
    assert.equal(next.calendarWeekStart, 1);
    assert.equal(routePatch(base, null, { theme: 'dark' }).theme, 'dark');
    const sam = routePatch(base, 'sam', { haptics: false });
    assert.deepEqual(sam.people.sam, { haptics: false });
  });

  test('the first sign-in keeps the look on screen', () => {
    const snap = personalSnapshot(base);
    assert.equal(snap.theme, 'light');
    assert.equal(snap.name, undefined);
    assert.equal('calendarWeekStart' in snap, false);
  });
});

describe('the household', () => {
  const ents = {
    'person.pat': { entity_id: 'person.pat', attributes: { friendly_name: 'Pat', user_id: 'pat', entity_picture: '/api/image/serve/1/512x512' } },
    'person.dog': { entity_id: 'person.dog', attributes: { friendly_name: 'Dog' } },
    'light.x': { entity_id: 'light.x', attributes: { user_id: 'nope' } },
  };

  test('Home Assistant people with a user, and anyone who has signed in', () => {
    const list = householdPeople(ents, { sam: { name: 'Sam', aliases: ['samuel'] }, ghost: {} });
    assert.deepEqual(list.map((p) => p.id), ['pat', 'sam']);
    assert.equal(list[0].picture, '/api/image/serve/1/512x512');
    assert.deepEqual(list[1].aliases, ['samuel']);
  });

  test('looks from before accounts move to the account with the same name', () => {
    const legacy = [
      { id: 'p1', name: 'pat ', aliases: ['patty'], theme: 'dark', backgroundId: 'sunset', customBackgroundUri: null, glassStyle: 'clear', dashboardId: 'd2' },
      { id: 'p2', name: 'Grandma', aliases: [], theme: 'light', backgroundId: 'aurora', customBackgroundUri: null, glassStyle: 'regular' },
    ];
    const out = linkLegacyPeople(legacy, householdPeople(ents, {}), { pat: { name: 'Pat', glassStyle: 'tinted' } });
    assert.equal(out.people.pat.backgroundId, 'sunset');
    assert.equal(out.people.pat.dashboardId, 'd2');
    // what the account already chose stays
    assert.equal(out.people.pat.glassStyle, 'tinted');
    assert.deepEqual(out.people.pat.aliases, ['patty']);
    assert.deepEqual(out.legacy.map((l) => l.id), ['p2']);
    assert.equal(linkLegacyPeople([legacy[1]], householdPeople(ents, {}), {}), null);
  });
});

describe('two devices saving the home at once', () => {
  test('each keeps what it changed', () => {
    const was = { a: 1, b: 1, people: { pat: { theme: 'dark' }, sam: { theme: 'light' } } };
    const mine = { a: 2, b: 1, people: { pat: { theme: 'light' }, sam: { theme: 'light' } } };
    const theirs = { a: 1, b: 3, people: { pat: { theme: 'dark' }, sam: { theme: 'dark' } }, c: 1 };
    assert.deepEqual(mergeShared(was, mine, theirs), { a: 2, b: 3, c: 1, people: { pat: { theme: 'light' }, sam: { theme: 'dark' } } });
  });

  test('removals carry over too', () => {
    assert.deepEqual(mergeShared({ a: 1, x: 1 }, { a: 1 }, { a: 1, x: 1, y: 2 }), { a: 1, y: 2 });
  });

  test('dashboards merge one at a time', () => {
    const d = (id, name) => ({ id, name });
    const out = mergeDashboards([d('home', 'Home'), d('k', 'Kitchen')], [d('home', 'My home'), d('k', 'Kitchen'), d('new', 'New')], [d('home', 'Home'), d('k', 'Kitchen 2'), d('theirs', 'T')]);
    assert.deepEqual(out, [d('home', 'My home'), d('k', 'Kitchen 2'), d('theirs', 'T'), d('new', 'New')]);
  });

  test('the open dashboard stays per device', () => {
    const settings = { shared: {}, phone: {}, hub: {} };
    const dash = (activeId, ids) => ({ activeId, dashboards: ids.map((id) => ({ id, name: id, widgets: {}, layouts: { wall: [] } })) });
    const out = mergeHome({ settings, dashboards: dash('a', ['a']) }, { settings, dashboards: dash('b', ['a', 'b']) }, { settings, dashboards: dash('a', []) });
    assert.equal(out.dashboards.activeId, 'b');
    // the dashboard this device had open was deleted elsewhere
    const gone = mergeHome({ settings, dashboards: dash('b', ['a', 'b']) }, { settings, dashboards: dash('b', ['a', 'b']) }, { settings, dashboards: dash('a', ['a']) });
    assert.equal(gone.dashboards.activeId, 'a');
  });

  test('key order never reads as a change', () => {
    assert.equal(stableJson({ a: 1, b: { d: 1, c: [2, { y: 1, x: 2 }] } }), stableJson({ b: { c: [2, { x: 2, y: 1 }], d: 1 }, a: 1 }));
  });
});

test('the home keys live in a Home Assistant helper', () => {
  const keys = { id: 'a'.repeat(32), key: 'b'.repeat(64) };
  const value = encodeHomeKeys(keys);
  assert.equal(value.length <= 255, true);
  assert.deepEqual(findHomeKeys([{ entity_id: 'input_text.haus_marks_home', state: value }]), keys);
  // renamed, still named so
  assert.deepEqual(findHomeKeys([{ entity_id: 'input_text.other', state: value, attributes: { friendly_name: 'Haus Marks home' } }]), keys);
  assert.equal(findHomeKeys([{ entity_id: 'input_text.haus_marks_home', state: 'unknown' }]), null);
  assert.equal(findHomeKeys([{ entity_id: 'input_text.notes', state: value }]), null);
});
