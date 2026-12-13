import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { settings, students as studentsTbl, sessions as sessionsTbl } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getNazemCreds } from '@/lib/nazemCreds';
import { newJar, login, getCompanyStudents, getCompanyReaders, normalizeArabic } from '@/lib/nazem';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * يسجّل دخولاً إلى ناظم ثم يُعيد قوائم:
 *   - nazemStudents + nazemReaders للجنة المحفوظة
 *   - localStudents (معرفاتنا + الاسم + nazem_id المحفوظ)
 *   - distinctReciterNames (قيم reciter_name الموجودة في الجلسات غير المرفوعة بعد)
 *   - suggestedStudentMap + suggestedReaderMap (مقارنة أسماء مطبّعة)
 */
export async function GET() {
  const auth = await requireRole(['admin']);
  if (!auth.ok) return auth.res;

  const [s] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  if (!s?.nazemCompanyId) {
    return NextResponse.json({ ok: false, error: 'اختر لجنة ناظم أولاً' }, { status: 400 });
  }
  const creds = await getNazemCreds();
  if (!creds) return NextResponse.json({ ok: false, error: 'لا توجد بيانات اعتماد محفوظة' }, { status: 400 });

  const jar = newJar();
  let nazemStudents: any[] = [];
  let nazemReaders: any[] = [];
  try {
    await login(jar, creds.username, creds.password);
    [nazemStudents, nazemReaders] = await Promise.all([
      getCompanyStudents(jar, s.nazemCompanyId),
      getCompanyReaders(jar, s.nazemCompanyId)
    ]);
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'فشل جلب القوائم من ناظم' }, { status: 400 });
  }

  const localStudents = await db.select({
    id: studentsTbl.id, name: studentsTbl.name, nationalId: studentsTbl.nationalId
  }).from(studentsTbl);

  const distinctReciterRows = await db
    .selectDistinct({ name: sessionsTbl.reciterName })
    .from(sessionsTbl);
  const distinctReciterNames = distinctReciterRows
    .map((r) => r.name)
    .filter((n): n is string => Boolean(n && n.trim()));

  // اقتراح تطابق الأسماء
  const nazemStudentIdx = new Map<string, number>();
  for (const st of nazemStudents) {
    const key = normalizeArabic(st.full_name || `${st.first_name || ''} ${st.last_name || ''}`);
    if (key && !nazemStudentIdx.has(key)) nazemStudentIdx.set(key, st.id);
  }
  const suggestedStudentMap: Record<string, number> = {};
  for (const ls of localStudents) {
    const key = normalizeArabic(ls.name);
    const found = nazemStudentIdx.get(key);
    if (found) suggestedStudentMap[String(ls.id)] = found;
  }

  const nazemReaderIdx = new Map<string, number>();
  for (const r of nazemReaders) {
    const key = normalizeArabic(r.name);
    if (key && !nazemReaderIdx.has(key)) nazemReaderIdx.set(key, r.id);
  }
  const suggestedReaderMap: Record<string, number> = {};
  for (const name of distinctReciterNames) {
    const key = normalizeArabic(name);
    const found = nazemReaderIdx.get(key);
    if (found) suggestedReaderMap[name] = found;
  }

  return NextResponse.json({
    ok: true,
    nazemStudents: nazemStudents.map((st) => ({
      id: st.id,
      name: st.full_name || `${st.first_name || ''} ${st.last_name || ''}`.trim(),
      className: st.class_name,
      rank: st.getStudentCurrentRank?.rank_name,
      unitsCount: st.getStudentCurrentRank?.units_count
    })),
    nazemReaders: nazemReaders.map((r) => ({ id: r.id, name: r.name })),
    localStudents,
    distinctReciterNames,
    suggestedStudentMap,
    suggestedReaderMap,
    currentStudentMap: (s.nazemStudentMap as Record<string, number>) || {},
    currentReaderMap: (s.nazemReaderMap as Record<string, number>) || {}
  });
}
