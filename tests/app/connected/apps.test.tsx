/// <reference types="jest" />
import { connectedSettings, useFakeHa } from '../../utils/connected';
import { crawl } from '../../utils/crawl';

jest.mock('home-assistant-js-websocket', () => require('../../utils/fakeHa').wsModule);
useFakeHa();
jest.setTimeout(600000);

test('phone: connected, two levels deep on Apps', () => crawl('phone', 'Apps', { settings: connectedSettings }));
test('wall: connected, two levels deep on Apps', () => crawl('wall', 'Apps', { settings: connectedSettings }));
