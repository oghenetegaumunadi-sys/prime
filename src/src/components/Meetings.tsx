import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Check,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.tsx';
import {
  detectPlatformFromUrl,
  formatPlatformName,
} from '../lib/api.ts';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import { ActionItem, PlatformType } from '../types/prime.ts';

export interface FirestoreMeeting {
  id: string;
  userId: string;
  title: string;
  platform: PlatformType;
  meetingUrl?: string;
  scheduledAt: string;
  durationMinutes: number;
  status: 'upcoming' | 'live' | 'completed';
  summary?: string;
  keyDecisions?: string[];
  topics?: string[];
  hasScreenRecording?: boolean;
  actionItems: string[];
  participants: string[];
  postgresMeetingId?: number;
}

interface MeetingsProps {
  searchQuery: string;
  platformFilter: 'all' | PlatformType;
  fallbackActionItems?: ActionItem[];
  onJoinAndRecord: (prefill: {
    title: string;
    platform: PlatformType;
    meetingUrl?: string;
  }) => void;
  onOpenMeeting: (meeting: FirestoreMeeting) => void;
}

function generateMeetingDocId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `mtg_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `mtg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function getDefaultDateTimeLocal(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatMeetingDate(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function Meetings({
  searchQuery,
  platformFilter,
  fallbackActionItems = [],
  onJoinAndRecord,
  onOpenMeeting,
}: MeetingsProps) {
  const { firebaseUser } = useAuth();
  const [meetings, setMeetings] = useState<FirestoreMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<PlatformType>('meet');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [scheduledLocal, setScheduledLocal] = useState(getDefaultDateTimeLocal);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [participantsText, setParticipantsText] = useState('');
  const [summaryText, setSummaryText] = useState('');
  const [actionItemsText, setActionItemsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [localSearch, setLocalSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  if (asyncError) {
    throw asyncError;
  }

  useEffect(() => {
    if (!firebaseUser) {
      setMeetings([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const meetingsQuery = query(
      collection(db, 'meetings'),
      where('userId', '==', firebaseUser.uid)
    );

    const unsubscribe = onSnapshot(
      meetingsQuery,
      (snapshot) => {
        const docs: FirestoreMeeting[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            userId: String(data.userId || ''),
            title: String(data.title || 'Untitled Meeting'),
            platform:
              data.platform === 'zoom' ||
              data.platform === 'teams' ||
              data.platform === 'meet'
                ? data.platform
                : 'meet',
            meetingUrl:
              typeof data.meetingUrl === 'string' ? data.meetingUrl : undefined,
            scheduledAt: String(
              data.scheduledAt || new Date().toISOString()
            ),
            durationMinutes:
              typeof data.durationMinutes === 'number'
                ? data.durationMinutes
                : 30,
            status:
              data.status === 'upcoming' ||
              data.status === 'live' ||
              data.status === 'completed'
                ? data.status
                : 'upcoming',
            summary:
              typeof data.summary === 'string' ? data.summary : undefined,
            keyDecisions: Array.isArray(data.keyDecisions)
              ? data.keyDecisions.map(String).filter(Boolean).slice(0, 30)
              : [],
            topics: Array.isArray(data.topics)
              ? data.topics.map(String).filter(Boolean).slice(0, 20)
              : [],
            hasScreenRecording: Boolean(data.hasScreenRecording),
            actionItems: Array.isArray(data.actionItems)
              ? data.actionItems
                  .map((item) => String(item).trim().slice(0, 300))
                  .filter(Boolean)
                  .slice(0, 15)
              : [],
            participants: Array.isArray(data.participants)
              ? data.participants.map(String)
              : [],
            postgresMeetingId:
              typeof data.postgresMeetingId === 'number'
                ? data.postgresMeetingId
                : undefined,
          };
        });
        setMeetings(docs);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        const msg = err?.message || '';
        if (msg.includes('Quota exceeded')) {
          setError(
            'Firestore daily free-tier quota exceeded. Quota resets tomorrow.'
          );
          return;
        }
        try {
          handleFirestoreError(err, OperationType.LIST, 'meetings');
        } catch (wrapped) {
          setAsyncError(wrapped as Error);
        }
      }
    );

    return () => unsubscribe();
  }, [firebaseUser]);

  useEffect(() => {
    const detected = detectPlatformFromUrl(meetingUrl);
    if (detected) {
      setPlatform(detected);
    }
  }, [meetingUrl]);

  const fallbackActionsByPostgresId = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const item of fallbackActionItems) {
      const list = map.get(item.meetingId) || [];
      const assigneeSuffix =
        item.assignee && item.assignee !== 'Unassigned'
          ? ` — ${item.assignee}`
          : '';
      list.push(`${item.title}${assigneeSuffix}`.slice(0, 300));
      map.set(item.meetingId, list);
    }
    return map;
  }, [fallbackActionItems]);

  const resolvedMeetings = useMemo(() => {
    return meetings.map((m) => {
      if (m.actionItems.length > 0 || !m.postgresMeetingId) {
        return m;
      }
      const fallback = fallbackActionsByPostgresId.get(m.postgresMeetingId);
      if (!fallback || fallback.length === 0) {
        return m;
      }
      return {
        ...m,
        actionItems: fallback.slice(0, 15),
      };
    });
  }, [meetings, fallbackActionsByPostgresId]);

  const activeTextQuery = (localSearch || searchQuery).trim().toLowerCase();
  const hasActiveFilters = Boolean(
    activeTextQuery || dateFilter || platformFilter !== 'all'
  );

  const filtered = useMemo(() => {
    return resolvedMeetings.filter((m) => {
      const matchesPlatform =
        platformFilter === 'all' || m.platform === platformFilter;

      const parsed = new Date(m.scheduledAt);
      const isValidDate = !Number.isNaN(parsed.getTime());
      const localYmd = isValidDate
        ? `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
        : m.scheduledAt.slice(0, 10);

      const matchesDate =
        !dateFilter ||
        localYmd === dateFilter ||
        m.scheduledAt.slice(0, 10) === dateFilter;

      const dateSearchHaystack = isValidDate
        ? [
            localYmd,
            parsed.toLocaleDateString().toLowerCase(),
            parsed
              .toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
              .toLowerCase(),
            parsed
              .toLocaleDateString(undefined, {
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })
              .toLowerCase(),
          ].join(' ')
        : m.scheduledAt.toLowerCase();

      const matchesQuery =
        !activeTextQuery ||
        m.title.toLowerCase().includes(activeTextQuery) ||
        dateSearchHaystack.includes(activeTextQuery) ||
        (m.summary || '').toLowerCase().includes(activeTextQuery) ||
        m.actionItems.some((a) => a.toLowerCase().includes(activeTextQuery)) ||
        m.participants.some((p) => p.toLowerCase().includes(activeTextQuery));

      return matchesPlatform && matchesDate && matchesQuery;
    });
  }, [resolvedMeetings, platformFilter, activeTextQuery, dateFilter]);

  const upcomingMeetings = useMemo(() => {
    return filtered
      .filter((m) => m.status === 'upcoming' || m.status === 'live')
      .sort(
        (a, b) =>
          new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
      );
  }, [filtered]);

  const recentMeetings = useMemo(() => {
    return filtered
      .filter((m) => m.status === 'completed')
      .sort(
        (a, b) =>
          new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime()
      );
  }, [filtered]);

  const totalMinutes = useMemo(
    () => meetings.reduce((sum, m) => sum + (m.durationMinutes || 0), 0),
    [meetings]
  );

  const distinctPlatforms = useMemo(
    () => new Set(meetings.map((m) => m.platform)).size,
    [meetings]
  );

  const handleScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    const cleanTitle = title.trim().slice(0, 200);
    if (!cleanTitle) {
      setError('Please enter a meeting title.');
      return;
    }

    const cleanUrl = meetingUrl.trim().slice(0, 500);
    if (cleanUrl) {
      try {
        const parsed = new URL(cleanUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setError('Meeting URL must start with http:// or https://.');
          return;
        }
      } catch {
        setError('Please enter a valid meeting URL.');
        return;
      }
    }

    const parsedDate = new Date(scheduledLocal);
    const isoScheduled = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const safeDuration = Math.min(
      1440,
      Math.max(0, Math.round(Number(durationMinutes) || 0))
    );
    const participants = participantsText
      .split(',')
      .map((s) => s.trim().slice(0, 100))
      .filter(Boolean)
      .slice(0, 20);

    const parsedActionItems = actionItemsText
      .split('\n')
      .map((s) => s.trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 15);

    const docId = generateMeetingDocId();
    const docPath = `meetings/${docId}`;

    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        userId: firebaseUser.uid,
        title: cleanTitle,
        platform,
        scheduledAt: isoScheduled,
        durationMinutes: safeDuration,
        status: 'upcoming',
        participants,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanUrl) {
        payload.meetingUrl = cleanUrl;
      }
      if (summaryText.trim()) {
        payload.summary = summaryText.trim().slice(0, 4000);
      }
      if (parsedActionItems.length > 0) {
        payload.actionItems = parsedActionItems;
      }

      await setDoc(doc(db, 'meetings', docId), payload);

      setTitle('');
      setMeetingUrl('');
      setParticipantsText('');
      setSummaryText('');
      setActionItemsText('');
      setScheduledLocal(getDefaultDateTimeLocal());
      setShowScheduleForm(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkCompleted = async (meeting: FirestoreMeeting) => {
    setError(null);
    const docPath = `meetings/${meeting.id}`;
    try {
      await updateDoc(doc(db, 'meetings', meeting.id), {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleDeleteMeeting = async (meetingId: string) => {
    setError(null);
    const docPath = `meetings/${meetingId}`;
    try {
      await deleteDoc(doc(db, 'meetings', meetingId));
      setConfirmDeleteId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const renderMeetingCard = (meeting: FirestoreMeeting) => {
    const visibleActionItems = meeting.actionItems.slice(0, 5);
    const remainingActionCount =
      meeting.actionItems.length - visibleActionItems.length;
    const isCompleted = meeting.status === 'completed';

    return (
      <article
        key={meeting.id}
        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
      >
        <div>
          {/* Card Header: Title + Unboxed Metadata */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {isCompleted || meeting.postgresMeetingId ? (
                <button
                  type="button"
                  onClick={() => onOpenMeeting(meeting)}
                  className="text-left group"
                >
                  <h3 className="font-display text-base font-semibold text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                    {meeting.title}
                  </h3>
                </button>
              ) : (
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {meeting.title}
                </h3>
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>{formatPlatformName(meeting.platform)}</span>
                <span aria-hidden="true">·</span>
                <time dateTime={meeting.scheduledAt} className="tabular-nums">
                  {formatMeetingDate(meeting.scheduledAt)}
                </time>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {meeting.durationMinutes} min
                </span>
                {meeting.participants.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[220px]">
                      {meeting.participants.join(', ')}
                    </span>
                  </>
                )}
              </div>
            </div>

            {confirmDeleteId === meeting.id ? (
              <div className="flex items-center gap-2 shrink-0 text-xs">
                <button
                  type="button"
                  onClick={() => handleDeleteMeeting(meeting.id)}
                  className="font-medium text-red-600 hover:underline"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(meeting.id)}
                aria-label={`Delete ${meeting.title}`}
                className="rounded p-1.5 text-slate-400 hover:text-red-600 shrink-0"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Summary Preview */}
          <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Summary Preview
            </p>
            <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {meeting.summary ||
                (isCompleted
                  ? 'No summary recorded for this meeting yet.'
                  : 'No agenda or summary added yet.')}
            </p>
          </div>

          {/* Key Action Items Extracted from Transcript */}
          <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Key Action Items
              </p>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {meeting.actionItems.length}{' '}
                {meeting.actionItems.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {visibleActionItems.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
                {isCompleted
                  ? 'No action items extracted from transcript.'
                  : 'Action items will appear after the call transcript is processed.'}
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {visibleActionItems.map((item, idx) => (
                  <li
                    key={`${meeting.id}-action-${idx}`}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                  >
                    <span className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 break-words">{item}</span>
                  </li>
                ))}
              </ul>
            )}

            {remainingActionCount > 0 && (
              <p className="mt-2 font-mono text-[11px] text-slate-400 tabular-nums">
                +{remainingActionCount} more in full transcript
              </p>
            )}
          </div>
        </div>

        {/* Card Footer Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
          {isCompleted ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenMeeting(meeting)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <span>Open Full Transcript &amp; Notes</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onJoinAndRecord({
                      title: meeting.title,
                      platform: meeting.platform,
                      meetingUrl: meeting.meetingUrl,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>Record Follow-up</span>
                </button>

                {meeting.meetingUrl && (
                  <a
                    href={meeting.meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <span>Open Link</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onJoinAndRecord({
                      title: meeting.title,
                      platform: meeting.platform,
                      meetingUrl: meeting.meetingUrl,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>Join &amp; Record</span>
                </button>
                {meeting.meetingUrl && (
                  <a
                    href={meeting.meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <span>Open Link</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleMarkCompleted(meeting)}
                title="Mark completed"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Done</span>
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-8">
      {/* 4-Column Flat Metric Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Upcoming Meetings
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {upcomingMeetings.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Recent Meetings
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {recentMeetings.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Scheduled &amp; Recorded
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {totalMinutes} min
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Platforms Active
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {distinctPlatforms} / 3
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {/* Action Header & Schedule Form */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Meetings
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Upcoming calls and recent recordings across Zoom, Microsoft Teams, and Google Meet.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowScheduleForm((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800 whitespace-nowrap"
        >
          {showScheduleForm ? (
            <>
              <X className="h-3.5 w-3.5" />
              <span>Close Form</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" />
              <span>Schedule Upcoming Meeting</span>
            </>
          )}
        </button>
      </div>

      {/* Search Bar: Filter by Title or Date */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            aria-label="Filter meetings by title or date"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Filter by meeting title, date, summary, or action item (e.g. Roadmap, Nov 27, 2026-11-27)..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          {localSearch && (
            <button
              type="button"
              onClick={() => setLocalSearch('')}
              aria-label="Clear search text"
              className="absolute top-2 right-2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="meetings-date-filter"
            className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
          >
            Date
          </label>
          <input
            id="meetings-date-filter"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white tabular-nums"
          />
        </div>

        {(localSearch || dateFilter) && (
          <button
            type="button"
            onClick={() => {
              setLocalSearch('');
              setDateFilter('');
            }}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Clear Filters
          </button>
        )}
      </div>

      {showScheduleForm && (
        <form
          onSubmit={handleScheduleMeeting}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Add Upcoming Meeting
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="schedule-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Title
              </label>
              <input
                id="schedule-title"
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Q4 Roadmap Review"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="schedule-url"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Meeting Link (Zoom, Teams, or Meet)
              </label>
              <input
                id="schedule-url"
                type="url"
                maxLength={500}
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://zoom.us/j/123456789"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Platform
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(['zoom', 'teams', 'meet'] as PlatformType[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlatform(p)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      platform === p
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {p === 'zoom' ? 'Zoom' : p === 'teams' ? 'Teams' : 'Meet'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="schedule-time"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Date &amp; Time
                </label>
                <input
                  id="schedule-time"
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="schedule-duration"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Duration (min)
                </label>
                <input
                  id="schedule-duration"
                  type="number"
                  min={0}
                  max={1440}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="schedule-participants"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Participants (comma-separated, optional)
              </label>
              <input
                id="schedule-participants"
                type="text"
                value={participantsText}
                onChange={(e) => setParticipantsText(e.target.value)}
                placeholder="Alex, Jordan, Sam"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="schedule-agenda"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Agenda / Summary (optional)
              </label>
              <input
                id="schedule-agenda"
                type="text"
                maxLength={4000}
                value={summaryText}
                onChange={(e) => setSummaryText(e.target.value)}
                placeholder="Review sprint milestones and launch readiness"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="schedule-actions"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Key Action Items (optional, one per line)
              </label>
              <textarea
                id="schedule-actions"
                rows={2}
                value={actionItemsText}
                onChange={(e) => setActionItemsText(e.target.value)}
                placeholder="Confirm API deprecation timeline with engineering&#10;Share updated launch checklist in team channel"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowScheduleForm(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Meeting'}
            </button>
          </div>
        </form>
      )}

      {/* Section 1: Upcoming Meetings */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Upcoming Meetings
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {upcomingMeetings.length} scheduled
          </span>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2].map((card) => (
              <div
                key={card}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="h-5 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-3 h-3 w-64 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                <div className="mt-6 h-12 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            ))}
          </div>
        ) : upcomingMeetings.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-900">
            <Calendar className="h-6 w-6 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-900 dark:text-white">
              {hasActiveFilters
                ? 'No upcoming meetings match your filter'
                : 'No upcoming meetings scheduled'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {hasActiveFilters
                ? 'Try clearing your search text or date filter to view all scheduled calls.'
                : 'Schedule an upcoming Zoom, Teams, or Meet call to join and record with one click.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {upcomingMeetings.map(renderMeetingCard)}
          </div>
        )}
      </section>

      {/* Section 2: Recent Meetings */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Recent Meetings
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {recentMeetings.length} completed
          </span>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2].map((card) => (
              <div
                key={card}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="h-5 w-52 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-3 h-3 w-64 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                <div className="mt-6 h-16 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            ))}
          </div>
        ) : recentMeetings.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
            <Video className="h-6 w-6 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-900 dark:text-white">
              {hasActiveFilters
                ? 'No recent meetings match your filter'
                : 'No recent meetings recorded yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {hasActiveFilters
                ? 'Try adjusting your title search, date filter, or platform selection.'
                : 'Start a recording in Capture Studio or mark an upcoming meeting as done to see it here.'}
            </p>
            {hasActiveFilters && (localSearch || dateFilter) ? (
              <button
                type="button"
                onClick={() => {
                  setLocalSearch('');
                  setDateFilter('');
                }}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Clear Search &amp; Date Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onJoinAndRecord({
                    title: '',
                    platform: 'meet',
                  })
                }
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Join &amp; Record Meeting</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {recentMeetings.map(renderMeetingCard)}
          </div>
        )}
      </section>
    </div>
  );
}
