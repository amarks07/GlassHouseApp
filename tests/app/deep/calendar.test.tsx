/// <reference types="jest" />
import { crawl } from '../../utils/crawl';

jest.setTimeout(600000);

test('phone: two levels deep on Calendar', () => crawl('phone', 'Calendar'));
test('wall: two levels deep on Calendar', () => crawl('wall', 'Calendar'));
