import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { students } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { inArray } from 'drizzle-orm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const guard = await requireRole(['admin']);
  if (!guard.ok) return guard.res;
  const body = await req.json().catch(() => ({}));
  if (typeof body.locked !== 'boolean') {
    return NextResponse.json({ error: 'حالة القفل غير صحيحة' }, { status: 400 });
  }
  const studentIds = Array.isArray(body.studentIds)
    ? Array.from(new Set(body.studentIds.map(Number).filter((id: number) => Number.isInteger(id) && id > 0))) as number[]
    : null;
  if (studentIds && studentIds.length === 0) {
    return NextResponse.json({ error: 'حدد طالباً واحداً على الأقل' }, { status: 400 });
  }
  const query = db.update(students).set({ hizbsLocked: body.locked });
  const updated = studentIds
    ? await query.where(inArray(students.id, studentIds)).returning({ id: students.id })
    : await query.returning({ id: students.id });
  return NextResponse.json({ ok: true, locked: body.locked, count: updated.length });
}
