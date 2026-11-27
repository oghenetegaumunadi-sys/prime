import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckSquare,
  FileText,
  LogOut,
  Menu,
  Moon,
  Plus,
  Puzzle,
  Search,
  Settings,
  Sun,
  Video,
  X,
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch, detectPlatformFromUrl } from '../lib/api.ts';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { ActionItem, MeetingDetail, MeetingSummary, PlatformType, TranscriptSegment } from '../types/prime.ts';
import { ActionItemsView } from './ActionItemsView.tsx';
import { CaptureStudioView } from './CaptureStudioView.tsx';
import { DeployGuideView } from './DeployGuideView.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { MeetingDetailView } from './MeetingDetailView.tsx';
import { FirestoreMeeting, Meetings } from './Meetings.tsx';
import { MeetingsLibrary } from './MeetingsLibrary.tsx';
import { PlatformsView } from './PlatformsView.tsx';
import { PrimeLogo } from './PrimeLogo.tsx';

type NavTab =
  | 'meetings'
  | 'library'
  | 'capture'
  | 'actions'
  | 'platforms'
  | 'deploy';

export function WorkspaceShell({
  darkMode,
  onToggleDark,
}: {
  darkMode: boolean;
  onToggleDark: () => void;
}) {
  const { profile, firebaseUser, platformConnections, signOut, refreshProfile } =
    useAuth();

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('joinUrl') || params.get('tab') === 'capture') {
      return 'capture';
    }
    return 'meetings';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [meetings, setMeetings] = useState<MeetingSummary[]>([]);
  const [meetingsError, setMeetingsError] = useState<string | null>(null);

  const [selectedMeeting, setSelectedMeeting] = useState<MeetingDetail | null>(
    null
  );
  const [capturePrefill, setCapturePrefill] = useState<{
    title?: string;
    platform?: PlatformType;
    meetingUrl?: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const rawJoinUrl = params.get('joinUrl')?.trim() || '';
    const rawTitle = params.get('title')?.trim() || '';
    if (!rawJoinUrl) return null;
    try {
      const parsed = new URL(rawJoinUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      return {
        meetingUrl: parsed.toString(),
        platform: detectPlatformFromUrl(parsed.toString()) || 'meet',
        title: rawTitle.slice(0, 200) || undefined,
      };
    } catch {
      return null;
    }
  });
  const [localMediaUrls, setLocalMediaUrls] = useState<Record<string, string>>(
    {}
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('joinUrl') || params.has('title') || params.has('tab')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [actionsLoading, setActionsLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformType>(
    'all'
  );

  const loadMeetings = async () => {
    setMeetingsError(null);
    try {
      const data = await apiFetch<{ meetings?: MeetingSummary[] }>('/api/meetings');
      setMeetings(Array.isArray(data?.meetings) ? data.meetings : []);
    } catch (err: any) {
      setMeetingsError(err?.message || 'Unable to load meetings.');
    }
  };

  const loadActionItems = async () => {
    setActionsLoading(true);
    try {
      const data = await apiFetch<{ actionItems?: ActionItem[] }>(
        '/api/action-items'
      );
      // A successful but unexpected API payload must never break the workspace.
      setActionItems(Array.isArray(data?.actionItems) ? data.actionItems : []);
    } catch {
      // Keep the workspace usable even if this endpoint returns an invalid payload.
      setActionItems([]);
    } finally {
      setActionsLoading(false);
    }
  };

  useEffect(() => {
    loadMeetings();
    loadActionItems();
  }, []);

  const openMeetingDetail = async (meetingId: number) => {
    try {
      const data = await apiFetch<{ meeting: MeetingDetail }>(
        `/api/meetings/${meetingId}`
      );
      setSelectedMeeting({
        ...data.meeting,
        participants: Array.isArray(data.meeting?.participants) ? data.meeting.participants : [],
        keyDecisions: Array.isArray(data.meeting?.keyDecisions) ? data.meeting.keyDecisions : [],
        topics: Array.isArray(data.meeting?.topics) ? data.meeting.topics : [],
        transcriptSegments: Array.isArray(data.meeting?.transcriptSegments) ? data.meeting.transcriptSegments : [],
        actionItems: Array.isArray(data.meeting?.actionItems) ? data.meeting.actionItems : [],
      });
      if (activeTab !== 'library') {
        setActiveTab('meetings');
      }
    } catch (err: any) {
      setMeetingsError(err?.message || 'Unable to open meeting.');
    }
  };

  const openFirestoreMeeting = async (meeting: FirestoreMeeting) => {
    setMeetingsError(null);
    if (meeting.postgresMeetingId && meeting.postgresMeetingId > 0) {
      try {
        const data = await apiFetch<{ meeting: MeetingDetail }>(
          `/api/meetings/${meeting.postgresMeetingId}`
        );
        setSelectedMeeting({
          ...data.meeting,
          firestoreId: meeting.id,
          participants: Array.isArray(data.meeting?.participants) ? data.meeting.participants : [],
          keyDecisions: Array.isArray(data.meeting?.keyDecisions) ? data.meeting.keyDecisions : [],
          topics: Array.isArray(data.meeting?.topics) ? data.meeting.topics : [],
          transcriptSegments: Array.isArray(data.meeting?.transcriptSegments) ? data.meeting.transcriptSegments : [],
          actionItems: Array.isArray(data.meeting?.actionItems) ? data.meeting.actionItems : [],
        });
        if (activeTab !== 'library') {
          setActiveTab('meetings');
        }
        return;
      } catch {
        // Fallback cleanly to Firestore document + segments subcollection
      }
    }

    const uid = firebaseUser?.uid;
    let segments: TranscriptSegment[] = [];
    const syntheticId = meeting.postgresMeetingId || -Date.now();

    if (uid) {
      try {
        const segQuery = query(
          collection(db, 'meetings', meeting.id, 'segments'),
          where('userId', '==', uid)
        );
        const snap = await getDocs(segQuery);
        const rawSegments = snap.docs.map((docSnap, idx) => {
          const d = docSnap.data();
          return {
            id: -(idx + 1),
            meetingId: syntheticId,
            speaker: String(d.speaker || 'Speaker 1'),
            text: String(d.text || ''),
            timestampSeconds:
              typeof d.timestampSeconds === 'number' ? d.timestampSeconds : 0,
            sequenceIndex:
              typeof d.sequenceIndex === 'number' ? d.sequenceIndex : idx,
            createdAt: meeting.scheduledAt,
          };
        });
        rawSegments.sort(
          (a, b) =>
            a.sequenceIndex - b.sequenceIndex ||
            a.timestampSeconds - b.timestampSeconds
        );
        segments = rawSegments.map(({ sequenceIndex: _seq, ...rest }) => rest);
      } catch (fsErr) {
        handleFirestoreError(
          fsErr,
          OperationType.LIST,
          `meetings/${meeting.id}/segments`
        );
      }
    }

    const parsedActions: ActionItem[] = meeting.actionItems.map((raw, idx) => {
      const dashIdx = raw.lastIndexOf(' — ');
      const titleText = dashIdx > 0 ? raw.slice(0, dashIdx).trim() : raw;
      const assigneeText =
        dashIdx > 0 ? raw.slice(dashIdx + 3).trim() : 'Unassigned';
      return {
        id: -(idx + 1),
        meetingId: syntheticId,
        userId: 0,
        title: titleText,
        assignee: assigneeText || 'Unassigned',
        dueDate: null,
        priority: 'medium',
        completed: false,
        createdAt: meeting.scheduledAt,
        meetingTitle: meeting.title,
        meetingPlatform: meeting.platform,
      };
    });

    const detail: MeetingDetail = {
      id: syntheticId,
      firestoreId: meeting.id,
      userId: 0,
      title: meeting.title,
      platform: meeting.platform,
      meetingUrl: meeting.meetingUrl || null,
      botJoinStatus: meeting.status,
      durationSeconds: Math.max(0, Math.round((meeting.durationMinutes || 0) * 60)),
      participants: meeting.participants || [],
      summary: meeting.summary || null,
      keyDecisions: meeting.keyDecisions || [],
      topics: meeting.topics || [],
      hasScreenRecording: Boolean(meeting.hasScreenRecording),
      shareToken: null,
      isPublic: false,
      recordedAt: meeting.scheduledAt,
      createdAt: meeting.scheduledAt,
      transcriptSegments: segments,
      actionItems: parsedActions,
    };

    setSelectedMeeting(detail);
    if (activeTab !== 'library') {
      setActiveTab('meetings');
    }
  };

  const handleMeetingCreated = async (
    meeting: MeetingDetail,
    localMediaUrl?: string
  ) => {
    if (localMediaUrl) {
      const key = meeting.firestoreId || String(meeting.id);
      setLocalMediaUrls((prev) => ({ ...prev, [key]: localMediaUrl }));
    }
    setCapturePrefill(null);
    setSelectedMeeting(meeting);
    setActiveTab('meetings');
    await Promise.all([loadMeetings(), loadActionItems()]);
  };

  const openCount = (Array.isArray(actionItems) ? actionItems : []).filter(
    (a) => !a.completed
  ).length;

  const breadcrumb = (() => {
    if (
      (activeTab === 'meetings' || activeTab === 'library') &&
      selectedMeeting
    ) {
      return `Prime / ${activeTab === 'library' ? 'Meetings Library' : 'Meetings'} / ${selectedMeeting.title}`;
    }
    switch (activeTab) {
      case 'meetings':
        return 'Prime / All Meetings';
      case 'library':
        return 'Prime / Meetings Library';
      case 'capture':
        return 'Prime / Capture Studio';
      case 'actions':
        return 'Prime / Action Items';
      case 'platforms':
        return 'Prime / Platforms';
      case 'deploy':
        return 'Prime / Chrome Extension';
    }
  })();

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between px-2 py-1">
          <PrimeLogo size="md" />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-slate-500 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedMeeting(null);
            setActiveTab('capture');
            setMobileMenuOpen(false);
          }}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Join &amp; Record</span>
        </button>

        <nav className="mt-6 space-y-1 text-sm">
          <button
            type="button"
            onClick={() => {
              setSelectedMeeting(null);
              setActiveTab('meetings');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left font-medium transition-colors ${
              activeTab === 'meetings'
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <FileText className="h-4 w-4" />
              <span>All Meetings</span>
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {meetings.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedMeeting(null);
              setActiveTab('library');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors ${
              activeTab === 'library'
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
            }`}
          >
            <Archive className="h-4 w-4" />
            <span>Meetings Library</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedMeeting(null);
              setActiveTab('capture');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors ${
              activeTab === 'capture'
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
            }`}
          >
            <Video className="h-4 w-4" />
            <span>Capture Studio</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedMeeting(null);
              setActiveTab('actions');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left font-medium transition-colors ${
              activeTab === 'actions'
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <CheckSquare className="h-4 w-4" />
              <span>Action Items</span>
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {openCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedMeeting(null);
              setActiveTab('platforms');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors ${
              activeTab === 'platforms'
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span>Platforms</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedMeeting(null);
              setActiveTab('deploy');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors whitespace-nowrap ${
              activeTab === 'deploy'
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
            }`}
          >
            <Puzzle className="h-4 w-4 shrink-0" />
            <span>Chrome Extension</span>
          </button>
        </nav>
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <button
          type="button"
          onClick={onToggleDark}
          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
          {darkMode ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>

        <div className="flex items-center justify-between gap-2 px-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-900 dark:text-white">
              {profile?.displayName || firebaseUser?.displayName || 'Workspace User'}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {profile?.email || firebaseUser?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={signOut}
            aria-label="Sign out"
            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-6 py-3.5 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
            >
              <Menu className="h-4 w-4" />
            </button>
            <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              {breadcrumb}
            </p>
          </div>

          {activeTab === 'meetings' && !selectedMeeting && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search meetings..."
                  className="w-48 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:w-56"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(['all', 'zoom', 'teams', 'meet'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlatformFilter(p)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      platformFilter === p
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {p === 'all'
                      ? 'All'
                      : p === 'zoom'
                        ? 'Zoom'
                        : p === 'teams'
                          ? 'Teams'
                          : 'Meet'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
          {(activeTab === 'meetings' || activeTab === 'library') &&
          selectedMeeting ? (
            <MeetingDetailView
              meeting={selectedMeeting}
              localMediaUrl={
                localMediaUrls[
                  selectedMeeting.firestoreId || String(selectedMeeting.id)
                ]
              }
              onBack={() => {
                setSelectedMeeting(null);
                loadMeetings();
              }}
              onMeetingUpdated={(updated) => {
                setSelectedMeeting(updated);
                loadMeetings();
                loadActionItems();
              }}
            />
          ) : activeTab === 'meetings' ? (
            <ErrorBoundary>
              {meetingsError && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {meetingsError}
                </div>
              )}
              <Meetings
                searchQuery={searchQuery}
                platformFilter={platformFilter}
                fallbackActionItems={actionItems}
                onJoinAndRecord={(prefill) => {
                  setCapturePrefill(prefill);
                  setSelectedMeeting(null);
                  setActiveTab('capture');
                }}
                onOpenMeeting={openFirestoreMeeting}
              />
            </ErrorBoundary>
          ) : activeTab === 'library' ? (
            <ErrorBoundary>
              <MeetingsLibrary
                fallbackActionItems={actionItems}
                onOpenMeeting={openFirestoreMeeting}
                onStartNewRecording={() => {
                  setCapturePrefill(null);
                  setSelectedMeeting(null);
                  setActiveTab('capture');
                }}
                onJoinAndRecord={(prefill) => {
                  setCapturePrefill(prefill);
                  setSelectedMeeting(null);
                  setActiveTab('capture');
                }}
              />
            </ErrorBoundary>
          ) : activeTab === 'capture' ? (
            <CaptureStudioView
              defaultPlatform={profile?.defaultPlatform || 'meet'}
              initialMeeting={capturePrefill}
              onMeetingCreated={handleMeetingCreated}
            />
          ) : activeTab === 'actions' ? (
            <ActionItemsView
              items={actionItems}
              loading={actionsLoading}
              onRefresh={async () => {
                await Promise.all([loadActionItems(), loadMeetings()]);
              }}
              onSelectMeeting={openMeetingDetail}
            />
          ) : activeTab === 'platforms' ? (
            <PlatformsView
              connections={platformConnections}
              onRefresh={refreshProfile}
            />
          ) : (
            <DeployGuideView />
          )}
        </main>
      </div>
    </div>
  );
}
