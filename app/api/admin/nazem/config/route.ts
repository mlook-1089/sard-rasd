import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { settings } from '@/lib/schema';
import { requireRole } from '@/lib/require';
import { getNazemCreds, saveNazemCreds, clearNazemCreds } from '@/lib/nazemCreds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireRole(['admin']);
  if (!auth.ok) return auth.res;
  const [s] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  const creds = await getNazemCreds();
  return NextResponse.json({
    enabled: s?.nazemEnabled || false,
    companyId: s?.nazemCompanyId || null,
    defaultReaderId: s?.nazemDefaultReaderId || null,
    studentMap: s?.nazemStudentMap || {},
    readerMap: s?.nazemReaderMap || {},
    hasCredentials: !!creds,
    username: creds?.username || '',
    syncStateCount: Object.keys((s?.nazemSyncState || {}) as Record<string, number>).length,
    uploadLockActive: !!s?.nazemUploadLockAt
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(['admin']);
  if (!auth.ok) return auth.res;
  const body = await req.json().catch(() => ({} as any));

  const patch: Record<string, any> = { updatedAt: new Date() };
  if (typeof body.enabled === 'boolean') patch.nazemEnabled = body.enabled;
  if (body.companyId === null) patch.nazemCompanyId = null;
  else if (Number.isFinite(Number(body.companyId))) patch.nazemCompanyId = Number(body.companyId);
  if (body.defaultReaderId === null) patch.nazemDefaultReaderId = null;
  else if (Number.isFinite(Number(body.defaultReaderId))) patch.nazemDefaultReaderId = Number(body.defaultReaderId);
  if (body.studentMap && typeof body.studentMap === 'object') {
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(body.studentMap as Record<string, any>)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) clean[String(k)] = n;
    }
    patch.nazemStudentMap = clean;
  }
  if (body.readerMap && typeof body.readerMap === 'object') {
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(body.readerMap as Record<string, any>)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) clean[String(k)] = n;
    }
    patch.nazemReaderMap = clean;
  }

  if (typeof body.username === 'string' && typeof body.password === 'string' && body.username && body.password) {
    await saveNazemCreds(body.username.trim(), body.password);
  } else if (body.clearCredentials) {
    await clearNazemCreds();
  }

  // إعادة ضبط حالة المزامنة — بعدها سيتعامل الرفع مع كل طالب كأنه «أول مرة»
  // ويعتمد عدّاد ناظم الحالي خط أساس. يُستخدم إذا تم تعديل خارج المنصّة عمداً.
  if (body.resetSyncState) {
    patch.nazemSyncState = {};
  }

  await db.update(settings).set(patch).where(eq(settings.id, 1));
  return NextResponse.json({ ok: true });
}
