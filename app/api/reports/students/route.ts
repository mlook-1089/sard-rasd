import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { students, circles, committees, settings } from '@/lib/schema';
import { eq, inArray } from 'drizzle-orm';
import { leftoverIds } from '@/lib/leftover';
import { loadProgress, emptyProgress, completionPct, scorePct } from '@/lib/progress';
import { requireRole } from '@/lib/require';
import { xlsxResponse } from '@/lib/xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DEFAULT_WA_TEMPLATE =
  'السلام عليكم ورحمة الله\nتقرير الطالب {name}\nالمنجز: {memorized} / {hizbs}\nالأخطاء: {errors} | التنبيهات: {alerts}\nنسبة الإنجاز: {completion}%';

export async function GET(req: NextRequest) {
  const g = await requireRole(['admin', 'supervisor']);
  if (!g.ok) return g.res;

  // المدير يقدر يصدّر لجنة وحدة (من زر تقرير اللجنة)
  const onlyCommittee = Number(req.nextUrl.searchParams.get('committeeId')) || 0;
  const lv = (g.session.role === 'supervisor' && g.session.committeeId === -1) || req.nextUrl.searchParams.get('leftover') === '1';
  const lvIds = lv ? await leftoverIds() : [];
  const [rows, progress, setRows] = await Promise.all([
    db.select({
      id: students.id,
      name: students.name,
      nationalId: students.nationalId,
      level: students.level,
      parentPhone: students.parentPhone,
      circleName: circles.name,
      committeeName: committees.name
    })
      .from(students)
      .leftJoin(circles, eq(students.circleId, circles.id))
      .leftJoin(committees, eq(students.committeeId, committees.id))
      // المشرف يشوف طلاب لجنته فقط (فيها أرقام الهوية وجوالات أولياء الأمور)
      .where(lv
        ? inArray(students.id, lvIds.length ? lvIds : [-1])
        : g.session.role === 'supervisor'
        ? eq(students.committeeId, g.session.committeeId ?? -1)
        : onlyCommittee ? eq(students.committeeId, onlyCommittee) : undefined)
      .orderBy(students.name),
    // كل أرقام الإنجاز من lib/progress (نفس تعريف الرئيسية ولوحة الشرف)
    loadProgress(),
    db.select({ whatsappTemplate: settings.whatsappTemplate })
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1)
  ]);

  const out = rows.map((r) => {
    const p = progress.get(r.id) ?? emptyProgress();
    const target = p.target;
    // «أنجز» = الأحزاب المقروءة (مجتاز أو راسب) — الشاشة والإكسل نفس الرقم
    const memorized = p.recited;
    const completionNum = completionPct(p);
    const avgScoreNum = scorePct(p);
    const st = { recordedCount: p.recited, passedCount: p.passed, sumErr: p.errors, sumAlt: p.alerts, scoredCount: p.recited };
    return {
      id: r.id,
      name: r.name,
      nationalId: r.nationalId || '',
      parentPhone: r.parentPhone || '',
      level: r.level || '',
      circleName: r.circleName || '',
      committeeName: r.committeeName || '',
      target,
      memorized,
      recorded: st.recordedCount,
      passed: st.passedCount,
      failed: p.failed,
      errors: st.sumErr,
      alerts: st.sumAlt,
      avgScore: avgScoreNum,
      scoredCount: st.scoredCount,
      // نصيبه من درجة المجموعة (حلقة أو لجنة)
      groupSum: p.groupSum,
      grade: st.scoredCount > 0 ? `${avgScoreNum}%` : '—',
      completionNum,
      completion: `${completionNum}%`
    };
  });

  // قائمة الطلاب عند المدير تُصدَّر بترتيبها: الأكثر أحزابًا فوق
  if (req.nextUrl.searchParams.get('sort') === 'hizbs') {
    out.sort((a, b) => (b.target - a.target) || (b.memorized - a.memorized) || a.name.localeCompare(b.name, 'ar'));
  }

  if (req.nextUrl.searchParams.get('format') === 'json') {
    const whatsappTemplate = setRows[0]?.whatsappTemplate || DEFAULT_WA_TEMPLATE;
    return NextResponse.json({ rows: out, whatsappTemplate });
  }

  return xlsxResponse('تقرير-الطلاب.xlsx', [{
    name: 'الطلاب',
    headers: ['الاسم', 'الهوية', 'ولي الأمر', 'المستوى', 'الحلقة', 'اللجنة', 'الهدف', 'المقروء', 'مجتاز', 'راسب', 'الأخطاء', 'التنبيهات', 'الدرجة'],
    keys: ['name', 'nationalId', 'parentPhone', 'level', 'circleName', 'committeeName', 'target', 'memorized', 'passed', 'failed', 'errors', 'alerts', 'grade'],
    rows: out
  }]);
}
