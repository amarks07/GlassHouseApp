// Draws the Android Auto icons (assets/images/car/*.png) from the app's Lucide icons: white on
// clear, tinted by the car. Run after changing the list: node scripts/car-icons.mjs
// (needs Chromium: npx playwright install chromium, or set CHROME_PATH).
import { readFileSync } from 'node:fs';

import { chromium } from '@playwright/test';

const ICONS = { garage: 'warehouse', lock: 'lock', unlock: 'lock-open', shield: 'shield-check', home: 'house', moon: 'moon', power: 'power', offline: 'wifi-off' };
const SIZE = 192;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
for (const [name, lucide] of Object.entries(ICONS)) {
  // the file itself imports React Native, so take just its list of shapes
  const source = readFileSync(new URL(`../node_modules/lucide-react-native/dist/esm/icons/${lucide}.mjs`, import.meta.url), 'utf8');
  const node = new Function(`return (${/const __iconData = (\{[\s\S]*?\n\});/.exec(source)[1]}).node`)();
  const shapes = node.map(([tag, { key, ...attrs }]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  await page.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`);
  await page.screenshot({ path: `assets/images/car/${name}.png`, omitBackground: true });
}
await browser.close();
