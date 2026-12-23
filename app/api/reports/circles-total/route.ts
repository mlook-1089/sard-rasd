import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { students } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { xlsxResponse } from '@/lib/xlsx';
import { loadProgress, sumProgress, emptyProgress, scorePct } from '@/lib/progress';
import { loadAttendanceReport } from '@/lib/attendanceReport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// وزن كل جزء في الإجمالي (المجموع 100)
const WEIGHTS = { score: 55, juz: 15, attendance: 30 };
const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * الإجمالي بين الحلقات، والحلقات اللي ما شاركت ما تدخل:
 * - الدرجة: نفس درجة الحلقة في لوحة الشرف (اللي ما قُرئ محسوب داخلها).
 * - الأجزاء: الأجزاء المسمّعة لكل طالب (الحزبان جزء)، نسبةً لأعلى حلقة.
 * - الحضور: نفس نسبة تقرير «الحضور».
 */
export async function GET(req: NextRequest) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;

  const [studs, progress, att] = await Promise.all([
    db.select({ id: students.id, circleId: students.circleId }).from(students),
    loadProgress(),
    loadAttendanceReport()
  ]);
  const of = (list: { id: number }[], count: number) => {
    const p = sumProgress(list.map((s) => progress.get(s.id) ?? emptyProgress()));
    return { score: scorePct(p), juz: count ? p.recited / 2 / count : 0 };
  };

  const base = att.circles.map((c) => ({ id: c.id, name: c.name, teacherName: c.teacherName, attendance: c.pct, ...of(studs.filter((s) => s.circleId === c.id), c.total) }));
  const topJuz = Math.max(0, ...base.map((c) => c.juz));
  const withTotal = <T extends { score: number; juz: number; attendance: number }>(c: T) => ({
    ...c,
    juz: r1(c.juz),
    total: r1((c.score * WEIGHTS.score + (topJuz ? (c.juz / topJuz) * 100 : 0) * WEIGHTS.juz + c.attendance * WEIGHTS.attendance) / 100)
  });
  const rows = base.map(withTotal).sort((a, b) => b.total - a.total || b.score - a.score || a.name.localeCompare(b.name, 'ar'));
  const all = withTotal({ attendance: att.total.pct, ...of(studs, att.total.total) });

  if (req.nextUrl.searchParams.get('format') === 'json') return NextResponse.json({ rows, all, weights: WEIGHTS }, { headers: { 'cache-control': 'no-store' } });
  return xlsxResponse('إجمالي-الحلقات.xlsx', [{
    name: 'الإجمالي',
    headers: ['الترتيب', 'الحلقة', 'المعلم', 'الدرجة %', 'الأجزاء المسمّعة لكل طالب', 'الحضور %', 'الإجمالي %'],
    keys: ['rank', 'name', 'teacherName', 'score', 'juz', 'attendance', 'total'],
    rows: [...rows.map((r) => ({ rank: 1 + rows.filter((o) => o.total > r.total).length, ...r })), { rank: '', name: 'كل الحلقات', teacherName: '', ...all }]
  }]);
}
