import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { circles, students } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { xlsxResponse } from '@/lib/xlsx';
import { loadProgress, sumProgress, emptyProgress, completionPct, scorePct } from '@/lib/progress';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const g = await requireRole(['admin', 'supervisor']);
  if (!g.ok) return g.res;

  // كل أرقام الإنجاز من lib/progress (نفس تعريف الرئيسية وتقرير الطلاب):
  // بالأحزاب لا بالجلسات، والدرجة = متوسط درجات الأحزاب (نفس لوحة الشرف)
  const [circleRows, studRows, progress] = await Promise.all([
    db.select().from(circles).orderBy(circles.name),
    db.select({ id: students.id, circleId: students.circleId }).from(students),
    loadProgress()
  ]);

  const out = circleRows.map((c) => {
    const cStuds = studRows.filter((s) => s.circleId === c.id);
    const t = sumProgress(cStuds.map((s) => progress.get(s.id) ?? emptyProgress()));
    // غير مقروءة = ما انقرأت أصلًا (الراسبة انقرأت فلا تدخل هنا)
    const pending = Math.max(0, t.target - t.recited);
    const completionNum = completionPct(t);
    const scoreNum = scorePct(t);
    return {
      id: c.id,
      name: c.name,
      teacherName: c.teacherName || '',
      teacherPhone: c.teacherPhone || '',
      studentsCount: cStuds.length,
      target: t.target,
      recited: t.recited,
      passed: t.passed,
      failed: t.failed,
      pending,
      // مجموع أفضل درجة لكل حزب (الإعادات ما تتكرر)
      totalScore: t.bestSum,
      completionNum,
      completion: `${completionNum}%`,
      scoreNum,
      grade: t.recited > 0 ? `${scoreNum}%` : '—'
    };
  });

  if (req.nextUrl.searchParams.get('format') === 'json') {
    return NextResponse.json({ rows: out });
  }

  return xlsxResponse('تقرير-الحلقات.xlsx', [{
    name: 'الحلقات',
    headers: ['الحلقة', 'المعلم', 'جوال المعلم', 'الطلاب', 'إجمالي الهدف', 'المقروءة', 'مجتازة', 'راسبة', 'غير مقروءة', 'مجموع الدرجات', 'الدرجة'],
    keys: ['name', 'teacherName', 'teacherPhone', 'studentsCount', 'target', 'recited', 'passed', 'failed', 'pending', 'totalScore', 'grade'],
    rows: out
  }]);
}
