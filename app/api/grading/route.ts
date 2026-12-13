import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getGrading } from '@/lib/grading';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Grading rules from the admin settings, for the live score on the recording screen. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const g = await getGrading();
  return NextResponse.json(
    { total: g.total, pass: g.pass, errDeduct: g.errDeduct, alertDeduct: g.alertDeduct, failScore: g.failScore, unreadScore: g.unreadScore },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
