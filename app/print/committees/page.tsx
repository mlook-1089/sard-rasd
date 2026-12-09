import { redirect } from 'next/navigation';
import { sql } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import SheetsEditor, { type SheetData } from './SheetsEditor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = { title: 'كشوف اللجان — طباعة' };

export default async function CommitteeSheetsPage() {
  const s = await getSession();
  if (!s || s.role !== 'admin') redirect('/');

  const committeeRows = await db.execute(sql`
    SELECT id, name FROM committees ORDER BY id
  `);
  const studentRows = await db.execute(sql`
    SELECT s.id, s.name, s.committee_id, COALESCE(c.name, '') AS circle,
           (SELECT COUNT(*)::int FROM student_hizbs h WHERE h.student_id = s.id) AS hizbs
    FROM students s
    LEFT JOIN circles c ON c.id = s.circle_id
    WHERE s.committee_id IS NOT NULL
  `);

  const byCommittee = new Map<number, SheetData['rows']>();
  for (const r of studentRows.rows as Array<{ id: number; name: string; committee_id: number; circle: string; hizbs: number }>) {
    const list = byCommittee.get(r.committee_id) ?? [];
    list.push({ id: r.id, name: r.name.replace(/\s+/g, ' ').trim(), circle: r.circle, hizbs: Number(r.hizbs) || 0 });
    byCommittee.set(r.committee_id, list);
  }

  const sheets: SheetData[] = (committeeRows.rows as Array<{ id: number; name: string }>).map((c) => ({
    id: c.id,
    name: c.name,
    rows: byCommittee.get(c.id) ?? []
  }));

  return <SheetsEditor sheets={sheets} />;
}
