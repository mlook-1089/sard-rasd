import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { requireRole } from '@/lib/require';
import { buildCommitteeDocx, type CommitteeSheet } from '@/lib/committeeDocx/build';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// كشوف اللجان كملف وورد مبني على قالب «لجان يوم السرد»: صفحة لكل لجنة.
export async function GET() {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;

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
    SELECT s.name, s.committee_id, COALESCE(c.name, '') AS circle,
           (SELECT COUNT(*)::int FROM student_hizbs h WHERE h.student_id = s.id) AS hizbs
    FROM students s
    LEFT JOIN circles c ON c.id = s.circle_id
    WHERE s.committee_id IS NOT NULL
  `);

  const coll = new Intl.Collator('ar');
  const byCommittee = new Map<number, CommitteeSheet['rows']>();
  for (const r of studentRows.rows as Array<{ name: string; committee_id: number; circle: string; hizbs: number }>) {
    const list = byCommittee.get(r.committee_id) ?? [];
    list.push({ name: r.name.replace(/\s+/g, ' ').trim(), circle: r.circle, hizbs: Number(r.hizbs) || 0 });
    byCommittee.set(r.committee_id, list);
  }

  const sheets: CommitteeSheet[] = (committeeRows.rows as Array<{ id: number; name: string; supervisor: string | null }>).map((c) => ({
    name: c.name,
    supervisor: c.supervisor ?? '',
    // الأكثر أجزاءً أولاً، ثم الحلقة، ثم الاسم — كما في القالب
    rows: (byCommittee.get(c.id) ?? []).sort(
      (a, b) => b.hizbs - a.hizbs || coll.compare(a.circle, b.circle) || coll.compare(a.name, b.name)
    )
  }));

  const buf = await buildCommitteeDocx(sheets);
  const name = 'كشوف اللجان.docx';
  return new Response(new Uint8Array(buf), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'content-disposition': `attachment; filename="committee-sheets.docx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'no-store'
    }
  });
}
