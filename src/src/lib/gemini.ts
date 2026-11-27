import { createPartFromUri, GoogleGenAI, Type } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in server secrets. Please set it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function normalizeMediaMimeType(rawMimeType: string): string {
  const base = (rawMimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (!base) return 'audio/webm';
  if (base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  return base;
}

export interface StructuredMeetingNotes {
  summary: string;
  participants: string[];
  keyDecisions: string[];
  topics: string[];
  actionItems: Array<{
    title: string;
    assignee: string;
    dueDate: string | null;
    priority: 'low' | 'medium' | 'high';
  }>;
  segments: Array<{
    speaker: string;
    text: string;
    timestampSeconds: number;
  }>;
}

const TRANSCRIPTION_PROMPT =
  'Transcribe all spoken speech in this meeting recording verbatim. Label speakers clearly (e.g., Speaker 1, Speaker 2, or actual names if spoken) and include approximate timestamps in [MM:SS] format before each speaker turn. If no speech is audible, return an empty string.';

export async function transcribeMeetingAudio(
  base64Audio: string,
  mimeType: string
): Promise<string> {
  const ai = getAiClient();
  const cleanMime = normalizeMediaMimeType(mimeType);
  const mediaBuffer = Buffer.from(base64Audio, 'base64');

  if (mediaBuffer.byteLength === 0) {
    return '';
  }

  const isVideo = cleanMime.startsWith('video/');
  const useFilesApi = isVideo || mediaBuffer.byteLength > 12 * 1024 * 1024;
  const model = isVideo ? 'gemini-4-hydrogen' : 'gemini-3.5-transcribe';

  if (useFilesApi) {
    const blob = new Blob([mediaBuffer], { type: cleanMime });
    const uploaded = await ai.files.upload({
      file: blob,
      config: { mimeType: cleanMime },
    });

    try {
      let fileState = uploaded;
      let attempts = 0;
      while (fileState.state === 'PROCESSING' && attempts < 20) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        fileState = await ai.files.get({ name: fileState.name! });
        attempts += 1;
      }

      if (fileState.state === 'FAILED') {
        throw new Error('Media processing failed on Gemini File API.');
      }

      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            createPartFromUri(
              fileState.uri!,
              fileState.mimeType || cleanMime
            ),
            { text: TRANSCRIPTION_PROMPT },
          ],
        },
      });

      return (response.text ?? '').trim();
    } finally {
      if (uploaded.name) {
        await ai.files.delete({ name: uploaded.name }).catch(() => {});
      }
    }
  }

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: base64Audio,
          },
        },
        {
          text: TRANSCRIPTION_PROMPT,
        },
      ],
    },
  });

  return (response.text ?? '').trim();
}

export async function structureMeetingTranscript(
  rawTranscript: string,
  meetingTitle: string,
  platform: string
): Promise<StructuredMeetingNotes> {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analyze this ${platform} meeting titled "${meetingTitle}".
Extract a crisp executive summary, participants, key decisions, discussion topics, actionable tasks, and clean speaker-attributed transcript segments with integer timestampSeconds.

Transcript:
${rawTranscript}`,
    config: {
      systemInstruction:
        'You are Prime, an accurate meeting notetaker. Extract only facts grounded in the provided transcript. Never invent attendees, decisions, or action items that were not discussed.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description: 'Concise 2-4 sentence summary of the meeting outcomes.',
          },
          participants: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Speakers or participants identified in the transcript.',
          },
          keyDecisions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Concrete decisions agreed upon during the meeting.',
          },
          topics: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Short topic labels covered in the discussion.',
          },
          actionItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                assignee: { type: Type.STRING },
                dueDate: { type: Type.STRING, nullable: true },
                priority: { type: Type.STRING },
              },
              required: ['title', 'assignee', 'priority'],
            },
          },
          segments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                speaker: { type: Type.STRING },
                text: { type: Type.STRING },
                timestampSeconds: { type: Type.INTEGER },
              },
              required: ['speaker', 'text', 'timestampSeconds'],
            },
          },
        },
        required: [
          'summary',
          'participants',
          'keyDecisions',
          'topics',
          'actionItems',
          'segments',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<StructuredMeetingNotes>;

  return {
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : 'Meeting notes recorded and summarized.',
    participants: Array.isArray(parsed.participants)
      ? parsed.participants
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter(Boolean)
      : [],
    keyDecisions: Array.isArray(parsed.keyDecisions)
      ? parsed.keyDecisions
          .map((d) => (typeof d === 'string' ? d.trim() : ''))
          .filter(Boolean)
      : [],
    topics: Array.isArray(parsed.topics)
      ? parsed.topics
          .map((t) => (typeof t === 'string' ? t.trim() : ''))
          .filter(Boolean)
      : [],
    actionItems: Array.isArray(parsed.actionItems)
      ? parsed.actionItems
          .filter((item) => item && typeof item.title === 'string' && item.title.trim())
          .map((item) => ({
            title: item.title.trim(),
            assignee:
              typeof item.assignee === 'string' && item.assignee.trim()
                ? item.assignee.trim()
                : 'Unassigned',
            dueDate: typeof item.dueDate === 'string' && item.dueDate.trim() ? item.dueDate.trim() : null,
            priority:
              item.priority === 'high' || item.priority === 'low'
                ? item.priority
                : 'medium',
          }))
      : [],
    segments: Array.isArray(parsed.segments)
      ? parsed.segments
          .filter((seg) => seg && typeof seg.text === 'string' && seg.text.trim())
          .map((seg, idx) => ({
            speaker:
              typeof seg.speaker === 'string' && seg.speaker.trim()
                ? seg.speaker.trim()
                : 'Speaker',
            text: seg.text.trim(),
            timestampSeconds:
              typeof seg.timestampSeconds === 'number' && Number.isFinite(seg.timestampSeconds)
                ? Math.max(0, Math.round(seg.timestampSeconds))
                : idx * 15,
          }))
      : [],
  };
}
