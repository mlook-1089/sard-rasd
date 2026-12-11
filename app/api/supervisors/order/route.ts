import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { requireRole } from '@/lib/require';
import { ensureSortOrderColumn } from '@/lib/supervisorOrder';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PUT { ids: number[] } → saves the order the admin arranged on the users page.
export async function PUT(req: Request) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const b = await req.json().catch(() => ({}));
  const ids: number[] = Array.isArray(b.ids) ? b.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : [];
  if (!ids.length) return NextResponse.json({ error: 'لا يوجد ترتيب للحفظ' }, { status: 400 });
  await ensureSortOrderColumn();
  await Promise.all(ids.map((id, i) => db.execute(sql`UPDATE supervisors SET sort_order = ${i + 1} WHERE id = ${id}`)));
  return NextResponse.json({ ok: true });
}
