import type { CSSProperties } from 'react';
import { redirect } from 'next/navigation';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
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
  return `${minutes}د ${seconds % 60}ث`;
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
  const memorized = assignedHizbs.filter((hizb) => passedHizbs.has(hizb.hizbNumber)).length;
  const completion = target > 0 ? Math.round((memorized / target) * 100) : 0;

  const allStudents = await db.select({ id: students.id, level: students.level }).from(students);
  const perStudent = await db
    .select({ id: sessions.studentId, count: sql<number>`count(DISTINCT ${sessions.hizbNumber})` })
    .from(sessions)
    .where(and(eq(sessions.cancelled, false), eq(sessions.passed, true)))
    .groupBy(sessions.studentId);
  const completedByStudent = new Map<number, number>();
  for (const row of perStudent) completedByStudent.set(row.id, Number(row.count));

  const ranked = allStudents
    .map((row) => ({ id: row.id, level: row.level, completed: completedByStudent.get(row.id) ?? 0 }))
    .sort((a, b) => b.completed - a.completed);
  const rankOverall = ranked.findIndex((row) => row.id === studentId) + 1;
  const rankedInLevel = ranked.filter((row) => groupedLevelName(row.level, appSettings?.levelGroups) === studentLevelGroup);
  const rankInLevel = rankedInLevel.findIndex((row) => row.id === studentId) + 1;

  // The overall average uses every assigned hizb. Failed and unread hizbs
  // contribute zero; only the latest passing score contributes a value.
  const passedScoreByHizb = new Map<number, number>();
  for (const row of rawSessions) {
    if (row.endedAt && row.passed && row.score != null && !passedScoreByHizb.has(row.hizbNumber)) {
      passedScoreByHizb.set(row.hizbNumber, Number(row.score));
    }
  }
  const averageScore = target > 0
    ? Math.round(assignedHizbs.reduce((sum, hizb) => sum + (passedScoreByHizb.get(hizb.hizbNumber) ?? 0), 0) / target)
    : null;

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
  const progressStyle = { '--student-progress': `${Math.min(100, completion) * 3.6}deg` } as CSSProperties;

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
        <section className="student-hero student-hero-compact">
          <div className="student-hero-glow" aria-hidden="true" />
          <div className="student-hero-copy">
            <div className="student-welcome"><span aria-hidden="true">✦</span> تقريرك المباشر</div>
            <h1>{student.name}</h1>
            <div className="student-profile-tags">
              {student.level && <span><b>المستوى</b>{student.level}</span>}
              {studentLevelGroup && studentLevelGroup !== student.level?.trim() && <span><b>الفئة</b>{studentLevelGroup}</span>}
              {committee && <span><b>اللجنة</b>{committee.name}</span>}
              {student.nationalId && <span><b>الرقم</b><i dir="ltr">{student.nationalId}</i></span>}
            </div>
            <div className="student-hero-summary" aria-label="ملخص أداء الطالب">
              <div><span>متوسط الدرجة</span><b>{averageScore ?? '—'}<small>{averageScore != null ? ' / 100' : ''}</small></b></div>
              <div><span>الترتيب العام</span><b>{rankOverall > 0 ? rankOverall : '—'}<small>{rankOverall > 0 ? ` / ${ranked.length}` : ''}</small></b></div>
              <div><span>ترتيب الفئة</span><b>{rankInLevel > 0 ? rankInLevel : '—'}<small>{rankInLevel > 0 ? ` / ${rankedInLevel.length}` : ''}</small></b></div>
            </div>
          </div>
          <div className="student-progress-wrap">
            <div className="student-progress-ring" style={progressStyle}>
              <div><strong dir="ltr">{completion}%</strong><span>نسبة الإنجاز</span></div>
            </div>
            <div className="student-progress-caption"><b>{memorized}</b> من أصل <b>{target}</b> حزباً</div>
          </div>
        </section>

        <StudentHizbExplorer items={journeyItems} />
      </div>
    </main>
  );
}
