import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { committees } from '@/lib/schema';
import ReciterQR from '@/components/ReciterQR';

export const dynamic = 'force-dynamic';

export default async function SupervisorQrPage() {
  const s = await getSession();
  if (!s || s.role !== 'supervisor') redirect('/');
  if (!s.committeeId) {
    return <div className="u-page"><div className="u-note bad">لم يتم تعيين لجنة لحسابك بعد. يرجى التواصل مع الإدارة.</div></div>;
  }
  const [c] = await db.select().from(committees).where(eq(committees.id, s.committeeId)).limit(1);
  return (
    <div className="u-page" style={{ maxWidth: 520, marginInline: 'auto', paddingTop: 18 }}>
      <ReciterQR committeeName={c?.name} />
    </div>
  );
}
