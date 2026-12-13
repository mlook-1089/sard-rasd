import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/require';
import { newJar, login, getCompanies } from '@/lib/nazem';
import { getNazemCreds, saveNazemCreds } from '@/lib/nazemCreds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * اختبار اتصال ناظم. Body (اختياري):
 *   { username, password, save?: boolean }
 * إن لم يُرسل، يستخدم ما هو محفوظ في app_secrets.
 * الرد: { ok, companies: [{id,name}] } أو { ok:false, error }.
 */
export async function POST(req: Request) {
  const auth = await requireRole(['admin']);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => ({} as any));
  let username = (body.username || '').trim();
  let password = (body.password || '').trim();

  if (!username || !password) {
    const stored = await getNazemCreds();
    if (!stored) return NextResponse.json({ ok: false, error: 'لا توجد بيانات اعتماد محفوظة' }, { status: 400 });
    username = stored.username;
    password = stored.password;
  }

  const jar = newJar();
  try {
    await login(jar, username, password);
    const companies = await getCompanies(jar);
    if (body.save) await saveNazemCreds(username, password);
    return NextResponse.json({ ok: true, companies });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'فشل الاتصال بناظم' }, { status: 400 });
  }
}
