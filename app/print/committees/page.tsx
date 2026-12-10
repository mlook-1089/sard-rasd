import { redirect } from 'next/navigation';
import { sql } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import SheetsEditor, { type SheetData } from './SheetsEditor';
import { sortCommittees } from '@/lib/committeeOrder';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = { title: 'كشوف اللجان — طباعة' };

export default async function CommitteeSheetsPage() {
  const s = await getSession();
  if (!s || s.role !== 'admin') redirect('/');

  const committeeRows = await db.execute(sql`
    SELECT c.id, c.name,
           COALESCE(
             NULLIF(TRIM(c.supervisor_name), ''),
             (SELECT string_agg(NULLIF(TRIM(s.display_name), ''), ' و ' ORDER BY s.id)
                FROM supervisors s WHERE s.committee_id = c.id)
           ) AS supervisor
    FROM committees c ORDER BY c.id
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

  const sheets: SheetData[] = sortCommittees(committeeRows.rows as Array<{ id: number; name: string; supervisor: string | null }>).map((c) => ({
    id: c.id,
    name: c.name,
    supervisor: c.supervisor ?? '',
    rows: byCommittee.get(c.id) ?? []
  }));

  return <SheetsEditor sheets={sheets} />;
}
