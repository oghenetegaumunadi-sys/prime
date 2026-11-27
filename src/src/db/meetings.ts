import crypto from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { actionItems, meetings, transcriptSegments } from './schema.ts';

export async function listMeetingsForUser(userId: number) {
  try {
    const rows = await db
      .select()
      .from(meetings)
      .where(eq(meetings.userId, userId))
      .orderBy(desc(meetings.recordedAt));

    const allActions = await db
      .select()
      .from(actionItems)
      .where(eq(actionItems.userId, userId));

    return rows.map((meeting) => {
      const meetingActions = allActions.filter(
        (item) => item.meetingId === meeting.id
      );
      return {
        ...meeting,
        actionItemCount: meetingActions.length,
        openActionItemCount: meetingActions.filter((item) => !item.completed)
          .length,
      };
    });
  } catch (error) {
    console.error('Database query failed in listMeetingsForUser:', error);
    throw new Error('Failed to load meetings.', { cause: error });
  }
}

export async function getMeetingDetail(meetingId: number, userId: number) {
  try {
    const [meeting] = await db
      .select()
      .from(meetings)
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)));

    if (!meeting) {
      return null;
    }

    const segments = await db
      .select()
      .from(transcriptSegments)
      .where(eq(transcriptSegments.meetingId, meeting.id))
      .orderBy(asc(transcriptSegments.timestampSeconds), asc(transcriptSegments.id));

    const actions = await db
      .select()
      .from(actionItems)
      .where(eq(actionItems.meetingId, meeting.id))
      .orderBy(asc(actionItems.id));

    return {
      ...meeting,
      transcriptSegments: segments,
      actionItems: actions,
    };
  } catch (error) {
    console.error('Database query failed in getMeetingDetail:', error);
    throw new Error('Failed to load meeting details.', { cause: error });
  }
}

export async function getPublicMeetingByToken(shareToken: string) {
  try {
    const [meeting] = await db
      .select()
      .from(meetings)
      .where(
        and(eq(meetings.shareToken, shareToken), eq(meetings.isPublic, true))
      );

    if (!meeting) {
      return null;
    }

    const segments = await db
      .select()
      .from(transcriptSegments)
      .where(eq(transcriptSegments.meetingId, meeting.id))
      .orderBy(asc(transcriptSegments.timestampSeconds), asc(transcriptSegments.id));

    const actions = await db
      .select()
      .from(actionItems)
      .where(eq(actionItems.meetingId, meeting.id))
      .orderBy(asc(actionItems.id));

    return {
      ...meeting,
      transcriptSegments: segments,
      actionItems: actions,
    };
  } catch (error) {
    console.error('Database query failed in getPublicMeetingByToken:', error);
    throw new Error('Failed to load shared meeting.', { cause: error });
  }
}

export async function createMeetingRecord(
  userId: number,
  input: {
    title: string;
    platform: 'zoom' | 'teams' | 'meet';
    meetingUrl?: string | null;
    botJoinStatus?: string;
    durationSeconds?: number;
    participants?: string[];
    summary?: string | null;
    keyDecisions?: string[];
    topics?: string[];
    hasScreenRecording?: boolean;
    segments?: Array<{
      speaker: string;
      text: string;
      timestampSeconds: number;
    }>;
    actions?: Array<{
      title: string;
      assignee?: string;
      dueDate?: string | null;
      priority?: string;
    }>;
  }
) {
  try {
    const shareToken = crypto.randomBytes(12).toString('hex');
    const [created] = await db
      .insert(meetings)
      .values({
        userId,
        title: input.title,
        platform: input.platform,
        meetingUrl: input.meetingUrl ?? null,
        botJoinStatus: input.botJoinStatus ?? 'completed',
        durationSeconds: input.durationSeconds ?? 0,
        participants: input.participants ?? [],
        summary: input.summary ?? null,
        keyDecisions: input.keyDecisions ?? [],
        topics: input.topics ?? [],
        hasScreenRecording: input.hasScreenRecording ?? false,
        shareToken,
        isPublic: false,
      })
      .returning();

    if (input.segments && input.segments.length > 0) {
      await db.insert(transcriptSegments).values(
        input.segments.map((seg) => ({
          meetingId: created.id,
          speaker: seg.speaker || 'Speaker',
          text: seg.text,
          timestampSeconds: Math.max(0, Math.round(seg.timestampSeconds || 0)),
        }))
      );
    }

    if (input.actions && input.actions.length > 0) {
      await db.insert(actionItems).values(
        input.actions.map((action) => ({
          meetingId: created.id,
          userId,
          title: action.title,
          assignee: action.assignee || 'Unassigned',
          dueDate: action.dueDate ?? null,
          priority: action.priority || 'medium',
          completed: false,
        }))
      );
    }

    return await getMeetingDetail(created.id, userId);
  } catch (error) {
    console.error('Database query failed in createMeetingRecord:', error);
    throw new Error('Failed to create meeting record.', { cause: error });
  }
}

export async function updateMeetingNotes(
  meetingId: number,
  userId: number,
  updates: {
    title?: string;
    durationSeconds?: number;
    botJoinStatus?: string;
    participants?: string[];
    summary?: string;
    keyDecisions?: string[];
    topics?: string[];
    hasScreenRecording?: boolean;
    isPublic?: boolean;
    segments?: Array<{
      speaker: string;
      text: string;
      timestampSeconds: number;
    }>;
    actions?: Array<{
      title: string;
      assignee?: string;
      dueDate?: string | null;
      priority?: string;
    }>;
  }
) {
  try {
    const [existing] = await db
      .select()
      .from(meetings)
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)));

    if (!existing) {
      return null;
    }

    const patch: Partial<typeof meetings.$inferInsert> = {};
    if (updates.title !== undefined) patch.title = updates.title;
    if (updates.durationSeconds !== undefined)
      patch.durationSeconds = updates.durationSeconds;
    if (updates.botJoinStatus !== undefined)
      patch.botJoinStatus = updates.botJoinStatus;
    if (updates.participants !== undefined)
      patch.participants = updates.participants;
    if (updates.summary !== undefined) patch.summary = updates.summary;
    if (updates.keyDecisions !== undefined)
      patch.keyDecisions = updates.keyDecisions;
    if (updates.topics !== undefined) patch.topics = updates.topics;
    if (updates.hasScreenRecording !== undefined)
      patch.hasScreenRecording = updates.hasScreenRecording;
    if (updates.isPublic !== undefined) patch.isPublic = updates.isPublic;

    if (Object.keys(patch).length > 0) {
      await db
        .update(meetings)
        .set(patch)
        .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)));
    }

    if (updates.segments !== undefined) {
      await db
        .delete(transcriptSegments)
        .where(eq(transcriptSegments.meetingId, meetingId));
      if (updates.segments.length > 0) {
        await db.insert(transcriptSegments).values(
          updates.segments.map((seg) => ({
            meetingId,
            speaker: seg.speaker || 'Speaker',
            text: seg.text,
            timestampSeconds: Math.max(0, Math.round(seg.timestampSeconds || 0)),
          }))
        );
      }
    }

    if (updates.actions !== undefined) {
      await db.delete(actionItems).where(eq(actionItems.meetingId, meetingId));
      if (updates.actions.length > 0) {
        await db.insert(actionItems).values(
          updates.actions.map((action) => ({
            meetingId,
            userId,
            title: action.title,
            assignee: action.assignee || 'Unassigned',
            dueDate: action.dueDate ?? null,
            priority: action.priority || 'medium',
            completed: false,
          }))
        );
      }
    }

    return await getMeetingDetail(meetingId, userId);
  } catch (error) {
    console.error('Database query failed in updateMeetingNotes:', error);
    throw new Error('Failed to update meeting notes.', { cause: error });
  }
}

export async function deleteMeetingRecord(meetingId: number, userId: number) {
  try {
    const deleted = await db
      .delete(meetings)
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)))
      .returning();
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteMeetingRecord:', error);
    throw new Error('Failed to delete meeting.', { cause: error });
  }
}

export async function listActionItemsForUser(userId: number) {
  try {
    const items = await db
      .select()
      .from(actionItems)
      .where(eq(actionItems.userId, userId))
      .orderBy(asc(actionItems.completed), desc(actionItems.createdAt));

    const userMeetings = await db
      .select({
        id: meetings.id,
        title: meetings.title,
        platform: meetings.platform,
      })
      .from(meetings)
      .where(eq(meetings.userId, userId));

    const meetingMap = new Map(userMeetings.map((m) => [m.id, m]));

    return items.map((item) => ({
      ...item,
      meetingTitle: meetingMap.get(item.meetingId)?.title ?? 'Meeting',
      meetingPlatform: meetingMap.get(item.meetingId)?.platform ?? 'meet',
    }));
  } catch (error) {
    console.error('Database query failed in listActionItemsForUser:', error);
    throw new Error('Failed to load action items.', { cause: error });
  }
}

export async function createActionItemForMeeting(
  meetingId: number,
  userId: number,
  input: {
    title: string;
    assignee?: string;
    dueDate?: string | null;
    priority?: 'low' | 'medium' | 'high';
  }
) {
  try {
    const [meeting] = await db
      .select()
      .from(meetings)
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)));

    if (!meeting) {
      return null;
    }

    const [created] = await db
      .insert(actionItems)
      .values({
        meetingId,
        userId,
        title: input.title,
        assignee: input.assignee || 'Unassigned',
        dueDate: input.dueDate ?? null,
        priority: input.priority || 'medium',
        completed: false,
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Database query failed in createActionItemForMeeting:', error);
    throw new Error('Failed to create action item.', { cause: error });
  }
}

export async function toggleActionItem(
  actionId: number,
  userId: number,
  completed: boolean
) {
  try {
    const [updated] = await db
      .update(actionItems)
      .set({ completed })
      .where(and(eq(actionItems.id, actionId), eq(actionItems.userId, userId)))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database query failed in toggleActionItem:', error);
    throw new Error('Failed to update action item.', { cause: error });
  }
}

export async function deleteActionItem(actionId: number, userId: number) {
  try {
    const deleted = await db
      .delete(actionItems)
      .where(and(eq(actionItems.id, actionId), eq(actionItems.userId, userId)))
      .returning();
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteActionItem:', error);
    throw new Error('Failed to delete action item.', { cause: error });
  }
}
