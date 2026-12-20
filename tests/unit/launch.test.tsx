/// <reference types="jest" />
import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Enter, entryHeld, holdEntry, playEntry, releaseEntry } from '@/components/Enter';
import { launchPhase } from '@/shell/ConnectionGate';

describe('launch screen minimum time', () => {
  const base = { launched: true, launchMinDone: false, hidden: false };
  it('stays on the launch screen until the minimum time has passed', () => {
    expect(launchPhase(null, base)).toBe('launching');
    expect(launchPhase(null, { ...base, launchMinDone: true })).toBeNull();
  });
  it('never holds a launch that was not shown, or over Settings', () => {
    expect(launchPhase(null, { ...base, launched: false })).toBeNull();
    expect(launchPhase(null, { ...base, hidden: true })).toBeNull();
  });
  it('lets a real problem through straight away', () => {
    expect(launchPhase('disconnected', base)).toBe('disconnected');
    expect(launchPhase('tokenExpired', base)).toBe('tokenExpired');
  });
});

describe('dashboard entry waits for the launch screen', () => {
  afterEach(async () => {
    await act(async () => releaseEntry());
  });

  it('keeps tiles hidden while held, then plays them in once released', async () => {
    holdEntry();
    const view = await render(
      <Enter>
        <Text>tile</Text>
      </Enter>,
    );
    expect(view.getByText('tile')).toBeTruthy();
    expect(entryHeld()).toBe(true);
    // a tab change while held doesn't sneak the tiles in early
    await act(async () => playEntry('from-right'));
    expect(entryHeld()).toBe(true);
    await act(async () => releaseEntry());
    expect(entryHeld()).toBe(false);
  });

  it('release without a hold does nothing', () => {
    expect(entryHeld()).toBe(false);
    releaseEntry();
    expect(entryHeld()).toBe(false);
  });
});
