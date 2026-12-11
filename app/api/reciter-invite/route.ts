import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/require';
import { signReciterInvite } from '@/lib/reciterInvite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET → { url, expiresAt } for the QR code. A supervisor always gets their own committee;
// the admin passes ?committeeId=.
export async function GET(req: Request) {
  const g = await requireRole(['admin', 'supervisor']);
  if (!g.ok) return g.res;
  const asked = Number(new URL(req.url).searchParams.get('committeeId'));
  const committeeId = g.session.role === 'supervisor' ? g.session.committeeId : asked;
  if (!committeeId || !Number.isInteger(committeeId)) {
    return NextResponse.json({ error: 'اللجنة مطلوبة' }, { status: 400 });
  }
  const { token, expiresAt } = await signReciterInvite(committeeId);
  const origin = new URL(req.url).origin;
  return NextResponse.json(
    { url: `${origin}/join/${token}`, expiresAt, committeeId },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
