// Builds the web app with a build id baked in, and writes dist/version.json beside it.
// A running web app polls /version.json and offers a reload when the id there is different.
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'dist';
const { expo } = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
let sha = '';
try {
  sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  // not a git checkout
}
const build = `${expo.version}-${sha || 'local'}-${Date.now().toString(36)}`;

const res = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], {
  stdio: 'inherit',
  env: { ...process.env, EXPO_PUBLIC_BUILD_ID: build },
});
if (res.status !== 0) process.exit(res.status ?? 1);

writeFileSync(`${out}/version.json`, JSON.stringify({ version: expo.version, build }, null, 2) + '\n');
console.log(`Web build ${build} → ${out}/`);
