import React, { useState } from 'react';
import { Check, Save } from 'lucide-react';
import { apiFetch, formatPlatformName } from '../lib/api.ts';
import { PlatformConnection, PlatformType } from '../types/prime.ts';

interface PlatformsViewProps {
  connections: PlatformConnection[];
  onRefresh: () => Promise<void>;
}

const PLATFORMS: Array<{
  id: PlatformType;
  label: string;
  hostHint: string;
}> = [
  {
    id: 'zoom',
    label: 'Zoom',
    hostHint: 'zoom.us/j/* and Zoom Web Client links',
  },
  {
    id: 'teams',
    label: 'Microsoft Teams',
    hostHint: 'teams.microsoft.com/l/meetup-join/* links',
  },
  {
    id: 'meet',
    label: 'Google Meet',
    hostHint: 'meet.google.com/* links',
  },
];

export function PlatformsView({ connections, onRefresh }: PlatformsViewProps) {
  const [savingPlatform, setSavingPlatform] = useState<PlatformType | null>(null);
  const [savedPlatform, setSavedPlatform] = useState<PlatformType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<
    Record<
      PlatformType,
      {
        workspaceEmail: string;
        autoJoin: boolean;
        captureScreen: boolean;
        captureSystemAudio: boolean;
      }
    >
  >(() => {
    const initial: any = {};
    for (const p of PLATFORMS) {
      const found = connections.find((c) => c.platform === p.id);
      initial[p.id] = {
        workspaceEmail: found?.workspaceEmail || '',
        autoJoin: found?.autoJoin ?? true,
        captureScreen: found?.captureScreen ?? true,
        captureSystemAudio: found?.captureSystemAudio ?? true,
      };
    }
    return initial;
  });

  const handleSave = async (platform: PlatformType) => {
    setSavingPlatform(platform);
    setError(null);
    try {
      await apiFetch(`/api/platforms/${platform}`, {
        method: 'PUT',
        body: JSON.stringify(drafts[platform]),
      });
      await onRefresh();
      setSavedPlatform(platform);
      window.setTimeout(() => setSavedPlatform(null), 2000);
    } catch (err: any) {
      setError(err?.message || `Failed to save ${formatPlatformName(platform)} settings.`);
    } finally {
      setSavingPlatform(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Platform Capture Settings
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Configure how Prime joins and captures screen &amp; system audio across Zoom, Microsoft Teams, and Google Meet.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {PLATFORMS.map((p) => {
          const draft = drafts[p.id];
          return (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {p.label}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {p.hostHint}
                </p>

                <div className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor={`email-${p.id}`}
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Workspace Email
                    </label>
                    <input
                      id={`email-${p.id}`}
                      type="email"
                      value={draft.workspaceEmail}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [p.id]: {
                            ...prev[p.id],
                            workspaceEmail: e.target.value,
                          },
                        }))
                      }
                      placeholder="you@company.com"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>

                  <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                    <span>Auto-detect link &amp; open call</span>
                    <input
                      type="checkbox"
                      checked={draft.autoJoin}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [p.id]: {
                            ...prev[p.id],
                            autoJoin: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                    <span>Capture screen video</span>
                    <input
                      type="checkbox"
                      checked={draft.captureScreen}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [p.id]: {
                            ...prev[p.id],
                            captureScreen: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                    <span>Capture system &amp; tab audio</span>
                    <input
                      type="checkbox"
                      checked={draft.captureSystemAudio}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [p.id]: {
                            ...prev[p.id],
                            captureSystemAudio: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSave(p.id)}
                disabled={savingPlatform === p.id}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                {savedPlatform === p.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {savingPlatform === p.id ? 'Saving...' : 'Save Preferences'}
                    </span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
