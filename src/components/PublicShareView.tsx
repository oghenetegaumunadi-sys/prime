import React, { useEffect, useState } from 'react';
import { formatDuration, formatPlatformName } from '../lib/api.ts';
import { ActionItem, TranscriptSegment } from '../types/prime.ts';
import { PrimeLogo } from './PrimeLogo.tsx';

interface SharedMeetingPayload {
  id: number;
  title: string;
  platform: string;
  durationSeconds: number;
  participants: string[];
  summary: string | null;
  keyDecisions: string[];
  topics: string[];
  recordedAt: string;
  transcriptSegments: TranscriptSegment[];
  actionItems: ActionItem[];
}

export function PublicShareView({
  shareToken,
  onGoHome,
}: {
  shareToken: string;
  onGoHome: () => void;
}) {
  const [meeting, setMeeting] = useState<SharedMeetingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/share/${encodeURIComponent(shareToken)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Shared meeting unavailable.');
        }
        return data as SharedMeetingPayload;
      })
      .then((data) => {
        if (active) setMeeting(data);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load shared notes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareToken]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center whitespace-nowrap rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <PrimeLogo size="md" />
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Shared Meeting Notes
          </span>
          <button
            type="button"
            onClick={onGoHome}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            Open Prime
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        {loading ? (
          <div className="space-y-4">
            <div className="h-7 w-72 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-32 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          </div>
        ) : error || !meeting ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <h1 className="font-display text-lg font-semibold">
              Shared notes not available
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {error || 'This link may have been disabled by the meeting owner.'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {meeting.title}
              </h1>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {formatPlatformName(meeting.platform)} ·{' '}
                {new Date(meeting.recordedAt).toLocaleString()} ·{' '}
                <span className="font-mono tabular-nums">
                  {formatDuration(meeting.durationSeconds)}
                </span>
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="font-display text-base font-semibold">Summary</h2>
                  <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {meeting.summary || 'No summary provided.'}
                  </p>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="font-display text-base font-semibold">
                    Key Decisions
                  </h2>
                  <ul className="mt-3 space-y-2 text-sm text-slate-700 dark:text-slate-300">
                    {meeting.keyDecisions.length === 0 ? (
                      <li className="text-slate-500">No decisions listed.</li>
                    ) : (
                      meeting.keyDecisions.map((d, i) => <li key={i}>• {d}</li>)
                    )}
                  </ul>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="font-display text-base font-semibold">
                    Action Items
                  </h2>
                  <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
                    {meeting.actionItems.length === 0 ? (
                      <li className="py-2 text-slate-500">No action items.</li>
                    ) : (
                      meeting.actionItems.map((item) => (
                        <li key={item.id} className="py-2.5">
                          <span
                            className={
                              item.completed ? 'line-through text-slate-400' : ''
                            }
                          >
                            {item.title}
                          </span>{' '}
                          <span className="text-xs text-slate-500">
                            ({item.assignee})
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </section>
              </div>

              <div className="lg:col-span-5">
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="font-display text-base font-semibold">
                    Transcript
                  </h2>
                  <div className="mt-4 max-h-[540px] space-y-3 overflow-y-auto text-sm">
                    {meeting.transcriptSegments.map((seg) => (
                      <div key={seg.id}>
                        <p className="text-xs">
                          <span className="font-semibold">{seg.speaker}</span>{' '}
                          <span className="font-mono text-slate-400 tabular-nums">
                            {formatDuration(seg.timestampSeconds)}
                          </span>
                        </p>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                          {seg.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
