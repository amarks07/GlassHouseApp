// Pure logic for the garage geofence (no React Native imports, so it's unit-tested in tests/).

/** What to do with the garage when a geofence event arrives. */
export function decideGarageAction(input: {
  event: 'arrive' | 'leave';
  doorState: string;
  openOnArrive: boolean;
  closeOnLeave: boolean;
  lastLeftAt: number | null;
  minAwayMinutes: number;
  now: number;
}): { service: 'open_cover' | 'close_cover' | null; reason: string } {
  const { event, doorState, now } = input;
  if (event === 'leave') {
    if (!input.closeOnLeave) return { service: null, reason: 'Closing on leave is off' };
    if (doorState === 'open' || doorState === 'opening') return { service: 'close_cover', reason: 'Closed the garage' };
    return { service: null, reason: `Garage was already ${doorState}` };
  }
  if (!input.openOnArrive) return { service: null, reason: 'Opening on arrival is off' };
  if (input.lastLeftAt === null) return { service: null, reason: "Didn't see you leave, so it stayed shut" };
  const awayMin = (now - input.lastLeftAt) / 60_000;
  if (awayMin < input.minAwayMinutes) return { service: null, reason: `Only away ${Math.max(0, Math.round(awayMin))} min, so it stayed shut` };
  if (doorState === 'closed' || doorState === 'closing') return { service: 'open_cover', reason: 'Opened the garage' };
  return { service: null, reason: `Garage was already ${doorState}` };
}

