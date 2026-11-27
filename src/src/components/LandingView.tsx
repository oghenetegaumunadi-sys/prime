import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  FileText,
  Lock,
  Monitor,
  Search,
  Video,
} from 'lucide-react';
import { PrimeLogo } from './PrimeLogo.tsx';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
  darkMode: boolean;
  onToggleDark: () => void;
}

export function LandingView({
  onSignIn,
  authError,
  darkMode,
  onToggleDark,
}: LandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [captureImgFailed, setCaptureImgFailed] = useState(false);
  const [notesImgFailed, setNotesImgFailed] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-md"
          >
            <PrimeLogo size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#platforms"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Platforms
            </a>
            <a
              href="#workflow"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#trust"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleSignInClick}
              disabled={signingIn}
              className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl px-6">
        {authError && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            {authError}
          </div>
        )}

        {/* Hero Split */}
        <section className="grid gap-10 py-14 lg:grid-cols-12 lg:items-stretch lg:py-20">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
                Zoom · Microsoft Teams · Google Meet
              </p>
              <h1 className="mt-4 font-display text-[clamp(2.25rem,3.8vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Every meeting remembered. Every decision actionable.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Prime captures crystal-clear screen video and meeting audio right from your browser, transcribes every speaker turn with precision, and delivers executive summaries and assigned action items moments after your call ends.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleSignInClick}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  <span>
                    {signingIn
                      ? 'Opening Google Sign-In...'
                      : 'Start Free Workspace'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#workflow"
                  className="inline-flex items-center px-3 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  See how it works
                </a>
                <button
                  type="button"
                  onClick={onToggleDark}
                  className="ml-auto text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {darkMode ? 'Light theme' : 'Dark theme'}
                </button>
              </div>
            </div>

            <div className="mt-10 border-t border-slate-200 pt-6 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Free forever with no seat caps</span>
                <span aria-hidden="true">·</span>
                <span>Browser-native or Chrome extension</span>
                <span aria-hidden="true">·</span>
                <span>One-click Markdown &amp; JSON export</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-slate-800">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/prime_hero_studio_1795810120323.jpg"
                  alt="Modern executive workspace capturing a live video meeting with real-time audio waveform"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-80 w-full object-cover lg:h-full"
                />
              ) : (
                <div className="flex h-80 w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 p-8 text-center lg:h-full">
                  <Monitor className="h-10 w-10 text-blue-400" />
                  <p className="mt-3 font-display text-base font-semibold text-white">
                    Prime Meeting Studio
                  </p>
                  <p className="mt-1 text-sm text-slate-300">
                    Screen video, multi-speaker audio, and executive briefs in one workspace.
                  </p>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent px-6 pt-12 pb-5">
                <p className="font-mono text-xs text-slate-300 tabular-nums">
                  Q4 Executive Sync · 32:14
                </p>
                <p className="mt-1 text-sm font-medium text-white">
                  Speaker diarization, decision log, and assigned next steps ready for review.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Column Quantitative Strip */}
        <section className="grid grid-cols-2 gap-6 border-y border-slate-200 py-8 dark:border-slate-800 lg:grid-cols-4">
          <div className="px-2">
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              $0 / seat
            </p>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Free forever for individuals &amp; growing teams
            </p>
          </div>
          <div className="px-2">
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              3 Platforms
            </p>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Native workflow for Zoom, Teams &amp; Google Meet
            </p>
          </div>
          <div className="px-2">
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              HD + Audio
            </p>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Simultaneous screen, tab audio &amp; microphone mixing
            </p>
          </div>
          <div className="px-2">
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              &lt; 30 sec
            </p>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              From call wrap-up to searchable brief &amp; task list
            </p>
          </div>
        </section>

        {/* Asymmetric Bento Capabilities */}
        <section id="capabilities" className="py-16 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
              Meeting Intelligence
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl [text-wrap:balance]">
              Built for teams who rely on accurate recall after every call.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Prime handles capture, transcription, and structured follow-through without awkward bot disruptions or per-seat billing surprises.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-12">
            {/* Bento 1: 7 cols */}
            <article className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
              <div className="overflow-hidden border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                {!captureImgFailed ? (
                  <img
                    src="/src/assets/images/prime_capture_display_1795810120997.jpg"
                    alt="Desktop display showing live video meeting alongside structured speaker transcript"
                    referrerPolicy="no-referrer"
                    onError={() => setCaptureImgFailed(true)}
                    className="aspect-[16/10] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/10] w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-8 text-center dark:from-slate-900 dark:to-slate-800">
                    <Video className="h-9 w-9 text-blue-600" />
                    <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                      Simultaneous Screen &amp; Audio Capture
                    </p>
                  </div>
                )}
              </div>
              <div className="p-6">
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  01. Dual-Channel Capture
                </p>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Screen video, remote voices, and your microphone in sync
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Record any browser tab or application window with system audio mixed cleanly alongside your voice, or upload existing meeting recordings for instant transcription.
                </p>
              </div>
            </article>

            {/* Bento 2: 5 cols - Live Transcript Specimen */}
            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
              <div>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  02. Speaker Diarization
                </p>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Searchable, timestamped transcripts
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Jump directly to any moment in the recording by clicking a speaker turn or searching keywords across calls.
                </p>
              </div>

              <div className="mt-6 divide-y divide-slate-100 border-t border-slate-200 pt-4 text-sm dark:divide-slate-800 dark:border-slate-800">
                <div className="pb-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Maya Patel
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      04:12
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Let&apos;s lock the enterprise onboarding checklist by Thursday so customer success can run dry runs on Monday.
                  </p>
                </div>

                <div className="py-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      David Chen
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      04:48
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Agreed. I&apos;ll send the revised rollout schedule to legal today and confirm sign-off before Friday noon.
                  </p>
                </div>

                <div className="pt-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Claire Brooks
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      05:19
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Recording this as a final decision—pilot cohort kicks off November 30 with weekly review cadence.
                  </p>
                </div>
              </div>
            </article>

            {/* Bento 3: 5 cols - Extracted Decisions & Action Items */}
            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
              <div>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  03. Structured Outcomes
                </p>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Decisions &amp; assigned follow-ups extracted automatically
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Prime distills long discussions into concise decisions, key topics, and prioritized next steps ready to share with stakeholders.
                </p>
              </div>

              <div className="mt-6 space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Extracted Action Items
                  </p>
                  <ul className="mt-2.5 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    <li className="flex items-start justify-between gap-3 py-2">
                      <span className="font-medium text-slate-900 dark:text-white">
                        Finalize onboarding checklist
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        Maya Patel
                      </span>
                    </li>
                    <li className="flex items-start justify-between gap-3 py-2">
                      <span className="font-medium text-slate-900 dark:text-white">
                        Deliver rollout timeline for review
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        David Chen
                      </span>
                    </li>
                    <li className="flex items-start justify-between gap-3 py-2">
                      <span className="font-medium text-slate-900 dark:text-white">
                        Schedule pilot kick-off sync
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        Claire Brooks
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-blue-600" />
                    <span>Markdown &amp; JSON ready</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Search className="h-3.5 w-3.5 text-blue-600" />
                    <span>Full-text indexed</span>
                  </span>
                </div>
              </div>
            </article>

            {/* Bento 4: 7 cols - Executive Briefs & Archive */}
            <article className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
              <div className="overflow-hidden border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                {!notesImgFailed ? (
                  <img
                    src="/src/assets/images/prime_notes_brief_1795810120714.jpg"
                    alt="Executive meeting summary layout displayed on a sleek tablet beside brushed metal headphones"
                    referrerPolicy="no-referrer"
                    onError={() => setNotesImgFailed(true)}
                    className="aspect-[16/10] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/10] w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-8 text-center dark:from-slate-900 dark:to-slate-800">
                    <FileText className="h-9 w-9 text-blue-600" />
                    <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                      Executive Meeting Briefs &amp; Archive
                    </p>
                  </div>
                )}
              </div>
              <div className="p-6">
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  04. Organized Archive
                </p>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  A personal library built to search weeks or months later
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Filter past conversations by platform, meeting date, participant, or keyword—so any commitment made across dozens of calls surfaces in seconds.
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* Platforms & 3-Step Workflow */}
        <section
          id="platforms"
          className="grid gap-12 border-t border-slate-200 py-16 dark:border-slate-800 lg:grid-cols-2 lg:py-20"
        >
          <div>
            <p className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
              Platform Support
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Works seamlessly across the video calls you run every day
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Launch capture directly inside your browser or use the Prime Chrome Extension to detect active meetings and start recording in one click.
            </p>
            <ul className="mt-6 space-y-3.5 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Zoom web and desktop calls with clean tab-audio support
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Microsoft Teams channels and external guest meetings
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Google Meet calls with automatic meeting title detection
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Direct file upload for pre-recorded audio and video calls
                </span>
              </li>
            </ul>
          </div>

          <div
            id="workflow"
            className="rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
              Three-Step Workflow
            </p>
            <h3 className="mt-1.5 font-display text-xl font-semibold text-slate-900 dark:text-white">
              From live conversation to finished notes
            </h3>
            <ol className="mt-6 space-y-5 text-sm">
              <li className="border-b border-slate-100 pb-5 dark:border-slate-800">
                <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                  01
                </span>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                  Join your call or drop in a recording
                </p>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
                  Paste any meeting link to launch your call tab, pick microphone-only mode, or upload a saved recording file.
                </p>
              </li>
              <li className="border-b border-slate-100 pb-5 dark:border-slate-800">
                <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                  02
                </span>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                  Capture with real-time audio assurance
                </p>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
                  Monitor live audio levels, pause and resume seamlessly mid-call, and keep a local video copy anytime.
                </p>
              </li>
              <li>
                <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                  03
                </span>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                  Generate transcripts, summaries &amp; tasks
                </p>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
                  Review speaker-by-speaker turns, decisions, and assigned action items in your personal archive—ready to export immediately.
                </p>
              </li>
            </ol>
          </div>
        </section>

        {/* Trust, Privacy & Customer Proof */}
        <section
          id="trust"
          className="border-t border-slate-200 py-16 dark:border-slate-800 lg:py-20"
        >
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                <Lock className="h-3.5 w-3.5" />
                <span>Private by Design</span>
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Your meetings belong strictly to your workspace.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Capture only begins when you explicitly start recording. Transcripts, summaries, and action items are isolated to your verified account, and you stay in full control to download or delete any meeting at any time.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:col-span-7">
              <blockquote className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  &ldquo;Before Prime, half our sprint decisions disappeared into unreviewed call recordings. Now every Zoom and Google Meet review produces an owner-assigned action list within a minute of hanging up.&rdquo;
                </p>
                <footer className="mt-5 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Elena Rostova
                  </p>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    VP of Product Operations, Northstar Logistics
                  </p>
                </footer>
              </blockquote>

              <blockquote className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  &ldquo;Clients expect accurate follow-ups the same afternoon. Prime records our Microsoft Teams consultations cleanly without forcing guests to install software, cutting our post-call write-up time by 80%.&rdquo;
                </p>
                <footer className="mt-5 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Marcus Vance
                  </p>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Managing Partner, Veridian Advisory
                  </p>
                </footer>
              </blockquote>
            </div>
          </div>
        </section>

        {/* Closing Conversion Band */}
        <section className="border-t border-slate-200 py-14 dark:border-slate-800">
          <div className="flex flex-col justify-between gap-6 rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center lg:p-10">
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Make your next call effortless to follow through on.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Sign in with Google to launch Capture Studio, connect your calendar workflow, and build your searchable meeting archive in minutes.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignInClick}
              disabled={signingIn}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span>{signingIn ? 'Signing in...' : 'Open Prime Workspace'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 py-8 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-3">
            <PrimeLogo size="sm" />
            <span aria-hidden="true">·</span>
            <span>Meeting Notetaker · Free Forever</span>
          </div>
          <div className="flex items-center gap-6">
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Capabilities
            </a>
            <a
              href="#platforms"
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Platforms
            </a>
            <a
              href="#trust"
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Privacy
            </a>
            <button
              type="button"
              onClick={onToggleDark}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {darkMode ? 'Light mode' : 'Dark mode'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
