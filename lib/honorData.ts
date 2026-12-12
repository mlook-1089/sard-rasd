import { db } from './db';
import { students, circles, settings } from './schema';
import { eq } from 'drizzle-orm';
import { groupedLevelName } from './levelGroups';
import { loadProgress, sumProgress, emptyProgress, scorePct, type Progress } from './progress';

/** بيانات لوحة الشرف — تستخدمها الصفحة (أول تحميل) والـ API (التحديث) فتطلع نفس الأرقام. */
export async function getHonorData() {
  const [set] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  const defaultLabels: Record<string, string> = {
    hizbs: 'الأحزاب المنجزة',
    pages: 'الأوجه المقروءة',
    circles: 'عدد الحلقات',
    students: 'عدد الطلاب',
    completion: 'متوسط النسبة',
    sessions: 'محاولات التسميع'
  };
  const customLabels = (set?.honorLabels as Record<string, string> | null) ?? {};
  const labels = {
    hizbs: customLabels.hizbs || defaultLabels.hizbs,
    pages: customLabels.pages || defaultLabels.pages,
    circles: customLabels.circles || defaultLabels.circles,
    students: customLabels.students || defaultLabels.students,
    completion: customLabels.completion || defaultLabels.completion,
    sessions: customLabels.sessions || defaultLabels.sessions
  };

  // كل الأرقام من lib/progress (نفس الرئيسية والتقارير): للبرنامج النشط،
  // والمنجز = الأحزاب المقروءة (مجتاز أو راسب)، والأوجه = المنجز × 20.
  const [studs, allCircles, progress] = await Promise.all([
    db.select().from(students),
    db.select().from(circles),
    loadProgress()
  ]);
  const progOf = (id: number): Progress => progress.get(id) ?? emptyProgress();
  const total = sumProgress(studs.map((s) => progOf(s.id)));

  const stats = {
    hizbs: { label: labels.hizbs, value: total.recited },
    pages: { label: labels.pages, value: total.recited * 20 },
    sessions: { label: labels.sessions, value: total.attempts },
    students: { label: labels.students, value: studs.length },
    circles: { label: labels.circles, value: allCircles.length },
    // متوسط النسبة = مجموع أفضل درجات الأحزاب ÷ مجموع الأهداف (نفس نسبة الطالب في التقارير)
    completion: { label: labels.completion, value: Math.round(scorePct(total)) }
  };

  type HonorRow = { id: number; name: string; memorized: number; recorded: number; remaining: number; target: number; scorePct: number };
  const rowOf = (id: number, name: string, p: Progress): HonorRow => ({
    id,
    name,
    memorized: p.recited,
    recorded: p.recited,
    remaining: Math.max(0, p.target - p.recited),
    target: p.target,
    scorePct: scorePct(p)
  });

  const hasDistinctLevels = studs.some((s) => Boolean(s.level && s.level.trim()));
  const byLevel = new Map<string, HonorRow[]>();
  for (const s of studs) {
    // الطلاب بلا مستوى صحيح لا يظهرون في اللوحة — ما نضيف لهم عمودًا عامًّا
    const key = hasDistinctLevels
      ? groupedLevelName(s.level, set?.levelGroups)
      : 'أوائل الطلاب';
    if (!key) continue;
    const bucket = byLevel.get(key) ?? [];
    bucket.push(rowOf(s.id, s.name, progOf(s.id)));
    byLevel.set(key, bucket);
  }

  const columns = Array.from(byLevel.entries())
    .map(([level, rows]) => ({
      level,
      rows: rows.sort((a, b) => (b.scorePct - a.scorePct) || (b.memorized - a.memorized) || a.name.localeCompare(b.name, 'ar'))
    }))
    .sort((a, b) => a.level.localeCompare(b.level, 'ar'));

  if (allCircles.length > 0) {
    const circleRows: HonorRow[] = allCircles
      .map((c) => rowOf(c.id, c.name, sumProgress(studs.filter((s) => s.circleId === c.id).map((s) => progOf(s.id)))))
      .sort((a, b) => (b.scorePct - a.scorePct) || (b.memorized - a.memorized) || a.name.localeCompare(b.name, 'ar'));

    columns.push({
      level: 'ترتيب الحلقات',
      rows: circleRows
    });
  }

  return {
    stats,
    columns,
    settings: {
      logoUrl: set?.logoUrl ?? null,
      title: null as string | null
    }
  };
}
