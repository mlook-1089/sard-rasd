import { NextResponse } from 'next/server';
import { and, asc, eq, gte, isNotNull, isNull, lte, inArray, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { sessions as sessionsTbl, students as studentsTbl, settings } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getNazemCreds } from '@/lib/nazemCreds';
import { newJar, login, postSession, getCompanyStudents } from '@/lib/nazem';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** ناظم يسجّل الوحدات بالأجزاء (1..30). كل جزء = حزبان:
 *   جزء 1 = حزب 1 + حزب 2، جزء 2 = حزب 3 + حزب 4 ... جزء 30 = حزب 59 + حزب 60.
 */
function hizbToJuz(hizbNumber: number): number { return Math.ceil(hizbNumber / 2); }

export type UploadRow = {
  juz: number;
  studentId: number;
  studentName: string | null;
  reciterName: string;
  sessionIds: number[];
  firstHizbSessionId: number | null;
  secondHizbSessionId: number | null;
  startedAt: string | null;
  status?: 'uploaded' | 'skipped' | 'failed';
  message?: string;
  /** سبب التخطّي — يسمح للواجهة بعرض زر «اعتبرها مرفوعة أصلاً» حين يلزم */
  skipReason?: 'unmapped' | 'exceeds-30' | 'mismatch' | 'partial' | 'no-reader';
};

const LOCK_TIMEOUT_MINUTES = 15;

async function acquireLock(): Promise<boolean> {
  // تحديث شرطي: نضع القفل فقط إذا كان فارغاً أو قديماً جداً
  const res: any = await db.execute(sql`
    UPDATE settings
    SET nazem_upload_lock_at = NOW()
    WHERE id = 1
      AND (nazem_upload_lock_at IS NULL
           OR nazem_upload_lock_at < NOW() - INTERVAL '${sql.raw(String(LOCK_TIMEOUT_MINUTES))} minutes')
    RETURNING id
  `);
  const rows = res?.rows || res || [];
  return Array.isArray(rows) ? rows.length > 0 : false;
}

async function releaseLock(): Promise<void> {
  await db.execute(sql`UPDATE settings SET nazem_upload_lock_at = NULL WHERE id = 1`);
}

export async function POST(req: Request) {
  const auth = await requireRole(['admin']);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => ({} as any));
  const dryRun = !!body.dryRun;
  const force = !!body.force;  // وضع قسري: يتجاوز mismatch، ويرفع للفائضين حتى 30 ثم يُقرّ الباقي
  const limit = Math.min(500, Math.max(1, Math.floor(Number(body.limit) || 100)));

  const [s] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  if (!s) return NextResponse.json({ ok: false, error: 'لا توجد إعدادات' }, { status: 500 });
  if (!s.nazemEnabled) return NextResponse.json({ ok: false, error: 'تكامل ناظم معطّل في الإعدادات' }, { status: 400 });
  if (!s.nazemCompanyId) return NextResponse.json({ ok: false, error: 'لم يتم اختيار لجنة ناظم' }, { status: 400 });
  const studentMap = (s.nazemStudentMap || {}) as Record<string, number>;
  const readerMap = (s.nazemReaderMap || {}) as Record<string, number>;
  const defaultReader = s.nazemDefaultReaderId || null;
  const syncState: Record<string, number> = { ...(s.nazemSyncState || {}) };

  const creds = await getNazemCreds();
  if (!creds) return NextResponse.json({ ok: false, error: 'لا توجد بيانات اعتماد محفوظة' }, { status: 400 });

  // ===== 1) القفل — منع تشغيل الرفع من جلستين في نفس الوقت =====
  if (!dryRun) {
    const got = await acquireLock();
    if (!got) {
      return NextResponse.json({
        ok: false,
        error: `هناك عملية رفع جارية بالفعل. انتظر حتى تنتهي أو حتى تمر ${LOCK_TIMEOUT_MINUTES} دقيقة.`
      }, { status: 409 });
    }
  }

  try {
    return await doUpload({
      body, dryRun, force, limit, companyId: s.nazemCompanyId, studentMap, readerMap, defaultReader,
      creds, syncState
    });
  } finally {
    if (!dryRun) await releaseLock();
  }
}

async function doUpload(ctx: {
  body: any;
  dryRun: boolean;
  force: boolean;
  limit: number;
  companyId: number;
  studentMap: Record<string, number>;
  readerMap: Record<string, number>;
  defaultReader: number | null;
  creds: { username: string; password: string };
  syncState: Record<string, number>;
}) {
  const { body, dryRun, force, limit, companyId, studentMap, readerMap, defaultReader, creds, syncState } = ctx;

  // ===== 2) استعلام جلسات الرفع المرشّحة =====
  const where: any[] = [
    isNotNull(sessionsTbl.endedAt),
    eq(sessionsTbl.cancelled, false),
    eq(sessionsTbl.passed, true),
    isNull(sessionsTbl.nazemUploadedAt)
  ];
  if (body.programId) where.push(eq(sessionsTbl.programId, Number(body.programId)));
  if (body.from) {
    const d = new Date(`${body.from}T00:00:00`);
    if (!Number.isNaN(d.getTime())) where.push(gte(sessionsTbl.startedAt, d));
  }
  if (body.to) {
    const d = new Date(`${body.to}T23:59:59`);
    if (!Number.isNaN(d.getTime())) where.push(lte(sessionsTbl.startedAt, d));
  }

  const rows = await db.select({
    id: sessionsTbl.id,
    studentId: sessionsTbl.studentId,
    hizbNumber: sessionsTbl.hizbNumber,
    reciterName: sessionsTbl.reciterName,
    startedAt: sessionsTbl.startedAt,
    studentName: studentsTbl.name
  }).from(sessionsTbl)
    .leftJoin(studentsTbl, eq(sessionsTbl.studentId, studentsTbl.id))
    .where(and(...where))
    .orderBy(asc(sessionsTbl.startedAt));

  // بناء دِلاء (studentId → juz → {first, second})
  type HalfInfo = { id: number; reciterName: string; startedAt: Date };
  type JuzBucket = { first: HalfInfo | null; second: HalfInfo | null; studentName: string | null };
  const byStudent = new Map<number, Map<number, JuzBucket>>();

  for (const r of rows) {
    if (!r.startedAt) continue;
    const juz = hizbToJuz(r.hizbNumber);
    const isFirst = r.hizbNumber === juz * 2 - 1;
    if (!byStudent.has(r.studentId)) byStudent.set(r.studentId, new Map());
    const perJuz = byStudent.get(r.studentId)!;
    if (!perJuz.has(juz)) perJuz.set(juz, { first: null, second: null, studentName: r.studentName });
    const bucket = perJuz.get(juz)!;
    const info: HalfInfo = { id: r.id, reciterName: r.reciterName, startedAt: new Date(r.startedAt) };
    if (isFirst) {
      if (!bucket.first || info.startedAt < bucket.first.startedAt) bucket.first = info;
    } else {
      if (!bucket.second || info.startedAt < bucket.second.startedAt) bucket.second = info;
    }
  }

  type Complete = {
    studentId: number;
    studentName: string | null;
    juz: number;
    first: HalfInfo;
    second: HalfInfo;
    completedAt: Date;
  };
  const complete: Complete[] = [];
  const partial: { studentId: number; studentName: string | null; juz: number; half: HalfInfo; missingHizb: number }[] = [];

  for (const [studentId, perJuz] of byStudent) {
    for (const [juz, bucket] of perJuz) {
      if (bucket.first && bucket.second) {
        const completedAt = bucket.first.startedAt > bucket.second.startedAt ? bucket.first.startedAt : bucket.second.startedAt;
        complete.push({ studentId, studentName: bucket.studentName, juz, first: bucket.first, second: bucket.second, completedAt });
      } else {
        const half = (bucket.first || bucket.second)!;
        const missingHizb = bucket.first ? juz * 2 : juz * 2 - 1;
        partial.push({ studentId, studentName: bucket.studentName, juz, half, missingHizb });
      }
    }
  }
  complete.sort((a, b) => a.completedAt.getTime() - b.completedAt.getTime());
  const toProcess = complete.slice(0, limit);

  // ===== 3) تسجيل الدخول + جلب عدّادات ناظم للطلاب (استدعاء واحد لكل اللجنة) =====
  const jar = newJar();
  try {
    await login(jar, creds.username, creds.password);
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'فشل تسجيل الدخول إلى ناظم' }, { status: 400 });
  }
  // nazemId → current units_count
  const nazemCountMap = new Map<number, number>();
  try {
    const nazemStudents = await getCompanyStudents(jar, companyId);
    for (const st of nazemStudents) {
      nazemCountMap.set(st.id, st.getStudentCurrentRank?.units_count ?? 0);
    }
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: `تعذّر قراءة عدّادات ناظم: ${e?.message || ''}` }, { status: 400 });
  }

  // ===== 4) تقييم كل طالب قبل الرفع =====
  // لكل طالب: هل القيمة في ناظم تتطابق مع آخر ما نعرفه؟
  type StudentPlan = {
    localStudentId: number;
    nazemStudentId: number;
    currentNazemCount: number;
    expectedNazemCount: number | null; // null = أول مرة
    status: 'ok' | 'first-time' | 'mismatch' | 'exceeds-30' | 'unmapped';
    reason?: string;
    /** في وضع force: كم جزءاً يُرفع فعلاً قبل الوصول إلى 30 */
    uploadQuota?: number;
  };
  const studentPlans = new Map<number, StudentPlan>();
  for (const c of toProcess) {
    if (studentPlans.has(c.studentId)) continue;
    const nazemId = studentMap[String(c.studentId)];
    if (!nazemId) {
      studentPlans.set(c.studentId, {
        localStudentId: c.studentId, nazemStudentId: 0,
        currentNazemCount: 0, expectedNazemCount: null,
        status: 'unmapped', reason: 'الطالب غير مربوط بناظم'
      });
      continue;
    }
    const currentCount = nazemCountMap.get(nazemId) ?? 0;
    const lastKnown = syncState[String(nazemId)];
    const studentJuzCount = toProcess.filter((x) => x.studentId === c.studentId).length;

    // --- وضع force: يتجاوز mismatch ويرفع للفائضين حتى 30 ثم يُقرّ الباقي ---
    if (force) {
      const quota = Math.max(0, Math.min(studentJuzCount, 30 - currentCount));
      studentPlans.set(c.studentId, {
        localStudentId: c.studentId, nazemStudentId: nazemId,
        currentNazemCount: currentCount, expectedNazemCount: lastKnown ?? null,
        status: 'ok',
        uploadQuota: quota
      });
      continue;
    }

    // --- الوضع العادي (الحماية الكاملة) ---
    if (currentCount + studentJuzCount > 30) {
      studentPlans.set(c.studentId, {
        localStudentId: c.studentId, nazemStudentId: nazemId,
        currentNazemCount: currentCount, expectedNazemCount: lastKnown ?? null,
        status: 'exceeds-30',
        reason: `ناظم عنده ${currentCount} جزءاً أصلاً لهذا الطالب، ومحاولة إضافة ${studentJuzCount} جزءاً تجعل المجموع ${currentCount + studentJuzCount} > 30 (مستحيل). يعني هذه الأجزاء رُفعت لناظم من قبل عبر طريق آخر — اعتبرها «مرفوعة أصلاً» لإزالتها من قائمة الانتظار بدون إرسال شيء.`
      });
      continue;
    }
    if (lastKnown !== undefined && currentCount !== lastKnown) {
      studentPlans.set(c.studentId, {
        localStudentId: c.studentId, nazemStudentId: nazemId,
        currentNazemCount: currentCount, expectedNazemCount: lastKnown,
        status: 'mismatch',
        reason: `عدّاد ناظم الآن ${currentCount}، لكن آخر ما نعرفه كان ${lastKnown}. تغيّر خارج هذه المنصّة — نتخطّى لحمايتك من التكرار.`
      });
      continue;
    }
    studentPlans.set(c.studentId, {
      localStudentId: c.studentId, nazemStudentId: nazemId,
      currentNazemCount: currentCount, expectedNazemCount: lastKnown ?? null,
      status: lastKnown === undefined ? 'first-time' : 'ok'
    });
  }

  // متتبّع أرقام الأجزاء المرفوعة لكل طالب (لوضع force) — للحصر داخل حصة الرفع
  const uploadedPerStudent = new Map<number, number>();

  // ===== 5) بناء التقرير =====
  const report: UploadRow[] = [];
  for (const c of toProcess) {
    const laterHalf = c.first.startedAt > c.second.startedAt ? c.first : c.second;
    report.push({
      juz: c.juz,
      studentId: c.studentId,
      studentName: c.studentName,
      reciterName: laterHalf.reciterName,
      sessionIds: [c.first.id, c.second.id],
      firstHizbSessionId: c.first.id,
      secondHizbSessionId: c.second.id,
      startedAt: c.completedAt.toISOString()
    });
  }
  for (const p of partial) {
    report.push({
      juz: p.juz,
      studentId: p.studentId,
      studentName: p.studentName,
      reciterName: p.half.reciterName,
      sessionIds: [p.half.id],
      firstHizbSessionId: p.missingHizb === p.juz * 2 ? p.half.id : null,
      secondHizbSessionId: p.missingHizb === p.juz * 2 - 1 ? p.half.id : null,
      startedAt: p.half.startedAt.toISOString(),
      status: 'skipped',
      message: `جزء ناقص — الحزب ${p.missingHizb} لم يُسمَّع نجاحاً بعد`,
      skipReason: 'partial'
    });
  }

  // ===== 6) معاينة أم رفع فعلي؟ =====
  if (dryRun) {
    for (let i = 0; i < toProcess.length; i++) {
      const c = toProcess[i];
      const plan = studentPlans.get(c.studentId)!;
      if (plan.status === 'unmapped') {
        report[i].status = 'skipped'; report[i].message = plan.reason; report[i].skipReason = 'unmapped'; continue;
      }
      if (plan.status === 'exceeds-30') {
        report[i].status = 'skipped'; report[i].message = plan.reason; report[i].skipReason = 'exceeds-30'; continue;
      }
      if (plan.status === 'mismatch') {
        report[i].status = 'skipped'; report[i].message = plan.reason; report[i].skipReason = 'mismatch'; continue;
      }
      // وضع force: اعرض ما سيحدث
      if (force && plan.uploadQuota !== undefined) {
        const usedSoFar = uploadedPerStudent.get(c.studentId) || 0;
        if (usedSoFar >= plan.uploadQuota) {
          report[i].status = 'uploaded';
          report[i].message = `✓ سيُقرّ محلياً (ناظم ممتلئ عند 30 لهذا الطالب)`;
          continue;
        }
        uploadedPerStudent.set(c.studentId, usedSoFar + 1);
      }
      const nReader = readerMap[report[i].reciterName] || defaultReader;
      if (!nReader) {
        report[i].status = 'skipped'; report[i].message = `لا يوجد مسمع ناظم مربوط للاسم «${report[i].reciterName}»`; report[i].skipReason = 'no-reader'; continue;
      }
      report[i].status = 'uploaded';
      report[i].message = `→ ناظم: student=${plan.nazemStudentId}, reader=${nReader}, جزء ${c.juz} (عدّاد ناظم الآن=${plan.currentNazemCount})`;
    }
    return NextResponse.json({ ok: true, dryRun: true, report, summary: buildSummary(report) });
  }

  // ===== 7) الرفع الفعلي =====
  // عدّاد متوقّع لكل طالب أثناء الرفع — يتزايد مع كل POST ناجح
  const runningCount = new Map<number, number>();
  for (const [sid, plan] of studentPlans) {
    runningCount.set(sid, plan.currentNazemCount);
  }

  for (let i = 0; i < toProcess.length; i++) {
    const c = toProcess[i];
    const plan = studentPlans.get(c.studentId)!;
    if (plan.status === 'unmapped' || plan.status === 'exceeds-30' || plan.status === 'mismatch') {
      report[i].status = 'skipped';
      report[i].message = plan.reason!;
      report[i].skipReason = plan.status;
      continue;
    }

    // وضع force: هل بقيت حصة رفع لهذا الطالب؟
    if (force && plan.uploadQuota !== undefined) {
      const usedSoFar = uploadedPerStudent.get(c.studentId) || 0;
      if (usedSoFar >= plan.uploadQuota) {
        // الحصة استُنفدت — أقرّ الجزء محلياً (اعتبره مرفوعاً أصلاً)
        await db.update(sessionsTbl).set({
          nazemUploadedAt: new Date(),
          nazemError: 'إقرار تلقائي: تجاوز سقف 30 في ناظم — رُفع خارج المنصّة'
        }).where(inArray(sessionsTbl.id, [c.first.id, c.second.id]));
        report[i].status = 'uploaded';
        report[i].message = `✓ أُقرّ محلياً (ناظم ممتلئ عند 30 لهذا الطالب — رُفع من قبل عبر طريق آخر)`;
        continue;
      }
    }

    const nReader = readerMap[report[i].reciterName] || defaultReader;
    if (!nReader) {
      report[i].status = 'skipped';
      report[i].message = `لا يوجد مسمع ناظم مربوط للاسم «${report[i].reciterName}»`;
      report[i].skipReason = 'no-reader';
      continue;
    }
    try {
      const res = await postSession(jar, plan.nazemStudentId, nReader, true);
      if (res.ok) {
        const newCount = (runningCount.get(c.studentId) ?? plan.currentNazemCount) + 1;
        runningCount.set(c.studentId, newCount);
        syncState[String(plan.nazemStudentId)] = newCount;
        uploadedPerStudent.set(c.studentId, (uploadedPerStudent.get(c.studentId) || 0) + 1);
        report[i].status = 'uploaded';
        report[i].message = `تم رفع الجزء ${c.juz} (student=${plan.nazemStudentId}, reader=${nReader}, عدّاد ناظم=${newCount})`;
        await db.update(sessionsTbl).set({
          nazemUploadedAt: new Date(),
          nazemError: null
        }).where(inArray(sessionsTbl.id, [c.first.id, c.second.id]));
      } else {
        report[i].status = 'failed';
        report[i].message = res.error;
        await db.update(sessionsTbl).set({
          nazemError: res.error.slice(0, 500)
        }).where(inArray(sessionsTbl.id, [c.first.id, c.second.id]));
        if (res.status === 401 || res.status === 419) {
          try { await login(jar, creds.username, creds.password); } catch { /* ignore */ }
        }
      }
    } catch (e: any) {
      report[i].status = 'failed';
      report[i].message = e?.message || 'استثناء غير متوقع';
      await db.update(sessionsTbl).set({
        nazemError: String(e?.message || '').slice(0, 500)
      }).where(inArray(sessionsTbl.id, [c.first.id, c.second.id]));
    }
  }

  // حفظ حالة المزامنة
  await db.update(settings).set({ nazemSyncState: syncState }).where(eq(settings.id, 1));

  return NextResponse.json({ ok: true, report, summary: buildSummary(report) });
}

function buildSummary(report: UploadRow[]) {
  let uploaded = 0, skipped = 0, failed = 0;
  for (const r of report) {
    if (r.status === 'uploaded') uploaded++;
    else if (r.status === 'skipped') skipped++;
    else if (r.status === 'failed') failed++;
  }
  return { total: report.length, uploaded, skipped, failed };
}
