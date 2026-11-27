import React, { useState } from 'react';
import { CheckSquare, Trash2 } from 'lucide-react';
import { apiFetch, formatPlatformName } from '../lib/api.ts';
import { ActionItem } from '../types/prime.ts';

interface ActionItemsViewProps {
  items: ActionItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onSelectMeeting: (meetingId: number) => void;
}

export function ActionItemsView({
  items,
  loading,
  onRefresh,
  onSelectMeeting,
}: ActionItemsViewProps) {
  const [filter, setFilter] = useState<'open' | 'completed' | 'all'>('open');
  const [error, setError] = useState<string | null>(null);

  const safeItems = Array.isArray(items) ? items : [];

  const visibleItems = safeItems.filter((item) => {
    if (filter === 'open') return !item.completed;
    if (filter === 'completed') return item.completed;
    return true;
  });

  const handleToggle = async (item: ActionItem) => {
    setError(null);
    try {
      await apiFetch(`/api/action-items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !item.completed }),
      });
      await onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Unable to update task.');
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await apiFetch(`/api/action-items/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete task.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Action Items
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tasks extracted across your Zoom, Microsoft Teams, and Google Meet notes.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(['open', 'completed', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                filter === tab
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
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

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[1, 2, 3].map((row) => (
              <div key={row} className="px-5 py-4">
                <div className="h-4 w-64 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <CheckSquare className="h-8 w-8 text-slate-400" />
            <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-white">
              No {filter === 'all' ? '' : filter} action items
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Action items extracted from recorded meetings will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3">Task</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Meeting</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-5 py-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleItems.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3.5">
                      <label className="flex cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={item.completed}
                          onChange={() => handleToggle(item)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                        />
                        <span
                          className={
                            item.completed
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'font-medium text-slate-900 dark:text-white'
                          }
                        >
                          {item.title}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {item.assignee}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectMeeting(item.meetingId)}
                        className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {item.meetingTitle || 'Meeting'} ·{' '}
                        {formatPlatformName(item.meetingPlatform || 'meet')}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-xs capitalize text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {item.priority}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        aria-label={`Delete task ${item.title}`}
                        className="rounded p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
