import { db } from '@/lib/db';
import { students, circles, committees, attendance, supervisors, sessions } from '@/lib/schema';
import { committeeShort } from '@/lib/committeeLabel';
import { sortCommittees } from '@/lib/committeeOrder';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { getActiveProgramId } from '@/lib/activeProgram';
import { loadProgress, scorePct, sumProgress, type Progress } from '@/lib/progress';
import LiveSessionsPanel from '@/components/LiveSessionsPanel';
import Link from 'next/link';
import CommitteeReportButton from '@/components/CommitteeReportButton';
import Collapse from '@/components/Collapse';
import LeftoverPanel from '@/components/LeftoverPanel';

export const dynamic = 'force-dynamic';

// كل أرقام الإنجاز من lib/progress (نفس تعريف باقي الصفحات):
// الإنجاز = الأحزاب المقروءة (مجتاز أو راسب) ÷ الهدف، للبرنامج النشط.
async function kpis(progress: Map<number, Progress>) {
  const [[stCount], [crCount], [coCount], [tdCount]] = await Promise.all([
    db.select({ c: count() }).from(students),
    db.select({ c: count() }).from(circles),
    db.select({ c: count() }).from(committees),
    // تسميعات اليوم بتوقيت الرياض
    db.select({ c: count() }).from(sessions).where(and(eq(sessions.cancelled, false),
      sql`${sessions.startedAt} >= (date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh')`))
  ]);
  const t = sumProgress(progress.values());
  return {
    students: stCount?.c ?? 0, circles: crCount?.c ?? 0, committees: coCount?.c ?? 0, today: tdCount?.c ?? 0,
    attempts: t.attempts, recited: t.recited, passed: t.passed, failed: t.failed, target: t.target,
    completion: Math.min(100, pctOf(t.recited, t.target)),
    // الدرجة = متوسط درجات الأحزاب، نفس لوحة الشرف
    score: t.recited ? `${scorePct(t)}%` : '—'
  };
}

// إحصائيات كل لجنة: الحاضرون، من أتمّ (قرأ كل أحزابه)، والأحزاب المقروءة ونسبتها.
async function committeeStats(progress: Map<number, Progress>) {
  const programId = await getActiveProgramId();
  const [coms, sts, present, sups] = await Promise.all([
    db.select({ id: committees.id, name: committees.name, supName: committees.supervisorName }).from(committees).orderBy(asc(committees.id)),
    db.select({ id: students.id, cid: students.committeeId }).from(students),
    programId
      ? db.select({ sid: attendance.studentId }).from(attendance)
          .where(and(eq(attendance.programId, programId), eq(attendance.status, 'present')))
      : Promise.resolve([] as { sid: number }[]),
    db.select({ id: supervisors.id, cid: supervisors.committeeId, dn: supervisors.displayName, un: supervisors.username }).from(supervisors).orderBy(asc(supervisors.id))
  ]);
  const supOf = new Map<number, string>();
  const supIdOf = new Map<number, number>();
  for (const x of sups) if (x.cid != null && !supOf.has(x.cid)) { supOf.set(x.cid, (x.dn || '').trim()); supIdOf.set(x.cid, x.id); }
  const presentSet = new Set(present.map((r) => r.sid));
  const rows = sortCommittees(coms).map((c) => ({ id: c.id, name: c.name, short: committeeShort(c.name), sup: supOf.get(c.id) || (c.supName || '').trim(), supId: supIdOf.get(c.id) ?? 0, students: 0, present: 0, done: 0, withHizbs: 0, recited: 0, assigned: 0 }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const st of sts) {
    const row = st.cid != null ? byId.get(st.cid) : undefined;
    if (!row) continue;
    row.students++;
    if (presentSet.has(st.id)) row.present++;
    const p = progress.get(st.id);
    if (p && p.target > 0) {
      row.withHizbs++;
      row.assigned += p.target;
      row.recited += p.recited;
      if (p.recited >= p.target) row.done++;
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
  const progress = await loadProgress();
  const [k, cs] = await Promise.all([kpis(progress), committeeStats(progress)]);
  const today = new Date();
  const dateStr = `${AR_DAYS[today.getDay()]}، ${today.getDate()} ${AR_MONTHS[today.getMonth()]} ${today.getFullYear()}`;

  return (
    <div className="u-page ah">
      <style dangerouslySetInnerHTML={{ __html: `
        .ah { display: grid; gap: 12px; }
        .ah-hero { padding: 13px 14px 12px; border-radius: 14px; color: #fff; background: var(--brand); display: grid; gap: 8px; }
        .ah-hero small { font-size: 11.5px; opacity: .75; }
        .ah-hero b { font-size: 17px; font-weight: 700; }
        .ah-hero .ks { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 2px; }
        .ah-hero .ks > div { text-align: center; padding: 0 4px; }
        .ah-hero .ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.16); }
        .ah-hero .ks strong { display: block; font-size: 18px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .ah-hero .ks span { display: block; font-size: 11px; font-weight: 700; opacity: .72; margin-top: 2px; }
        .ah-hero .top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .ah-hero .pg { height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .ah-hero .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; }
        .ah-q { display: grid; grid-template-columns: repeat(4, 1fr); background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .ah-q a { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 4px; border-inline-start: 1px solid var(--line); text-decoration: none; color: var(--ink2); font-size: 11.5px; font-weight: 700; transition: background .2s; }
        .ah-q a:first-child { border-inline-start: 0; }
        .ah-q a:active { background: var(--card2); }
        .ah-q a span { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--brand-soft) !important; color: var(--brand-ink) !important; }
        .ah-k a { display: block; padding: 8px 4px; text-align: center; border-inline-start: 1px solid var(--line); text-decoration: none; }
        .ah-k a:first-child { border-inline-start: 0; }
        .ah-k a:active { background: var(--card2); }
        .ah-k { display: grid; grid-template-columns: repeat(4, 1fr); background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .ah-k b { display: block; font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.3; color: var(--ink); }
        .ah-k span { display: block; font-size: 10.5px; color: var(--ink3); font-weight: 700; }
        .ah-c { background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .ah-c table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
        .ah-c th { border-top: 1px solid var(--line); padding: 9px 4px 7px; font-size: 11px; font-weight: 700; color: var(--ink3); text-align: center; }
        /* عنوان «إحصائيات اللجان» بخلفية كحلية */
        .ah-c .cl-h { background: var(--brand); color: #fff; }
        .ah-c .cl-h svg { color: rgba(255,255,255,.75); }
        .ah-c .cl.open .cl-h + .cl-b th { border-top: 0; }
        .ah-c td { padding: 4px 4px; line-height: 1.2; white-space: nowrap; border-top: 1px solid var(--line); text-align: center; font-size: 14px; font-weight: 800; color: var(--ink); }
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
        .ah-c .ah-cl i { display: block; font-style: normal; font-size: 10px; font-weight: 600; color: var(--ink3); line-height: 1.1; margin-top: 0; max-width: 92px; overflow: hidden; text-overflow: ellipsis; }
        .ah-c td small { font-size: 11.5px; font-weight: 600; color: var(--ink3); }
        .ah-c td .p { display: inline-block; vertical-align: 2px; margin-right: 6px; padding: 1px 5px; border-radius: 4px; font-size: 9.5px; font-weight: 700; line-height: 1.5; color: #fff; direction: ltr; }
        /* الجوالات الضيقة: النسبة تنزل تحت الرقم عشان ما ينقص العمود */
        @media (max-width: 430px) { .ah-c td .p { display: block; width: fit-content; margin: 1px auto 0; line-height: 1.35; } .ah-c tfoot td .p { margin-top: 4px; } }
      ` }} />

      <section className="ah-hero">
        <div className="top"><b>{greeting()} يا مدير المنصة</b><small>{dateStr}</small></div>
        <div className="ks">
          <div><strong>{Number(k.target)}</strong><span>الهدف</span></div>
          <div><strong style={{ color: '#8EE3B5' }}>{Number(k.recited)}</strong><span>المرصود</span></div>
          <div><strong style={{ color: '#FFB4B4' }}>{Math.max(0, Number(k.target) - Number(k.recited))}</strong><span>المتبقي</span></div>
          <div><strong>{k.score}</strong><span>الدرجة</span></div>
        </div>
        <div className="pg"><i style={{ width: `${k.completion}%` }} /></div>
        <small>مجتاز {Number(k.passed)} · راسب {Number(k.failed)}</small>
      </section>

      <nav className="ah-q">
        <Link href="/admin/students/new"><span style={{ background: 'var(--brand-soft)', color: 'var(--brand-ink)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg></span>إضافة طالب</Link>
        <Link href="/admin/waiting-committee"><span style={{ background: 'var(--info-soft)', color: 'var(--info)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg></span>تعيين لجان</Link>
        <Link href="/admin/attendance"><span style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></span>التحضير</Link>
        <Link href="/honor"><span style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}><svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg></span>لوحة الشرف</Link>
      </nav>

      <nav className="ah-k">
        <Link href="/admin/students"><b>{k.students}</b><span>الطلاب</span></Link>
        <Link href="/admin/reports/circles"><b>{k.circles}</b><span>الحلقات</span></Link>
        <Link href="/admin/committees"><b>{k.committees}</b><span>اللجان</span></Link>
        <Link href="/admin/sessions"><b style={{ color: 'var(--ok)' }}>{Number(k.today)}</b><span>تسميع اليوم</span></Link>
      </nav>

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

      <LeftoverPanel base="admin" />

      <LiveSessionsPanel scope="all" allowCancel />

    </div>
  );
}
