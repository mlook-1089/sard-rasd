import { db } from './db';
import { attendance, programs, sessions, studentHizbs } from './schema';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { getActiveProgramId } from './activeProgram';
import { getGrading } from './grading';

/**
 * المصدر الوحيد لأرقام الإنجاز في كل الموقع (الرئيسية، التقارير، لوحة الشرف،
 * بوابات المشرف والطالب والمعلم). أي رقم إنجاز جديد يُحسب من هنا.
 *
 * التعريفات (كلها للبرنامج النشط، وللأحزاب المسندة للطالب فقط):
 * - الهدف   target  : عدد الأحزاب المسندة للطالب.
 * - المقروء recited : الأحزاب اللي انقرت وطلعت لها نتيجة (مجتاز أو راسب)، بدون تكرار.
 *                      هذا هو «الإنجاز» ونسبة الإنجاز = المقروء ÷ الهدف.
 * - المجتاز passed  : الأحزاب اللي نجح فيها الطالب.
 * - الراسب  failed  : المقروء − المجتاز.
 * - المحاولات attempts: كل جلسة تسميع انتهت ولم تُلغَ (تشمل إعادة الراسب).
 * - مجموع أفضل الدرجات bestSum: أفضل درجة لكل حزب مقروء؛ نسبة الدرجات = bestSum ÷ الهدف
 *   (الحزب اللي ما رُصد = «درجة الحزب اللي ما رُصد» من الإعدادات، افتراضيًا صفر،
 *   وللطالب الغائب «درجة الغائب» إذا كانت محددة).
 * - groupSum: مثل bestSum لكن الغائب فيه مثل اللي ما رُصد. منه تنحسب نتيجة الحلقة والمجاميع،
 *   فدرجة الغائب تأثر على نسبته هو فقط وما تظلم حلقته.
 */
export type Progress = {
  target: number;
  recited: number;
  passed: number;
  failed: number;
  attempts: number;
  bestSum: number;
  groupSum: number;
  errors: number;
  alerts: number;
};

export const emptyProgress = (target = 0): Progress => ({
  target, recited: 0, passed: 0, failed: 0, attempts: 0, bestSum: 0, groupSum: 0, errors: 0, alerts: 0
});

export const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
/** نسبة الإنجاز: المقروء ÷ الهدف */
export const completionPct = (p: Progress) => Math.min(100, pct(p.recited, p.target));
/** نسبة الدرجات: مجموع أفضل الدرجات ÷ الهدف، بمنزلة عشرية واحدة */
export const scorePct = (p: Progress) => (p.target > 0 ? Math.round((p.bestSum / p.target) * 10) / 10 : 0);

/** شرط الجلسات المحسوبة: غير ملغاة، وفي البرنامج النشط (أو جلسات قديمة بلا برنامج). */
export async function sessionScopeSql() {
  const pid = await getActiveProgramId();
  return pid
    ? sql`${sessions.cancelled} = FALSE AND (${sessions.programId} = ${pid} OR ${sessions.programId} IS NULL)`
    : sql`${sessions.cancelled} = FALSE`;
}

/**
 * أرقام الإنجاز لكل طالب. يرجع خريطة studentId → Progress
 * (الطالب اللي ما له أحزاب ولا جلسات ما يكون فيها؛ استخدم emptyProgress).
 */
export async function loadProgress(): Promise<Map<number, Progress>> {
  const scope = await sessionScopeSql();
  const [targets, perHizb, grd, absentRows] = await Promise.all([
    db.select({ sid: studentHizbs.studentId, c: sql<number>`count(*)` })
      .from(studentHizbs)
      .groupBy(studentHizbs.studentId),
    // صف لكل (طالب، حزب مسند) فيه جلسات ضمن النطاق
    db.select({
      sid: sessions.studentId,
      hasResult: sql<boolean>`bool_or(${sessions.passed} IS NOT NULL)`,
      passed: sql<boolean>`bool_or(${sessions.passed} = TRUE)`,
      best: sql<number | null>`MAX(${sessions.score}) FILTER (WHERE ${sessions.passed} IS NOT NULL)`,
      attempts: sql<number>`count(*) FILTER (WHERE ${sessions.endedAt} IS NOT NULL)`,
      errors: sql<number>`COALESCE(SUM(${sessions.errors}) FILTER (WHERE ${sessions.endedAt} IS NOT NULL), 0)`,
      alerts: sql<number>`COALESCE(SUM(${sessions.alerts}) FILTER (WHERE ${sessions.endedAt} IS NOT NULL), 0)`
    })
      .from(sessions)
      .innerJoin(studentHizbs, sql`${studentHizbs.studentId} = ${sessions.studentId} AND ${studentHizbs.hizbNumber} = ${sessions.hizbNumber}`)
      .where(scope)
      .groupBy(sessions.studentId, sessions.hizbNumber),
    getGrading(),
    db.select({ sid: attendance.studentId }).from(attendance)
      .innerJoin(programs, eq(programs.id, attendance.programId))
      .where(and(eq(attendance.status, 'absent'), eq(programs.isActive, true), isNull(programs.archivedAt)))
  ]);
  const absent = new Set(absentRows.map((a) => a.sid));

  const out = new Map<number, Progress>();
  for (const t of targets) out.set(t.sid, emptyProgress(Number(t.c)));
  for (const r of perHizb) {
    const p = out.get(r.sid) ?? emptyProgress();
    if (r.hasResult) p.recited++;
    if (r.passed) p.passed++;
    if (r.best != null) p.bestSum += Number(r.best);
    p.attempts += Number(r.attempts);
    p.errors += Number(r.errors);
    p.alerts += Number(r.alerts);
    out.set(r.sid, p);
  }
  for (const [sid, p] of out) {
    p.failed = p.recited - p.passed;
    const missing = absent.has(sid) ? grd.absentScore ?? grd.unreadScore : grd.unreadScore;
    const left = Math.max(0, p.target - p.recited);
    p.groupSum = p.bestSum + left * grd.unreadScore;
    p.bestSum += left * missing;
  }
  return out;
}

/** جمع أرقام مجموعة طلاب (لجنة، حلقة، الكل). الغائب ينحسب فيها مثل اللي ما رُصد (groupSum). */
export function sumProgress(list: Iterable<Progress>): Progress {
  const t = emptyProgress();
  for (const p of list) {
    t.target += p.target; t.recited += p.recited; t.passed += p.passed; t.failed += p.failed;
    t.attempts += p.attempts; t.bestSum += p.groupSum; t.groupSum += p.groupSum; t.errors += p.errors; t.alerts += p.alerts;
  }
  return t;
}
