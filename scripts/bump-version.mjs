// node scripts/bump-version.mjs patch|minor|major|X.Y.Z
// Sets the version in app.json and package.json (and package-lock.json) and prints it.
import { readFileSync, writeFileSync } from 'node:fs';

const arg = (process.argv[2] ?? 'patch').trim();
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const write = (f, j) => writeFileSync(f, JSON.stringify(j, null, 2) + '\n');

const app = read('app.json');
const [major, minor, patch] = app.expo.version.split('.').map(Number);
let next;
if (/^\d+\.\d+\.\d+$/.test(arg)) next = arg;
else if (arg === 'major') next = `${major + 1}.0.0`;
else if (arg === 'minor') next = `${major}.${minor + 1}.0`;
else if (arg === 'patch') next = `${major}.${minor}.${patch + 1}`;
else {
  console.error(`Expected patch, minor, major or X.Y.Z, got "${arg}"`);
  process.exit(1);
}
const newer = (a, b) => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};
if (!newer(next, app.expo.version)) {
  console.error(`${next} isn't higher than the current version ${app.expo.version}; installed apps would never offer it.`);
  process.exit(1);
}

app.expo.version = next;
write('app.json', app);
const pkg = read('package.json');
pkg.version = next;
write('package.json', pkg);
try {
  const lock = read('package-lock.json');
  lock.version = next;
  if (lock.packages?.['']) lock.packages[''].version = next;
  write('package-lock.json', lock);
} catch {
  // no lockfile
}
console.log(next);
