/// <reference types="jest" />
import { fakeFetch, ha } from './fakeHa';

/** Settings for an app connected to the pretend Home Assistant. */
export const connectedSettings = { demoMode: false, haUrl: 'http://ha.local:8123', haToken: 'test-token' };

/** Reset the pretend Home Assistant before each test and route fetch to it. */
export function withFakeHa() {
  beforeEach(() => {
    ha.reset();
    global.fetch = fakeFetch as unknown as typeof fetch;
  });
}
