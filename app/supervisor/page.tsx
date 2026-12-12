import { db } from '@/lib/db';
import { committees, students, sessions, studentHizbs, attendance } from '@/lib/schema';
import { getActiveProgramId } from '@/lib/activeProgram';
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

  const programId = await getActiveProgramId();
  const [[com], sts, [todaySess], [presentRow]] = await Promise.all([
    db.select({ name: committees.name }).from(committees).where(eq(committees.id, cid)).limit(1),
    db.select({ id: students.id }).from(students).where(eq(students.committeeId, cid)),
    db.select({ c: count() }).from(sessions)
      .where(and(eq(sessions.committeeId, cid), isNotNull(sessions.endedAt), gte(sessions.startedAt, todayStart), eq(sessions.cancelled, false))),
    programId
      ? db.select({ c: count() }).from(attendance).innerJoin(students, eq(students.id, attendance.studentId))
          .where(and(eq(attendance.programId, programId), eq(students.committeeId, cid), eq(attendance.status, 'present')))
      : Promise.resolve([{ c: 0 }])
  ]);
  const presentCount = Number(presentRow?.c ?? 0);
  const ids = sts.map((x) => x.id);

  // أتمّوا = قرأ كل أحزابه (مجتازًا أو راسبًا)؛ الأحزاب المسمّعة = الأحزاب
  // التي قُرئت فعلًا (مع نتيجة) أيًّا كانت.
  let doneStudents = 0, withHizbs = 0, assignedTotal = 0, passedTotal = 0;
  if (ids.length > 0) {
    const [hz, recited] = await Promise.all([
      db.select({ sid: studentHizbs.studentId, h: studentHizbs.hizbNumber }).from(studentHizbs).where(inArray(studentHizbs.studentId, ids)),
      db.select({ sid: sessions.studentId, h: sessions.hizbNumber }).from(sessions)
        .where(and(inArray(sessions.studentId, ids), isNotNull(sessions.passed), eq(sessions.cancelled, false)))
    ]);
    const need = new Map<number, Set<number>>();
    for (const r of hz) need.set(r.sid, (need.get(r.sid) || new Set<number>()).add(r.h));
    const got = new Map<number, Set<number>>();
    for (const r of recited) got.set(r.sid, (got.get(r.sid) || new Set<number>()).add(r.h));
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
      <style dangerouslySetInnerHTML={{ __html: `
        .sv { display: grid; gap: 12px; }
        .sv-info { display: flex; flex-wrap: wrap; align-items: center; gap: 9px 12px; padding: 11px 14px 12px; border-radius: 14px; color: #fff; background: var(--brand); }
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
        .sv-k > div { padding: 9px 8px 10px; text-align: center; border-inline-start: 1px solid var(--line); }
        .sv-k > div:first-child { border-inline-start: 0; }
        .sv-k span { display: block; font-size: 11px; color: var(--ink2); font-weight: 700; }
        .sv-k b { display: inline-flex; direction: rtl; align-items: baseline; gap: 3px; margin-top: 2px; font-size: 19px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.2; color: var(--ink); }
        .sv-k b small { font-size: 11px; font-weight: 700; color: var(--ink3); }
        .sv-k .bar { margin-top: 6px; height: 4px; border-radius: 4px; background: var(--line); overflow: hidden; }
        .sv-k .bar i { display: block; height: 100%; border-radius: 4px; }
        .sv-k .t { margin-top: 3px; font-size: 10px; color: var(--ink3); font-weight: 600; }
        .sv-go { display: flex; align-items: center; justify-content: center; gap: 8px; height: 52px; border-radius: 16px; background: var(--brand); color: #fff; font-size: 16px; font-weight: 800; text-decoration: none; transition: transform .12s; }
        .sv-go:active { transform: scale(.98); }
      ` }} />

      <section className="sv-info">
        <div className="d">
          <small>إنجاز اللجنة · جلسات اليوم {Number(todaySess?.c ?? 0)}</small>
          <b>{com?.name || 'لجنتي'}</b>
        </div>
        <div className="k"><b>{pct}%</b></div>
        <div className="pg" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      </section>

      <div className="sv-k">
        {([
          ['الحاضرون', presentCount, ids.length, 'var(--brand)'],
          ['أتمّوا', doneStudents, withHizbs, 'var(--ok)'],
          ['الأحزاب المسمّعة', passedTotal, assignedTotal, 'var(--gold)'],
        ] as const).map(([label, n, of, color]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{n}<small>من {of}</small></b>
            <div className="bar" aria-hidden="true"><i style={{ width: `${of > 0 ? Math.min(100, Math.round((n / of) * 100)) : 0}%`, background: color }} /></div>
          </div>
        ))}

      </div>

      <a href="/supervisor/qr" className="sv-go" style={{ background: 'var(--card)', color: 'var(--brand)', border: '1.5px solid var(--brand)' }}>
        <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2h-2" /></svg>
        باركود دخول المسمع
      </a>

      <LiveSessionsPanel scope="mine" allowCancel />
    </div>
  );
}
