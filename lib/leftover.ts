import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { settings, students } from '@/lib/schema';

/** لجنة المتبقين الوهمية */
export const LEFTOVER_ID = -1;

/** هل الطالب داخل قائمة المتبقين الحالية (للمشرف المسؤول عنها)؟ */
export async function inLeftoverList(studentId: number): Promise<boolean> {
  const [s] = await db.select({ list: settings.leftoverList, on: settings.leftoverEnabled }).from(settings).where(eq(settings.id, 1)).limit(1);
  return !!s?.on && ((s.list as number[]) || []).includes(studentId);
}

/** المشرف يتعامل مع جلسة: لجنته، أو مشرف المتبقين والطالب في القائمة */
export async function supervisorOwnsSession(sessionCommitteeId: number | undefined | null, row: { committeeId: number | null; studentId: number }) {
  if (sessionCommitteeId === LEFTOVER_ID) return inLeftoverList(row.studentId);
  return sessionCommitteeId === row.committeeId;
}

export async function studentCommittee(studentId: number): Promise<number | null> {
  const [st] = await db.select({ c: students.committeeId }).from(students).where(eq(students.id, studentId)).limit(1);
  return st?.c ?? null;
}
