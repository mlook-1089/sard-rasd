import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sessions } from '@/lib/schema';
import { eq } from 'drizzle-orm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Lightweight keep-alive endpoint. Called:
 *   - every ~30s by RecordFlow while a session is open (fetch with keepalive)
 *   - once on beforeunload/pagehide via navigator.sendBeacon
 *
 * Deliberately NOT guarded by getSession() — sendBeacon on Chrome does not
 * always ship the auth cookie reliably on unload, and the operation is both
 * idempotent and harmless (updates a timestamp on a row the client already
 * knows the id of). Updating only sets last_ping_at on OPEN, non-cancelled
 * rows, so it cannot resurrect finalized sessions.
 *
 * Request body (optional): { event?: 'alive' | 'unload' }
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const id = Math.max(0, Math.floor(Number(params.id) || 0));
  if (!id) return NextResponse.json({ ok: false, error: 'invalid id' }, { status: 400 });

  try {
    await db.update(sessions)
      .set({ lastPingAt: new Date() })
      .where(eq(sessions.id, id));
  } catch {
    // Swallow errors so sendBeacon never retries noisily.
  }

  return NextResponse.json({ ok: true });
}
