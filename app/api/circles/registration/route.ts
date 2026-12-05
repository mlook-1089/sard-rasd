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

// Sets (or clears, with null) the teacher-registration deadline of the active program.
export async function PUT(req: Request) {
  noStore();
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;

  const program = await getActiveProgram();
  if (!program) return NextResponse.json({ error: 'لا يوجد برنامج نشط' }, { status: 409 });

  const b = (await req.json().catch(() => ({}))) as { deadline?: unknown };
  const deadline = b.deadline === null || b.deadline === '' ? null : b.deadline;
  if (deadline !== null && !isValidDeadline(deadline)) {
    return NextResponse.json({ error: 'تاريخ غير صالح' }, { status: 400 });
  }

  await db.update(programs).set({ registrationDeadline: deadline as string | null }).where(eq(programs.id, program.id));
  revalidatePath('/admin/circles');
  return NextResponse.json({ ok: true, deadline });
}
