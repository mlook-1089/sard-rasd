import HonorClient from './HonorClient';
import { getHonorData } from '@/lib/honorData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// أول تحميل يستخدم نفس دالة الـ API، فما تتغير الأرقام بعد أول تحديث
async function getHonorInitialData() {
  try {
    return await getHonorData();
  } catch {
    return null;
  }
}

export default async function HonorBoard() {
  const initialData = await getHonorInitialData();
  return <HonorClient initialData={initialData} />;
}
