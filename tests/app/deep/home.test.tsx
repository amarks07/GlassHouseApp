/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

jest.setTimeout(600000);

test('phone: two levels deep on Home', () => crawl('phone', 'Home'));
test('wall: two levels deep on Home', () => crawl('wall', 'Home'));
