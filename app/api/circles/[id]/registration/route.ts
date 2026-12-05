import { NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { attendance, students, studentHizbs } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getActiveProgram } from '@/lib/activeProgram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Registration state of every student in one circle:
//   reg    — the teacher assigned ajzaa (hizbs listed)
//   absent — marked «لن يحضر» for the active program
//   none   — nothing entered yet
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const id = Number(params.id);
  if (!Number.isFinite(id)) return NextResponse.json({ error: 'bad id' }, { status: 400 });

  const studs = await db
    .select({ id: students.id, name: students.name })
    .from(students)
    .where(eq(students.circleId, id));
  const ids = studs.map((s) => s.id);

  const hizbsBy = new Map<number, number[]>();
  const absent = new Set<number>();
  if (ids.length > 0) {
    const hs = await db
      .select({ studentId: studentHizbs.studentId, hizb: studentHizbs.hizbNumber })
      .from(studentHizbs)
      .where(inArray(studentHizbs.studentId, ids));
    for (const h of hs) {
      const list = hizbsBy.get(h.studentId) || [];
      list.push(h.hizb);
      hizbsBy.set(h.studentId, list);
    }
    const program = await getActiveProgram();
    if (program) {
      const att = await db
        .select({ studentId: attendance.studentId })
        .from(attendance)
        .where(and(
          eq(attendance.programId, program.id),
          eq(attendance.status, 'absent'),
          inArray(attendance.studentId, ids)
        ));
      for (const a of att) absent.add(a.studentId);
    }
  }

  const rows = studs
    .map((s) => {
      const hizbs = (hizbsBy.get(s.id) || []).sort((a, b) => a - b);
      const state = absent.has(s.id) ? 'absent' : hizbs.length > 0 ? 'reg' : 'none';
      return { id: s.id, name: s.name, state, hizbs };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  return NextResponse.json(
    { rows },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
  );
}
