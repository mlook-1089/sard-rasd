import { NextResponse } from 'next/server';
import { setSessionCookie } from '@/lib/auth';
import { readReciterInvite } from '@/lib/reciterInvite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Opened by scanning a supervisor's QR code: signs this phone in as a reciter and opens the
// reciter setup with the committee chosen. An expired or altered link goes to the login screen.
export async function GET(req: Request, { params }: { params: { token: string } }) {
  const invite = await readReciterInvite(params.token);
  if (!invite) return NextResponse.redirect(new URL('/?invite=expired', req.url));
  await setSessionCookie({ role: 'reciter' });
  return NextResponse.redirect(new URL(`/reciter?c=${invite.committeeId}`, req.url));
}
