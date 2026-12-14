import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { committees, supervisors } from '@/lib/schema';
import { eq } from 'drizzle-orm';
import RecordFlow from '@/components/RecordFlow';

export const dynamic = 'force-dynamic';

export default async function SupervisorRecordPage() {
  const s = await getSession();
  if (!s || s.role !== 'supervisor' || !s.committeeId || !s.id) return null;
  const [[sup], [com]] = await Promise.all([
    db.select().from(supervisors).where(eq(supervisors.id, s.id)).limit(1),
    s.committeeId === -1 ? Promise.resolve([{ name: 'المتبقين' }]) : db.select({ name: committees.name }).from(committees).where(eq(committees.id, s.committeeId)).limit(1)
  ]);
  return (
    <div className="u-page">
      <RecordFlow committeeName={com?.name} committeeId={s.committeeId} defaultReciterName={sup?.displayName || sup?.username || 'مشرف'} />
    </div>
  );
}
