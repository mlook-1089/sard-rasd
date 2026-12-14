import { asc, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { sessionMarks } from '@/lib/schema';
import { resolveMarkContext, type MarkContext } from '@/lib/markWord';

export type ResolvedSessionMark = {
  type: 'error' | 'alert';
  surah: number;
  ayah: number;
  resolved: MarkContext | null;
};

/** مواضع الأخطاء والتنبيهات لعدة جلسات، مع الكلمة نفسها وما حولها (إن رُصدت على كلمة). */
export async function marksForSessions(ids: number[]): Promise<Map<number, ResolvedSessionMark[]>> {
  const out = new Map<number, ResolvedSessionMark[]>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({ sessionId: sessionMarks.sessionId, surah: sessionMarks.surah, ayah: sessionMarks.ayah, type: sessionMarks.type, word: sessionMarks.word })
    .from(sessionMarks)
    .where(inArray(sessionMarks.sessionId, ids))
    .orderBy(asc(sessionMarks.id));
  for (const m of rows) {
    const list = out.get(m.sessionId) || [];
    list.push({ type: m.type === 'alert' ? 'alert' : 'error', surah: m.surah, ayah: m.ayah, resolved: resolveMarkContext(m.word) });
    out.set(m.sessionId, list);
  }
  return out;
}
