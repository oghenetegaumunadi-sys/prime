import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  apiFetch,
  formatDuration,
  formatPlatformName,
} from '../lib/api.ts';
import { ActionItem, MeetingDetail } from '../types/prime.ts';

interface MeetingDetailViewProps {
  meeting: MeetingDetail;
  localMediaUrl?: string;
  onBack: () => void;
  onMeetingUpdated: (updated: MeetingDetail) => void;
}

export function MeetingDetailView({
  meeting,
  localMediaUrl,
  onBack,
  onMeetingUpdated,
}: MeetingDetailViewProps) {
  const [transcriptFilter, setTranscriptFilter] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [updatingShare, setUpdatingShare] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mediaRef = useRef<HTMLVideoElement | null>(null);

  const isPostgresBacked = meeting.id > 0;

  const filteredSegments = meeting.transcriptSegments.filter((seg) => {
    const q = transcriptFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      seg.text.toLowerCase().includes(q) ||
      seg.speaker.toLowerCase().includes(q)
    );
  });

  const handleSeek = (seconds: number) => {
    if (mediaRef.current) {
      mediaRef.current.currentTime = seconds;
      mediaRef.current.play().catch(() => {});
    }
  };

  const handleToggleAction = async (item: ActionItem) => {
    setError(null);
    if (!isPostgresBacked || item.id <= 0) {
      onMeetingUpdated({
        ...meeting,
        actionItems: meeting.actionItems.map((a) =>
          a.id === item.id ? { ...a, completed: !a.completed } : a
        ),
      });
      return;
    }
    try {
      const { actionItem } = await apiFetch<{ actionItem: ActionItem }>(
        `/api/action-items/${item.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ completed: !item.completed }),
        }
      );
      onMeetingUpdated({
        ...meeting,
        actionItems: meeting.actionItems.map((a) =>
          a.id === item.id ? actionItem : a
        ),
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to update task.');
    }
  };

  const handleAddAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || !isPostgresBacked) return;
    setAddingTask(true);
    setError(null);
    try {
      const { actionItem } = await apiFetch<{ actionItem: ActionItem }>(
        `/api/meetings/${meeting.id}/action-items`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: newTaskTitle.trim(),
            assignee: newTaskAssignee.trim() || 'Unassigned',
            priority: 'medium',
          }),
        }
      );
      onMeetingUpdated({
        ...meeting,
        actionItems: [...meeting.actionItems, actionItem],
      });
      setNewTaskTitle('');
      setNewTaskAssignee('');
    } catch (err: any) {
      setError(err?.message || 'Unable to add action item.');
    } finally {
      setAddingTask(false);
    }
  };

  const handleDeleteAction = async (actionId: number) => {
    if (!isPostgresBacked || actionId <= 0) return;
    setError(null);
    try {
      await apiFetch(`/api/action-items/${actionId}`, { method: 'DELETE' });
      onMeetingUpdated({
        ...meeting,
        actionItems: meeting.actionItems.filter((a) => a.id !== actionId),
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to delete action item.');
    }
  };

  const handleTogglePublicShare = async () => {
    setUpdatingShare(true);
    setError(null);
    try {
      const { meeting: updated } = await apiFetch<{ meeting: MeetingDetail }>(
        `/api/meetings/${meeting.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isPublic: !meeting.isPublic }),
        }
      );
      onMeetingUpdated(updated);
    } catch (err: any) {
      setError(err?.message || 'Unable to update sharing settings.');
    } finally {
      setUpdatingShare(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!meeting.shareToken) return;
    const shareUrl = `${window.location.origin}/?share=${meeting.shareToken}`;
    await navigator.clipboard.writeText(shareUrl);
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2000);
  };

  const handleExportMarkdown = () => {
    const lines = [
      `# ${meeting.title}`,
      '',
      `- **Platform**: ${formatPlatformName(meeting.platform)}`,
      `- **Date**: ${new Date(meeting.recordedAt).toLocaleString()}`,
      `- **Duration**: ${formatDuration(meeting.durationSeconds)}`,
      meeting.participants.length
        ? `- **Participants**: ${meeting.participants.join(', ')}`
        : '',
      '',
      '## Summary',
      meeting.summary || 'No summary generated.',
      '',
      '## Key Decisions',
      ...(meeting.keyDecisions.length
        ? meeting.keyDecisions.map((d) => `- ${d}`)
        : ['- None recorded']),
      '',
      '## Action Items',
      ...(meeting.actionItems.length
        ? meeting.actionItems.map(
            (a) =>
              `- [${a.completed ? 'x' : ' '}] ${a.title} (${a.assignee}, ${a.priority})`
          )
        : ['- None recorded']),
      '',
      '## Transcript',
      ...(meeting.transcriptSegments.length
        ? meeting.transcriptSegments.map(
            (s) =>
              `- **[${formatDuration(s.timestampSeconds)}] ${s.speaker}:** ${s.text}`
          )
        : ['No transcript segments.']),
    ];
    const blob = new Blob([lines.filter((l) => l !== undefined).join('\n')], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meeting.title.toLowerCase().replace(/\s+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(meeting, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meeting.title.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Meetings</span>
          </button>
          <h1 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white">
            {meeting.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{formatPlatformName(meeting.platform)}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {new Date(meeting.recordedAt).toLocaleString()}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatDuration(meeting.durationSeconds)}
            </span>
            {meeting.hasScreenRecording && (
              <>
                <span aria-hidden="true">·</span>
                <span>Screen captured</span>
              </>
            )}
            {meeting.meetingUrl && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={meeting.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                >
                  <span>Meeting link</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPostgresBacked && (
            <button
              type="button"
              onClick={handleTogglePublicShare}
              disabled={updatingShare}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                meeting.isPublic
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>{meeting.isPublic ? 'Public Link On' : 'Enable Share Link'}</span>
            </button>
          )}

          {isPostgresBacked && meeting.isPublic && meeting.shareToken && (
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
            >
              {shareCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Markdown</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {/* Session Video / Audio Player if captured in current session */}
      {localMediaUrl && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
          <video
            ref={mediaRef}
            src={localMediaUrl}
            controls
            className="max-h-96 w-full bg-black"
          />
        </div>
      )}

      {/* Two-Column Notes & Transcript */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Summary, Decisions, Action Items */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Executive Summary
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {meeting.summary || 'No summary has been generated for this meeting yet.'}
            </p>

            {meeting.topics.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Topics:
                </span>
                {meeting.topics.map((topic, index) => (
                  <React.Fragment key={topic}>
                    {index > 0 && <span aria-hidden="true">·</span>}
                    <span>{topic}</span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Key Decisions
            </h2>
            {meeting.keyDecisions.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                No formal decisions captured.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                {meeting.keyDecisions.map((decision, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span>{decision}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Action Items
            </h2>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {meeting.actionItems.length === 0 ? (
                <p className="py-2 text-sm text-slate-500 dark:text-slate-400">
                  {isPostgresBacked
                    ? 'No action items yet. Add one below.'
                    : 'No action items extracted for this meeting.'}
                </p>
              ) : (
                meeting.actionItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3"
                  >
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => handleToggleAction(item)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      <div>
                        <p
                          className={`text-sm ${
                            item.completed
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {item.assignee} · {item.priority} priority
                          {item.dueDate ? ` · Due ${item.dueDate}` : ''}
                        </p>
                      </div>
                    </label>
                    {isPostgresBacked && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAction(item.id)}
                        aria-label={`Delete task ${item.title}`}
                        className="rounded p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {isPostgresBacked && (
              <form
                onSubmit={handleAddAction}
                className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"
              >
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Add follow-up task..."
                  className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <input
                  type="text"
                  value={newTaskAssignee}
                  onChange={(e) => setNewTaskAssignee(e.target.value)}
                  placeholder="Assignee"
                  className="w-32 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={addingTask || !newTaskTitle.trim()}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Right: Timestamped Transcript */}
        <div className="lg:col-span-5">
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Transcript
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {meeting.transcriptSegments.length} turns
              </span>
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={transcriptFilter}
                onChange={(e) => setTranscriptFilter(e.target.value)}
                placeholder="Search transcript..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="mt-4 max-h-[600px] space-y-4 overflow-y-auto pr-1">
              {meeting.transcriptSegments.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No transcript segments were recorded for this meeting.
                </p>
              ) : filteredSegments.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No transcript segments match your search.
                </p>
              ) : (
                filteredSegments.map((segment) => (
                  <div key={segment.id} className="text-sm">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {segment.speaker}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSeek(segment.timestampSeconds)}
                        className="font-mono text-slate-400 hover:text-blue-600 tabular-nums"
                      >
                        {formatDuration(segment.timestampSeconds)}
                      </button>
                    </div>
                    <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                      {segment.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
