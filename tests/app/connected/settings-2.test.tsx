/// <reference types="jest" />
import { connectedSettings, withFakeHa } from '../../utils/connected';
import { crawl } from '../../utils/crawl';

jest.mock('home-assistant-js-websocket', () => require('../../utils/fakeHa').wsModule);
withFakeHa();

// Settings is the biggest screen: it's crawled in four parts so each file stays small in memory.
jest.setTimeout(600000);

test('phone: two levels deep on Settings, part 3 of 4', () => crawl('phone', 'Settings', { settings: connectedSettings, part: [2, 4] }));
test('wall: two levels deep on Settings, part 3 of 4', () => crawl('wall', 'Settings', { settings: connectedSettings, part: [2, 4] }));
