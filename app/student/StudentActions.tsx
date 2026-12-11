'use client';
import { useRouter } from 'next/navigation';

export default function StudentActions() {
  const router = useRouter();

  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    router.push('/student/login');
    router.refresh();
  }

  function openCertificate() {
    router.push('/student/certificate');
  }

  return (
    <div className="student-header-actions">
      <button onClick={openCertificate} className="student-header-button certificate" aria-label="عرض الشهادة">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
        <span>الشهادة</span>
      </button>
      <button onClick={logout} className="student-header-button logout" aria-label="تسجيل الخروج">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 8l4 4m0 0-4 4m4-4H9m3 9H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/></svg>
        <span>خروج</span>
      </button>
    </div>
  );
}
