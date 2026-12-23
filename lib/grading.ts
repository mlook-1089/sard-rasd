import { db } from './db';
import { settings, sessions } from './schema';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { getActiveProgramId } from './activeProgram';

export async function getGrading() {
  const [s] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  return {
    total: s?.totalScore ?? 100,
    pass: s?.passThreshold ?? 60,
    failScore: s?.failScore ?? 50,
    unreadScore: s?.unreadScore ?? 0,
    absentScore: s?.absentScore ?? null,
    errDeduct: s?.errorDeduction ?? 2,
    alertDeduct: s?.alertDeduction ?? 1,
    slow: s?.slowSessionMinutes ?? 5,
    stuck: s?.stuckSessionMinutes ?? 10
  };
}

/**
 * يعيد حساب درجة ونجاح كل جلسات البرنامج النشط المرصودة بالإعدادات الحالية،
 * عشان أي تعديل في إعداد الدرجات يتطبق على كل النتائج (الراسب = درجة الراسب).
 */
export async function recalcActiveProgramScores(): Promise<number> {
  const pid = await getActiveProgramId();
  if (!pid) return 0;
  const g = await getGrading();
  const raw = sql`GREATEST(0, ${g.total} - ${sessions.errors} * ${g.errDeduct} - ${sessions.alerts} * ${g.alertDeduct})`;
  const res = await db.update(sessions)
    .set({
      passed: sql`(${raw} >= ${g.pass})`,
      score: sql`CASE WHEN ${raw} >= ${g.pass} THEN ${raw} ELSE ${g.failScore} END`
    })
    .where(and(eq(sessions.programId, pid), eq(sessions.cancelled, false), isNotNull(sessions.endedAt), isNotNull(sessions.score)))
    .returning({ id: sessions.id });
  return res.length;
}

export function computeScore(
  total: number,
  errDeduct: number,
  alertDeduct: number,
  errors: number,
  alerts: number
): number {
  return Math.max(0, total - errors * errDeduct - alerts * alertDeduct);
}

/**
 * الدرجة النهائية المحفوظة:
 * - الناجح (rawScore >= pass): درجته الحقيقية.
 * - الراسب (rawScore < pass): درجة ثابتة (failScore، افتراضياً 50).
 */
export function finalizeScore(
  rawScore: number,
  pass: number,
  failScore: number
): { score: number; passed: boolean } {
  const passed = rawScore >= pass;
  return { score: passed ? rawScore : failScore, passed };
}
