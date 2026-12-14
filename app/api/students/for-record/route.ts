import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { students, studentHizbs, sessions, attendance, circles, committees, settings } from '@/lib/schema';
import { and, asc, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { getActiveProgramId } from '@/lib/activeProgram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Returns active students for a committee, plus for each one:
 *   assignedHizbs (from studentHizbs), recitedHizbs (completed passed sessions),
 *   remainingHizbs = assigned - recited, hizbResults (latest result per hizb),
 *   circleName, and attendanceStatus ('present' | 'absent' | 'unset').
 */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s || !['admin', 'supervisor', 'reciter'].includes(s.role)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  let committeeId: number | undefined;
  if (s.role === 'supervisor') committeeId = s.committeeId ?? undefined;
  else {
    const raw = Math.floor(Number(url.searchParams.get('committeeId')) || 0);
    committeeId = raw === -1 ? -1 : Math.max(0, raw) || undefined;
  }
  // لجنة المتبقين (-1): كل طالب باقي له أحزاب من كل اللجان، بلا تحضير.
  // القائمة ثابتة: اللي يخلّص يبقى ظاهر لين يحدّثها المدير
  const leftover = committeeId === -1;
  let hiddenIds: number[] = [];
  let listIds = new Set<number>();
  if (leftover) {
    const [st] = await db.select({ on: settings.leftoverEnabled, hidden: settings.leftoverHidden, list: settings.leftoverList }).from(settings).where(eq(settings.id, 1)).limit(1);
    if (!st?.on) return NextResponse.json({ students: [] });
    hiddenIds = (st.hidden as number[]) || [];
    listIds = new Set((st.list as number[]) || []);
  }
  if (!committeeId) return NextResponse.json({ error: 'اللجنة مطلوبة' }, { status: 400 });

  const activeProgramId = await getActiveProgramId();

  const sts = await db.select({
    id: students.id,
    name: students.name,
    level: students.level,
    circleId: students.circleId,
    circleName: circles.name
  })
    .from(students)
    .leftJoin(circles, eq(students.circleId, circles.id))
    .where(leftover ? eq(students.status, 'active') : and(eq(students.committeeId, committeeId), eq(students.status, 'active')));
  const comNames = new Map<number, string>();
  if (leftover) {
    for (const c of await db.select({ id: committees.id, name: committees.name, cid: students.id }).from(students).innerJoin(committees, eq(committees.id, students.committeeId)).where(eq(students.status, 'active'))) comNames.set(c.cid, c.name);
  }

  // Fetch attendance records for the active program
  const attMap = new Map<number, 'present' | 'absent' | 'unset'>();
  const attTime = new Map<number, string>();
  if (activeProgramId) {
    const attRows = await db.select({
      studentId: attendance.studentId,
      status: attendance.status,
      updatedAt: attendance.updatedAt
    }).from(attendance).where(eq(attendance.programId, activeProgramId));
    for (const r of attRows) {
      const st = r.status === 'present' || r.status === 'absent' ? r.status : 'unset';
      attMap.set(r.studentId, st);
      if (r.updatedAt) attTime.set(r.studentId, new Date(r.updatedAt).toISOString());
    }
  }

  // Fetch currently active (in-progress) sessions across all students (< 2 hours old)
  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  const openRows = await db.select({
    id: sessions.id,
    studentId: sessions.studentId,
    hizbNumber: sessions.hizbNumber,
    reciterName: sessions.reciterName,
    deviceTag: sessions.deviceTag,
    startedAt: sessions.startedAt
  }).from(sessions).where(and(eq(sessions.cancelled, false), isNull(sessions.endedAt)));

  const activeSessionMap = new Map<number, {
    id: number;
    hizbNumber: number;
    reciterName: string;
    deviceTag: string | null;
    startedAt: string;
  }>();
  for (const r of openRows) {
    const startedMs = new Date(r.startedAt).getTime();
    if (startedMs > twoHoursAgo && !activeSessionMap.has(r.studentId)) {
      activeSessionMap.set(r.studentId, {
        id: r.id,
        hizbNumber: r.hizbNumber,
        reciterName: r.reciterName,
        deviceTag: r.deviceTag ?? null,
        startedAt: new Date(r.startedAt).toISOString()
      });
    }
  }

  type HizbResult = {
    sessionId: number;
    score: number;
    passed: boolean;
    errors: number;
    alerts: number;
    reciterName: string;
    startedAt: string;
    durationSeconds: number | null;
    editedBy: string | null;
    editedAt: string | null;
  };

  const out: {
    id: number;
    name: string;
    level: string | null;
    circleName: string | null;
    assigned: number[];
    recited: number[];
    remaining: number[];
    memorized: number;
    target: number;
    hizbResults: Record<number, HizbResult>;
    attendanceStatus: 'present' | 'absent' | 'unset';
    attendedAt: string | null;
    activeSession: {
      id: number;
      hizbNumber: number;
      reciterName: string;
      deviceTag: string | null;
      startedAt: string;
    } | null;
  }[] = [];

  // Two queries for the whole committee instead of two per student.
  const stIds = sts.map((st) => st.id);
  const completedWhere: any[] = [
    inArray(sessions.studentId, stIds.length ? stIds : [-1]),
    isNotNull(sessions.endedAt),
    isNotNull(sessions.score),
    eq(sessions.cancelled, false)
  ];
  if (activeProgramId) {
    completedWhere.push(or(eq(sessions.programId, activeProgramId), isNull(sessions.programId)));
  }
  const [allAssigned, allCompleted] = stIds.length
    ? await Promise.all([
        db.select().from(studentHizbs).where(inArray(studentHizbs.studentId, stIds)),
        db.select({
          id: sessions.id,
          studentId: sessions.studentId,
          h: sessions.hizbNumber,
          score: sessions.score,
          passed: sessions.passed,
          errors: sessions.errors,
          alerts: sessions.alerts,
          reciterName: sessions.reciterName,
          startedAt: sessions.startedAt,
          durationSeconds: sessions.durationSeconds,
          editedBy: sessions.editedBy,
          editedAt: sessions.editedAt
        })
          .from(sessions)
          .where(and(...completedWhere))
          .orderBy(asc(sessions.id))
      ])
    : [[], []];

  for (const st of sts) {
    const assigned = allAssigned.filter((r) => r.studentId === st.id)
      .map((r) => r.hizbNumber)
      .sort((a, b) => a - b);

    const completedRows = allCompleted.filter((r) => r.studentId === st.id);

    const hizbResults: Record<number, HizbResult> = {};
    for (const r of completedRows) {
      const prev = hizbResults[r.h];
      // Passed result stays unless overwritten by a newer passed result; otherwise latest attempt is shown
      if (!prev || !prev.passed || r.passed) {
        hizbResults[r.h] = {
          sessionId: r.id,
          score: Number(r.score ?? 0),
          passed: Boolean(r.passed),
          errors: Number(r.errors ?? 0),
          alerts: Number(r.alerts ?? 0),
          reciterName: r.reciterName,
          startedAt: new Date(r.startedAt).toISOString(),
          durationSeconds: r.durationSeconds ?? null,
          editedBy: r.editedBy ?? null,
          editedAt: r.editedAt ? new Date(r.editedAt).toISOString() : null
        };
      }
    }

    // المنجز = كل حزب له نتيجة (مجتاز أو راسب) — نفس تعريف lib/progress
    const recited = Object.keys(hizbResults).map(Number);
    const remaining = assigned.filter((h) => !recited.includes(h)).sort((a, b) => a - b);
    if (leftover && (hiddenIds.includes(st.id) || !listIds.has(st.id))) continue;
    const attendanceStatus = attMap.get(st.id) ?? 'unset';
    // المتبقون: الغائب لا يظهر في الرصد إطلاقًا
    if (leftover && attendanceStatus === 'absent') continue;
    const activeSession = activeSessionMap.get(st.id) ?? null;

    out.push({
      id: st.id,
      name: st.name,
      level: st.level,
      circleName: leftover ? [st.circleName, comNames.get(st.id)].filter(Boolean).join(' · ') || null : st.circleName ?? null,
      assigned,
      recited,
      remaining,
      memorized: recited.length,
      target: assigned.length,
      hizbResults,
      attendanceStatus,
      attendedAt: attendanceStatus === 'present' ? attTime.get(st.id) ?? null : null,
      activeSession
    });
  }

  // Sort 'present' students first, then 'unset', then 'absent'
  const statusOrder: Record<'present' | 'unset' | 'absent', number> = {
    present: 0,
    unset: 1,
    absent: 2
  };
  // الحاضرون أولًا (الأبكر حضورًا فوق)، ثم غير المحدد، ثم الغائبون
  out.sort((a, b) => (statusOrder[a.attendanceStatus] ?? 1) - (statusOrder[b.attendanceStatus] ?? 1)
    || (a.attendedAt && b.attendedAt ? a.attendedAt.localeCompare(b.attendedAt) : 0));

  return NextResponse.json({ students: out });
}
