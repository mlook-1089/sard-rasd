import { redirect } from 'next/navigation';
import { sql } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import SignsSheet from './SignsSheet';
import { sortCommittees } from '@/lib/committeeOrder';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = { title: 'لوحات اللجان — طباعة' };

// لوحات بالعرض تُعلّق عند كل لجنة: «اللجنة رقم (N)» واسم المشرف — مثل نموذج الوورد الأصلي
export default async function CommitteeSignsPage() {
  const s = await getSession();
  if (!s || s.role !== 'admin') redirect('/');

  const rows = await db.execute(sql`
    SELECT c.id, c.name,
           COALESCE(
             NULLIF(TRIM(c.supervisor_name), ''),
             (SELECT string_agg(NULLIF(TRIM(s.display_name), ''), ' و ' ORDER BY s.id)
                FROM supervisors s WHERE s.committee_id = c.id)
           ) AS supervisor
    FROM committees c ORDER BY c.id
  `);

  const signs = sortCommittees(rows.rows as Array<{ id: number; name: string; supervisor: string | null }>).map((c) => ({
    id: c.id,
    name: c.name,
    supervisor: c.supervisor ?? ''
  }));

  return <SignsSheet signs={signs} />;
}
