/**
 * Session-liveness policy.
 *
 * A recitation session is considered LIVE when all of:
 *   - ended_at IS NULL
 *   - cancelled = false
 *   - (last_ping_at > now() - STALE_PING_MS) OR (last_ping_at IS NULL AND started_at > now() - GRACE_START_MS)
 *
 * The grace period on started_at covers the window between session creation and
 * the first client heartbeat (~30s). Legacy sessions created before this
 * feature also have last_ping_at = NULL; a hard upper bound of HARD_STALE_MS on
 * started_at guarantees they never stay "live" forever.
 *
 * All cleanup paths (session POST, /api/sessions/live GET, cron sweep) use
 * these same constants, so there is one source of truth.
 */
export const HEARTBEAT_INTERVAL_MS = 30_000;
// الجوال يوقف النبض إذا قفلت شاشته أو تحوّل لتطبيق ثاني، فنعطيه مهلة كافية
export const STALE_PING_MS = 10 * 60_000;      // 10 minutes without a ping → dead
export const GRACE_START_MS = 3 * 60_000;      // first 3 min after start, before any ping lands
export const HARD_STALE_MS = 2 * 60 * 60_000;  // 2 hours absolute ceiling (legacy)

export type SessionLikeRow = {
  startedAt: Date | string;
  lastPingAt?: Date | string | null;
};

/** Return true if a session row (open, not cancelled) still counts as live. */
export function isSessionLive(row: SessionLikeRow, nowMs: number = Date.now()): boolean {
  const startMs = new Date(row.startedAt).getTime();
  if (nowMs - startMs >= HARD_STALE_MS) return false;
  if (row.lastPingAt) {
    const pingMs = new Date(row.lastPingAt).getTime();
    return nowMs - pingMs < STALE_PING_MS;
  }
  // No ping yet — honour the start-time grace window.
  return nowMs - startMs < GRACE_START_MS;
}
