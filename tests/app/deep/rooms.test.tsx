/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

jest.setTimeout(600000);

test('phone: two levels deep on Rooms', () => crawl('phone', 'Rooms'));
test('wall: two levels deep on Rooms', () => crawl('wall', 'Rooms'));
