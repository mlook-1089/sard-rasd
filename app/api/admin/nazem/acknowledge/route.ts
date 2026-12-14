import { NextResponse } from 'next/server';
import { and, asc, eq, isNotNull, isNull, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { sessions as sessionsTbl } from '@/lib/schema';
import { requireRole } from '@/lib/require';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * «اعتبرها مرفوعة أصلاً» — تُؤشِّر جلسات (أو كل جلسات طالب) في قاعدة بياناتنا
 * كـ«مرفوعة» بدون إرسال أي POST إلى ناظم.
 * تُستخدم للحالات التي رُفعت فيها الأجزاء إلى ناظم عبر طريق آخر
 * (نظام مركزي قديم، إدخال يدوي في ناظم، إلخ).
 *
 * body (أحد الخيارين):
 *   { sessionIds: number[] }           — جلسات محددة
 *   { studentIds: number[] }           — كل جلسات هؤلاء الطلاب غير المرفوعة
 *   reason?: string (اختياري، للتوثيق)
 */
export async function POST(req: Request) {
  const auth = await requireRole(['admin']);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => ({} as any));
  const reason = (body.reason || 'إقرار يدوي: مرفوعة خارج المنصّة').toString().slice(0, 200);

  const sessionIds: number[] = Array.isArray(body.sessionIds)
    ? body.sessionIds.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
    : [];
  const studentIds: number[] = Array.isArray(body.studentIds)
    ? body.studentIds.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
    : [];

  if (sessionIds.length === 0 && studentIds.length === 0) {
    return NextResponse.json({ ok: false, error: 'لم يُحدَّد شيء' }, { status: 400 });
  }

  let targets: number[] = [];

  if (sessionIds.length > 0) {
    targets = [...sessionIds];
  }

  if (studentIds.length > 0) {
    // كل جلسات ناجحة غير ملغاة غير مرفوعة لهؤلاء الطلاب
    const rows = await db.select({ id: sessionsTbl.id })
      .from(sessionsTbl)
      .where(and(
        inArray(sessionsTbl.studentId, studentIds),
        eq(sessionsTbl.passed, true),
        eq(sessionsTbl.cancelled, false),
        isNotNull(sessionsTbl.endedAt),
        isNull(sessionsTbl.nazemUploadedAt)
      ));
    for (const r of rows) targets.push(r.id);
  }

  if (targets.length === 0) {
    return NextResponse.json({ ok: true, markedCount: 0 });
  }

  await db.update(sessionsTbl).set({
    nazemUploadedAt: new Date(),
    nazemError: reason
  }).where(inArray(sessionsTbl.id, targets));

  return NextResponse.json({ ok: true, markedCount: targets.length });
}
