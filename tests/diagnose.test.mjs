import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainProbe, probeHa } from '../src/ha/diagnose.ts';

const url = 'http://192.168.8.228:8123';
test('401 means Home Assistant is there; the websocket is the problem', () => {
  assert.match(explainProbe(url, { kind: 'status', status: 401 }), /answered.*live connection/);
});
test('other statuses point at the port', () => {
  assert.match(explainProbe(url, { kind: 'status', status: 404 }), /doesn't look like Home Assistant/);
});
test('timeout on a LAN address mentions Wi-Fi, VPN and the browser test', () => {
  const m = explainProbe(url, { kind: 'timeout' });
  assert.match(m, /Nothing answered/); assert.match(m, /VPN/); assert.match(m, /browser/);
});
test('refused names host and port', () => {
  assert.match(explainProbe(url, { kind: 'error', message: 'Network request failed' }), /192\.168\.8\.228 on port 8123/);
});
test('cleartext and certificate errors are called out', () => {
  assert.match(explainProbe(url, { kind: 'error', message: 'CLEARTEXT communication not permitted' }), /unencrypted/);
  assert.match(explainProbe('https://x.duckdns.org', { kind: 'error', message: 'Trust anchor for certification path not found' }), /certificate/);
});
test('probeHa hits /api/ and maps results', async () => {
  let hit;
  assert.deepEqual(await probeHa(url + '/', async (u) => { hit = u; return { status: 401 }; }), { kind: 'status', status: 401 });
  assert.equal(hit, url + '/api/');
  assert.deepEqual(await probeHa(url, async () => { throw new Error('Network request failed'); }), { kind: 'error', message: 'Network request failed' });
});
import { addressCandidates } from '../src/ha/diagnose.ts';
test('bare host tries 8123 then port 80; explicit forms are kept', () => {
  assert.deepEqual(addressCandidates('192.168.8.228'), ['http://192.168.8.228:8123', 'http://192.168.8.228']);
  assert.deepEqual(addressCandidates('192.168.8.228:80'), ['http://192.168.8.228:80']);
  assert.deepEqual(addressCandidates('http://192.168.8.228/'), ['http://192.168.8.228']);
  assert.deepEqual(addressCandidates('HTTPS://my.duckdns.org'), ['https://my.duckdns.org']);
  assert.deepEqual(addressCandidates('  '), []);
});
