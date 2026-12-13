import { NextResponse } from 'next/server';
import { and, asc, eq, gte, isNotNull, isNull, lte, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { sessions as sessionsTbl, students as studentsTbl, settings } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getNazemCreds } from '@/lib/nazemCreds';
import { newJar, login, postSession } from '@/lib/nazem';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** ناظم يسجّل الوحدات بالأجزاء (1..30). كل جزء = حزبان:
 *   جزء 1 = حزب 1 + حزب 2، جزء 2 = حزب 3 + حزب 4 ... جزء 30 = حزب 59 + حزب 60.
 *   لذلك نرفع جزءاً واحداً إلى ناظم كلما اكتمل تسميع حزبيه الاثنين (نجاحاً) عندنا،
 *   ونؤشّر كلتا الجلستين كـ«رُفعت» حتى لا تُرفع مجدداً.
 */
function hizbToJuz(hizbNumber: number): number {
  return Math.ceil(hizbNumber / 2);
}
function juzHizbs(juz: number): [number, number] {
  return [juz * 2 - 1, juz * 2];
}

export type UploadRow = {
  juz: number;
  studentId: number;
  studentName: string | null;
  reciterName: string;
  sessionIds: number[];
  firstHizbSessionId: number | null;
  secondHizbSessionId: number | null;
  startedAt: string | null;   // توقيت آخر جلسة في الجزء
  status?: 'uploaded' | 'skipped' | 'failed';
  message?: string;
};

/**
 * body (كله اختياري):
 *   {
 *     programId?: number,
 *     from?: 'YYYY-MM-DD',       // على startedAt
 *     to?: 'YYYY-MM-DD',
 *     dryRun?: boolean,          // true: معاينة بلا رفع
 *     limit?: number             // أقصى عدد أجزاء للرفع (الافتراضي 100)
 *   }
 * ملاحظة: جميع الأجزاء المرفوعة لازم تكون ناجحة الحزبين. لا يُرفع جزء ناقص.
 */
export async function POST(req: Request) {
  const auth = await requireRole(['admin']);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => ({} as any));
  const dryRun = !!body.dryRun;
  const limit = Math.min(500, Math.max(1, Math.floor(Number(body.limit) || 100)));

  const [s] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  if (!s) return NextResponse.json({ ok: false, error: 'لا توجد إعدادات' }, { status: 500 });
  if (!s.nazemEnabled) {
    return NextResponse.json({ ok: false, error: 'تكامل ناظم معطّل في الإعدادات' }, { status: 400 });
  }
  if (!s.nazemCompanyId) {
    return NextResponse.json({ ok: false, error: 'لم يتم اختيار لجنة ناظم' }, { status: 400 });
  }
  const studentMap = (s.nazemStudentMap || {}) as Record<string, number>;
  const readerMap = (s.nazemReaderMap || {}) as Record<string, number>;
  const defaultReader = s.nazemDefaultReaderId || null;

  const creds = await getNazemCreds();
  if (!creds) return NextResponse.json({ ok: false, error: 'لا توجد بيانات اعتماد محفوظة' }, { status: 400 });

  // كل الجلسات الناجحة غير المرفوعة بعد (داخل نطاق التاريخ إن وُجد).
  // نحتاج هذه لنعرف أي الأجزاء اكتمل حزباها.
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

  // بناء خريطة (studentId → juz → {first, second})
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
    // لو تكرّرت جلسات لنفس الحزب، نأخذ الأقدم (أول جلسة ناجحة) للحفاظ على ترتيب التسميع
    if (isFirst) {
      if (!bucket.first || info.startedAt < bucket.first.startedAt) bucket.first = info;
    } else {
      if (!bucket.second || info.startedAt < bucket.second.startedAt) bucket.second = info;
    }
  }

  // بناء قائمة الأجزاء المكتملة (كلا الحزبين) — بترتيب زمني يستند لآخر حزب اكتمل في الجزء
  type Complete = {
    studentId: number;
    studentName: string | null;
    juz: number;
    first: HalfInfo;
    second: HalfInfo;
    completedAt: Date;
  };
  const complete: Complete[] = [];
  // كذلك الأجزاء الناقصة (نصف فقط) — نعرضها كـ«متخطّاة» في التقرير حتى يعرف المدير سبب عدم الرفع
  type Partial = {
    studentId: number;
    studentName: string | null;
    juz: number;
    half: HalfInfo;
    missingHizb: number; // رقم الحزب الناقص
  };
  const partial: Partial[] = [];

  for (const [studentId, perJuz] of byStudent) {
    for (const [juz, bucket] of perJuz) {
      if (bucket.first && bucket.second) {
        const completedAt = bucket.first.startedAt > bucket.second.startedAt
          ? bucket.first.startedAt : bucket.second.startedAt;
        complete.push({
          studentId,
          studentName: bucket.studentName,
          juz,
          first: bucket.first,
          second: bucket.second,
          completedAt
        });
      } else {
        const half = (bucket.first || bucket.second)!;
        const missingHizb = bucket.first ? juz * 2 : juz * 2 - 1;
        partial.push({
          studentId,
          studentName: bucket.studentName,
          juz,
          half,
          missingHizb
        });
      }
    }
  }
  // رتّب المكتملة زمنياً — مهم لأن ناظم يزيد العدّاد مع كل رفع
  complete.sort((a, b) => a.completedAt.getTime() - b.completedAt.getTime());

  // اقطع عند السقف
  const toProcess = complete.slice(0, limit);

  // بناء التقرير: مكتملة أولاً ثم الناقصة
  const report: UploadRow[] = [];
  for (const c of toProcess) {
    // اختر اسم المسمع من جلسة الحزب الثاني (آخر ما اكتمل)؛ لو قيمتها غائبة استخدم الأول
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
      message: `جزء ناقص — الحزب ${p.missingHizb} لم يُسمَّع نجاحاً بعد`
    });
  }

  if (dryRun) {
    for (let i = 0; i < toProcess.length; i++) {
      const c = toProcess[i];
      const nStudent = studentMap[String(c.studentId)];
      if (!nStudent) { report[i].status = 'skipped'; report[i].message = 'الطالب غير مربوط بناظم'; continue; }
      const nReader = readerMap[report[i].reciterName] || defaultReader;
      if (!nReader) { report[i].status = 'skipped'; report[i].message = `لا يوجد مسمع ناظم مربوط للاسم «${report[i].reciterName}»`; continue; }
      report[i].status = 'uploaded';
      report[i].message = `→ ناظم: student=${nStudent}, reader=${nReader}, جزء ${c.juz}`;
    }
    return NextResponse.json({ ok: true, dryRun: true, report, summary: buildSummary(report) });
  }

  // تسجيل الدخول مرة واحدة
  const jar = newJar();
  try {
    await login(jar, creds.username, creds.password);
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'فشل تسجيل الدخول إلى ناظم' }, { status: 400 });
  }

  // الرفع المتسلسل — جزء واحد لكل POST
  for (let i = 0; i < toProcess.length; i++) {
    const c = toProcess[i];
    const nStudent = studentMap[String(c.studentId)];
    if (!nStudent) {
      report[i].status = 'skipped';
      report[i].message = 'الطالب غير مربوط بناظم';
      continue;
    }
    const nReader = readerMap[report[i].reciterName] || defaultReader;
    if (!nReader) {
      report[i].status = 'skipped';
      report[i].message = `لا يوجد مسمع ناظم مربوط للاسم «${report[i].reciterName}»`;
      continue;
    }
    try {
      const res = await postSession(jar, nStudent, nReader, true);
      if (res.ok) {
        report[i].status = 'uploaded';
        report[i].message = `تم رفع الجزء ${c.juz} (student=${nStudent}, reader=${nReader})`;
        // أشّر الحزبين كلاهما كمرفوعَين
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
