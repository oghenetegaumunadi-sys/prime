const ALLOWED_RECALL_REGIONS = new Set([
  'api',
  'us-west-2',
  'us-east-1',
  'eu-central-1',
  'ap-northeast-1',
]);

const ALLOWED_MEETING_HOSTS = [
  'zoom.us',
  'zoom.com',
  'meet.google.com',
  'teams.microsoft.com',
  'teams.live.com',
];

export interface RecallBotStatusChange {
  code: string;
  sub_code?: string | null;
  message?: string | null;
  created_at?: string;
}

export interface RecallBotResponse {
  id: string;
  meeting_url?: unknown;
  bot_name?: string;
  status_changes?: RecallBotStatusChange[];
}

export function isBotJoinConfigured(): boolean {
  return Boolean(process.env.RECALL_API_KEY?.trim());
}

function getRecallConfig(): { apiKey: string; baseUrl: string } {
  const apiKey = process.env.RECALL_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Autonomous bot joining requires RECALL_API_KEY in server secrets. Use Browser Join & Capture for free-forever recording.'
    );
  }
  const rawRegion = (process.env.RECALL_API_REGION || 'us-west-2').trim();
  const region = ALLOWED_RECALL_REGIONS.has(rawRegion) ? rawRegion : 'us-west-2';
  return {
    apiKey,
    baseUrl: `https://${region}.recall.ai/api/v1`,
  };
}

export function validateMeetingBotUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    const isAllowedHost = ALLOWED_MEETING_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    if (!isAllowedHost) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validateBotId(botId: unknown): string | null {
  if (typeof botId !== 'string') return null;
  const trimmed = botId.trim();
  return /^[a-zA-Z0-9_-]{8,128}$/.test(trimmed) ? trimmed : null;
}

async function recallFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { apiKey, baseUrl } = getRecallConfig();
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Token ${apiKey}`);
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : typeof data?.message === 'string'
          ? data.message
          : typeof data?.error === 'string'
            ? data.error
            : `Bot service request failed (${response.status}).`;
    throw new Error(detail);
  }
  return data as T;
}

export async function dispatchMeetingBot(params: {
  meetingUrl: string;
  botName?: string;
  meetingId: number;
  userId: number;
}): Promise<RecallBotResponse> {
  const cleanName = (params.botName || 'Prime Notetaker').trim().slice(0, 60);
  return await recallFetch<RecallBotResponse>('/bot/', {
    method: 'POST',
    body: JSON.stringify({
      meeting_url: params.meetingUrl,
      bot_name: cleanName || 'Prime Notetaker',
      metadata: {
        prime_meeting_id: String(params.meetingId),
        prime_user_id: String(params.userId),
      },
      recording_config: {
        transcript: {
          provider: {
            recallai_streaming: {},
          },
        },
      },
    }),
  });
}

export async function getMeetingBotStatus(
  botId: string
): Promise<RecallBotResponse> {
  return await recallFetch<RecallBotResponse>(`/bot/${encodeURIComponent(botId)}/`);
}

export async function leaveMeetingBot(botId: string): Promise<void> {
  await recallFetch(`/bot/${encodeURIComponent(botId)}/leave_call/`, {
    method: 'POST',
  });
}

interface RecallTranscriptEntry {
  participant?: {
    name?: string | null;
  } | null;
  speaker?: string | null;
  words?: Array<{
    text?: string;
    start_timestamp?: { relative?: number } | number;
  }>;
}

export async function fetchMeetingBotTranscriptText(
  botId: string
): Promise<{
  transcriptText: string;
  participants: string[];
  segments: Array<{ speaker: string; text: string; timestampSeconds: number }>;
}> {
  const entries = await recallFetch<RecallTranscriptEntry[]>(
    `/bot/${encodeURIComponent(botId)}/transcript/`
  );

  if (!Array.isArray(entries) || entries.length === 0) {
    return { transcriptText: '', participants: [], segments: [] };
  }

  const participantSet = new Set<string>();
  const segments: Array<{
    speaker: string;
    text: string;
    timestampSeconds: number;
  }> = [];

  for (const entry of entries) {
    const speaker =
      entry.participant?.name?.trim() ||
      entry.speaker?.trim() ||
      'Participant';
    participantSet.add(speaker);

    const words = Array.isArray(entry.words) ? entry.words : [];
    const text = words
      .map((w) => (typeof w?.text === 'string' ? w.text.trim() : ''))
      .filter(Boolean)
      .join(' ');
    if (!text) continue;

    const rawStart = words[0]?.start_timestamp;
    const relativeSeconds =
      typeof rawStart === 'number'
        ? rawStart
        : typeof rawStart?.relative === 'number'
          ? rawStart.relative
          : 0;

    segments.push({
      speaker,
      text,
      timestampSeconds: Math.max(0, Math.round(relativeSeconds)),
    });
  }

  const transcriptText = segments
    .map((s) => `[${s.timestampSeconds}s] ${s.speaker}: ${s.text}`)
    .join('\n');

  return {
    transcriptText,
    participants: Array.from(participantSet),
    segments,
  };
}
