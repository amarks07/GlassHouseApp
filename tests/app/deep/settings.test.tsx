/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

jest.setTimeout(600000);

test('phone: two levels deep on Settings', () => crawl('phone', 'Settings'));
test('wall: two levels deep on Settings', () => crawl('wall', 'Settings'));
