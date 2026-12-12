import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sessions, students, committees } from '@/lib/schema';
import { and, eq, isNull, or, gt } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { GRACE_START_MS, STALE_PING_MS } from '@/lib/sessionLiveness';
import { getGrading } from '@/lib/grading';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const scope = url.searchParams.get('scope') || 'all';

  const now = Date.now();
  const stalePingCutoff = new Date(now - STALE_PING_MS);
  const graceStartCutoff = new Date(now - GRACE_START_MS);

  // A session is live when it is open, not cancelled, AND either:
  //   - last_ping_at is recent, OR
  //   - last_ping_at is NULL but started_at is still within the grace window
  const where = [
    isNull(sessions.endedAt),
    eq(sessions.cancelled, false),
    or(
      gt(sessions.lastPingAt, stalePingCutoff),
      and(isNull(sessions.lastPingAt), gt(sessions.startedAt, graceStartCutoff))
    )!
  ];
  if (scope === 'mine' && session.role === 'supervisor' && session.committeeId) {
    where.push(eq(sessions.committeeId, session.committeeId));
  }

  // الألوان في اللوحة (أخضر → برتقالي → أحمر) تتبع إعدادات «دقائق البطء/التعثر»
  const g = await getGrading();
  const thresholds = { slowSec: g.slow * 60, stuckSec: g.stuck * 60 };

  const rows = await db
    .select({
      id: sessions.id,
      hizbNumber: sessions.hizbNumber,
      reciterName: sessions.reciterName,
      deviceTag: sessions.deviceTag,
      startedAt: sessions.startedAt,
      lastPingAt: sessions.lastPingAt,
      committeeId: sessions.committeeId,
      studentName: students.name,
      committeeName: committees.name
    })
    .from(sessions)
    .leftJoin(students, eq(sessions.studentId, students.id))
    .leftJoin(committees, eq(sessions.committeeId, committees.id))
    .where(and(...where));

  return NextResponse.json({ rows, thresholds });
}
