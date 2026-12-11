import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { students, studentHizbs, sessionMarks, sessions, committees, settings } from '@/lib/schema';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import StudentActions from './StudentActions';
import { surahName } from '@/lib/quranSurahs';
import BrandLogo from '@/components/BrandLogo';
import { groupedLevelName } from '@/lib/levelGroups';
import { resolveMarkContext } from '@/lib/markWord';
import MarkWordChip from '@/components/MarkWordChip';
import type { CSSProperties } from 'react';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function fmtDuration(s: number | null): string {
  if (s == null) return '—';
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}د ${r}ث`;
}
function fmtDate(d: Date | string | null): string {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleDateString('ar', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default async function StudentPage() {
  const session = await getSession();
  if (!session || session.role !== 'student' || !session.id) redirect('/student/login');

  const studentId = session.id!;
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) redirect('/student/login');
  const [appSettings] = await db.select({ levelGroups: settings.levelGroups }).from(settings).where(eq(settings.id, 1)).limit(1);
  const studentLevelGroup = groupedLevelName(student.level, appSettings?.levelGroups);

  const committee = student.committeeId
    ? (await db.select().from(committees).where(eq(committees.id, student.committeeId)).limit(1))[0]
    : null;

  const hs = await db.select().from(studentHizbs).where(eq(studentHizbs.studentId, studentId));
  const target = hs.length;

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
  // Each mark gets a short window of its ayah around the exact word the reciter
  // tapped — a few words before and after — so the student reads the mistake in
  // context. Marks saved against a whole ayah (no word) keep the ayah-only label.
  type Mark = (typeof markRows)[number] & { resolved: ReturnType<typeof resolveMarkContext> };
  const marksBySession = new Map<number, Mark[]>();
  for (const mark of markRows) {
    const resolved = resolveMarkContext(mark.word);
    const current = marksBySession.get(mark.sessionId) || [];
    current.push({ ...mark, resolved });
    marksBySession.set(mark.sessionId, current);
  }

  const passedHizbs = new Set(rawSessions.filter((s) => s.passed && s.endedAt).map((s) => s.hizbNumber));
  const memorized = passedHizbs.size;
  const completion = target > 0 ? Math.round((memorized / target) * 100) : 0;

  const allStudents = await db.select({ id: students.id, level: students.level }).from(students);
  const perStudent = await db
    .select({ id: sessions.studentId, c: sql<number>`count(DISTINCT ${sessions.hizbNumber})` })
    .from(sessions)
    .where(and(eq(sessions.cancelled, false), eq(sessions.passed, true)))
    .groupBy(sessions.studentId);
  const byId = new Map<number, number>();
  for (const r of perStudent) byId.set(r.id, Number(r.c));

  const ranked = allStudents
    .map((s) => ({ id: s.id, level: s.level, m: byId.get(s.id) ?? 0 }))
    .sort((a, b) => b.m - a.m);
  const rankOverall = ranked.findIndex((r) => r.id === studentId) + 1;
  const inLevel = ranked.filter((r) =>
    groupedLevelName(r.level, appSettings?.levelGroups) === studentLevelGroup
  );
  const rankInLevel = inLevel.findIndex((r) => r.id === studentId) + 1;
  const scoredSessions = rawSessions.filter((row) => row.score != null && row.endedAt);
  const averageScore = scoredSessions.length > 0
    ? Math.round(scoredSessions.reduce((sum, row) => sum + Number(row.score), 0) / scoredSessions.length)
    : null;
  const remaining = Math.max(0, target - memorized);
  const assignedHizbs = [...hs].sort((a, b) => a.hizbNumber - b.hizbNumber);
  const progressStyle = { '--student-progress': `${Math.min(100, completion) * 3.6}deg` } as CSSProperties;

  return (
    <main className="student-dashboard">
      <header className="student-topbar">
        <div className="student-topbar-inner">
          <div className="student-brand-lockup">
            <BrandLogo className="brand-logo-student" />
            <span className="student-brand-divider" aria-hidden="true" />
            <div>
              <strong>بوابة الطالب</strong>
              <span>متابعة الإنجاز والتقييم</span>
            </div>
          </div>
          <StudentActions />
        </div>
      </header>

      <div className="student-dashboard-content">
        <section className="student-hero">
          <div className="student-hero-glow" aria-hidden="true" />
          <div className="student-hero-copy">
            <div className="student-welcome"><span aria-hidden="true">✦</span> أهلاً بك في رحلتك القرآنية</div>
            <h1>{student.name}</h1>
            <p>تابع تقدمك، راجع نتائجك، وواصل إنجازك بثبات.</p>
            <div className="student-profile-tags">
              {student.level && <span><b>المستوى</b>{student.level}</span>}
              {studentLevelGroup && studentLevelGroup !== student.level?.trim() && <span><b>الفئة</b>{studentLevelGroup}</span>}
              {committee && <span><b>اللجنة</b>{committee.name}</span>}
              {student.nationalId && <span><b>الرقم</b><i dir="ltr">{student.nationalId}</i></span>}
            </div>
          </div>
          <div className="student-progress-wrap">
            <div className="student-progress-ring" style={progressStyle}>
              <div>
                <strong dir="ltr">{completion}%</strong>
                <span>نسبة الإنجاز</span>
              </div>
            </div>
            <div className="student-progress-caption">
              <b>{memorized}</b> من أصل <b>{target}</b> حزباً
            </div>
          </div>
        </section>

        <section className="student-stats" aria-label="ملخص الإنجاز">
          <article className="student-stat-card is-success">
            <span className="student-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 3.5h12v17H6z"/><path d="M9 7h6M9 11h6M9 15h3"/></svg>
            </span>
            <div><span>الأحزاب المنجزة</span><strong>{memorized}<small> حزب</small></strong></div>
          </article>
          <article className="student-stat-card is-gold">
            <span className="student-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 4h8v4a4 4 0 0 1-8 0V4Z"/><path d="M8 6H4v1a4 4 0 0 0 4 4m8-5h4v1a4 4 0 0 1-4 4M12 12v5m-4 3h8"/></svg>
            </span>
            <div><span>الترتيب العام</span><strong>{rankOverall > 0 ? rankOverall : '—'}<small>{rankOverall > 0 ? ` من ${ranked.length}` : ''}</small></strong></div>
          </article>
          <article className="student-stat-card is-info">
            <span className="student-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 19V9m8 10V4m8 15v-7"/><path d="m3 6 5-3 5 3 7-4"/></svg>
            </span>
            <div><span>ترتيب الفئة</span><strong>{rankInLevel > 0 ? rankInLevel : '—'}<small>{rankInLevel > 0 ? ` من ${inLevel.length}` : ''}</small></strong></div>
          </article>
          <article className="student-stat-card is-brand">
            <span className="student-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7v5l3 2M16 3h5v5"/></svg>
            </span>
            <div><span>متوسط الدرجات</span><strong>{averageScore ?? '—'}<small>{averageScore != null ? ' درجة' : ''}</small></strong></div>
          </article>
        </section>

        <div className="student-dashboard-grid">
          <aside className="student-journey-card">
            <div className="student-section-heading compact">
              <div><span>مسار الإنجاز</span><h2>أحزابك المقررة</h2></div>
              <span className="student-count-pill">{target} حزباً</span>
            </div>
            {assignedHizbs.length > 0 ? (
              <div className="student-hizb-grid">
                {assignedHizbs.map((hizb) => {
                  const done = passedHizbs.has(hizb.hizbNumber);
                  return <div className={`student-hizb ${done ? 'done' : ''}`} key={hizb.hizbNumber}><span>{hizb.hizbNumber}</span>{done && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m6 12 4 4 8-9"/></svg>}</div>;
                })}
              </div>
            ) : <div className="student-empty-state small">لم تُحدد الأحزاب المقررة بعد.</div>}
            <div className="student-journey-summary">
              <div><span>متبقٍ</span><b>{remaining}</b></div>
              <div><span>جلساتك</span><b>{rawSessions.length}</b></div>
            </div>
          </aside>

          <section className="student-sessions-panel">
            <div className="student-section-heading">
              <div><span>سجل الأداء</span><h2>جلسات التسميع</h2></div>
              {rawSessions.length > 0 && <span className="student-count-pill">{rawSessions.length} جلسة</span>}
            </div>
          {rawSessions.length === 0 ? (
            <div className="student-empty-state">
              <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6 3.5h12v17H6z"/><path d="M9 8h6m-6 4h6"/></svg></span>
              <b>لم تبدأ جلساتك بعد</b>
              <p>ستظهر نتائج التسميع وتفاصيل الرصد هنا فور تسجيل أول جلسة.</p>
            </div>
          ) : (
            <div className="student-sessions-list">
              {rawSessions.map((s, sessionIndex) => (
                <article className="student-session-card" key={s.id}>
                  <div className="student-session-head">
                    <div className="student-session-hizb"><span>الحزب</span><strong>{s.hizbNumber}</strong></div>
                    <div className="student-session-title">
                      <div><b>{sessionIndex === 0 ? 'أحدث جلسة' : 'جلسة تسميع'}</b><span>{fmtDate(s.startedAt)}</span></div>
                      <span className={`student-result-badge ${s.endedAt ? (s.passed ? 'passed' : 'failed') : 'pending'}`}>
                        {s.endedAt ? (s.passed ? 'مجتاز' : 'غير مجتاز') : 'قيد الرصد'}
                      </span>
                    </div>
                  </div>
                  <div className="student-session-metrics">
                    <div><span>الدرجة</span><b className={s.passed ? 'ok' : ''}>{s.score ?? '—'}</b></div>
                    <div><span>الأخطاء</span><b>{s.errors}</b></div>
                    <div><span>التنبيهات</span><b>{s.alerts}</b></div>
                    <div><span>المدة</span><b>{fmtDuration(s.durationSeconds)}</b></div>
                  </div>
                  <div className="student-session-footer">
                    <span>المسمّع: <b>{s.reciterName || '—'}</b></span>
                    <span className="student-marks-hint">
                      {(marksBySession.get(s.id) || []).length > 0
                        ? `${(marksBySession.get(s.id) || []).length} ملاحظات مسجلة`
                        : 'لا توجد ملاحظات مفصلة'}
                    </span>
                  </div>
                  {(marksBySession.get(s.id) || []).length > 0 && (
                    <details className="student-marks-details">
                      <summary>
                        <span className="student-marks-summary-label">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 4h12v16H6z"/><path d="M9 8h6m-6 4h6m-6 4h3"/></svg>
                          {s.recordingMode === 'mushaf' ? 'تفاصيل الرصد' : 'مواضع الملاحظات'}
                          <i>{(marksBySession.get(s.id) || []).length}</i>
                        </span>
                        <span className="student-marks-toggle">
                          عرض التفاصيل
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m8 10 4 4 4-4"/></svg>
                        </span>
                      </summary>
                      <div className="student-marks-inline">
                        {(marksBySession.get(s.id) || []).map((mark, index) => (
                          <div className={`student-mark-row ${mark.type}`} key={`${s.id}-${mark.surah}-${mark.ayah}-${mark.type}-${index}`}>
                            <span>
                              {mark.type === 'error' ? 'خطأ' : 'تنبيه'} · سورة {surahName(mark.surah)} · الآية {mark.ayah}
                            </span>
                            {mark.resolved && (
                              <MarkWordChip
                                words={mark.resolved.words}
                                kind={mark.type === 'error' ? 'error' : 'alert'}
                                truncatedBefore={mark.resolved.truncatedBefore}
                                truncatedAfter={mark.resolved.truncatedAfter}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </article>
              ))}
            </div>
          )}
          </section>
        </div>
      </div>
    </main>
  );
}
