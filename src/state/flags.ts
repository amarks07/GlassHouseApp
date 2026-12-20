/**
 * The demo house (src/ha/demo.ts) is a test fixture, not part of the app: people sign in and
 * link their own Home Assistant, or nothing. It's only offered in test builds
 * (EXPO_PUBLIC_DEMO_HOUSE=1, used by the e2e suite) and under Jest.
 */
export const demoHouseAvailable = process.env.EXPO_PUBLIC_DEMO_HOUSE === '1' || process.env.NODE_ENV === 'test';

/** Endless JS-driven animations (the HausLoader) flood Jest's fake timers with renders; under Jest they show their still frame. */
export const loopingAnimations = process.env.NODE_ENV !== 'test';
