import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchProfile, recognizedNames } from '../src/people/match.ts';

const profiles = [
  { id: 'a', name: 'Adam', aliases: ['adam_m'], theme: 'dark', backgroundId: 'aurora', customBackgroundUri: null, glassStyle: 'regular' },
  { id: 'b', name: 'Sam', aliases: [], theme: 'light', backgroundId: 'dawn', customBackgroundUri: null, glassStyle: 'frosted' },
];

test('names from a Frigate / generic sensor state', () => {
  assert.deepEqual(recognizedNames('Adam'), ['Adam']);
  assert.deepEqual(recognizedNames('unknown'), []);
  assert.deepEqual(recognizedNames('3'), []);
});

test('names from attributes (Double Take, image_processing)', () => {
  assert.deepEqual(recognizedNames('1', { faces: [{ name: 'sam', confidence: 92 }] }), ['sam']);
  assert.deepEqual(recognizedNames('idle', { matches: [{ name: 'adam_m' }, { name: 'adam_m' }], name: 'Adam' }), ['Adam', 'adam_m']);
});

test('matching profiles is case-insensitive and uses aliases', () => {
  assert.equal(matchProfile(profiles, ['SAM'])?.id, 'b');
  assert.equal(matchProfile(profiles, ['adam_m'])?.id, 'a');
  assert.equal(matchProfile(profiles, ['stranger']), null);
});
