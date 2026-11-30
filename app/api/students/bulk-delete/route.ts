import { NextResponse } from 'next/server';
import { inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { students } from '@/lib/schema';
import { requireRole } from '@/lib/require';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const guard = await requireRole(['admin']);
  if (!guard.ok) return guard.res;

  const body = await req.json().catch(() => ({}));
  const studentIds = Array.isArray(body.studentIds)
    ? Array.from(new Set(
      body.studentIds
        .map(Number)
        .filter((id: number) => Number.isInteger(id) && id > 0)
    )) as number[]
    : [];

  if (studentIds.length === 0) {
    return NextResponse.json({ error: 'حدد طالباً واحداً على الأقل' }, { status: 400 });
  }
  if (studentIds.length > 5000) {
    return NextResponse.json({ error: 'عدد الطلاب المحددين أكبر من الحد المسموح' }, { status: 400 });
  }

  const deleted = await db
    .delete(students)
    .where(inArray(students.id, studentIds))
    .returning({ id: students.id });

  return NextResponse.json({ ok: true, count: deleted.length });
}
