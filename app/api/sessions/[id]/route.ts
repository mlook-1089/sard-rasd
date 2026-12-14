import { supervisorOwnsSession } from '@/lib/leftover';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sessionMarks, sessions } from '@/lib/schema';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { computeScore, finalizeScore, getGrading } from '@/lib/grading';
import { actorName } from '@/lib/actor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type MushafMark = { surah: number; ayah: number; type: 'error' | 'alert'; word?: string | null };

function normalizeMarks(raw: unknown): MushafMark[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.flatMap((item): MushafMark[] => {
    if (!item || typeof item !== 'object') return [];
    const mark = item as Record<string, unknown>;
    const surah = Math.floor(Number(mark.surah));
    const ayah = Math.floor(Number(mark.ayah));
    const type = mark.type === 'error' || mark.type === 'alert' ? mark.type : null;
    if (!type || surah < 1 || surah > 114 || ayah < 1) return [];
    // الكلمة المحددة «صفحة:سطر:مقطع:كلمة» (اختيارية)
    const word = typeof mark.word === 'string' && /^[0-9:]{1,40}$/.test(mark.word) ? mark.word : null;
    return [{ surah, ayah, type, word }];
  }).slice(0, 500);
}

/** End or edit a session. Body:
 *   action: 'end'    → { errors, alerts }      finalize
 *   action: 'cancel' → cancel in-flight session
 *   action: 'edit'   → { errors, alerts, hizbNumber? } (admin/supervisor-of-committee)
 */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const id = Math.max(0, Math.floor(Number(params.id) || 0));
  if (!id) return NextResponse.json({ error: 'invalid id' }, { status: 400 });
  const [row] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
  if (!row) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const b = await req.json();
  const g = await getGrading();

  if (b.action === 'end' || b.action === 'cancel') {
    // Any role that owns this session can end/cancel it. For reciter we don't gate by deviceTag here;
    // the reciter UI should only expose actions for its own in-flight session.
    // إذا انحفظ التسميع في الجوال والنت طايح ثم ارتفع لاحقًا، نعتمد وقت انتهائه الفعلي.
    const now = new Date();
    const clientEnd = b.action === 'end' && b.endedAt ? new Date(b.endedAt) : null;
    const endedAt = clientEnd && !isNaN(clientEnd.getTime()) &&
      clientEnd.getTime() <= now.getTime() && clientEnd.getTime() >= new Date(row.startedAt).getTime()
      ? clientEnd
      : now;
    const computedDuration = Math.max(0, Math.floor((endedAt.getTime() - new Date(row.startedAt).getTime()) / 1000));
    const durationSeconds = b.durationSeconds !== undefined
      ? Math.max(0, Math.floor(Number(b.durationSeconds) || 0))
      : computedDuration;

    if (b.action === 'cancel') {
      // Permissions: admin can cancel any session; supervisor can cancel
      // sessions in THEIR committee only; reciter can cancel any session they
      // see in their UI (the UI already scopes by device/owner).
      if (session.role === 'supervisor' && !(await supervisorOwnsSession(session.committeeId, row))) {
        return NextResponse.json({ error: 'forbidden' }, { status: 403 });
      }
      // Idempotent: cancelling an already-cancelled or finalized session is a no-op.
      if (row.cancelled || row.endedAt) {
        return NextResponse.json({ ok: true, alreadyClosed: true });
      }
      const cancelledBy =
        session.role === 'admin' ? `admin:${await actorName(session)}` :
        session.role === 'supervisor' ? `supervisor:${session.id ?? ''}` :
        session.role === 'reciter' ? 'reciter' :
        session.role;
      const cancelReason =
        session.role === 'admin' ? 'manual-admin' :
        session.role === 'supervisor' ? 'manual-supervisor' :
        session.role === 'reciter' ? 'manual-reciter' :
        'manual';
      await db.update(sessions).set({
        cancelled: true,
        endedAt,
        durationSeconds,
        cancelReason,
        cancelledBy,
        cancelledAt: endedAt
      }).where(eq(sessions.id, id));
      return NextResponse.json({ ok: true });
    }

    // الجلسة اللي ألغيت تلقائيًّا (نوم الجوال فيوقف النبض، أو سباق بدايتين) نرجّعها
    // عند الإنهاء الفعلي، ما دام لا يوجد جلسة حية بديلة لنفس الطالب، ولا تسميع ناجح
    // لنفس الحزب في نفس البرنامج. اللي ألغاها شخص بإرادته (manual-*) تبقى ملغاة.
    if (row.cancelled) {
      const reason = row.cancelReason || '';
      const isAutoCancel = reason.startsWith('auto-');
      if (!isAutoCancel) {
        return NextResponse.json({ error: 'هذه الجلسة تم إلغاؤها ولا يمكن اعتمادها' }, { status: 409 });
      }
      // هل لنفس الطالب جلسة أخرى حية (مفتوحة وغير ملغاة) الآن؟
      const [otherOpen] = await db.select({ id: sessions.id })
        .from(sessions)
        .where(and(
          eq(sessions.studentId, row.studentId),
          eq(sessions.cancelled, false),
          isNull(sessions.endedAt),
          ne(sessions.id, id)
        ))
        .limit(1);
      if (otherOpen) {
        return NextResponse.json({
          error: 'هذه الجلسة أُلغيت تلقائيًا، ويوجد الآن جلسة أخرى مفتوحة لنفس الطالب — لا يمكن استعادتها'
        }, { status: 409 });
      }
      // هل تم اجتياز نفس الحزب في نفس البرنامج من جلسة أخرى؟
      if (row.programId) {
        const [otherPassed] = await db.select({ id: sessions.id })
          .from(sessions)
          .where(and(
            eq(sessions.studentId, row.studentId),
            eq(sessions.hizbNumber, row.hizbNumber),
            eq(sessions.programId, row.programId),
            eq(sessions.cancelled, false),
            eq(sessions.passed, true),
            ne(sessions.id, id)
          ))
          .limit(1);
        if (otherPassed) {
          return NextResponse.json({
            error: 'تم اجتياز هذا الحزب لهذا الطالب في جلسة أخرى — لا داعي لاستعادة هذه الجلسة'
          }, { status: 409 });
        }
      }
      // رجّع الجلسة: احذف أثر الإلغاء ثم أكمل كأنها جلسة طبيعية.
      await db.update(sessions).set({
        cancelled: false,
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        endedAt: null,
        durationSeconds: null,
        score: null,
        passed: null
      }).where(eq(sessions.id, id));
      row.cancelled = false;
      row.endedAt = null;
      row.score = null;
      row.passed = null;
    }
    if (row.endedAt && row.score !== null) {
      return NextResponse.json({ ok: true, score: row.score, passed: row.passed });
    }

    const marks = normalizeMarks(b.marks);
    const useMarkTotals = row.recordingMode === 'mushaf' && marks !== null;
    const errors = useMarkTotals
      ? marks.filter((mark) => mark.type === 'error').length
      : Math.max(0, Math.floor(Number(b.errors ?? row.errors) || 0));
    const alerts = useMarkTotals
      ? marks.filter((mark) => mark.type === 'alert').length
      : Math.max(0, Math.floor(Number(b.alerts ?? row.alerts) || 0));
    const rawScore = computeScore(g.total, g.errDeduct, g.alertDeduct, errors, alerts);
    const { score, passed } = finalizeScore(rawScore, g.pass, g.failScore);
    if (marks) {
      await db.delete(sessionMarks).where(eq(sessionMarks.sessionId, id));
      if (marks.length > 0) {
        await db.insert(sessionMarks).values(marks.map((mark) => ({
          sessionId: id,
          surah: mark.surah,
          ayah: mark.ayah,
          type: mark.type,
          word: mark.word ?? null
        })));
      }
    }
    await db.update(sessions).set({ endedAt, durationSeconds, errors, alerts, score, passed }).where(eq(sessions.id, id));
    return NextResponse.json({ ok: true, score, passed });
  }

  if (b.action === 'edit') {
    // Permissions: admin always; supervisor within their committee; reciter only for sessions recorded from their own device.
    if (session.role === 'supervisor' && !(await supervisorOwnsSession(session.committeeId, row))) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }
    // المسمّع يعدّل ما رصده هو فقط: الجلسة لازم تكون مرصودة من نفس جهازه
    // (الجلسات القديمة بلا جهاز: بنفس اسم المسمّع).
    if (session.role === 'reciter') {
      const tag = String(b.deviceTag || '').trim();
      const name = String(b.reciterName || '').trim();
      const mine = row.deviceTag ? !!tag && row.deviceTag === tag : !!name && row.reciterName === name;
      if (!mine) {
        return NextResponse.json({ error: 'لا يمكنك تعديل جلسة رصدها مسمّع آخر — اطلب من المشرف' }, { status: 403 });
      }
    }
    const errors = Math.max(0, Math.floor(Number(b.errors ?? row.errors) || 0));
    const alerts = Math.max(0, Math.floor(Number(b.alerts ?? row.alerts) || 0));
    const rawScore = computeScore(g.total, g.errDeduct, g.alertDeduct, errors, alerts);
    const { score, passed } = finalizeScore(rawScore, g.pass, g.failScore);
    const patch: any = { errors, alerts, score, passed, editedBy: await actorName(session), editedAt: new Date() };
    if (b.hizbNumber !== undefined && session.role === 'admin') {
      const hn = Math.max(0, Math.floor(Number(b.hizbNumber) || 0));
      if (hn >= 1 && hn <= 60) patch.hizbNumber = hn;
    }
    if (b.durationSeconds !== undefined && session.role === 'admin') {
      patch.durationSeconds = Math.max(0, Math.floor(Number(b.durationSeconds) || 0));
    }
    await db.update(sessions).set(patch).where(eq(sessions.id, id));
    return NextResponse.json({ ok: true, score, passed });
  }

  return NextResponse.json({ error: 'unknown action' }, { status: 400 });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const id = Number(params.id);
  const [row] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
  if (!row) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (session.role === 'supervisor' && !(await supervisorOwnsSession(session.committeeId, row))) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  if (session.role === 'reciter') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  await db.delete(sessions).where(eq(sessions.id, id));
  return NextResponse.json({ ok: true });
}
