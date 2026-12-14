import { createHmac, timingSafeEqual } from 'crypto';

// A reciter invite is what a supervisor's QR code carries: a signed, short-lived link that signs
// the scanning phone in as a reciter with the committee already chosen, so nobody has to type or
// pass around the shared reciter password.
// It is kept short on purpose («3.mxyz12.<22 chars>») so the QR code has few, large squares and
// scans easily from a distance. It is not a JWT, so it can never pass as a session cookie.
const TTL_SECONDS = 12 * 60 * 60;

function sig(committeeId: number, exp: number): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET is missing or too short');
  return createHmac('sha256', s).update(`rinv:${committeeId}:${exp}`).digest('base64url').slice(0, 22);
}

export async function signReciterInvite(committeeId: number): Promise<{ token: string; expiresAt: number }> {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  return { token: `${committeeId}.${exp.toString(36)}.${sig(committeeId, exp)}`, expiresAt: exp * 1000 };
}

export async function readReciterInvite(token: string): Promise<{ committeeId: number } | null> {
  const m = /^(-?\d{1,6})\.([0-9a-z]{1,10})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const committeeId = Number(m[1]);
  const exp = parseInt(m[2], 36);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
  const want = Buffer.from(sig(committeeId, exp));
  const got = Buffer.from(m[3]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { committeeId };
}
