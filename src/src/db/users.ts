import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { platformConnections, users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  avatarUrl?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        avatarUrl: avatarUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName ? { displayName } : {}),
          ...(avatarUrl ? { avatarUrl } : {}),
        },
      })
      .returning();

    const user = result[0];

    // Ensure default platform connections exist for Zoom, Teams, Meet
    const existingConnections = await db
      .select()
      .from(platformConnections)
      .where(eq(platformConnections.userId, user.id));

    if (existingConnections.length === 0) {
      await db.insert(platformConnections).values([
        {
          userId: user.id,
          platform: 'zoom',
          workspaceEmail: email,
          autoJoin: true,
          captureScreen: true,
          captureSystemAudio: true,
        },
        {
          userId: user.id,
          platform: 'teams',
          workspaceEmail: email,
          autoJoin: true,
          captureScreen: true,
          captureSystemAudio: true,
        },
        {
          userId: user.id,
          platform: 'meet',
          workspaceEmail: email,
          autoJoin: true,
          captureScreen: true,
          captureSystemAudio: true,
        },
      ]);
    }

    return user;
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function updateUserSettings(
  userId: number,
  updates: {
    defaultPlatform?: string;
    autoRecordScreen?: boolean;
  }
) {
  try {
    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();
    return updated;
  } catch (error) {
    console.error('Database query failed in updateUserSettings:', error);
    throw new Error('Failed to update user preferences.', { cause: error });
  }
}

export async function getUserPlatformConnections(userId: number) {
  try {
    return await db
      .select()
      .from(platformConnections)
      .where(eq(platformConnections.userId, userId));
  } catch (error) {
    console.error('Database query failed in getUserPlatformConnections:', error);
    throw new Error('Failed to load platform connections.', { cause: error });
  }
}

export async function upsertPlatformConnection(
  userId: number,
  platform: 'zoom' | 'teams' | 'meet',
  data: {
    workspaceEmail?: string | null;
    autoJoin: boolean;
    captureScreen: boolean;
    captureSystemAudio: boolean;
  }
) {
  try {
    const existing = await db
      .select()
      .from(platformConnections)
      .where(eq(platformConnections.userId, userId));

    const match = existing.find((item) => item.platform === platform);
    if (match) {
      const [updated] = await db
        .update(platformConnections)
        .set({
          workspaceEmail: data.workspaceEmail ?? match.workspaceEmail,
          autoJoin: data.autoJoin,
          captureScreen: data.captureScreen,
          captureSystemAudio: data.captureSystemAudio,
          updatedAt: new Date(),
        })
        .where(eq(platformConnections.id, match.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(platformConnections)
      .values({
        userId,
        platform,
        workspaceEmail: data.workspaceEmail ?? null,
        autoJoin: data.autoJoin,
        captureScreen: data.captureScreen,
        captureSystemAudio: data.captureSystemAudio,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database query failed in upsertPlatformConnection:', error);
    throw new Error('Failed to save platform settings.', { cause: error });
  }
}
