import assert from 'node:assert/strict';
import { test } from 'node:test';

import { entityAllowed, parseManifest, serviceAllowed } from '../src/apps/manifest.ts';

const good = {
  manifestVersion: 1,
  id: 'com.example.chores',
  name: 'Chores',
  version: '1.0.0',
  entry: 'index.html',
  icon: 'icon.png',
  modes: ['tab', 'widget'],
  widget: { url: 'widget.html', sizes: [[2, 2], [4, 2]] },
  permissions: { entities: ['todo.chores', 'sensor.washer_*'], services: ['todo.add_item'], cameras: false },
};

test('a valid manifest resolves URLs against where it was loaded from', () => {
  const r = parseManifest(good, 'http://ha.local:8123/local/glass-apps/chores/glasshouse-app.json');
  assert.equal(r.ok, true);
  assert.equal(r.manifest.entry, 'http://ha.local:8123/local/glass-apps/chores/index.html');
  assert.equal(r.manifest.widget.url, 'http://ha.local:8123/local/glass-apps/chores/widget.html');
  assert.equal(r.manifest.icon, 'http://ha.local:8123/local/glass-apps/chores/icon.png');
});

test('every problem is reported', () => {
  const r = parseManifest({ manifestVersion: 2, id: 'Chores', modes: [], permissions: { entities: ['*'], services: ['*.*'] } });
  assert.equal(r.ok, false);
  assert.ok(r.errors.length >= 5, r.errors.join('\n'));
});

test('relative URLs need a base', () => {
  const r = parseManifest(good);
  assert.equal(r.ok, false);
});

test('entity patterns', () => {
  const m = { permissions: good.permissions };
  assert.equal(entityAllowed(m, 'sensor.washer_status'), true);
  assert.equal(entityAllowed(m, 'sensor.dryer_status'), false);
  assert.equal(entityAllowed(m, 'todo.chores'), true);
  assert.equal(entityAllowed(m, 'todo.chores_secret'), false);
});

test('service calls must be listed and target allowed entities', () => {
  const m = { permissions: good.permissions };
  assert.equal(serviceAllowed(m, 'todo', 'add_item', { entity_id: 'todo.chores', item: 'x' }).ok, true);
  assert.equal(serviceAllowed(m, 'todo', 'remove_item', { entity_id: 'todo.chores' }).ok, false);
  assert.equal(serviceAllowed(m, 'todo', 'add_item', { entity_id: 'todo.groceries' }).ok, false);
  assert.equal(serviceAllowed(m, 'todo', 'add_item', {}).ok, false);
  assert.equal(serviceAllowed(m, 'todo', 'add_item', { entity_id: 'all' }).ok, false);
  assert.equal(serviceAllowed(m, 'todo', 'add_item', { entity_id: 'todo.chores', area_id: 'kitchen' }).ok, false);
});
