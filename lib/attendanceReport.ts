import { db } from './db';
import { attendance, circles, committees, students } from './schema';
import { eq } from 'drizzle-orm';
import { getActiveProgram } from './activeProgram';

/**
 * تقرير الحضور بين الحلقات، للبرنامج النشط وللطلاب المعتمدين فقط (نفس طلاب تقرير «الغائبون»).
 * - حاضر  onTime: انحضّر في وقت التأخر أو قبله (أو ما فيه وقت تأخر محدد).
 * - متأخر late  : انحضّر بعده، وينحسب نصف حضور.
 * - غائب  absent، و unset = ما انسجل حضوره لسا (ما ينحسب حاضر).
 * نسبة الحضور = (حاضر + ½ متأخر) ÷ عدد الطلاب.
 */
export type AttendanceState = 'present' | 'late' | 'absent' | 'unset';
export type AttendanceStudent = { id: number; name: string; circleId: number | null; circleName: string; committeeName: string; state: AttendanceState; time: string; at: string | null };
export type AttendanceCount = { total: number; onTime: number; late: number; absent: number; unset: number; pct: number };
export type CircleAttendance = AttendanceCount & { id: number; name: string; teacherName: string };

const riyadh = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hour12: false });

export function countAttendance(list: { state: AttendanceState }[]): AttendanceCount {
  const n = (st: AttendanceState) => list.filter((s) => s.state === st).length;
  const total = list.length, onTime = n('present'), late = n('late');
  return { total, onTime, late, absent: n('absent'), unset: n('unset'), pct: total ? Math.round(((onTime + late / 2) / total) * 1000) / 10 : 0 };
}

export async function loadAttendanceReport() {
  const program = await getActiveProgram();
  const lateTime = program?.lateTime ?? null;
  const [studs, atts, circleRows] = await Promise.all([
    db.select({ id: students.id, name: students.name, circleId: students.circleId, circleName: circles.name, committeeName: committees.name })
      .from(students)
      .leftJoin(circles, eq(students.circleId, circles.id))
      .leftJoin(committees, eq(students.committeeId, committees.id))
      .where(eq(students.status, 'active')),
    program
      ? db.select({ sid: attendance.studentId, status: attendance.status, at: attendance.updatedAt }).from(attendance).where(eq(attendance.programId, program.id))
      : Promise.resolve([]),
    db.select({ id: circles.id, name: circles.name, teacherName: circles.teacherName }).from(circles)
  ]);

  const att = new Map(atts.map((a) => [a.sid, a]));
  const list: AttendanceStudent[] = studs.map((s) => {
    const a = att.get(s.id);
    const time = a?.status === 'present' && a.at ? riyadh.format(a.at) : '';
    const state: AttendanceState = a?.status === 'present' ? (lateTime && time > lateTime ? 'late' : 'present') : a?.status === 'absent' ? 'absent' : 'unset';
    return { id: s.id, name: s.name, circleId: s.circleId, circleName: s.circleName || 'بدون حلقة', committeeName: s.committeeName || '', state, time, at: time && a?.at ? a.at.toISOString() : null };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  const rows: CircleAttendance[] = circleRows
    .map((c) => ({ id: c.id, name: c.name, teacherName: c.teacherName || '', ...countAttendance(list.filter((s) => s.circleId === c.id)) }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.pct - a.pct || b.total - a.total || a.name.localeCompare(b.name, 'ar'));

  return { hasActiveProgram: Boolean(program), lateTime, total: countAttendance(list), circles: rows, students: list };
}
