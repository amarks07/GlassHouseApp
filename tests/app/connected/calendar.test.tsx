/// <reference types="jest" />
import { connectedSettings, withFakeHa } from '../../utils/connected';
import { crawl } from '../../utils/crawl';

jest.mock('home-assistant-js-websocket', () => require('../../utils/fakeHa').wsModule);
withFakeHa();
jest.setTimeout(600000);

test('phone: connected, two levels deep on Calendar', () => crawl('phone', 'Calendar', { settings: connectedSettings }));
test('wall: connected, two levels deep on Calendar', () => crawl('wall', 'Calendar', { settings: connectedSettings }));
