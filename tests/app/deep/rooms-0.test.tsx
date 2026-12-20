/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

// Rooms is crawled in two parts so each file stays small in memory.
jest.setTimeout(600000);

test('phone: two levels deep on Rooms, part 1 of 2', () => crawl('phone', 'Rooms', { part: [0, 2] }));
test('wall: two levels deep on Rooms, part 1 of 2', () => crawl('wall', 'Rooms', { part: [0, 2] }));
