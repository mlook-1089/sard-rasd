import { NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import { and, eq, isNotNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { attendance, circles, students, studentHizbs } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getActiveProgram } from '@/lib/activeProgram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Ajzaa registration overview for the admin «تسجيل الأجزاء» page.
// Each student is in one of three states for the active program:
//   reg    — the teacher assigned ajzaa
//   absent — marked «لن يحضر»
//   none   — nothing entered yet
export async function GET() {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;

  const program = await getActiveProgram();
  const [circleRows, studRows, hizbRows, absentRows] = await Promise.all([
    db.select({
      id: circles.id,
      name: circles.name,
      teacherName: circles.teacherName,
      teacherPhone: circles.teacherPhone,
      linkToken: circles.linkToken,
      targeted: circles.registrationTargeted
    }).from(circles),
    db.select({ id: students.id, name: students.name, circleId: students.circleId, examHizbs: students.examHizbs })
      .from(students)
      .where(isNotNull(students.circleId)),
    db.select({ studentId: studentHizbs.studentId, hizb: studentHizbs.hizbNumber, mandatory: studentHizbs.isMandatory }).from(studentHizbs),
    program
      ? db.select({ studentId: attendance.studentId })
          .from(attendance)
          .where(and(eq(attendance.programId, program.id), eq(attendance.status, 'absent')))
      : Promise.resolve([] as { studentId: number }[])
  ]);

  const juzsBy = new Map<number, Set<number>>();
  const examBy = new Map<number, Set<number>>();
  for (const h of hizbRows) {
    if (h.mandatory) {
      const ex = examBy.get(h.studentId) || new Set<number>();
      ex.add(Math.ceil(h.hizb / 2));
      examBy.set(h.studentId, ex);
    }
    const set = juzsBy.get(h.studentId) || new Set<number>();
    set.add(Math.ceil(h.hizb / 2));
    juzsBy.set(h.studentId, set);
  }
  const absent = new Set(absentRows.map((a) => a.studentId));

  const out = studRows.map((s) => {
    const juzs = Array.from(juzsBy.get(s.id) || []).sort((a, b) => a - b);
    const state = absent.has(s.id) ? 'absent' : juzs.length > 0 ? 'reg' : 'none';
    // Ajzaa of the central exam the teacher did not register.
    const exam = new Set([...(s.examHizbs || []).map((h) => Math.ceil(h / 2)), ...(examBy.get(s.id) || [])]);
    const missing = state === 'reg' ? Array.from(exam).filter((j) => !juzs.includes(j)).sort((a, b) => a - b) : [];
    return { id: s.id, name: s.name, circleId: s.circleId as number, state, juzs, missing, exam: Array.from(exam).sort((a, b) => a - b) };
  });

  return NextResponse.json(
    {
      program: program
        ? { id: program.id, name: program.name, deadline: program.registrationDeadline ?? null, examDate: program.examDate ?? null }
        : null,
      circles: circleRows,
      students: out
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
  );
}
