import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sessions, settings } from '@/lib/schema';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import { requireRole } from '@/lib/require';
import { hash, passwordCollides } from '@/lib/auth';
import { normalizeLevelGroups } from '@/lib/levelGroups';
import { recalcActiveProgramScores } from '@/lib/grading';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  if (!row) return NextResponse.json({ error: 'missing settings' }, { status: 500 });
  const { adminPasswordHash, reciterPasswordHash, ...pub } = row;
  return NextResponse.json({ settings: pub });
}

export async function PATCH(req: Request) {
  const g = await requireRole(['admin']);
  if (!g.ok) return g.res;
  const b = await req.json();
  const patch: any = {};
  for (const f of [
    'institutionName', 'logoUrl', 'subLogoUrl', 'loginImageUrl', 'certificateBgUrl',
    'honorLabels', 'whatsappTemplate'
  ] as const) {
    if (f in b) patch[f] = b[f];
  }
  if ('levelGroups' in b) {
    if (!Array.isArray(b.levelGroups)) {
      return NextResponse.json({ error: 'صيغة مجموعات المستويات غير صحيحة' }, { status: 400 });
    }
    const groups = normalizeLevelGroups(b.levelGroups);
    if (groups.length > 50 || groups.some((group) => group.name.length > 80 || group.levels.length > 100)) {
      return NextResponse.json({ error: 'تجاوزت مجموعات المستويات الحد المسموح' }, { status: 400 });
    }
    patch.levelGroups = groups;
  }
  // Numeric fields: clamp to non-negative integers via Math.max(0, Math.floor(Number(val) || 0)).
  for (const f of [
    'totalScore', 'passThreshold', 'failScore', 'unreadScore', 'errorDeduction', 'alertDeduction',
    'slowSessionMinutes', 'stuckSessionMinutes'
  ] as const) {
    if (f in b) {
      const val = b[f];
      const n = Math.max(0, Math.floor(Number(val) || 0));
      patch[f] = n;
    }
  }
  // درجة الغائب: فاضية (null) = نفس درجة الحزب اللي ما رُصد
  if ('absentScore' in b) {
    patch.absentScore = b.absentScore === null || b.absentScore === '' ? null : Math.max(0, Math.floor(Number(b.absentScore) || 0));
  }
  // Sanity: pass threshold cannot exceed totalScore, وfailScore لا يتجاوزه كذلك
  if ('totalScore' in patch || 'passThreshold' in patch || 'failScore' in patch) {
    const [cur] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
    const effectiveTotal = 'totalScore' in patch ? patch.totalScore : (cur?.totalScore ?? 100);
    const effectivePass = 'passThreshold' in patch ? patch.passThreshold : (cur?.passThreshold ?? 0);
    const effectiveFail = 'failScore' in patch ? patch.failScore : (cur?.failScore ?? 50);
    if (effectivePass > effectiveTotal) {
      patch.passThreshold = effectiveTotal;
    }
    if (effectiveFail > effectiveTotal) {
      patch.failScore = effectiveTotal;
    }
  }
  if (b.adminPassword) {
    const col = await passwordCollides(b.adminPassword, { kind: 'admin' });
    if (col) return NextResponse.json({ error: 'كلمة مرور المدير مستخدمة بالفعل' }, { status: 409 });
    patch.adminPasswordHash = await hash(b.adminPassword);
  }
  if (b.reciterPassword) {
    const col = await passwordCollides(b.reciterPassword, { kind: 'reciter' });
    if (col) return NextResponse.json({ error: 'كلمة مرور المسمع مستخدمة بالفعل' }, { status: 409 });
    patch.reciterPasswordHash = await hash(b.reciterPassword);
  }
  patch.updatedAt = new Date();
  await db.update(settings).set(patch).where(eq(settings.id, 1));

  // لما تتغير قيمة failScore نُحدّث كل الجلسات الراسبة سابقاً حتى تتوحّد مع القيمة الجديدة.
  if ('failScore' in patch) {
    await db.update(sessions)
      .set({ score: patch.failScore })
      .where(and(
        eq(sessions.passed, false),
        eq(sessions.cancelled, false),
        isNotNull(sessions.endedAt),
        ne(sessions.score, patch.failScore)
      ));
  }

  // أي تعديل في الدرجة الكلية أو حد النجاح أو درجة الراسب أو الخصومات يتطبق على كل نتائج البرنامج
  if (['totalScore', 'passThreshold', 'failScore', 'errorDeduction', 'alertDeduction'].some((k) => k in patch)) {
    const recalculated = await recalcActiveProgramScores();
    return NextResponse.json({ ok: true, recalculated });
  }

  return NextResponse.json({ ok: true });
}
