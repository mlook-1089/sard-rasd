import { SignJWT, jwtVerify } from 'jose';

// A reciter invite is what a supervisor's QR code carries: a signed, short-lived link that signs
// the scanning phone in as a reciter with the committee already chosen, so nobody has to type or
// pass around the shared reciter password. It has no `role` claim, so it can never be used as a
// session cookie itself.
const TTL = '12h';

function key(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET is missing or too short');
  return new TextEncoder().encode(s);
}

export async function signReciterInvite(committeeId: number): Promise<{ token: string; expiresAt: number }> {
  const token = await new SignJWT({ inv: 'reciter', c: committeeId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(TTL)
    .sign(key());
  const { payload } = await jwtVerify(token, key());
  return { token, expiresAt: (payload.exp as number) * 1000 };
}

export async function readReciterInvite(token: string): Promise<{ committeeId: number } | null> {
  try {
    const { payload } = await jwtVerify(token, key());
    if (payload.inv !== 'reciter' || typeof payload.c !== 'number') return null;
    return { committeeId: payload.c };
  } catch {
    return null;
  }
}
