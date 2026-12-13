import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { appSecrets } from '@/lib/schema';

const KEY_USER = 'nazem_username';
const KEY_PASS = 'nazem_password';

export async function getNazemCreds(): Promise<{ username: string; password: string } | null> {
  const rows = await db.select().from(appSecrets);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const username = map.get(KEY_USER);
  const password = map.get(KEY_PASS);
  if (!username || !password) return null;
  return { username, password };
}

export async function saveNazemCreds(username: string, password: string): Promise<void> {
  await db.insert(appSecrets).values({ key: KEY_USER, value: username }).onConflictDoUpdate({
    target: appSecrets.key,
    set: { value: username }
  });
  await db.insert(appSecrets).values({ key: KEY_PASS, value: password }).onConflictDoUpdate({
    target: appSecrets.key,
    set: { value: password }
  });
}

export async function clearNazemCreds(): Promise<void> {
  await db.delete(appSecrets).where(eq(appSecrets.key, KEY_USER));
  await db.delete(appSecrets).where(eq(appSecrets.key, KEY_PASS));
}

export async function hasNazemCreds(): Promise<boolean> {
  return !!(await getNazemCreds());
}
