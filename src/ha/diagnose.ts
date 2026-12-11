/**
 * "Couldn't connect" can mean the address is wrong, the phone is on another network, a VPN
 * is in the way, Android blocked plain http, or Home Assistant answered but the live
 * (websocket) connection didn't. A plain HTTP request to /api/ tells these apart.
 * explainProbe is pure; tested in tests/diagnose.test.mjs.
 */

export type Probe =
  | { kind: 'status'; status: number }
  | { kind: 'error'; message: string }
  | { kind: 'timeout' };

export const PROBE_TIMEOUT_MS = 6000;

function hostPort(url: string): { host: string; port: string } {
  const m = url.match(/^(https?):\/\/([^/:?#]+)(?::(\d+))?/i);
  if (!m) return { host: url, port: '' };
  return { host: m[2], port: m[3] ?? (m[1].toLowerCase() === 'https' ? '443' : '80') };
}

const isPrivateIp = (host: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);

export function explainProbe(url: string, probe: Probe): string {
  const { host, port } = hostPort(url);
  const local = isPrivateIp(host) || host.endsWith('.local');
  const network = local
    ? ' Make sure this device is on the same Wi-Fi as Home Assistant (not a guest network), and that no VPN is running on it.'
    : '';
  const browser = ` A quick test: open ${url} in this device's web browser.`;

  if (probe.kind === 'status') {
    if (probe.status === 401 || probe.status === 200)
      return `Home Assistant answered at ${url}, but the live connection was blocked. If a proxy or add-on sits in front of Home Assistant, turn on websocket support there.`;
    return `Something answered at ${url} (HTTP ${probe.status}), but it doesn't look like Home Assistant. Check the port — Home Assistant uses 8123 unless you changed it.`;
  }
  if (probe.kind === 'error' && /cleartext/i.test(probe.message))
    return `Android blocked the unencrypted http:// connection to ${url}. Use an https:// address, or install a build of the app that allows local http.`;
  if (probe.kind === 'error' && /ssl|certificate|trust anchor|handshake/i.test(probe.message))
    return `${url} uses https but its certificate isn't trusted by this device. Try http:// with port 8123, or use your trusted (e.g. Nabu Casa or DuckDNS) address.`;
  if (probe.kind === 'timeout')
    return `Nothing answered at ${url} within ${PROBE_TIMEOUT_MS / 1000} seconds. Check the IP address and port (${port}).${network}${browser}`;
  return `Couldn't open a connection to ${host} on port ${port}. Check the IP address, and that Home Assistant is running and uses port ${port}.${network}${browser}`;
}

/** Plain HTTP request to /api/ — 401 means Home Assistant is there. */
export async function probeHa(url: string, fetchImpl: typeof fetch = fetch): Promise<Probe> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${url.replace(/\/+$/, '')}/api/`, { method: 'GET', signal: ctrl.signal });
    return { kind: 'status', status: res.status };
  } catch (e) {
    if (ctrl.signal.aborted) return { kind: 'timeout' };
    return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Addresses to try for what someone typed. A bare host ("192.168.1.50") tries Home
 * Assistant's default port 8123 first, then plain port 80 (some installs move it there).
 * Anything with a scheme or a port is used as typed.
 */
export function addressCandidates(input: string): string[] {
  const s = input.trim().replace(/\/+$/, '');
  if (!s) return [];
  if (/^https?:\/\//i.test(s)) return [s.replace(/^(https?)/i, (m) => m.toLowerCase())];
  const m = s.match(/^([^/:?#]+)(:\d+)?(.*)$/);
  if (!m) return [`http://${s}`];
  const [, host, port, rest] = m;
  if (port) return [`http://${host}${port}${rest}`];
  return [`http://${host}:8123${rest}`, `http://${host}${rest}`];
}
