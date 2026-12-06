import Link from 'next/link';
import { db } from '@/lib/db';
import { committees, students, sessions, studentHizbs } from '@/lib/schema';
import { and, count, eq, isNotNull, isNull, gte, inArray } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import LiveSessionsPanel from '@/components/LiveSessionsPanel';

export const dynamic = 'force-dynamic';

export default async function SupervisorHome() {
  const s = await getSession();
  if (!s || s.role !== 'supervisor') return null;
  if (!s.committeeId) {
    return (
      <div className="u-page">
        <div className="u-note warn">لم يتم تعيين لجنة لحسابك بعد. يرجى التواصل مع الإدارة.</div>
      </div>
    );
  }
  const cid = s.committeeId;
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);

  const [[com], sts, [todaySess], [openSess]] = await Promise.all([
    db.select({ name: committees.name }).from(committees).where(eq(committees.id, cid)).limit(1),
    db.select({ id: students.id }).from(students).where(eq(students.committeeId, cid)),
    db.select({ c: count() }).from(sessions)
      .where(and(eq(sessions.committeeId, cid), isNotNull(sessions.endedAt), gte(sessions.startedAt, todayStart), eq(sessions.cancelled, false))),
    db.select({ c: count() }).from(sessions)
      .where(and(eq(sessions.committeeId, cid), isNull(sessions.endedAt), eq(sessions.cancelled, false)))
  ]);
  const ids = sts.map((x) => x.id);

  // Per student: assigned hizbs vs. distinct passed hizbs.
  let doneStudents = 0, withHizbs = 0, assignedTotal = 0, passedTotal = 0;
  if (ids.length > 0) {
    const [hz, passed] = await Promise.all([
      db.select({ sid: studentHizbs.studentId, h: studentHizbs.hizbNumber }).from(studentHizbs).where(inArray(studentHizbs.studentId, ids)),
      db.select({ sid: sessions.studentId, h: sessions.hizbNumber }).from(sessions)
        .where(and(inArray(sessions.studentId, ids), eq(sessions.passed, true), eq(sessions.cancelled, false)))
    ]);
    const need = new Map<number, Set<number>>();
    for (const r of hz) need.set(r.sid, (need.get(r.sid) || new Set<number>()).add(r.h));
    const got = new Map<number, Set<number>>();
    for (const r of passed) got.set(r.sid, (got.get(r.sid) || new Set<number>()).add(r.h));
    need.forEach((set, sid) => {
      const g = got.get(sid) || new Set<number>();
      const hit = Array.from(set).filter((h) => g.has(h)).length;
      withHizbs++;
      assignedTotal += set.size;
      passedTotal += hit;
      if (hit >= set.size) doneStudents++;
    });
  }
  const pct = assignedTotal > 0 ? Math.round((passedTotal / assignedTotal) * 100) : 0;

  return (
    <div className="u-page sv">
      <style>{`
        .sv { display: grid; gap: 12px; }
        .sv-info { display: flex; flex-wrap: wrap; align-items: center; gap: 9px 12px; padding: 11px 14px 12px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #014A70, #002B49); }
        .sv-info .d { flex: 1; min-width: 0; }
        .sv-info .d small { display: block; font-size: 11px; opacity: .75; }
        .sv-info .d b { display: block; font-size: 17px; font-weight: 700; }
        .sv-info .k { text-align: center; padding-inline-start: 12px; border-inline-start: 1px solid rgba(255,255,255,.18); }
        .sv-info .k b { display: inline-flex; direction: rtl; gap: 1px; font-size: 21px; line-height: 1.2; font-weight: 700; font-variant-numeric: tabular-nums; }
        .sv-info .k b i { font-style: normal; opacity: .55; }
        .sv-info .k b span:first-of-type { opacity: .55; }
        .sv-info .pg { flex-basis: 100%; margin-top: -3px; height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .sv-info .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; }
        .sv-k { display: grid; grid-template-columns: repeat(3, 1fr); background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .sv-k div { padding: 10px 6px; text-align: center; border-inline-start: 1px solid var(--line); }
        .sv-k div:first-child { border-inline-start: 0; }
        .sv-k b { display: block; font-size: 20px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.3; }
        .sv-k span { font-size: 12px; color: var(--ink2); font-weight: 700; }
        .sv-go { display: flex; align-items: center; justify-content: center; gap: 8px; height: 52px; border-radius: 16px; background: var(--brand); color: #fff; font-size: 16px; font-weight: 800; text-decoration: none; transition: transform .12s; }
        .sv-go:active { transform: scale(.98); }
      `}</style>

      <section className="sv-info">
        <div className="d">
          <small>خلّصوا من الطلاب · إنجاز {pct}%</small>
          <b>{com?.name || 'لجنتي'}</b>
        </div>
        <div className="k"><b><i>{doneStudents}</i><span>/</span><span>{withHizbs}</span></b></div>
        <div className="pg" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      </section>

      <div className="sv-k">
        <div><b style={{ color: 'var(--brand-ink)' }}>{ids.length}</b><span>الطلاب</span></div>
        <div><b style={{ color: 'var(--ok)' }}>{Number(todaySess?.c ?? 0)}</b><span>جلسات اليوم</span></div>
        <div><b style={{ color: 'var(--bad)' }}>{Number(openSess?.c ?? 0)}</b><span>مفتوحة الآن</span></div>
      </div>

      <Link href="/supervisor/record" className="sv-go">
        <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM19 11a7 7 0 01-14 0M12 18v3" /></svg>
        ابدأ الرصد
      </Link>

      <LiveSessionsPanel scope="mine" allowCancel />
    </div>
  );
}
