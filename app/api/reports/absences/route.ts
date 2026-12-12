import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { students, circles, committees, attendance } from '@/lib/schema';
import { and, eq, inArray } from 'drizzle-orm';
import { requireRole } from '@/lib/require';
import { xlsxResponse } from '@/lib/xlsx';
import { getActiveProgramId } from '@/lib/activeProgram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// تقرير الطلاب غير الحاضرين في البرنامج الفعّال:
// يشمل من سُجِّل غائبًا ومن لم يُسجَّل حضوره بعد (status = unset أو لا سجل).
export async function GET(req: NextRequest) {
  const g = await requireRole(['admin', 'supervisor']);
  if (!g.ok) return g.res;

  const programId = await getActiveProgramId();

  const studRows = await db.select({
    id: students.id,
    name: students.name,
    level: students.level,
    nationalId: students.nationalId,
    parentPhone: students.parentPhone,
    circleName: circles.name,
    committeeName: committees.name
  })
    .from(students)
    .leftJoin(circles, eq(students.circleId, circles.id))
    .leftJoin(committees, eq(students.committeeId, committees.id))
    .where(and(
      eq(students.status, 'active'),
      g.session.role === 'supervisor'
        ? eq(students.committeeId, g.session.committeeId ?? -1)
        : undefined
    ))
    .orderBy(students.name);

  // حضور الطلاب في البرنامج الفعّال — إن لم يكن هناك برنامج، نعتبر الجميع «لم يُسجَّل»
  const attMap = new Map<number, string>();
  if (programId && studRows.length > 0) {
    const studentIds = studRows.map((s) => s.id);
    const attRows = await db.select({
      studentId: attendance.studentId,
      status: attendance.status
    })
      .from(attendance)
      .where(and(
        eq(attendance.programId, programId),
        inArray(attendance.studentId, studentIds)
      ));
    for (const a of attRows) attMap.set(a.studentId, a.status || 'unset');
  }

  const out = studRows
    .map((r) => {
      const st = attMap.get(r.id) || 'unset';
      if (st === 'present') return null;
      return {
        id: r.id,
        name: r.name,
        level: r.level || '',
        nationalId: r.nationalId || '',
        parentPhone: r.parentPhone || '',
        circleName: r.circleName || 'بدون حلقة',
        committeeName: r.committeeName || 'بدون لجنة',
        // absent = سُجِّل غائبًا، unset = لم يُسجَّل حضوره بعد
        status: st === 'absent' ? 'غائب' : 'لم يُسجَّل'
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // الترتيب: اللجنة، ثم الحلقة، ثم الاسم
  out.sort((a, b) =>
    a.committeeName.localeCompare(b.committeeName, 'ar') ||
    a.circleName.localeCompare(b.circleName, 'ar') ||
    a.name.localeCompare(b.name, 'ar')
  );

  if (req.nextUrl.searchParams.get('format') === 'json') {
    return NextResponse.json({ rows: out, hasActiveProgram: Boolean(programId) });
  }

  return xlsxResponse('تقرير-غير-الحاضرين.xlsx', [{
    name: 'غير الحاضرين',
    headers: ['الاسم', 'اللجنة', 'الحلقة', 'المستوى', 'الحالة', 'ولي الأمر', 'الهوية'],
    keys: ['name', 'committeeName', 'circleName', 'level', 'status', 'parentPhone', 'nationalId'],
    rows: out
  }]);
}
