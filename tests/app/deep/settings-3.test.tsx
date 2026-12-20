/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

// Settings is the biggest screen: it's crawled in four parts so each file stays small in memory.
jest.setTimeout(600000);

test('phone: two levels deep on Settings, part 4 of 4', () => crawl('phone', 'Settings', { part: [3, 4] }));
test('wall: two levels deep on Settings, part 4 of 4', () => crawl('wall', 'Settings', { part: [3, 4] }));
