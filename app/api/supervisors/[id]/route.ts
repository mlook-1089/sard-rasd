import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { supervisors } from '@/lib/schema';
import { and, eq, ne } from 'drizzle-orm';
import { requireRole } from '@/lib/require';
import { hash, passwordCollides } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const id = Number(params.id);
  const b = await req.json();
  const patch: any = {};
  for (const f of ['canEditRecords', 'canDeleteRecords'] as const) {
    if (f in b) patch[f] = b[f];
  }
  if ('username' in b) {
    const u = String(b.username ?? '').trim();
    if (!u) return NextResponse.json({ error: 'اسم المستخدم مطلوب' }, { status: 400 });
    const [taken] = await db.select({ id: supervisors.id }).from(supervisors)
      .where(and(eq(supervisors.username, u), ne(supervisors.id, id))).limit(1);
    if (taken) return NextResponse.json({ error: 'اسم المستخدم مستخدم لمشرف آخر' }, { status: 409 });
    patch.username = u;
  }
  if ('displayName' in b) patch.displayName = String(b.displayName ?? '').trim() || null;
  if ('committeeId' in b) { patch.leftover = Number(b.committeeId) === -1; patch.committeeId = Number(b.committeeId) > 0 ? Number(b.committeeId) : null; }
  if (b.password) {
    const collision = await passwordCollides(b.password, { kind: 'supervisor', id });
    if (collision) return NextResponse.json({ error: 'كلمة المرور مستخدمة بالفعل' }, { status: 409 });
    patch.passwordHash = await hash(b.password);
  }
  await db.update(supervisors).set(patch).where(eq(supervisors.id, id));
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  await db.delete(supervisors).where(eq(supervisors.id, Number(params.id)));
  return NextResponse.json({ ok: true });
}
