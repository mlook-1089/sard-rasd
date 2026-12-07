import { db } from '@/lib/db';
import { students, circles, committees, sessions, studentHizbs } from '@/lib/schema';
import { count, sql } from 'drizzle-orm';
import LiveSessionsPanel from '@/components/LiveSessionsPanel';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

async function kpis() {
  const [[stCount], [crCount], [coCount], [sessDone], [recitedHizbs], [targetSum]] = await Promise.all([
    db.select({ c: count() }).from(students),
    db.select({ c: count() }).from(circles),
    db.select({ c: count() }).from(committees),
    db.select({ c: count() }).from(sessions)
      .where(sql`${sessions.endedAt} IS NOT NULL AND ${sessions.cancelled} = FALSE`),
    db.select({
      c: sql<number>`count(DISTINCT (${sessions.studentId}::text || '-' || ${sessions.hizbNumber}::text))`
    }).from(sessions)
      .where(sql`${sessions.endedAt} IS NOT NULL AND ${sessions.cancelled} = FALSE AND ${sessions.passed} = TRUE`),
    db.select({ c: count() }).from(studentHizbs)
  ]);
  const target = targetSum?.c ?? 0;
  const done = recitedHizbs?.c ?? 0;
  const completion = target > 0 ? Math.round((Number(done) / Number(target)) * 100) : 0;
  return {
    students: stCount?.c ?? 0, circles: crCount?.c ?? 0, committees: coCount?.c ?? 0,
    sessions: sessDone?.c ?? 0, done, target, completion
  };
}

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
  const k = await kpis();
  const today = new Date();
  const dateStr = `${AR_DAYS[today.getDay()]}، ${today.getDate()} ${AR_MONTHS[today.getMonth()]} ${today.getFullYear()}`;

  return (
    <div className="u-page ah">
      <style>{`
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
      `}</style>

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
        <div><b style={{ color: 'var(--ok)' }}>{Number(k.done)}</b><span>الأحزاب المقروءة</span></div>
        <div><b style={{ color: 'var(--ok)' }}>{Number(k.done) * 20}</b><span>الأوجه المقروءة</span></div>
        <div><b style={{ color: 'var(--brand-ink)' }}>{Number(k.sessions)}</b><span>جلسات التسميع</span></div>
      </div>

      <LiveSessionsPanel scope="all" allowCancel />
    </div>
  );
}
