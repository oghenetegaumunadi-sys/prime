import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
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
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.tsx';
import { formatPlatformName } from '../lib/api.ts';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import { ActionItem, PlatformType } from '../types/prime.ts';
import { FirestoreMeeting } from './Meetings.tsx';

export type SortOption =
  | 'date_desc'
  | 'date_asc'
  | 'duration_desc'
  | 'title_asc';

type ArchiveScope = 'recorded' | 'all';

interface MeetingsLibraryProps {
  fallbackActionItems?: ActionItem[];
  onOpenMeeting: (meeting: FirestoreMeeting) => void;
  onStartNewRecording: () => void;
  onJoinAndRecord: (prefill: {
    title: string;
    platform: PlatformType;
    meetingUrl?: string;
  }) => void;
}

function formatArchiveDate(isoString: string): string {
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

function formatMinutesLabel(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) {
    return `${mins} min`;
  }
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function MeetingsLibrary({
  fallbackActionItems = [],
  onOpenMeeting,
  onStartNewRecording,
  onJoinAndRecord,
}: MeetingsLibraryProps) {
  const { firebaseUser } = useAuth();

  const [meetings, setMeetings] = useState<FirestoreMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformType>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');
  const [scope, setScope] = useState<ArchiveScope>('recorded');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
                : 0,
            status:
              data.status === 'upcoming' ||
              data.status === 'live' ||
              data.status === 'completed'
                ? data.status
                : 'completed',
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

  const recordedMeetings = useMemo(
    () => resolvedMeetings.filter((m) => m.status === 'completed'),
    [resolvedMeetings]
  );

  const scopedMeetings = useMemo(
    () => (scope === 'recorded' ? recordedMeetings : resolvedMeetings),
    [scope, recordedMeetings, resolvedMeetings]
  );

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = scopedMeetings.filter((m) => {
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
        !q ||
        m.title.toLowerCase().includes(q) ||
        dateSearchHaystack.includes(q) ||
        (m.summary || '').toLowerCase().includes(q) ||
        m.participants.some((p) => p.toLowerCase().includes(q)) ||
        m.actionItems.some((a) => a.toLowerCase().includes(q));

      return matchesPlatform && matchesDate && matchesQuery;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'date_asc') {
        const tA = new Date(a.scheduledAt).getTime() || 0;
        const tB = new Date(b.scheduledAt).getTime() || 0;
        return tA - tB;
      }
      if (sortBy === 'duration_desc') {
        return (b.durationMinutes || 0) - (a.durationMinutes || 0);
      }
      if (sortBy === 'title_asc') {
        return a.title.localeCompare(b.title);
      }
      const tA = new Date(a.scheduledAt).getTime() || 0;
      const tB = new Date(b.scheduledAt).getTime() || 0;
      return tB - tA;
    });
  }, [scopedMeetings, searchQuery, platformFilter, dateFilter, sortBy]);

  const totalRecordedMinutes = useMemo(
    () => recordedMeetings.reduce((acc, m) => acc + (m.durationMinutes || 0), 0),
    [recordedMeetings]
  );

  const totalActionItems = useMemo(
    () => recordedMeetings.reduce((acc, m) => acc + m.actionItems.length, 0),
    [recordedMeetings]
  );

  const distinctPlatforms = useMemo(
    () => new Set(recordedMeetings.map((m) => m.platform)).size,
    [recordedMeetings]
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() || platformFilter !== 'all' || dateFilter
  );

  const clearFilters = () => {
    setSearchQuery('');
    setPlatformFilter('all');
    setDateFilter('');
  };

  const handleDelete = async (meetingId: string) => {
    setError(null);
    setDeletingId(meetingId);
    const docPath = `meetings/${meetingId}`;
    try {
      await deleteDoc(doc(db, 'meetings', meetingId));
      setConfirmDeleteId(null);
      if (expandedId === meetingId) {
        setExpandedId(null);
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, docPath);
      } catch (wrapped) {
        setAsyncError(wrapped as Error);
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Meetings Library
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Search, filter, and sort your recorded Zoom, Microsoft Teams, and Google Meet archive.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewRecording}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Recording</span>
        </button>
      </div>

      {/* 4-Column Archive Metric Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Recorded Meetings
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {recordedMeetings.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Recorded Duration
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatMinutesLabel(totalRecordedMinutes)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Extracted Tasks
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {totalActionItems}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Platforms Archived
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

      {/* Search, Platform Filter, Date Filter & Sort Toolbar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              aria-label="Search recorded meetings"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, summaries, participants, or action items..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute top-2 right-2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="library-date-filter"
              className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              Date
            </label>
            <input
              id="library-date-filter"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white tabular-nums"
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="library-sort"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span>Sort</span>
            </label>
            <select
              id="library-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="date_desc">Newest first</option>
              <option value="date_asc">Oldest first</option>
              <option value="duration_desc">Longest duration</option>
              <option value="title_asc">Title A–Z</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['all', 'zoom', 'teams', 'meet'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatformFilter(p)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    platformFilter === p
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {p === 'all'
                    ? 'All Platforms'
                    : p === 'zoom'
                      ? 'Zoom'
                      : p === 'teams'
                        ? 'Teams'
                        : 'Google Meet'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setScope('recorded')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  scope === 'recorded'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Recorded Only
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  scope === 'all'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                All Meetings ({resolvedMeetings.length})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {filteredAndSorted.length}{' '}
              {filteredAndSorted.length === 1 ? 'meeting' : 'meetings'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Archive Data Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between px-5 py-4"
              >
                <div className="space-y-2">
                  <div className="h-4 w-56 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-40 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
                </div>
                <div className="h-4 w-20 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <Archive className="h-8 w-8 text-slate-400" />
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
              {hasActiveFilters
                ? 'No meetings match your filters'
                : scope === 'recorded' && resolvedMeetings.length > 0
                  ? 'No completed recordings yet'
                  : 'Your meetings archive is empty'}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {hasActiveFilters
                ? 'Try clearing your search terms, date filter, or platform selection.'
                : scope === 'recorded' && resolvedMeetings.length > 0
                  ? 'You have upcoming or active meetings scheduled. Switch to All Meetings or record a call in Capture Studio.'
                  : 'Record a Zoom, Microsoft Teams, or Google Meet call in Capture Studio to build your searchable meeting archive.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                >
                  Clear Search &amp; Filters
                </button>
              ) : (
                <>
                  {scope === 'recorded' && resolvedMeetings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScope('all')}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                    >
                      View All Meetings ({resolvedMeetings.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onStartNewRecording}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Start New Recording</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3">Meeting</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Duration</th>
                  <th className="px-4 py-3 text-right">Tasks</th>
                  <th className="px-5 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAndSorted.map((meeting) => {
                  const isExpanded = expandedId === meeting.id;
                  return (
                    <React.Fragment key={meeting.id}>
                      <tr className="group hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              {meeting.status === 'completed' || meeting.postgresMeetingId ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenMeeting(meeting)}
                                  className="text-left font-medium text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-blue-600"
                                >
                                  {meeting.title}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedId(
                                      isExpanded ? null : meeting.id
                                    )
                                  }
                                  className="text-left font-medium text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-blue-600"
                                >
                                  {meeting.title}
                                </button>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                              {meeting.summary ||
                                (meeting.participants.length > 0
                                  ? `Participants: ${meeting.participants.join(', ')}`
                                  : meeting.status === 'completed'
                                    ? 'Recorded meeting'
                                    : meeting.status === 'live'
                                      ? 'Recording in progress'
                                      : 'Upcoming call')}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatPlatformName(meeting.platform)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          <time dateTime={meeting.scheduledAt}>
                            {formatArchiveDate(meeting.scheduledAt)}
                          </time>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                          {formatMinutesLabel(meeting.durationMinutes)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                          {meeting.actionItems.length}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {(meeting.status === 'completed' || meeting.postgresMeetingId) && (
                              <button
                                type="button"
                                onClick={() => onOpenMeeting(meeting)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                              >
                                <span>Notes</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedId(isExpanded ? null : meeting.id)
                              }
                              aria-expanded={isExpanded}
                              aria-label={
                                isExpanded
                                  ? `Collapse ${meeting.title}`
                                  : `Preview ${meeting.title}`
                              }
                              className="inline-flex items-center justify-center rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>

                            {confirmDeleteId === meeting.id ? (
                              <div className="inline-flex items-center gap-2 pl-1 text-xs">
                                <button
                                  type="button"
                                  disabled={deletingId === meeting.id}
                                  onClick={() => handleDelete(meeting.id)}
                                  className="font-medium text-red-600 hover:underline disabled:opacity-60"
                                >
                                  {deletingId === meeting.id
                                    ? 'Deleting...'
                                    : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-slate-500 hover:text-slate-700 dark:text-slate-400"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(meeting.id)}
                                aria-label={`Delete ${meeting.title}`}
                                className="inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70 dark:bg-slate-950/50">
                          <td colSpan={6} className="px-5 py-4">
                            <div className="grid gap-4 md:grid-cols-12">
                              <div className="space-y-2 md:col-span-7">
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  Summary
                                </p>
                                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                                  {meeting.summary ||
                                    'No summary recorded for this meeting.'}
                                </p>
                                {meeting.participants.length > 0 && (
                                  <p className="pt-1 text-xs text-slate-500 dark:text-slate-400">
                                    <span className="font-medium text-slate-700 dark:text-slate-300">
                                      Participants:
                                    </span>{' '}
                                    {meeting.participants.join(', ')}
                                  </p>
                                )}
                              </div>

                              <div className="space-y-2 md:col-span-5">
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  Action Items ({meeting.actionItems.length})
                                </p>
                                {meeting.actionItems.length === 0 ? (
                                  <p className="text-xs text-slate-400 dark:text-slate-500">
                                    No action items extracted.
                                  </p>
                                ) : (
                                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                                    {meeting.actionItems
                                      .slice(0, 6)
                                      .map((item, idx) => (
                                        <li
                                          key={`${meeting.id}-lib-action-${idx}`}
                                          className="flex items-start gap-2"
                                        >
                                          <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                            {String(idx + 1).padStart(2, '0')}
                                          </span>
                                          <span>{item}</span>
                                        </li>
                                      ))}
                                  </ul>
                                )}

                                <div className="flex flex-wrap items-center gap-2 pt-2">
                                  {(meeting.status === 'completed' || meeting.postgresMeetingId) && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenMeeting(meeting)}
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                                    >
                                      <span>Open Full Transcript &amp; Notes</span>
                                      <ArrowUpRight className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onJoinAndRecord({
                                        title: meeting.title,
                                        platform: meeting.platform,
                                        meetingUrl: meeting.meetingUrl,
                                      })
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                                  >
                                    <Video className="h-3.5 w-3.5" />
                                    <span>Record Follow-up</span>
                                  </button>

                                  {meeting.meetingUrl && (
                                    <a
                                      href={meeting.meetingUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                                    >
                                      <span>Meeting Link</span>
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
