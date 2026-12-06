import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sessions } from '@/lib/schema';
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { GRACE_START_MS, STALE_PING_MS } from '@/lib/sessionLiveness';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Daily safety-net sweep for Vercel Hobby. Immediate stale-session cleanup also
 * runs in the session creation and live-session endpoints.
 * Marks any open, non-cancelled session as cancelled when:
 *   - last_ping_at is older than STALE_PING_MS, OR
 *   - last_ping_at is NULL and started_at is older than GRACE_START_MS
 *
 * Idempotent and side-effect-free on live sessions. In practice the inline
 * cleanup in POST /api/sessions catches 99% of cases; this endpoint exists
 * only to prevent the "live sessions" panel from showing ghosts when nobody
 * is actively starting new sessions for a while.
 *
 * Vercel's cron invoker attaches `Authorization: Bearer <CRON_SECRET>`. If
 * CRON_SECRET is unset (self-hosted / local), the endpoint is open — callers
 * can set it in Vercel env vars to lock it down.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get('authorization') || '';
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
  }

  const now = new Date();
  const stalePing = new Date(now.getTime() - STALE_PING_MS);
  const graceStart = new Date(now.getTime() - GRACE_START_MS);

  const stale = await db.select({
    id: sessions.id,
    startedAt: sessions.startedAt
  }).from(sessions).where(and(
    isNull(sessions.endedAt),
    eq(sessions.cancelled, false),
    or(
      lt(sessions.lastPingAt, stalePing),
      and(isNull(sessions.lastPingAt), lt(sessions.startedAt, graceStart))
    )!
  ));

  for (const s of stale) {
    const durationSeconds = Math.max(0, Math.floor((now.getTime() - new Date(s.startedAt).getTime()) / 1000));
    await db.update(sessions).set({
      cancelled: true,
      endedAt: now,
      durationSeconds,
      cancelReason: 'auto-stale',
      cancelledBy: 'system',
      cancelledAt: now
    }).where(eq(sessions.id, s.id));
  }

  return NextResponse.json({ ok: true, cancelled: stale.length });
}
