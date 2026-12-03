import { NextResponse } from 'next/server';
import { unstable_noStore as noStore, revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { circles, students, attendance } from '@/lib/schema';
import { and, eq } from 'drizzle-orm';
import { getActiveProgram } from '@/lib/activeProgram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

function parseRevoked(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
    } catch {
      return [];
    }
  }
  return [];
}

const ALLOWED = new Set(['absent', 'unset']);

export async function POST(
  req: Request,
  { params }: { params: { token: string; id: string } }
) {
  noStore();
  const token = (params.token || '').trim();
  const studentId = Number(params.id);
  if (!token) return NextResponse.json({ error: 'invalid token' }, { status: 404 });
  if (!Number.isFinite(studentId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });

  const [circle] = await db.select().from(circles).where(eq(circles.linkToken, token)).limit(1);
  if (!circle || circle.linkToken !== token) {
    return NextResponse.json({ error: 'invalid token' }, { status: 404 });
  }
  const revoked = parseRevoked(circle.revokedTokens);
  if (revoked.includes(token)) {
    return NextResponse.json({ error: 'revoked' }, { status: 404 });
  }

  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student || student.circleId !== circle.id) {
    return NextResponse.json({ error: 'student not in circle' }, { status: 404 });
  }

  const program = await getActiveProgram();
  if (!program) {
    return NextResponse.json({ error: 'لا يوجد برنامج نشط حالياً' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as { status?: string };
  const status = String(body.status || '');
  if (!ALLOWED.has(status)) {
    return NextResponse.json({ error: 'حالة غير صالحة' }, { status: 400 });
  }

  try {
    const existing = await db
      .select({ id: attendance.id })
      .from(attendance)
      .where(and(eq(attendance.programId, program.id), eq(attendance.studentId, studentId)))
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(attendance)
        .set({
          status,
          committeeId: student.committeeId ?? null,
          updatedAt: new Date()
        })
        .where(and(eq(attendance.programId, program.id), eq(attendance.studentId, studentId)));
    } else {
      await db.insert(attendance).values({
        studentId,
        programId: program.id,
        committeeId: student.committeeId ?? null,
        status,
        updatedAt: new Date()
      });
    }
  } catch (e: any) {
    console.error('[teacher attendance POST] failed', e);
    return NextResponse.json({ error: e?.message || 'فشل حفظ الحالة' }, { status: 500 });
  }

  revalidatePath(`/teacher/${token}`);
  return NextResponse.json({ ok: true, studentId, status, programId: program.id });
}
