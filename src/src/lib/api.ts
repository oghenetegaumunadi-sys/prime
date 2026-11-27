import { auth } from './firebase.ts';

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser;
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;
  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}`
    );
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(
      `The server returned an unexpected response for ${path}. Please check the Vercel API deployment and try again.`
    );
  }

  return data as T;
}

export function formatDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatPlatformName(platform: string): string {
  switch (platform) {
    case 'zoom':
      return 'Zoom';
    case 'teams':
      return 'Microsoft Teams';
    case 'meet':
      return 'Google Meet';
    default:
      return platform;
  }
}

export function detectPlatformFromUrl(url: string): 'zoom' | 'teams' | 'meet' | null {
  const lower = url.toLowerCase();
  if (lower.includes('zoom.us') || lower.includes('zoom.com')) {
    return 'zoom';
  }
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) {
    return 'teams';
  }
  if (lower.includes('meet.google.com')) {
    return 'meet';
  }
  return null;
}

export function getMeetingLaunchUrls(
  rawUrl: string,
  platform: 'zoom' | 'teams' | 'meet'
): { directUrl: string; browserUrl: string; isZoomWebAdapted: boolean } | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const directUrl = parsed.toString();

    if (
      platform === 'zoom' &&
      (parsed.hostname.includes('zoom.us') || parsed.hostname.includes('zoom.com'))
    ) {
      const joinMatch = parsed.pathname.match(/\/j\/(\d+)/i);
      if (joinMatch?.[1]) {
        const webUrl = new URL(`https://app.zoom.us/wc/${joinMatch[1]}/join`);
        const pwd = parsed.searchParams.get('pwd');
        if (pwd) {
          webUrl.searchParams.set('pwd', pwd);
        }
        return {
          directUrl,
          browserUrl: webUrl.toString(),
          isZoomWebAdapted: true,
        };
      }
    }

    return {
      directUrl,
      browserUrl: directUrl,
      isZoomWebAdapted: false,
    };
  } catch {
    return null;
  }
}

