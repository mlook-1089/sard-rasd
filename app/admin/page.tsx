import { db } from '@/lib/db';
import { students, circles, committees, sessions, studentHizbs, attendance, supervisors } from '@/lib/schema';
import { committeeShort } from '@/lib/committeeLabel';
import { sortCommittees } from '@/lib/committeeOrder';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { getActiveProgramId } from '@/lib/activeProgram';
import LiveSessionsPanel from '@/components/LiveSessionsPanel';
import Link from 'next/link';
import CommitteeReportButton from '@/components/CommitteeReportButton';
import Collapse from '@/components/Collapse';

export const dynamic = 'force-dynamic';

async function kpis() {
  // done = distinct hizbs the student actually passed (for "الإنجاز العام")
  // recited = distinct hizbs the student recited with any result (pass or fail)
  //   — "الأحزاب المقروءة" counts recited, not just passed.
  const [[stCount], [crCount], [coCount], [sessDone], [passedHizbs], [recitedHizbs], [targetSum]] = await Promise.all([
    db.select({ c: count() }).from(students),
    db.select({ c: count() }).from(circles),
    db.select({ c: count() }).from(committees),
    db.select({ c: count() }).from(sessions)
      .where(sql`${sessions.endedAt} IS NOT NULL AND ${sessions.cancelled} = FALSE`),
    db.select({
      c: sql<number>`count(DISTINCT (${sessions.studentId}::text || '-' || ${sessions.hizbNumber}::text))`
    }).from(sessions)
      .where(sql`${sessions.endedAt} IS NOT NULL AND ${sessions.cancelled} = FALSE AND ${sessions.passed} = TRUE`),
    db.select({
      c: sql<number>`count(DISTINCT (${sessions.studentId}::text || '-' || ${sessions.hizbNumber}::text))`
    }).from(sessions)
      .where(sql`${sessions.endedAt} IS NOT NULL AND ${sessions.cancelled} = FALSE AND ${sessions.passed} IS NOT NULL`),
    db.select({ c: count() }).from(studentHizbs)
  ]);
  const target = targetSum?.c ?? 0;
  const done = passedHizbs?.c ?? 0;
  const recited = recitedHizbs?.c ?? 0;
  const completion = target > 0 ? Math.round((Number(done) / Number(target)) * 100) : 0;
  return {
    students: stCount?.c ?? 0, circles: crCount?.c ?? 0, committees: coCount?.c ?? 0,
    sessions: sessDone?.c ?? 0, done, recited, target, completion
  };
}

// إحصائيات كل لجنة: الحاضرون، من أتمّ (مجتاز الكل)، والأحزاب المرصودة ونسبتها.
// المرصود = كل حزب قُرئ وحُسبت له نتيجة (مجتاز أو راسب)، مطابقًا لتقرير الطلاب.
async function committeeStats() {
  const programId = await getActiveProgramId();
  const [coms, sts, hz, recorded, present, sups] = await Promise.all([
    db.select({ id: committees.id, name: committees.name, supName: committees.supervisorName }).from(committees).orderBy(asc(committees.id)),
    db.select({ id: students.id, cid: students.committeeId }).from(students),
    db.select({ sid: studentHizbs.studentId, h: studentHizbs.hizbNumber }).from(studentHizbs),
    db.select({ sid: sessions.studentId, h: sessions.hizbNumber, passed: sessions.passed }).from(sessions)
      .where(and(sql`${sessions.passed} IS NOT NULL`, eq(sessions.cancelled, false))),
    programId
      ? db.select({ sid: attendance.studentId }).from(attendance)
          .where(and(eq(attendance.programId, programId), eq(attendance.status, 'present')))
      : Promise.resolve([] as { sid: number }[]),
    db.select({ id: supervisors.id, cid: supervisors.committeeId, dn: supervisors.displayName, un: supervisors.username }).from(supervisors).orderBy(asc(supervisors.id))
  ]);
  const supOf = new Map<number, string>();
  const supIdOf = new Map<number, number>();
  for (const x of sups) if (x.cid != null && !supOf.has(x.cid)) { supOf.set(x.cid, (x.dn || '').trim()); supIdOf.set(x.cid, x.id); }
  const need = new Map<number, Set<number>>();
  for (const r of hz) need.set(r.sid, (need.get(r.sid) || new Set<number>()).add(r.h));
  // Two sets per student: hizbs recited (pass or fail) and hizbs actually passed.
  const rec = new Map<number, Set<number>>();
  const pass = new Map<number, Set<number>>();
  for (const r of recorded) {
    rec.set(r.sid, (rec.get(r.sid) || new Set<number>()).add(r.h));
    if (r.passed === true) pass.set(r.sid, (pass.get(r.sid) || new Set<number>()).add(r.h));
  }
  const presentSet = new Set(present.map((r) => r.sid));
  const rows = sortCommittees(coms).map((c) => ({ id: c.id, name: c.name, short: committeeShort(c.name), sup: supOf.get(c.id) || (c.supName || '').trim(), supId: supIdOf.get(c.id) ?? 0, students: 0, present: 0, done: 0, withHizbs: 0, recited: 0, assigned: 0 }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const st of sts) {
    const row = st.cid != null ? byId.get(st.cid) : undefined;
    if (!row) continue;
    row.students++;
    if (presentSet.has(st.id)) row.present++;
    const set = need.get(st.id);
    if (set && set.size > 0) {
      const recSet = rec.get(st.id) || new Set<number>();
      const passSet = pass.get(st.id) || new Set<number>();
      const recHit = Array.from(set).filter((h) => recSet.has(h)).length;
      const passHit = Array.from(set).filter((h) => passSet.has(h)).length;
      row.withHizbs++;
      row.assigned += set.size;
      row.recited += recHit;
      if (passHit >= set.size) row.done++;
    }
  }
  const out = rows.filter((r) => r.students > 0);
  return out.map((r) => ({ ...r, pct: r.assigned > 0 ? Math.round((r.recited / r.assigned) * 100) : 0 }));
}

const pctOf = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);

function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'صباح الخير';
  if (h >= 12 && h < 17) return 'ظهر مبارك';
  if (h >= 17 && h < 20) return 'مساء الخير';
  return 'ليلة طيبة';
}

const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

export default async function AdminHome() {
  const [k, cs] = await Promise.all([kpis(), committeeStats()]);
  const today = new Date();
  const dateStr = `${AR_DAYS[today.getDay()]}، ${today.getDate()} ${AR_MONTHS[today.getMonth()]} ${today.getFullYear()}`;

  return (
    <div className="u-page ah">
      <style dangerouslySetInnerHTML={{ __html: `
        .ah { display: grid; gap: 12px; }
        .ah-hero { padding: 13px 14px 12px; border-radius: 14px; color: #fff; background: var(--brand); display: grid; gap: 8px; }
        .ah-hero small { font-size: 11.5px; opacity: .75; }
        .ah-hero b { font-size: 17px; font-weight: 700; }
        .ah-hero .row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12.5px; opacity: .9; }
        .ah-hero .row strong { font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .ah-hero .pg { height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .ah-hero .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; }
        .ah-q { display: grid; grid-template-columns: repeat(4, 1fr); background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .ah-q a { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 4px; border-inline-start: 1px solid var(--line); text-decoration: none; color: var(--ink2); font-size: 11.5px; font-weight: 700; transition: background .2s; }
        .ah-q a:first-child { border-inline-start: 0; }
        .ah-q a:active { background: var(--card2); }
        .ah-q a span { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--brand-soft) !important; color: var(--brand-ink) !important; }
        .ah-k { display: grid; grid-template-columns: repeat(3, 1fr); background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .ah-k div { padding: 7px 4px; text-align: center; border-inline-start: 1px solid var(--line); }
        .ah-k div:nth-child(3n+1) { border-inline-start: 0; }
        .ah-k div:nth-child(n+4) { border-top: 1px solid var(--line); }
        .ah-k b { display: block; font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.3; color: var(--ink); }
        .ah-k span { font-size: 10.5px; color: var(--ink3); font-weight: 700; }
        .ah-c { background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .ah-c table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
        .ah-c th { border-top: 1px solid var(--line); padding: 9px 4px 7px; font-size: 11px; font-weight: 700; color: var(--ink3); text-align: center; }
        /* عنوان «إحصائيات اللجان» بخلفية كحلية */
        .ah-c .cl-h { background: var(--brand); color: #fff; }
        .ah-c .cl-h svg { color: rgba(255,255,255,.75); }
        .ah-c .cl.open .cl-h + .cl-b th { border-top: 0; }
        .ah-c td { padding: 6px 4px; white-space: nowrap; border-top: 1px solid var(--line); text-align: center; font-size: 14px; font-weight: 800; color: var(--ink); }
        .ah-c th:first-child, .ah-c td:first-child { text-align: start; padding-inline-start: 14px; }
        .ah-c tbody tr:nth-child(even) td { background: color-mix(in srgb, var(--brand) 3%, var(--card)); }
        /* صف الإجمالي مميّز */
        .ah-c tfoot td { background: var(--brand); color: #fff; border-top: 0; padding-top: 9px; padding-bottom: 9px; }
        .ah-c tfoot td small { color: rgba(255,255,255,.7); }
        .ah-c tfoot td:first-child { font-size: 12px; }
        .ah-c tfoot td .p { box-shadow: 0 0 0 1px rgba(255,255,255,.55); }
        .ah-c tbody tr { position: relative; cursor: pointer; }
        .ah-c .ah-cl { display: block; color: inherit; border: 0; background: none; padding: 0; font: inherit; line-height: 1.25; text-align: start; cursor: pointer; }
        .ah-c .ah-cl::after { content: ""; position: absolute; inset: 0; }
        .ah-c tbody tr:active td { background: color-mix(in srgb, var(--brand) 9%, var(--card)); }
        .ah-c .ah-cl i { display: block; font-style: normal; font-size: 10.5px; font-weight: 600; color: var(--ink3); line-height: 1.15; margin-top: 1px; max-width: 92px; overflow: hidden; text-overflow: ellipsis; }
        .ah-c td small { font-size: 11.5px; font-weight: 600; color: var(--ink3); }
        .ah-c td .p { display: inline-block; vertical-align: 2px; margin-right: 6px; padding: 1px 5px; border-radius: 4px; font-size: 9.5px; font-weight: 700; line-height: 1.5; color: #fff; direction: ltr; }
      ` }} />

      <section className="ah-hero">
        <small>{dateStr}</small>
        <b>{greeting()} يا مدير المنصة</b>
        <div className="row"><span>الإنجاز العام · {Number(k.done)} من {Number(k.target)} حزب</span><strong>{k.completion}%</strong></div>
        <div className="pg"><i style={{ width: `${k.completion}%` }} /></div>
      </section>

      <nav className="ah-q">
        <Link href="/admin/students/new"><span style={{ background: 'var(--brand-soft)', color: 'var(--brand-ink)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg></span>إضافة طالب</Link>
        <Link href="/admin/waiting-committee"><span style={{ background: 'var(--info-soft)', color: 'var(--info)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg></span>تعيين لجان</Link>
        <Link href="/admin/attendance"><span style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></span>التحضير</Link>
        <Link href="/honor"><span style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg></span>لوحة الشرف</Link>
      </nav>

      <div className="ah-k">
        <div><b>{k.students}</b><span>الطلاب</span></div>
        <div><b>{k.circles}</b><span>الحلقات</span></div>
        <div><b>{k.committees}</b><span>اللجان</span></div>
        <div><b style={{ color: 'var(--ok)' }}>{Number(k.recited)}</b><span>الأحزاب المقروءة</span></div>
        <div><b style={{ color: 'var(--ok)' }}>{Number(k.recited) * 20}</b><span>الأوجه المقروءة</span></div>
        <div><b style={{ color: 'var(--brand-ink)' }}>{Number(k.sessions)}</b><span>جلسات التسميع</span></div>
      </div>

      {cs.length > 0 && (
        <section className="ah-c">
          <Collapse id="committees" title="إحصائيات اللجان">
          <table>
            <thead>
              <tr><th>اللجنة</th><th>الحاضرون</th><th>أتمّوا</th><th>الأحزاب</th></tr>
            </thead>
            <tbody>
              {cs.map((c) => (
                <tr key={c.id}>
                  <td><CommitteeReportButton id={c.id} name={c.name} label={c.short} sub={c.sup} supId={c.supId} /></td>
                  <td><bdi dir="rtl">{c.present}<small>{"‏"}/{c.students}</small></bdi><span className="p" style={{ background: 'var(--brand)' }}>{pctOf(c.present, c.students)}%</span></td>
                  <td><bdi dir="rtl">{c.done}<small>{"‏"}/{c.withHizbs}</small></bdi><span className="p" style={{ background: '#1F7A4D' }}>{pctOf(c.done, c.withHizbs)}%</span></td>
                  <td><bdi dir="rtl">{c.recited}<small>{"‏"}/{c.assigned}</small></bdi><span className="p" style={{ background: '#8A6A12' }}>{c.pct}%</span></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {(() => {
                const t = cs.reduce((a, c) => ({ present: a.present + c.present, students: a.students + c.students, done: a.done + c.done, withHizbs: a.withHizbs + c.withHizbs, recited: a.recited + c.recited, assigned: a.assigned + c.assigned }), { present: 0, students: 0, done: 0, withHizbs: 0, recited: 0, assigned: 0 });
                return (
                  <tr>
                    <td>الإجمالي</td>
                    <td><bdi dir="rtl">{t.present}<small>{"‏"}/{t.students}</small></bdi><span className="p" style={{ background: 'var(--brand)' }}>{pctOf(t.present, t.students)}%</span></td>
                    <td><bdi dir="rtl">{t.done}<small>{"‏"}/{t.withHizbs}</small></bdi><span className="p" style={{ background: '#1F7A4D' }}>{pctOf(t.done, t.withHizbs)}%</span></td>
                    <td><bdi dir="rtl">{t.recited}<small>{"‏"}/{t.assigned}</small></bdi><span className="p" style={{ background: '#8A6A12' }}>{pctOf(t.recited, t.assigned)}%</span></td>
                  </tr>
                );
              })()}
            </tfoot>
          </table>
          </Collapse>
        </section>
      )}

      <LiveSessionsPanel scope="all" allowCancel />
    </div>
  );
}
