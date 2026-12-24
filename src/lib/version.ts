export const APP_VERSION = '2.1.0';
export const GITHUB_REPO = 'avadhutgiri12/addy-studio';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases/latest`;

export interface UpdateInfo {
  latestVersion: string;
  currentVersion: string;
  releaseName: string;
  releaseNotes: string;
  downloadUrl: string;
  releasePageUrl: string;
  publishedAt: string;
}

function parseVersion(v: string): number[] {
  return v
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10) || 0);
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

export async function checkForAppUpdate(): Promise<UpdateInfo | null> {
  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const tag = data.tag_name ?? '';
    if (!tag || !isNewerVersion(tag, APP_VERSION)) return null;

    const apkAsset = data.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk'));

    return {
      latestVersion: tag.replace(/^v/i, ''),
      currentVersion: APP_VERSION,
      releaseName: data.name || `Addy Studio ${tag}`,
      releaseNotes: data.body || 'Bug fixes and improvements.',
      downloadUrl: apkAsset?.browser_download_url || data.html_url || GITHUB_RELEASES_PAGE,
      releasePageUrl: data.html_url || GITHUB_RELEASES_PAGE,
      publishedAt: data.published_at || '',
    };
  } catch {
    // Offline or rate-limited — stay silent
    return null;
  }
}
