import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { supervisors } from '@/lib/schema';
import { requireRole } from '@/lib/require';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PUT { ids: number[] } → saves the order the admin arranged on the users page.
export async function PUT(req: Request) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const b = await req.json().catch(() => ({}));
  const ids: number[] = Array.isArray(b.ids) ? b.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : [];
  if (!ids.length) return NextResponse.json({ error: 'لا يوجد ترتيب للحفظ' }, { status: 400 });
  await Promise.all(ids.map((id, i) => db.update(supervisors).set({ sortOrder: i + 1 }).where(eq(supervisors.id, id))));
  return NextResponse.json({ ok: true });
}
