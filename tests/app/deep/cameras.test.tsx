/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

jest.setTimeout(600000);

test('phone: two levels deep on Cameras', () => crawl('phone', 'Cameras'));
test('wall: two levels deep on Cameras', () => crawl('wall', 'Cameras'));
