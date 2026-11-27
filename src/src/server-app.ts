import 'dotenv/config';
import express from 'express';
import { requireAuth, AuthRequest } from './middleware/auth.ts';
import { isDatabaseConfigured } from './db/index.ts';
import {
  getOrCreateUser,
  getUserPlatformConnections,
  updateUserSettings,
  upsertPlatformConnection,
} from './db/users.ts';
import {
  createActionItemForMeeting,
  createMeetingRecord,
  deleteActionItem,
  deleteMeetingRecord,
  getMeetingDetail,
  getPublicMeetingByToken,
  listActionItemsForUser,
  listMeetingsForUser,
  toggleActionItem,
  updateMeetingNotes,
} from './db/meetings.ts';
import {
  structureMeetingTranscript,
  transcribeMeetingAudio,
} from './lib/gemini.ts';
import {
  dispatchMeetingBot,
  fetchMeetingBotTranscriptText,
  getMeetingBotStatus,
  isBotJoinConfigured,
  leaveMeetingBot,
  validateBotId,
  validateMeetingBotUrl,
} from './lib/meeting-bot.ts';
import { buildChromeExtensionZip } from './lib/extension-zip.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));

function validateHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function normalizePlatform(value: unknown): 'zoom' | 'teams' | 'meet' {
  if (value === 'zoom' || value === 'teams' || value === 'meet') {
    return value;
  }
  return 'meet';
}

async function resolveDbUser(req: AuthRequest) {
  const authUser = req.user;
  if (!authUser || !authUser.uid) {
    throw new Error('Authenticated user context is missing.');
  }
  return await getOrCreateUser(
    authUser.uid,
    authUser.email || `${authUser.uid}@users.prime`,
    authUser.name ?? null,
    authUser.picture ?? null
  );
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'prime',
    dbConfigured: isDatabaseConfigured(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

// Downloadable Manifest V3 Chrome Extension
app.get('/api/extension/download', (req, res) => {
  const hostHeader = typeof req.headers.host === 'string' ? req.headers.host : '';
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(hostHeader)
    ? hostHeader
    : `localhost:${PORT}`;
  const protoHeader =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : req.protocol;
  const safeProto = protoHeader === 'https' ? 'https' : 'http';
  const configuredOrigin = validateHttpUrl(process.env.APP_URL);
  const appOrigin = configuredOrigin || `${safeProto}://${safeHost}`;

  const zipBuffer = buildChromeExtensionZip(appOrigin);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="prime-chrome-extension.zip"'
  );
  res.send(zipBuffer);
});

// Public shared meeting notes (read-only)
app.get('/api/share/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || !/^[a-f0-9]{16,64}$/i.test(token)) {
      return res.status(400).json({ error: 'Invalid share link.' });
    }
    const meeting = await getPublicMeetingByToken(token);
    if (!meeting) {
      return res.status(404).json({ error: 'Shared meeting not found.' });
    }
    res.json({
      id: meeting.id,
      title: meeting.title,
      platform: meeting.platform,
      durationSeconds: meeting.durationSeconds,
      participants: meeting.participants,
      summary: meeting.summary,
      keyDecisions: meeting.keyDecisions,
      topics: meeting.topics,
      recordedAt: meeting.recordedAt,
      transcriptSegments: meeting.transcriptSegments,
      actionItems: meeting.actionItems,
    });
  } catch (error: any) {
    console.error('Failed to load shared meeting:', error);
    res.status(500).json({ error: error.message || 'Failed to load shared meeting.' });
  }
});

// Current user profile & platform connections
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isDatabaseConfigured()) {
      const authUser = req.user!;
      return res.json({
        dbConfigured: false,
        user: {
          id: 0,
          uid: authUser.uid,
          email: authUser.email || `${authUser.uid}@users.prime`,
          displayName: authUser.name ?? null,
          avatarUrl: authUser.picture ?? null,
          defaultPlatform: 'meet',
          autoRecordScreen: true,
          createdAt: new Date().toISOString(),
        },
        platformConnections: [],
      });
    }
    const user = await resolveDbUser(req);
    const platformConnections = await getUserPlatformConnections(user.id);
    res.json({ dbConfigured: true, user, platformConnections });
  } catch (error: any) {
    console.error('Failed to load profile:', error);
    res.status(500).json({ error: error.message || 'Failed to load user profile.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isDatabaseConfigured()) {
      const authUser = req.user!;
      return res.json({
        dbConfigured: false,
        user: {
          id: 0,
          uid: authUser.uid,
          email: authUser.email || `${authUser.uid}@users.prime`,
          displayName: authUser.name ?? null,
          avatarUrl: authUser.picture ?? null,
          defaultPlatform:
            req.body?.defaultPlatform !== undefined
              ? normalizePlatform(req.body.defaultPlatform)
              : 'meet',
          autoRecordScreen:
            typeof req.body?.autoRecordScreen === 'boolean'
              ? req.body.autoRecordScreen
              : true,
          createdAt: new Date().toISOString(),
        },
      });
    }
    const user = await resolveDbUser(req);
    const updates: { defaultPlatform?: string; autoRecordScreen?: boolean } = {};
    if (req.body?.defaultPlatform !== undefined) {
      updates.defaultPlatform = normalizePlatform(req.body.defaultPlatform);
    }
    if (typeof req.body?.autoRecordScreen === 'boolean') {
      updates.autoRecordScreen = req.body.autoRecordScreen;
    }
    const updated = await updateUserSettings(user.id, updates);
    res.json({ user: updated });
  } catch (error: any) {
    console.error('Failed to update profile:', error);
    res.status(500).json({ error: error.message || 'Failed to update profile.' });
  }
});

app.put('/api/platforms/:platform', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawPlatform = req.params.platform;
    if (rawPlatform !== 'zoom' && rawPlatform !== 'teams' && rawPlatform !== 'meet') {
      return res.status(400).json({ error: 'Invalid platform.' });
    }
    const payload = {
      workspaceEmail:
        typeof req.body?.workspaceEmail === 'string'
          ? req.body.workspaceEmail.trim().slice(0, 200)
          : null,
      autoJoin: Boolean(req.body?.autoJoin),
      captureScreen: Boolean(req.body?.captureScreen),
      captureSystemAudio: Boolean(req.body?.captureSystemAudio),
    };
    if (!isDatabaseConfigured()) {
      return res.json({
        dbConfigured: false,
        connection: {
          id: 0,
          userId: 0,
          platform: rawPlatform,
          ...payload,
          updatedAt: new Date().toISOString(),
        },
      });
    }
    const user = await resolveDbUser(req);
    const connection = await upsertPlatformConnection(user.id, rawPlatform, payload);
    res.json({ connection });
  } catch (error: any) {
    console.error('Failed to save platform settings:', error);
    res.status(500).json({ error: error.message || 'Failed to save platform settings.' });
  }
});

// Meetings CRUD
app.get('/api/meetings', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isDatabaseConfigured()) {
      return res.json({ meetings: [], dbConfigured: false });
    }
    const user = await resolveDbUser(req);
    const meetings = await listMeetingsForUser(user.id);
    res.json({ meetings, dbConfigured: true });
  } catch (error: any) {
    console.error('Failed to list meetings:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch meetings.' });
  }
});

app.post('/api/meetings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 200)
        : 'Untitled Meeting';
    const platform = normalizePlatform(req.body?.platform);
    const meetingUrl = validateHttpUrl(req.body?.meetingUrl);
    const durationSeconds =
      typeof req.body?.durationSeconds === 'number'
        ? Math.max(0, Math.round(req.body.durationSeconds))
        : 0;

    const meeting = await createMeetingRecord(user.id, {
      title,
      platform,
      meetingUrl,
      botJoinStatus:
        typeof req.body?.botJoinStatus === 'string'
          ? req.body.botJoinStatus
          : 'ready',
      durationSeconds,
      participants: Array.isArray(req.body?.participants)
        ? req.body.participants.filter((p: unknown) => typeof p === 'string')
        : [],
      summary: typeof req.body?.summary === 'string' ? req.body.summary : null,
      keyDecisions: Array.isArray(req.body?.keyDecisions)
        ? req.body.keyDecisions.filter((d: unknown) => typeof d === 'string')
        : [],
      topics: Array.isArray(req.body?.topics)
        ? req.body.topics.filter((t: unknown) => typeof t === 'string')
        : [],
      hasScreenRecording: Boolean(req.body?.hasScreenRecording),
      segments: Array.isArray(req.body?.segments) ? req.body.segments : undefined,
      actions: Array.isArray(req.body?.actions) ? req.body.actions : undefined,
    });

    res.status(201).json({ meeting });
  } catch (error: any) {
    console.error('Failed to create meeting:', error);
    res.status(500).json({ error: error.message || 'Failed to create meeting.' });
  }
});

app.get('/api/meetings/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const meetingId = Number(req.params.id);
    if (!Number.isInteger(meetingId) || meetingId <= 0) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }
    const meeting = await getMeetingDetail(meetingId, user.id);
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    res.json({ meeting });
  } catch (error: any) {
    console.error('Failed to get meeting:', error);
    res.status(500).json({ error: error.message || 'Failed to load meeting.' });
  }
});

app.patch('/api/meetings/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const meetingId = Number(req.params.id);
    if (!Number.isInteger(meetingId) || meetingId <= 0) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const updates: Parameters<typeof updateMeetingNotes>[2] = {};
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      updates.title = req.body.title.trim().slice(0, 200);
    }
    if (typeof req.body?.summary === 'string') {
      updates.summary = req.body.summary;
    }
    if (typeof req.body?.isPublic === 'boolean') {
      updates.isPublic = req.body.isPublic;
    }
    if (typeof req.body?.botJoinStatus === 'string') {
      updates.botJoinStatus = req.body.botJoinStatus;
    }
    if (typeof req.body?.hasScreenRecording === 'boolean') {
      updates.hasScreenRecording = req.body.hasScreenRecording;
    }
    if (Array.isArray(req.body?.keyDecisions)) {
      updates.keyDecisions = req.body.keyDecisions.filter(
        (d: unknown) => typeof d === 'string'
      );
    }

    const updated = await updateMeetingNotes(meetingId, user.id, updates);
    if (!updated) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    res.json({ meeting: updated });
  } catch (error: any) {
    console.error('Failed to update meeting:', error);
    res.status(500).json({ error: error.message || 'Failed to update meeting.' });
  }
});

app.delete('/api/meetings/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const meetingId = Number(req.params.id);
    if (!Number.isInteger(meetingId) || meetingId <= 0) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }
    const deleted = await deleteMeetingRecord(meetingId, user.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    res.json({ ok: true });
  } catch (error: any) {
    console.error('Failed to delete meeting:', error);
    res.status(500).json({ error: error.message || 'Failed to delete meeting.' });
  }
});

// Standalone audio/transcript transcription & structuring (works with Firestore even without PostgreSQL)
app.post('/api/transcribe', requireAuth, async (req: AuthRequest, res) => {
  try {
    const audioBase64 =
      typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const mimeType =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
    const rawTranscript =
      typeof req.body?.rawTranscript === 'string'
        ? req.body.rawTranscript.trim()
        : '';
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 200)
        : 'Recorded Meeting';
    const platform = normalizePlatform(req.body?.platform);

    if (!audioBase64 && !rawTranscript) {
      return res.status(400).json({
        error: 'Provide either a recorded audio/video track or transcript text to transcribe.',
      });
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      return res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in server secrets. Please set it in Settings > Secrets.',
      });
    }

    let transcribedAudio = '';
    if (audioBase64) {
      transcribedAudio = await transcribeMeetingAudio(audioBase64, mimeType);
    }

    const combinedTranscript = [
      transcribedAudio,
      rawTranscript
        ? transcribedAudio
          ? `Additional user notes:\n${rawTranscript}`
          : rawTranscript
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    if (!combinedTranscript) {
      return res.json({
        noSpeechDetected: true,
        transcriptText: '',
        structured: {
          summary: 'Recording saved, but no speech was detected in the audio track.',
          participants: [],
          keyDecisions: [],
          topics: [],
          actionItems: [],
          segments: [],
        },
      });
    }

    const structured = await structureMeetingTranscript(
      combinedTranscript,
      title,
      platform
    );

    if (structured.segments.length === 0) {
      structured.segments = [
        { speaker: 'Speaker 1', text: combinedTranscript, timestampSeconds: 0 },
      ];
    }

    res.json({
      noSpeechDetected: false,
      transcriptText: combinedTranscript,
      structured,
    });
  } catch (error: any) {
    console.error('Failed to transcribe meeting:', error);
    res.status(500).json({
      error:
        error?.message ||
        'Failed to transcribe and summarize meeting. Please try again.',
    });
  }
});

// Process audio or transcript with Gemini AI and save notes to PostgreSQL
app.post('/api/meetings/:id/process', requireAuth, async (req: AuthRequest, res) => {
  let meetingId = 0;
  let dbUserId = 0;
  try {
    const user = await resolveDbUser(req);
    dbUserId = user.id;
    meetingId = Number(req.params.id);
    if (!Number.isInteger(meetingId) || meetingId <= 0) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const existing = await getMeetingDetail(meetingId, user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    const audioBase64 =
      typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
    const fallbackTranscript =
      typeof req.body?.rawTranscript === 'string'
        ? req.body.rawTranscript.trim()
        : '';
    const durationSeconds =
      typeof req.body?.durationSeconds === 'number'
        ? Math.max(0, Math.round(req.body.durationSeconds))
        : existing.durationSeconds;
    const hasScreenRecording =
      typeof req.body?.hasScreenRecording === 'boolean'
        ? req.body.hasScreenRecording
        : existing.hasScreenRecording;

    if (!audioBase64 && !fallbackTranscript) {
      return res.status(400).json({
        error: 'Provide either a recorded audio track or transcript text to process.',
      });
    }

    await updateMeetingNotes(meetingId, user.id, {
      botJoinStatus: 'processing',
      durationSeconds,
      hasScreenRecording,
    });

    let transcriptText = fallbackTranscript;

    if (audioBase64) {
      if (!process.env.GEMINI_API_KEY?.trim()) {
        await updateMeetingNotes(meetingId, user.id, { botJoinStatus: 'failed' }).catch(() => {});
        return res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured in server secrets. Please set it in Settings > Secrets.',
        });
      }
      const transcribed = await transcribeMeetingAudio(audioBase64, mimeType);
      if (transcribed) {
        transcriptText = fallbackTranscript
          ? `${transcribed}\n\nAdditional user notes:\n${fallbackTranscript}`
          : transcribed;
      }
    }

    if (!transcriptText) {
      const updatedEmpty = await updateMeetingNotes(meetingId, user.id, {
        botJoinStatus: 'completed',
        summary: 'Recording saved, but no speech was detected in the audio track.',
        durationSeconds,
        hasScreenRecording,
      });
      return res.json({ meeting: updatedEmpty });
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      await updateMeetingNotes(meetingId, user.id, { botJoinStatus: 'failed' }).catch(() => {});
      return res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in server secrets. Please set it in Settings > Secrets.',
      });
    }

    const structured = await structureMeetingTranscript(
      transcriptText,
      existing.title,
      existing.platform
    );

    const updated = await updateMeetingNotes(meetingId, user.id, {
      botJoinStatus: 'completed',
      durationSeconds,
      hasScreenRecording,
      summary: structured.summary,
      participants: structured.participants,
      keyDecisions: structured.keyDecisions,
      topics: structured.topics,
      segments:
        structured.segments.length > 0
          ? structured.segments
          : [{ speaker: 'Speaker 1', text: transcriptText, timestampSeconds: 0 }],
      actions: structured.actionItems,
    });

    res.json({ meeting: updated });
  } catch (error: any) {
    console.error('Failed to process meeting notes:', error);
    if (meetingId > 0 && dbUserId > 0) {
      await updateMeetingNotes(meetingId, dbUserId, { botJoinStatus: 'failed' }).catch(() => {});
    }
    res.status(500).json({
      error:
        error?.message ||
        'Failed to transcribe and summarize meeting. Please try again.',
    });
  }
});

// Autonomous Prime Notetaker Bot routes (Recall.ai when RECALL_API_KEY is configured)
app.get('/api/bot/capabilities', requireAuth, (_req, res) => {
  res.json({
    botJoinEnabled: isBotJoinConfigured(),
    provider: 'recall',
    supportedPlatforms: ['zoom', 'teams', 'meet'],
  });
});

app.post('/api/meetings/join-bot', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const validatedUrl = validateMeetingBotUrl(req.body?.meetingUrl);
    if (!validatedUrl) {
      return res.status(400).json({
        error:
          'Enter a valid https:// Zoom, Microsoft Teams, or Google Meet link for Prime to join.',
      });
    }

    if (!isBotJoinConfigured()) {
      return res.status(503).json({
        error:
          'Autonomous headless bot joining requires RECALL_API_KEY in server secrets. Use "Join Call in New Tab" + "Start Capture" for free-forever browser capture.',
      });
    }

    const platform = normalizePlatform(req.body?.platform);
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 200)
        : 'Live Meeting Capture';
    const botName =
      typeof req.body?.botName === 'string' && req.body.botName.trim()
        ? req.body.botName.trim().slice(0, 60)
        : 'Prime Notetaker';

    const created = await createMeetingRecord(user.id, {
      title,
      platform,
      meetingUrl: validatedUrl,
      botJoinStatus: 'joining',
      durationSeconds: 0,
      hasScreenRecording: false,
    });

    if (!created) {
      return res.status(500).json({ error: 'Failed to create meeting record.' });
    }

    try {
      const bot = await dispatchMeetingBot({
        meetingUrl: validatedUrl,
        botName,
        meetingId: created.id,
        userId: user.id,
      });

      const latestStatus =
        Array.isArray(bot.status_changes) && bot.status_changes.length > 0
          ? bot.status_changes[bot.status_changes.length - 1]?.code || 'joining_call'
          : 'joining_call';

      const updated = await updateMeetingNotes(created.id, user.id, {
        botJoinStatus: latestStatus,
      });

      return res.status(201).json({
        meeting: updated || created,
        bot: {
          id: bot.id,
          status: latestStatus,
          statusChanges: bot.status_changes || [],
        },
      });
    } catch (botErr: any) {
      await deleteMeetingRecord(created.id, user.id).catch(() => {});
      throw botErr;
    }
  } catch (error: any) {
    console.error('Failed to dispatch meeting bot:', error);
    res.status(500).json({
      error: error?.message || 'Failed to send Prime bot to the meeting.',
    });
  }
});

app.get('/api/meetings/:id/bot-status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const meetingId = Number(req.params.id);
    const botId = validateBotId(req.query.botId);
    if (!Number.isInteger(meetingId) || meetingId <= 0 || !botId) {
      return res.status(400).json({ error: 'Invalid meeting or bot ID.' });
    }

    const existing = await getMeetingDetail(meetingId, user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    const bot = await getMeetingBotStatus(botId);
    const changes = Array.isArray(bot.status_changes) ? bot.status_changes : [];
    const latest = changes.length > 0 ? changes[changes.length - 1] : null;
    const code = latest?.code || 'joining_call';
    const isTerminal = code === 'done' || code === 'fatal';

    await updateMeetingNotes(meetingId, user.id, {
      botJoinStatus: code,
    });

    res.json({
      botId: bot.id,
      status: code,
      subCode: latest?.sub_code || null,
      message: latest?.message || null,
      statusChanges: changes,
      isTerminal,
    });
  } catch (error: any) {
    console.error('Failed to check meeting bot status:', error);
    res.status(500).json({
      error: error?.message || 'Unable to check Prime bot status.',
    });
  }
});

app.post('/api/meetings/:id/bot-leave', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const meetingId = Number(req.params.id);
    const botId = validateBotId(req.body?.botId);
    if (!Number.isInteger(meetingId) || meetingId <= 0 || !botId) {
      return res.status(400).json({ error: 'Invalid meeting or bot ID.' });
    }

    const existing = await getMeetingDetail(meetingId, user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    await leaveMeetingBot(botId);
    await updateMeetingNotes(meetingId, user.id, {
      botJoinStatus: 'call_ended',
    });

    res.json({ ok: true });
  } catch (error: any) {
    console.error('Failed to instruct bot to leave:', error);
    res.status(500).json({
      error: error?.message || 'Unable to instruct Prime bot to leave call.',
    });
  }
});

app.post('/api/meetings/:id/bot-import', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const meetingId = Number(req.params.id);
    const botId = validateBotId(req.body?.botId);
    if (!Number.isInteger(meetingId) || meetingId <= 0 || !botId) {
      return res.status(400).json({ error: 'Invalid meeting or bot ID.' });
    }

    const existing = await getMeetingDetail(meetingId, user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    const { transcriptText, participants, segments } =
      await fetchMeetingBotTranscriptText(botId);

    if (!transcriptText) {
      const updatedEmpty = await updateMeetingNotes(meetingId, user.id, {
        botJoinStatus: 'completed',
        summary: 'Prime joined the call, but no spoken transcript was recorded.',
        participants,
      });
      return res.json({ meeting: updatedEmpty });
    }

    if (!process.env.GEMINI_API_KEY) {
      const updatedRaw = await updateMeetingNotes(meetingId, user.id, {
        botJoinStatus: 'completed',
        summary: 'Transcript imported from Prime meeting bot.',
        participants,
        segments,
      });
      return res.json({ meeting: updatedRaw });
    }

    const structured = await structureMeetingTranscript(
      transcriptText,
      existing.title,
      existing.platform
    );

    const lastTimestamp =
      segments.length > 0 ? segments[segments.length - 1].timestampSeconds : 0;

    const updated = await updateMeetingNotes(meetingId, user.id, {
      botJoinStatus: 'completed',
      durationSeconds: Math.max(existing.durationSeconds, lastTimestamp),
      summary: structured.summary,
      participants:
        structured.participants.length > 0 ? structured.participants : participants,
      keyDecisions: structured.keyDecisions,
      topics: structured.topics,
      segments:
        structured.segments.length > 0 ? structured.segments : segments,
      actions: structured.actionItems,
    });

    res.json({ meeting: updated });
  } catch (error: any) {
    console.error('Failed to import bot transcript:', error);
    res.status(500).json({
      error: error?.message || 'Unable to import meeting transcript from bot.',
    });
  }
});

// Action items routes
app.get('/api/action-items', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isDatabaseConfigured()) {
      return res.json({ actionItems: [], dbConfigured: false });
    }
    const user = await resolveDbUser(req);
    const items = await listActionItemsForUser(user.id);
    res.json({ actionItems: items, dbConfigured: true });
  } catch (error: any) {
    console.error('Failed to list action items:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch action items.' });
  }
});

app.post(
  '/api/meetings/:id/action-items',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveDbUser(req);
      const meetingId = Number(req.params.id);
      if (!Number.isInteger(meetingId) || meetingId <= 0) {
        return res.status(400).json({ error: 'Invalid meeting ID.' });
      }
      const title =
        typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      if (!title) {
        return res.status(400).json({ error: 'Action item title is required.' });
      }
      const priority =
        req.body?.priority === 'high' || req.body?.priority === 'low'
          ? req.body.priority
          : 'medium';
      const item = await createActionItemForMeeting(meetingId, user.id, {
        title: title.slice(0, 300),
        assignee:
          typeof req.body?.assignee === 'string' && req.body.assignee.trim()
            ? req.body.assignee.trim().slice(0, 100)
            : 'Unassigned',
        dueDate:
          typeof req.body?.dueDate === 'string' && req.body.dueDate.trim()
            ? req.body.dueDate.trim().slice(0, 40)
            : null,
        priority,
      });
      if (!item) {
        return res.status(404).json({ error: 'Meeting not found.' });
      }
      res.status(201).json({ actionItem: item });
    } catch (error: any) {
      console.error('Failed to add action item:', error);
      res.status(500).json({ error: error.message || 'Failed to add action item.' });
    }
  }
);

app.patch('/api/action-items/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const actionId = Number(req.params.id);
    if (!Number.isInteger(actionId) || actionId <= 0) {
      return res.status(400).json({ error: 'Invalid action item ID.' });
    }
    const updated = await toggleActionItem(
      actionId,
      user.id,
      Boolean(req.body?.completed)
    );
    if (!updated) {
      return res.status(404).json({ error: 'Action item not found.' });
    }
    res.json({ actionItem: updated });
  } catch (error: any) {
    console.error('Failed to toggle action item:', error);
    res.status(500).json({ error: error.message || 'Failed to update action item.' });
  }
});

app.delete('/api/action-items/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const actionId = Number(req.params.id);
    if (!Number.isInteger(actionId) || actionId <= 0) {
      return res.status(400).json({ error: 'Invalid action item ID.' });
    }
    const deleted = await deleteActionItem(actionId, user.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Action item not found.' });
    }
    res.json({ ok: true });
  } catch (error: any) {
    console.error('Failed to delete action item:', error);
    res.status(500).json({ error: error.message || 'Failed to delete action item.' });
  }
});

// Keep API 404 handling inside the exported app so unknown API paths return JSON.
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Vercel imports this Express app as a serverless function. The local AI Studio
// development workflow still starts the same app with Vite middleware.
export default app;

if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
  const startDevServer = async () => {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Prime development server listening on http://0.0.0.0:${PORT}`);
    });
  };

  void startDevServer();
}
