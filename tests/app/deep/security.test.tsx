/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

jest.setTimeout(600000);

test('phone: two levels deep on Security', () => crawl('phone', 'Security'));
test('wall: two levels deep on Security', () => crawl('wall', 'Security'));
