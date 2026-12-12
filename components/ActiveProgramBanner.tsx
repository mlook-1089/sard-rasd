import { getActiveProgram } from '@/lib/activeProgram';
import ActiveProgramBannerClient from './ActiveProgramBannerClient';

// compact: شارة صغيرة في رأس الجوال (جنب زر القائمة) بدل الشريط الكامل
export default async function ActiveProgramBanner({ compact = false }: { compact?: boolean }) {
  const p = await getActiveProgram();
  if (compact) {
    return (
      <ActiveProgramBannerClient variant={p ? 'brand' : 'bad'} compact title={p ? `البرنامج النشط: ${p.name}` : 'لا يوجد برنامج نشط'}>
        {p ? p.name : 'لا برنامج نشط'}
      </ActiveProgramBannerClient>
    );
  }
  if (!p) {
    return (
      <ActiveProgramBannerClient variant="bad">
        لا يوجد برنامج نشط — راجع <a href="/admin/programs" style={{ color: 'inherit', textDecoration: 'underline' }}>/admin/programs</a>
      </ActiveProgramBannerClient>
    );
  }
  return (
    <ActiveProgramBannerClient variant="brand">
      البرنامج النشط: <b>{p.name}</b>
    </ActiveProgramBannerClient>
  );
}
