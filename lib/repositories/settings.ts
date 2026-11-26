import { getDatabase } from '@/lib/db';

export type UserSettings = { senderName: string; company: string };

export async function getUserSettings(userId: string): Promise<UserSettings> {
  const db = await getDatabase();
  const row = await db.one<{ sender_name: string | null; company: string | null }>(
    'SELECT sender_name, company FROM user_settings WHERE user_id = ?',
    [userId],
  );
  return { senderName: row?.sender_name ?? '', company: row?.company ?? '' };
}

export async function saveUserSettings(userId: string, input: UserSettings): Promise<UserSettings> {
  const db = await getDatabase();
  await db.run(
    `INSERT INTO user_settings (user_id, sender_name, company, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE
       SET sender_name = excluded.sender_name, company = excluded.company, updated_at = excluded.updated_at`,
    [userId, input.senderName, input.company, Date.now()],
  );
  return getUserSettings(userId);
}
