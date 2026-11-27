import React, { useState } from 'react';
import { Plus, Trash2, Video } from 'lucide-react';
import { formatDuration, formatPlatformName } from '../lib/api.ts';
import { MeetingSummary, PlatformType } from '../types/prime.ts';

interface MeetingsListViewProps {
  meetings: MeetingSummary[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  platformFilter: 'all' | PlatformType;
  onSelectMeeting: (meetingId: number) => void;
  onStartNewRecording: () => void;
  onDeleteMeeting: (meetingId: number) => Promise<void>;
  onRetry: () => void;
}

export function MeetingsListView({
  meetings,
  loading,
  error,
  searchQuery,
  platformFilter,
  onSelectMeeting,
  onStartNewRecording,
  onDeleteMeeting,
  onRetry,
}: MeetingsListViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const safeMeetings = Array.isArray(meetings) ? meetings : [];

  const filtered = safeMeetings.filter((m) => {
    const matchesPlatform =
      platformFilter === 'all' || m.platform === platformFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      m.title.toLowerCase().includes(q) ||
      (m.summary || '').toLowerCase().includes(q) ||
      m.participants.some((p) => p.toLowerCase().includes(q));
    return matchesPlatform && matchesQuery;
  });

  const totalMinutes = Math.round(
    safeMeetings.reduce((acc, m) => acc + (m.durationSeconds || 0), 0) / 60
  );
  const totalOpenActions = safeMeetings.reduce(
    (acc, m) => acc + (m.openActionItemCount || 0),
    0
  );
  const distinctPlatforms = new Set(safeMeetings.map((m) => m.platform)).size;

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await onDeleteMeeting(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* 4-column Flat Metric Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Meetings
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {safeMeetings.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Recorded Minutes
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {totalMinutes} min
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open Action Items
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {totalOpenActions}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Platforms Captured
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {distinctPlatforms} / 3
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetry}
            className="font-medium underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {/* Meetings Data Table */}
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
                  <div className="h-3 w-36 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
                </div>
                <div className="h-4 w-16 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <Video className="h-8 w-8 text-slate-400" />
            <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
              {safeMeetings.length === 0
                ? 'No meetings recorded yet'
                : 'No meetings match your filter'}
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {safeMeetings.length === 0
                ? 'Launch a Zoom, Microsoft Teams, or Google Meet recording in Capture Studio or upload an existing call recording.'
                : 'Clear your search or switch platform filters to see other saved meetings.'}
            </p>
            {safeMeetings.length === 0 && (
              <button
                type="button"
                onClick={onStartNewRecording}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Join &amp; Record Meeting</span>
              </button>
            )}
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
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((meeting) => (
                  <tr
                    key={meeting.id}
                    className="group hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => onSelectMeeting(meeting.id)}
                        className="text-left focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        <p className="font-medium text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                          {meeting.title}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                          {meeting.summary ||
                            (meeting.hasScreenRecording
                              ? 'Screen & audio captured'
                              : 'Ready for notes')}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatPlatformName(meeting.platform)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(meeting.recordedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatDuration(meeting.durationSeconds)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {meeting.openActionItemCount} open / {meeting.actionItemCount}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {confirmDeleteId === meeting.id ? (
                        <div className="inline-flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            disabled={deletingId === meeting.id}
                            onClick={() => handleDelete(meeting.id)}
                            className="font-medium text-red-600 hover:text-red-700"
                          >
                            {deletingId === meeting.id ? 'Deleting...' : 'Confirm'}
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
                          className="inline-flex items-center justify-center rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
