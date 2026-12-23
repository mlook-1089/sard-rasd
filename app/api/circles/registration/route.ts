import { NextResponse } from 'next/server';
import { unstable_noStore as noStore, revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { programs } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getActiveProgram } from '@/lib/activeProgram';
import { isValidDeadline } from '@/lib/registration';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Sets (or clears, with null) the active program's teacher-registration
// deadline and/or exam date. Only the fields present in the body change.
export async function PUT(req: Request) {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;

  const program = await getActiveProgram();
  if (!program) return NextResponse.json({ error: 'لا يوجد برنامج نشط' }, { status: 409 });

  const b = (await req.json().catch(() => ({}))) as { deadline?: unknown; examDate?: unknown; lateTime?: unknown };
  const patch: { registrationDeadline?: string | null; examDate?: string | null; lateTime?: string | null } = {};
  if ('lateTime' in b) {
    const v = b.lateTime === null || b.lateTime === '' ? null : String(b.lateTime);
    if (v !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return NextResponse.json({ error: 'وقت غير صالح' }, { status: 400 });
    patch.lateTime = v;
  }
  for (const [key, col] of [['deadline', 'registrationDeadline'], ['examDate', 'examDate']] as const) {
    if (!(key in b)) continue;
    const v = b[key] === null || b[key] === '' ? null : b[key];
    if (v !== null && !isValidDeadline(v)) {
      return NextResponse.json({ error: 'تاريخ غير صالح' }, { status: 400 });
    }
    patch[col] = v as string | null;
  }
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'لا شيء للتحديث' }, { status: 400 });

  const [row] = await db.update(programs).set(patch).where(eq(programs.id, program.id))
    .returning({ deadline: programs.registrationDeadline, examDate: programs.examDate, lateTime: programs.lateTime });
  revalidatePath('/admin/circles');
  return NextResponse.json({ ok: true, deadline: row?.deadline ?? null, examDate: row?.examDate ?? null, lateTime: row?.lateTime ?? null });
}
