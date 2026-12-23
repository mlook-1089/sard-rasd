import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { students } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { xlsxResponse } from '@/lib/xlsx';
import { loadProgress, sumProgress, emptyProgress, completionPct } from '@/lib/progress';
import { loadAttendanceReport } from '@/lib/attendanceReport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const mean = (a: number, b: number) => Math.round(((a + b) / 2) * 10) / 10;

/**
 * الإجمالي بين الحلقات = متوسط نسبة الإنجاز ونسبة الحضور (النصف بالنصف)،
 * وهما نفس الرقمين في «الإنجاز» و«الحضور». الحلقات اللي ما شاركت ما تدخل.
 */
export async function GET(req: NextRequest) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;

  const [studs, progress, att] = await Promise.all([
    db.select({ id: students.id, circleId: students.circleId }).from(students),
    loadProgress(),
    loadAttendanceReport()
  ]);
  const of = (list: { id: number }[]) => completionPct(sumProgress(list.map((s) => progress.get(s.id) ?? emptyProgress())));

  const rows = att.circles.map((c) => {
    const completion = of(studs.filter((s) => s.circleId === c.id));
    return { id: c.id, name: c.name, teacherName: c.teacherName, completion, attendance: c.pct, total: mean(completion, c.pct) };
  }).sort((a, b) => b.total - a.total || b.completion - a.completion || a.name.localeCompare(b.name, 'ar'));
  const completion = of(studs);
  const all = { completion, attendance: att.total.pct, total: mean(completion, att.total.pct) };

  if (req.nextUrl.searchParams.get('format') === 'json') return NextResponse.json({ rows, all }, { headers: { 'cache-control': 'no-store' } });
  return xlsxResponse('إجمالي-الحلقات.xlsx', [{
    name: 'الإجمالي',
    headers: ['الترتيب', 'الحلقة', 'المعلم', 'الإنجاز %', 'الحضور %', 'الإجمالي %'],
    keys: ['rank', 'name', 'teacherName', 'completion', 'attendance', 'total'],
    rows: [...rows.map((r) => ({ rank: 1 + rows.filter((o) => o.total > r.total).length, ...r })), { rank: '', name: 'كل الحلقات', teacherName: '', ...all }]
  }]);
}
