import { NextResponse } from 'next/server';
import { unstable_noStore as noStore, revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { circles, students, studentHizbs, sessions, attendance } from '@/lib/schema';
import { and, eq, count, sql } from 'drizzle-orm';
import { requireRole } from '@/lib/require';
import { randomToken } from '@/lib/auth';
import { getActiveProgram } from '@/lib/activeProgram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET() {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const rows = await db.select().from(circles).orderBy(circles.id);
  const program = await getActiveProgram();
  const withCounts = await Promise.all(rows.map(async (c) => {
    const [k] = await db.select({ c: count() }).from(students).where(eq(students.circleId, c.id));
    const [t] = await db
      .select({ c: count() })
      .from(studentHizbs)
      .innerJoin(students, eq(students.id, studentHizbs.studentId))
      .where(eq(students.circleId, c.id));
    const regRows = await db
      .selectDistinct({ id: studentHizbs.studentId })
      .from(studentHizbs)
      .innerJoin(students, eq(students.id, studentHizbs.studentId))
      .where(eq(students.circleId, c.id));
    const [m] = await db
      .select({
        c: sql<number>`COUNT(DISTINCT CONCAT(${sessions.studentId}, '-', ${sessions.hizbNumber}))`
      })
      .from(sessions)
      .innerJoin(students, eq(students.id, sessions.studentId))
      .where(and(
        eq(students.circleId, c.id),
        eq(sessions.passed, true),
        eq(sessions.cancelled, false)
      ));
    const studentsCount = Number(k?.c ?? 0);
    const registeredStudents = regRows.length;
    const totalTarget = Number(t?.c ?? 0);
    const totalMemorized = Number(m?.c ?? 0);
    // Teachers assign whole juz (= 2 hizbs each) through the portal, so juz
    // count = floor(hizbs / 2). ceil keeps a stray odd hizb visible.
    const registeredJuzs = Math.ceil(totalTarget / 2);

    let absentStudents: { id: number; name: string }[] = [];
    if (program) {
      absentStudents = await db
        .select({ id: students.id, name: students.name })
        .from(attendance)
        .innerJoin(students, eq(students.id, attendance.studentId))
        .where(and(
          eq(attendance.programId, program.id),
          eq(attendance.status, 'absent'),
          eq(students.circleId, c.id)
        ))
        .orderBy(students.name);
    }

    // Registration is complete for a student once the teacher has either
    // assigned ajzaa or marked him «لن يحضر».
    const doneIds = new Set<number>(regRows.map((x) => x.id));
    for (const a of absentStudents) doneIds.add(a.id);

    return {
      ...c,
      doneStudents: doneIds.size,
      studentsCount,
      registeredStudents,
      totalTarget,
      registeredJuzs,
      totalMemorized,
      completion: totalTarget > 0 ? Math.round((totalMemorized / totalTarget) * 100) : 0,
      registrationRate: studentsCount > 0 ? Math.round((registeredStudents / studentsCount) * 100) : 0,
      absentCount: absentStudents.length,
      absentStudents
    };
  }));
  return NextResponse.json(
    {
      rows: withCounts,
      program: program
        ? { id: program.id, name: program.name, deadline: program.registrationDeadline ?? null }
        : null
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
  );
}

export async function POST(req: Request) {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const b = await req.json();
  if (!b.name?.trim()) return NextResponse.json({ error: 'الاسم مطلوب' }, { status: 400 });
  const [row] = await db.insert(circles).values({
    name: b.name.trim(),
    teacherName: b.teacherName?.trim() || null,
    teacherPhone: b.teacherPhone?.trim() || null,
    linkToken: b.generateLink ? randomToken(28) : null
  }).returning();
  revalidatePath('/admin/circles');
  return NextResponse.json({ ok: true, row });
}
