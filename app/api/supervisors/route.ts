import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { supervisors, committees } from '@/lib/schema';
import { eq, sql } from 'drizzle-orm';
import { ensureSortOrderColumn } from '@/lib/supervisorOrder';
import { requireRole } from '@/lib/require';
import { hash, passwordCollides } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  await ensureSortOrderColumn();
  const rows = await db.select({
    id: supervisors.id, username: supervisors.username, displayName: supervisors.displayName,
    committeeId: supervisors.committeeId, canEditRecords: supervisors.canEditRecords,
    canDeleteRecords: supervisors.canDeleteRecords,
    sortOrder: sql<number | null>`"supervisors"."sort_order"`,
    committeeName: committees.name,
    leftover: supervisors.leftover
  })
    .from(supervisors)
    .leftJoin(committees, eq(supervisors.committeeId, committees.id))
    .orderBy(supervisors.id);
  return NextResponse.json({ rows: rows.map((r) => (r.leftover ? { ...r, committeeId: -1, committeeName: 'المتبقين' } : r)) });
}

export async function POST(req: Request) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const b = await req.json();
  if (!b.username?.trim() || !b.password) {
    return NextResponse.json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' }, { status: 400 });
  }
  const collision = await passwordCollides(b.password);
  if (collision) return NextResponse.json({ error: 'كلمة المرور مستخدمة بالفعل' }, { status: 409 });

  const [row] = await db.insert(supervisors).values({
    username: b.username.trim(),
    displayName: b.displayName || null,
    passwordHash: await hash(b.password),
    committeeId: Number(b.committeeId) > 0 ? Number(b.committeeId) : null,
    leftover: Number(b.committeeId) === -1,
    canEditRecords: b.canEditRecords ?? true,
    canDeleteRecords: b.canDeleteRecords ?? true
  }).returning();
  return NextResponse.json({ ok: true, row });
}
