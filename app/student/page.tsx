import type { CSSProperties } from 'react';
import { redirect } from 'next/navigation';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { loadProgress, emptyProgress, completionPct, scorePct } from '@/lib/progress';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { students, studentHizbs, sessionMarks, sessions, committees, settings } from '@/lib/schema';
import { surahName } from '@/lib/quranSurahs';
import { groupedLevelName } from '@/lib/levelGroups';
import { resolveMarkContext } from '@/lib/markWord';
import BrandLogo from '@/components/BrandLogo';
import StudentActions from './StudentActions';
import StudentHizbExplorer, { type StudentHizbItem } from './StudentHizbExplorer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function fmtDuration(seconds: number | null): string {
  if (seconds == null) return '—';
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')} د`;
}

function fmtDate(value: Date | string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('ar', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default async function StudentPage() {
  const authSession = await getSession();
  if (!authSession || authSession.role !== 'student' || !authSession.id) redirect('/student/login');

  const studentId = authSession.id;
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) redirect('/student/login');

  const [appSettings] = await db
    .select({ levelGroups: settings.levelGroups })
    .from(settings)
    .where(eq(settings.id, 1))
    .limit(1);
  const studentLevelGroup = groupedLevelName(student.level, appSettings?.levelGroups);
  const committee = student.committeeId
    ? (await db.select().from(committees).where(eq(committees.id, student.committeeId)).limit(1))[0]
    : null;

  const assignedRows = await db.select().from(studentHizbs).where(eq(studentHizbs.studentId, studentId));
  const assignedHizbs = [...assignedRows].sort((a, b) => a.hizbNumber - b.hizbNumber);
  const target = assignedHizbs.length;
  const rawSessions = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.studentId, studentId), eq(sessions.cancelled, false)))
    .orderBy(desc(sessions.startedAt));

  const markRows = rawSessions.length > 0
    ? await db
      .select({
        sessionId: sessionMarks.sessionId,
        surah: sessionMarks.surah,
        ayah: sessionMarks.ayah,
        type: sessionMarks.type,
        word: sessionMarks.word
      })
      .from(sessionMarks)
      .where(inArray(sessionMarks.sessionId, rawSessions.map((row) => row.id)))
      .orderBy(asc(sessionMarks.id))
    : [];

  type ResolvedMark = (typeof markRows)[number] & { resolved: ReturnType<typeof resolveMarkContext> };
  const marksBySession = new Map<number, ResolvedMark[]>();
  for (const mark of markRows) {
    const current = marksBySession.get(mark.sessionId) || [];
    current.push({ ...mark, resolved: resolveMarkContext(mark.word) });
    marksBySession.set(mark.sessionId, current);
  }

  const passedHizbs = new Set(rawSessions.filter((row) => row.passed && row.endedAt).map((row) => row.hizbNumber));
  const failedHizbs = new Set(
    rawSessions
      .filter((row) => row.endedAt && !row.passed)
      .map((row) => row.hizbNumber)
      .filter((hizbNumber) => !passedHizbs.has(hizbNumber))
  );
  // الإنجاز والدرجة والترتيب من lib/progress — نفس أرقام التقارير ولوحة الشرف:
  // المنجز = الأحزاب المقروءة (مجتاز أو راسب)، والدرجة = أفضل درجة لكل حزب ÷ الهدف.
  const [allStudents, progress] = await Promise.all([
    db.select({ id: students.id, level: students.level }).from(students),
    loadProgress()
  ]);
  const mine = progress.get(studentId) ?? emptyProgress(target);
  const memorized = mine.recited;
  const completion = completionPct(mine);

  // الترتيب بنفس ترتيب لوحة الشرف: نسبة الدرجات ثم عدد المقروء
  const ranked = allStudents
    .map((row) => {
      const p = progress.get(row.id) ?? emptyProgress();
      return { id: row.id, level: row.level, score: scorePct(p), recited: p.recited };
    })
    .sort((a, b) => (b.score - a.score) || (b.recited - a.recited));
  const rankOverall = ranked.findIndex((row) => row.id === studentId) + 1;
  const rankedInLevel = ranked.filter((row) => groupedLevelName(row.level, appSettings?.levelGroups) === studentLevelGroup);
  const rankInLevel = rankedInLevel.findIndex((row) => row.id === studentId) + 1;

  const averageScore = target > 0 ? Math.round(scorePct(mine)) : null;

  const journeyItems: StudentHizbItem[] = assignedHizbs.map((hizb) => ({
    number: hizb.hizbNumber,
    status: passedHizbs.has(hizb.hizbNumber)
      ? 'passed'
      : failedHizbs.has(hizb.hizbNumber) ? 'failed' : 'remaining',
    attempts: rawSessions
      .filter((row) => row.hizbNumber === hizb.hizbNumber)
      .map((row) => ({
        id: row.id,
        date: fmtDate(row.startedAt),
        status: row.endedAt ? (row.passed ? 'passed' : 'failed') : 'pending',
        score: row.score,
        errors: row.errors,
        alerts: row.alerts,
        duration: fmtDuration(row.durationSeconds),
        reciterName: row.reciterName,
        recordingMode: row.recordingMode,
        marks: (marksBySession.get(row.id) || []).map((mark) => ({
          type: mark.type === 'error' ? 'error' : 'alert',
          surahName: surahName(mark.surah),
          ayah: mark.ayah,
          resolved: mark.resolved
        }))
      }))
  }));
  const overall = target > 0 ? scorePct(mine) : 0;
  const progressStyle = { '--student-progress': `${Math.min(100, overall)}%` } as CSSProperties;

  return (
    <main className="student-dashboard">
      <header className="student-topbar">
        <div className="student-topbar-inner">
          <div className="student-brand-lockup">
            <BrandLogo className="brand-logo-student" />
            <span className="student-brand-divider" aria-hidden="true" />
            <div><strong>بوابة الطالب</strong><span>متابعة الإنجاز والتقييم</span></div>
          </div>
          <StudentActions />
        </div>
      </header>

      <div className="student-dashboard-content student-dashboard-compact">
        <style dangerouslySetInnerHTML={{ __html: `
          .sh { position: relative; overflow: hidden; padding: 16px 16px 14px; border-radius: 20px; color: #fff; background: linear-gradient(135deg, #082B45 0%, #0B3B5C 55%, #12507A 100%); box-shadow: 0 10px 30px rgba(11,59,92,.18); display: grid; gap: 12px; }
          .sh::after { content: ""; position: absolute; inset-inline-start: -60px; top: -60px; width: 180px; height: 180px; border-radius: 50%; background: radial-gradient(circle, rgba(232,192,104,.16), transparent 70%); pointer-events: none; }
          .sh-top { display: flex; align-items: center; gap: 14px; }
          .sh-id { flex: 1; min-width: 0; }
          .sh-id small { display: flex; align-items: center; gap: 5px; font-size: 12px; color: #E8C068; font-weight: 700; }
          .sh-id h1 { margin: 2px 0 6px; font-size: 22px; font-weight: 800; line-height: 1.25; color: #fff; }
          .sh-grp { font-style: normal; font-weight: 600; opacity: .7; font-size: .9em; }
          .sh-tags { display: flex; flex-wrap: wrap; gap: 5px; }
          .sh-tags span { display: inline-flex; align-items: baseline; gap: 5px; padding: 3px 8px; border-radius: 8px; background: rgba(255,255,255,.10); font-size: 11.5px; font-weight: 700; color: rgba(255,255,255,.92); }
          .sh-tags b { font-weight: 600; opacity: .65; margin: 0 !important; letter-spacing: 0 !important; }
          .sh-ring { width: 72px; height: 72px; flex-shrink: 0; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(#E8C068 var(--student-progress), rgba(255,255,255,.14) 0); }
          .sh-ring > div { width: 58px; height: 58px; border-radius: 50%; background: #0A3552; display: grid; place-items: center; text-align: center; line-height: 1.1; }
          .sh-ring strong { font-size: 16px; font-weight: 900; } .sh-ring span { display: block; font-size: 8.5px; opacity: .7; font-weight: 700; }
          .sh-ks { display: grid; grid-template-columns: repeat(3, 1fr); padding-top: 12px; border-top: 1px solid rgba(255,255,255,.12); }
          .sh-ks > div { text-align: center; padding: 0 4px; }
          .sh-ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.14); }
          .sh-ks strong { display: block; font-size: 19px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
          .sh-ks span { display: block; font-size: 11px; font-weight: 700; opacity: .7; margin-top: 2px; }
          .sh-rk { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
          .sh-rk > div { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 8px 11px; border-radius: 12px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.10); }
          .sh-rk span { font-size: 11.5px; font-weight: 700; opacity: .75; }
          .sh-rk b { font-size: 16px; font-weight: 900; font-variant-numeric: tabular-nums; direction: rtl; unicode-bidi: isolate; }
          .sh-rk b i { font-style: normal; font-size: 11.5px; color: #E8C068; font-weight: 700; }
        ` }} />
        <section className="sh" aria-label="ملخص أداء الطالب">
          <div className="sh-top">
            <div className="sh-id">
              <small><span aria-hidden="true">✦</span> تقريرك المباشر</small>
              <h1>{student.name}</h1>
              <div className="sh-tags">
                {student.level && <span><b>المستوى</b>{student.level}</span>}
                {studentLevelGroup && studentLevelGroup !== student.level?.trim() && <span><b>الفئة</b>{studentLevelGroup}</span>}
                {committee && <span><b>اللجنة</b>{committee.name.replace(/^\s*ال?لجنة\s+/, '') || committee.name}</span>}
              </div>
            </div>
            <div className="sh-ring" style={progressStyle}>
              <div><div><strong dir="ltr">{overall}%</strong><span>النسبة</span></div></div>
            </div>
          </div>
          <div className="sh-ks">
            <div><strong>{target}</strong><span>الهدف</span></div>
            <div><strong style={{ color: '#8EE3B5' }}>{memorized}</strong><span>المرصود</span></div>
            <div><strong style={{ color: '#FFB4B4' }}>{Math.max(0, target - memorized)}</strong><span>المتبقي</span></div>
          </div>
          <div className="sh-rk">
            <div><span>الترتيب العام</span><b>{rankOverall > 0 ? <>{rankOverall}<i>{'\u200F'}/{ranked.length}</i></> : '—'}</b></div>
            <div><span>ترتيب الفئة{(studentLevelGroup || student.level) && <em className="sh-grp"> ({studentLevelGroup || student.level})</em>}</span><b>{rankInLevel > 0 ? <>{rankInLevel}<i>{'\u200F'}/{rankedInLevel.length}</i></> : '—'}</b></div>
          </div>
        </section>

        <StudentHizbExplorer items={journeyItems} />
      </div>
    </main>
  );
}
