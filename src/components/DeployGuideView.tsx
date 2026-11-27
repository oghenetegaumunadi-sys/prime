import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Puzzle,
  ShieldCheck,
} from 'lucide-react';

export function DeployGuideView() {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloadingExt, setDownloadingExt] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);
  const currentAppUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    if (!currentAppUrl) return;
    await navigator.clipboard.writeText(currentAppUrl);
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleDownloadExtension = async () => {
    setDownloadingExt(true);
    setExtError(null);
    try {
      const response = await fetch('/api/extension/download');
      if (!response.ok) {
        throw new Error(`Download failed (${response.status})`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'prime-chrome-extension.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      setExtError(err?.message || 'Unable to download extension archive.');
    } finally {
      setDownloadingExt(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Chrome Extension &amp; Browser Companion
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Capture Zoom, Microsoft Teams, and Google Meet calls with one click from your browser toolbar or open Prime in a dedicated capture window.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <Puzzle className="h-5 w-5 text-blue-600" />
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
              Prime Chrome Extension
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Automatically detects active Zoom, Microsoft Teams, and Google Meet tabs and opens Prime Capture Studio with your meeting details pre-filled.
            </p>
            <ol className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex gap-2">
                <span className="font-mono text-slate-400 tabular-nums">01.</span>
                <span>Download and unzip <span className="font-mono">prime-chrome-extension.zip</span>.</span>
              </li>
              <li className="flex gap-2">
                <span className="font-mono text-slate-400 tabular-nums">02.</span>
                <span>Open <span className="font-mono">chrome://extensions</span> in Chrome, Edge, or Brave.</span>
              </li>
              <li className="flex gap-2">
                <span className="font-mono text-slate-400 tabular-nums">03.</span>
                <span>Enable <strong>Developer mode</strong> in the top-right corner.</span>
              </li>
              <li className="flex gap-2">
                <span className="font-mono text-slate-400 tabular-nums">04.</span>
                <span>Click <strong>Load unpacked</strong> and select the extracted folder.</span>
              </li>
            </ol>
            {extError && (
              <p className="mt-3 text-xs text-red-600 dark:text-red-400">
                {extError}
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={downloadingExt}
              onClick={handleDownloadExtension}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {downloadingExt
                  ? 'Preparing Download...'
                  : 'Download Chrome Extension (.zip)'}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <Globe className="h-5 w-5 text-blue-600" />
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
              Dedicated Browser Capture Window
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              For the most reliable screen sharing and tab-audio capture across all platforms, launch Prime in its own browser tab alongside your call.
            </p>
            {currentAppUrl && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700 break-all dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                {currentAppUrl}
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href={currentAppUrl || '/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap"
            >
              <span>Open in New Tab</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              {copiedUrl ? (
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
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Privacy &amp; Capture Transparency
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Recording only starts when you explicitly click Start Capture and select a screen, tab, or microphone source. Your transcripts, executive summaries, and action items remain private to your signed-in Prime account.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
