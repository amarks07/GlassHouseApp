/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

jest.setTimeout(600000);

test('phone: two levels deep on Apps', () => crawl('phone', 'Apps'));
test('wall: two levels deep on Apps', () => crawl('wall', 'Apps'));
