import { NextResponse } from 'next/server';
import { sql, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { settings } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getActiveProgramId } from '@/lib/activeProgram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * «لجنة المتبقين»: لجنة عرض مؤقتة تجمع كل طالب باقي له أحزاب من كل اللجان.
 * الطالب يبقى في لجنته الأصلية؛ هنا بس التفعيل والطلاب المخفيين.
 */
async function studentProgress() {
  const pid = await getActiveProgramId();
  const prog = pid ? sql`and (s.program_id = ${pid} or s.program_id is null)` : sql``;
  const res: any = await db.execute(sql`
    select st.id, st.name, ci.name as circle, cm.name as committee,
      (select count(*) from student_hizbs h where h.student_id = st.id)::int as planned,
      ${pid ? sql`exists(select 1 from attendance a where a.student_id = st.id and a.program_id = ${pid} and a.status = 'absent')` : sql`false`} as absent,
      (select count(distinct s.hizb_number) from sessions s join student_hizbs h on h.student_id = s.student_id and h.hizb_number = s.hizb_number
         where s.student_id = st.id and not s.cancelled and s.ended_at is not null and s.passed is not null ${prog})::int as done
    from students st
    left join circles ci on ci.id = st.circle_id
    left join committees cm on cm.id = st.committee_id
    where st.status = 'active'
    order by st.name`);
  const rows = (res.rows ?? res) as { id: number; name: string; circle: string | null; committee: string | null; planned: number; done: number; absent: boolean }[];
  return rows.map((r) => ({ ...r, planned: Number(r.planned), done: Number(r.done), left: Math.max(0, Number(r.planned) - Number(r.done)) }));
}

async function remainingStudents() {
  return (await studentProgress()).filter((r) => r.left > 0);
}

const isLeftoverSup = (s: { role: string; committeeId?: number }) => s.role === 'supervisor' && s.committeeId === -1;

export async function GET(req: Request) {
  const g = await requireRole(['admin', 'supervisor']);
  if (!g.ok) return g.res;
  if (g.session.role === 'supervisor' && !isLeftoverSup(g.session)) return NextResponse.json({ error: 'unauthorized' }, { status: 403 });
  const [s] = await db.select({ enabled: settings.leftoverEnabled, hidden: settings.leftoverHidden, list: settings.leftoverList }).from(settings).where(eq(settings.id, 1)).limit(1);
  const list = (s?.list as number[]) || [];
  const hidden = (s?.hidden as number[]) || [];
  if (new URL(req.url).searchParams.get('report')) {
    // تقرير طلاب القائمة الحالية (بما فيهم اللي خلّصوا)
    const ids = new Set(list.filter((id) => !hidden.includes(id)));
    return NextResponse.json({ rows: (await studentProgress()).filter((r) => ids.has(r.id)) }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const rem = await remainingStudents();
  const remMap = new Map(rem.map((r) => [r.id, Number(r.left)]));
  const inList = list.filter((id) => !hidden.includes(id));
  const listSet = new Set(list);
  return NextResponse.json({
    enabled: !!s?.enabled,
    hidden,
    shown: inList.length,
    finished: inList.filter((id) => !remMap.has(id)).length,
    leftHizbs: inList.reduce((t, id) => t + (remMap.get(id) || 0), 0),
    outside: rem.filter((r) => !listSet.has(r.id) && !hidden.includes(r.id)).length,
    students: g.session.role === 'admin' ? rem : []
  });
}

export async function PATCH(req: Request) {
  const g = await requireRole(['admin', 'supervisor']);
  if (!g.ok) return g.res;
  const b = await req.json().catch(() => ({}));
  const patch: any = {};
  if (g.session.role === 'supervisor') {
    // مشرف المتبقين: التحديث بس
    if (!isLeftoverSup(g.session) || !b.refresh) return NextResponse.json({ error: 'unauthorized' }, { status: 403 });
    await db.update(settings).set({ leftoverList: (await remainingStudents()).map((r) => r.id) }).where(eq(settings.id, 1));
    return NextResponse.json({ ok: true });
  }
  if ('enabled' in b) patch.leftoverEnabled = !!b.enabled;
  // تحديث القائمة: تاخذ الباقي لهم أحزاب الحين وتشيل اللي خلّصوا (وكذلك عند التفعيل)
  if (b.refresh || b.enabled === true) patch.leftoverList = (await remainingStudents()).map((r) => r.id);
  if ('hidden' in b && Array.isArray(b.hidden)) {
    patch.leftoverHidden = Array.from(new Set(b.hidden.map((x: unknown) => Math.floor(Number(x))).filter((x: number) => x > 0))).slice(0, 2000);
  }
  if (Object.keys(patch).length) await db.update(settings).set(patch).where(eq(settings.id, 1));
  return NextResponse.json({ ok: true });
}
