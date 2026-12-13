import { unstable_noStore as noStore } from 'next/cache';
import { db } from '@/lib/db';
import { circles, students, studentHizbs, sessions, settings, attendance, committees } from '@/lib/schema';
import { and, eq, sql, inArray, isNotNull } from 'drizzle-orm';
import { TeacherPortalClient, type TeacherStudentRow } from './HizbsEditor';
import BrandLogo from '@/components/BrandLogo';
import { getActiveProgram } from '@/lib/activeProgram';
import { daysUntil, hijriMonthDay, hijriSlash, isRegistrationClosed, isValidDeadline, weekdayAr, whenLabel } from '@/lib/registration';
import TeacherBack from './TeacherBack';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

type PageProps = { params: { token: string } };

function parseRevoked(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
    } catch {
      return [];
    }
  }
  return [];
}

export default async function TeacherPortal({ params }: PageProps) {
  noStore();
  const token = (params.token || '').trim();
  const [circle] = token
    ? await db.select().from(circles).where(eq(circles.linkToken, token)).limit(1)
    : [];
  const revoked = circle ? parseRevoked(circle.revokedTokens) : [];

  if (!token || !circle || circle.linkToken !== token || revoked.includes(token)) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: 'var(--bg)' }}>
        <div className="u-card" style={{ maxWidth: 420, textAlign: 'center' }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--bad)', marginBottom: 8 }}>رابط غير صالح أو منتهي</h1>
          <p className="u-muted" style={{ marginBottom: 16 }}>يرجى التواصل مع إدارة المجمع للحصول على رابط جديد.</p>
          <a href="/" className="u-btn u-btn-p" style={{ textDecoration: 'none', minHeight: 44 }}>العودة لتسجيل الدخول</a>
        </div>
      </main>
    );
  }

  const [set] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  const waTemplate = set?.whatsappTemplate ??
    'السلام عليكم\nتقرير الطالب {name}\nالمنجز: {memorized} / {hizbs}\nالأخطاء: {errors} | التنبيهات: {alerts}\nنسبة الإنجاز: {completion}%';

  const studs = await db.select().from(students).where(eq(students.circleId, circle.id)).orderBy(students.id);

  const program = await getActiveProgram();
  const deadline = program?.registrationDeadline || null;
  const registration = deadline && isValidDeadline(deadline)
    ? {
        closed: isRegistrationClosed(deadline),
        label: `${weekdayAr(deadline)} ${hijriMonthDay(deadline)}`,
        weekday: weekdayAr(deadline),
        md: hijriMonthDay(deadline),
        left: whenLabel(daysUntil(deadline)),
        days: daysUntil(deadline)
      }
    : null;
  const examIso = program?.examDate || null;
  const exam = examIso && isValidDeadline(examIso) && daysUntil(examIso) >= 0
    ? { date: hijriSlash(examIso), left: whenLabel(daysUntil(examIso)) }
    : null;
  const attendanceMap = new Map<number, 'present' | 'absent' | 'unset'>();
  if (program && studs.length > 0) {
    const studIds = studs.map((s) => s.id);
    const attRows = await db
      .select({ studentId: attendance.studentId, status: attendance.status })
      .from(attendance)
      .where(and(eq(attendance.programId, program.id), inArray(attendance.studentId, studIds)));
    for (const row of attRows) {
      attendanceMap.set(row.studentId, (row.status as any) || 'unset');
    }
  }

  const comRows = await db.select({ id: committees.id, name: committees.name }).from(committees);
  const comName = new Map(comRows.map((c) => [c.id, c.name]));
  const rows: TeacherStudentRow[] = [];

  // Two queries for the whole circle instead of two per student.
  const ids = studs.map((s) => s.id);
  const [hzRows, aggRows, bestRows] = ids.length
    ? await Promise.all([
        db.select().from(studentHizbs).where(inArray(studentHizbs.studentId, ids)),
        db.select({
          studentId: sessions.studentId,
          // المرصود = الأحزاب التي قُرئت وحُسبت لها نتيجة (مجتاز أو راسب)، بلا تكرار
          memorized: sql<number>`COUNT(DISTINCT CASE WHEN ${sessions.passed} IS NOT NULL THEN ${sessions.hizbNumber} END)`,
          errors: sql<number>`COALESCE(SUM(${sessions.errors}), 0)`,
          alerts: sql<number>`COALESCE(SUM(${sessions.alerts}), 0)`,
          scoredCount: sql<number>`COUNT(DISTINCT CASE WHEN ${sessions.score} IS NOT NULL THEN ${sessions.hizbNumber} END)`
        })
          .from(sessions)
          .where(and(inArray(sessions.studentId, ids), eq(sessions.cancelled, false)))
          .groupBy(sessions.studentId),
        // أفضل درجة لكل حزب لكل طالب — نجمعها ونقسم على الهدف
        // ليُحسب الحزب غير المقروء = صفر في النسبة
        db.select({
          studentId: sessions.studentId,
          hizbNumber: sessions.hizbNumber,
          bestScore: sql<number>`MAX(${sessions.score})`
        })
          .from(sessions)
          .where(and(inArray(sessions.studentId, ids), eq(sessions.cancelled, false), isNotNull(sessions.score)))
          .groupBy(sessions.studentId, sessions.hizbNumber)
      ])
    : [[], [], []];
  const hzBy = new Map<number, typeof hzRows>();
  for (const h of hzRows) hzBy.set(h.studentId, [...(hzBy.get(h.studentId) || []), h]);
  const aggBy = new Map(aggRows.map((a) => [a.studentId, a]));
  const bestSumBy = new Map<number, number>();
  for (const b of bestRows) {
    if (b.bestScore == null) continue;
    bestSumBy.set(b.studentId, (bestSumBy.get(b.studentId) ?? 0) + Number(b.bestScore));
  }

  for (const s of studs) {
    const hs = hzBy.get(s.id) || [];
    const hizbsSet = hs.map((r) => r.hizbNumber).sort((a, b) => a - b);
    const mandatoryHizbs = Array.from(new Set([...(s.examHizbs || []), ...hs.filter((r) => r.isMandatory).map((r) => r.hizbNumber)])).sort((a, b) => a - b);
    const agg = aggBy.get(s.id);
    const target = hizbsSet.length;
    const memorized = Number(agg?.memorized ?? 0);
    const errors = Number(agg?.errors ?? 0);
    const alerts = Number(agg?.alerts ?? 0);
    const scoredCount = Number(agg?.scoredCount ?? 0);
    // النسبة = مجموع أفضل درجات الأحزاب ÷ الهدف (الحزب غير المقروء = 0)
    const bestSum = bestSumBy.get(s.id) ?? 0;
    const avgScore = target > 0 ? Math.round((bestSum / target) * 10) / 10 : 0;
    const completion = target > 0 ? Math.round((memorized / target) * 100) : 0;
    const effectiveStatus =
      target === 0
        ? 'waiting_hizbs'
        : s.committeeId
          ? 'active'
          : s.status === 'active'
            ? 'active'
            : 'waiting_committee';

    rows.push({
      id: s.id,
      name: s.name,
      nationalId: s.nationalId,
      parentPhone: s.parentPhone,
      committeeId: s.committeeId,
      committeeName: s.committeeId ? comName.get(s.committeeId) ?? null : null,
      status: effectiveStatus,
      hizbsSet,
      mandatoryHizbs,
      hizbsLocked: s.hizbsLocked,
      target,
      memorized,
      errors,
      alerts,
      completion,
      avgScore,
      scoredCount,
      attendance: attendanceMap.get(s.id) || 'unset'
    });
  }

  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <header style={{ background: 'var(--card)', borderBottom: '1px solid var(--line)' }}>
        <div style={{ maxWidth: 1120, margin: '0 auto', padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <TeacherBack />
          <BrandLogo className="brand-logo-topbar" src={set?.logoUrl || null} />
          <div>
            <h1 style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>بوابة المعلم</h1>
            <p className="u-muted" style={{ margin: 0, fontSize: 12 }}>
              حلقة {circle.name}{circle.teacherName ? ` · ${circle.teacherName}` : ''}
            </p>
          </div>
        </div>
      </header>

      <TeacherPortalClient
        token={token}
        circleName={circle.name}
        waTemplate={waTemplate}
        initialRows={rows}
        hasActiveProgram={!!program}
        activeProgramName={program?.name || null}
        registration={registration}
        exam={exam}
      />
    </main>
  );
}
