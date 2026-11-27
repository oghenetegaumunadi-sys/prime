export type PlatformType = 'zoom' | 'teams' | 'meet';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  defaultPlatform: PlatformType;
  autoRecordScreen: boolean;
  createdAt: string;
}

export interface PlatformConnection {
  id: number;
  userId: number;
  platform: PlatformType;
  workspaceEmail: string | null;
  autoJoin: boolean;
  captureScreen: boolean;
  captureSystemAudio: boolean;
  updatedAt: string;
}

export interface TranscriptSegment {
  id: number;
  meetingId: number;
  speaker: string;
  text: string;
  timestampSeconds: number;
  createdAt: string;
}

export interface ActionItem {
  id: number;
  meetingId: number;
  userId: number;
  title: string;
  assignee: string;
  dueDate: string | null;
  priority: 'low' | 'medium' | 'high';
  completed: boolean;
  createdAt: string;
  meetingTitle?: string;
  meetingPlatform?: PlatformType;
}

export interface MeetingSummary {
  id: number;
  userId: number;
  title: string;
  platform: PlatformType;
  meetingUrl: string | null;
  botJoinStatus: string;
  durationSeconds: number;
  participants: string[];
  summary: string | null;
  keyDecisions: string[];
  topics: string[];
  hasScreenRecording: boolean;
  shareToken: string | null;
  isPublic: boolean;
  recordedAt: string;
  createdAt: string;
  actionItemCount: number;
  openActionItemCount: number;
}

export interface MeetingDetail extends Omit<MeetingSummary, 'actionItemCount' | 'openActionItemCount'> {
  firestoreId?: string;
  transcriptSegments: TranscriptSegment[];
  actionItems: ActionItem[];
}
