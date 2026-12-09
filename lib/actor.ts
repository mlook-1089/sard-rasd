import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { supervisors } from '@/lib/schema';
import type { Session } from '@/lib/auth';

/** اسم المدير يُكتب مرة على كل جهاز ويبقى في كوكي لا تمسحه «تسجيل الخروج». */
export const ADMIN_NAME_COOKIE = 'sard_admin_name';

export function adminName(): string {
  const raw = cookies().get(ADMIN_NAME_COOKIE)?.value;
  if (!raw) return '';
  try { return decodeURIComponent(raw).trim().slice(0, 40); } catch { return ''; }
}

/** من سوّى العملية: اسم المدير على جهازه، أو اسم المشرف من حسابه. */
export async function actorName(s: Session): Promise<string> {
  if (s.role === 'admin') return adminName() || 'المدير';
  if (s.role === 'supervisor' && s.id) {
    const [sup] = await db.select({ dn: supervisors.displayName, un: supervisors.username })
      .from(supervisors).where(eq(supervisors.id, s.id)).limit(1);
    return sup?.dn?.trim() || sup?.un?.trim() || 'مشرف';
  }
  if (s.role === 'reciter') return 'المسمّع';
  return s.role;
}
