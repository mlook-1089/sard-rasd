import { db } from '@/lib/db';
import { committees, students, sessions, attendance } from '@/lib/schema';
import { getActiveProgramId } from '@/lib/activeProgram';
import { and, count, eq, isNotNull, sql } from 'drizzle-orm';
import { loadProgress, scorePct, sumProgress, type Progress } from '@/lib/progress';
import { getSession } from '@/lib/auth';
import LiveSessionsPanel from '@/components/LiveSessionsPanel';
import LeftoverPanel from '@/components/LeftoverPanel';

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
  if (s.committeeId === -1) {
    return (
      <div className="u-page" style={{ display: 'grid', gap: 12 }}>
        <LeftoverPanel base="supervisor" />
        <LiveSessionsPanel scope="mine" allowCancel />
      </div>
    );
  }
  const cid = s.committeeId;

  const programId = await getActiveProgramId();
  const [[com], sts, [todaySess], [presentRow]] = await Promise.all([
    db.select({ name: committees.name }).from(committees).where(eq(committees.id, cid)).limit(1),
    db.select({ id: students.id }).from(students).where(eq(students.committeeId, cid)),
    db.select({ c: count() }).from(sessions)
      .where(and(eq(sessions.committeeId, cid), isNotNull(sessions.endedAt), sql`${sessions.startedAt} >= (date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh')`, eq(sessions.cancelled, false))),
    programId
      ? db.select({ c: count() }).from(attendance).innerJoin(students, eq(students.id, attendance.studentId))
          .where(and(eq(attendance.programId, programId), eq(students.committeeId, cid), eq(attendance.status, 'present')))
      : Promise.resolve([{ c: 0 }])
  ]);
  const presentCount = Number(presentRow?.c ?? 0);
  const ids = sts.map((x) => x.id);

  // نفس تعريف الرئيسية (lib/progress): أتمّوا = قرأ كل أحزابه (مجتازًا أو راسبًا)،
  // والأحزاب المقروءة = ما قُرئ وله نتيجة، للبرنامج النشط.
  let doneStudents = 0, withHizbs = 0, assignedTotal = 0, recitedTotal = 0;
  const mine: Progress[] = [];
  if (ids.length > 0) {
    const progress = await loadProgress();
    for (const id of ids) {
      const p = progress.get(id);
      if (!p || p.target === 0) continue;
      withHizbs++;
      mine.push(p);
      assignedTotal += p.target;
      recitedTotal += p.recited;
      if (p.recited >= p.target) doneStudents++;
    }
  }
  const pct = assignedTotal > 0 ? Math.min(100, Math.round((recitedTotal / assignedTotal) * 100)) : 0;
  // الدرجة = متوسط درجات الأحزاب، نفس لوحة الشرف
  const score = recitedTotal > 0 ? `${scorePct(sumProgress(mine))}%` : '—';

  const dateStr = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Riyadh' }).format(new Date());

  return (
    <div className="u-page sv">
      <style dangerouslySetInnerHTML={{ __html: `
        .sv { display: grid; gap: 12px; }
        .sv-hero { text-decoration: none; transition: transform .12s; padding: 13px 14px 12px; border-radius: 14px; color: #fff; background: var(--brand); display: grid; gap: 8px; }
        .sv-hero:active { transform: scale(.99); }
        .sv-hero .top small { display: flex; align-items: center; gap: 4px; }
        .sv-hero .top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .sv-hero .top b { font-size: 17px; font-weight: 700; }
        .sv-hero small { font-size: 11.5px; opacity: .75; }
        .sv-hero .ks { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 2px; }
        .sv-hero .ks > div { text-align: center; padding: 0 4px; }
        .sv-hero .ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.16); }
        .sv-hero .ks strong { display: block; font-size: 18px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .sv-hero .ks span { display: block; font-size: 11px; font-weight: 700; opacity: .72; margin-top: 2px; }
        .sv-hero .pg { height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .sv-hero .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; }
        .sv-k { display: grid; grid-template-columns: repeat(3, 1fr); background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .sv-k > a { display: block; padding: 9px 8px 10px; text-align: center; border-inline-start: 1px solid var(--line); text-decoration: none; }
        .sv-k > a:first-child { border-inline-start: 0; }
        .sv-k > a:active { background: var(--card2); }
        .sv-k span { display: block; font-size: 11px; color: var(--ink2); font-weight: 700; }
        .sv-k b { display: inline-flex; direction: rtl; align-items: baseline; gap: 3px; margin-top: 2px; font-size: 19px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.2; color: var(--ink); }
        .sv-k b small { font-size: 11px; font-weight: 700; color: var(--ink3); }
        .sv-k .bar { margin-top: 6px; height: 4px; border-radius: 4px; background: var(--line); overflow: hidden; }
        .sv-k .bar i { display: block; height: 100%; border-radius: 4px; }
        .sv-go { display: flex; align-items: center; justify-content: center; gap: 8px; height: 52px; border-radius: 16px; background: var(--card); color: var(--brand); border: 1.5px solid var(--brand); font-size: 16px; font-weight: 800; text-decoration: none; transition: transform .12s; }
        .sv-go:active { transform: scale(.98); }
      ` }} />

      <a href="/supervisor/students" className="sv-hero" aria-label="فتح تقرير الطلاب">
        <div className="top"><b>{com?.name || 'لجنتي'}</b><small>{dateStr}<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></small></div>
        <div className="ks">
          <div><strong>{assignedTotal}</strong><span>الهدف</span></div>
          <div><strong style={{ color: '#8EE3B5' }}>{recitedTotal}</strong><span>المرصود</span></div>
          <div><strong style={{ color: '#FFB4B4' }}>{Math.max(0, assignedTotal - recitedTotal)}</strong><span>المتبقي</span></div>
          <div><strong>{score}</strong><span>الدرجة</span></div>
        </div>
        <div className="pg" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      </a>

      <nav className="sv-k">
        {([
          ['الحاضرون', presentCount, ids.length, 'var(--brand)', '/supervisor/attendance'],
          ['أتمّوا', doneStudents, withHizbs, 'var(--ok)', '/supervisor/students'],
          ['الأحزاب المرصودة', recitedTotal, assignedTotal, 'var(--gold)', '/supervisor/sessions'],
        ] as const).map(([label, n, of, color, href]) => (
          <a key={label} href={href}>
            <span>{label}</span>
            <b>{n}<small>من {of}</small></b>
            <div className="bar" aria-hidden="true"><i style={{ width: `${of > 0 ? Math.min(100, Math.round((n / of) * 100)) : 0}%`, background: color }} /></div>
          </a>
        ))}
      </nav>

      <a href="/supervisor/qr" className="sv-go">
        <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2h-2" /></svg>
        باركود دخول المسمع
      </a>

      <LiveSessionsPanel scope="mine" allowCancel />
    </div>
  );
}
