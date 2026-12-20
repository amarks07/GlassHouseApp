/// <reference types="jest" />
import { connectedSettings, withFakeHa } from '../../utils/connected';
import { crawl } from '../../utils/crawl';

// Rooms is crawled in two parts so each file stays small in memory.
jest.mock('home-assistant-js-websocket', () => require('../../utils/fakeHa').wsModule);
withFakeHa();
jest.setTimeout(600000);

test('phone: connected, two levels deep on Rooms, part 1 of 2', () => crawl('phone', 'Rooms', { settings: connectedSettings, part: [0, 2] }));
test('wall: connected, two levels deep on Rooms, part 1 of 2', () => crawl('wall', 'Rooms', { settings: connectedSettings, part: [0, 2] }));
