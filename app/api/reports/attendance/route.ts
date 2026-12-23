import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/require';
import { xlsxResponse } from '@/lib/xlsx';
import { loadAttendanceReport } from '@/lib/attendanceReport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const STATE = { present: 'حاضر', late: 'متأخر', absent: 'غائب', unset: 'لم يُسجَّل' } as const;

// تقرير الحضور بين الحلقات (للمدير): الحاضرون والمتأخرون والغائبون والنسبة
export async function GET(req: NextRequest) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const d = await loadAttendanceReport();
  if (req.nextUrl.searchParams.get('format') === 'json') return NextResponse.json(d, { headers: { 'cache-control': 'no-store' } });

  const keys = ['rank', 'name', 'teacherName', 'total', 'onTime', 'late', 'absent', 'unset', 'pct'];
  return xlsxResponse('تقرير-الحضور.xlsx', [{
    name: 'الحلقات',
    headers: ['الترتيب', 'الحلقة', 'المعلم', 'الطلاب', 'حاضر', 'متأخر', 'غائب', 'لم يُسجَّل', 'نسبة الحضور %'],
    keys,
    rows: [...d.circles.map((c, i) => ({ rank: i + 1, ...c })), { rank: '', name: 'المجموع', teacherName: '', ...d.total }]
  }, {
    name: 'الطلاب',
    headers: ['الاسم', 'الحلقة', 'اللجنة', 'الحالة', 'وقت الحضور'],
    keys: ['name', 'circleName', 'committeeName', 'stateLabel', 'time'],
    rows: d.students.map((s) => ({ ...s, stateLabel: STATE[s.state] })).sort((a, b) => a.circleName.localeCompare(b.circleName, 'ar') || a.name.localeCompare(b.name, 'ar'))
  }]);
}
