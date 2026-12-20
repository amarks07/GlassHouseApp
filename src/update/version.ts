/*
 * Update checks, the pure part (no React, covered by tests/update.test.mjs).
 *
 * Installed Android apps learn about new versions from the repository's GitHub releases:
 * pushing a tag like v0.2.0 builds the APK on EAS and publishes it as a release asset
 * (.github/workflows/ci.yml). The web build compares the build id it was made with against
 * /version.json, which `npm run build:web` writes next to it.
 */

export const RELEASES_API = 'https://api.github.com/repos/amarks07/GlassHouseApp/releases/latest';
export const RELEASES_PAGE = 'https://github.com/amarks07/GlassHouseApp/releases/latest';

/** check on launch, then this often while the app runs (wall hubs run for weeks) */
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** "v1.2.3", "1.2", "1.2.3-beta.1" → [1, 2, 3]; anything else → null */
export function parseVersion(v: string | null | undefined): number[] | null {
  const m = /^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+].*)?\s*$/i.exec(v ?? '');
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/** true when `latest` is a higher version than `current` */
export function isNewer(latest: string | null | undefined, current: string | null | undefined): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

export interface ReleaseInfo {
  /** "0.2.0" (no leading v) */
  version: string;
  /** release notes, trimmed for display */
  notes: string;
  /** the release's page on GitHub */
  pageUrl: string;
  /** direct download of the APK, when the release has one */
  apkUrl: string | null;
  publishedAt: string | null;
  /** web only: the build id from /version.json */
  build?: string;
}

interface GitHubAsset {
  name?: unknown;
  browser_download_url?: unknown;
}

/** Reads GitHub's "latest release" response. Drafts, prereleases and releases without a version tag are ignored. */
export function releaseFromGitHub(json: unknown): ReleaseInfo | null {
  if (!json || typeof json !== 'object') return null;
  const r = json as Record<string, unknown>;
  if (r.draft === true || r.prerelease === true) return null;
  const tag = typeof r.tag_name === 'string' ? r.tag_name : '';
  const parsed = parseVersion(tag);
  if (!parsed) return null;
  const assets = Array.isArray(r.assets) ? (r.assets as GitHubAsset[]) : [];
  const apk = assets.find((a) => typeof a.name === 'string' && /\.apk$/i.test(a.name) && typeof a.browser_download_url === 'string');
  return {
    version: parsed.join('.'),
    notes: shortNotes(typeof r.body === 'string' ? r.body : ''),
    pageUrl: typeof r.html_url === 'string' ? r.html_url : RELEASES_PAGE,
    apkUrl: apk ? (apk.browser_download_url as string) : null,
    publishedAt: typeof r.published_at === 'string' ? r.published_at : null,
  };
}

/** Release notes as plain lines: markdown headings, links and GitHub's "Full Changelog" footer removed, at most `max` lines. */
export function shortNotes(body: string, max = 6): string {
  const lines = body
    .replace(/\r/g, '')
    .split('\n')
    .map((l) =>
      l
        .replace(/^#+\s*/, '')
        .replace(/^\s*[-*]\s+/, '• ')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\s+by @\S+ in https:\/\/\S+$/, '')
        .replace(/\*\*/g, '')
        .trim(),
    )
    .filter((l) => l && !/^full changelog/i.test(l) && !/^what's changed$/i.test(l) && !/^new contributors$/i.test(l));
  const kept = lines.slice(0, max);
  if (lines.length > max) kept.push(`…and ${lines.length - max} more`);
  return kept.join('\n');
}

/** The web build's /version.json → its build id, or null. */
export function buildFromVersionFile(json: unknown): { build: string; version: string } | null {
  if (!json || typeof json !== 'object') return null;
  const r = json as Record<string, unknown>;
  if (typeof r.build !== 'string' || !r.build) return null;
  return { build: r.build, version: typeof r.version === 'string' ? r.version : '' };
}
