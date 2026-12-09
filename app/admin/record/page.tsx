import { adminName } from '@/lib/actor';
import AdminRecord from './AdminRecord';

export const dynamic = 'force-dynamic';

export default function AdminRecordPage() {
  return <AdminRecord name={adminName() || 'المدير'} />;
}
