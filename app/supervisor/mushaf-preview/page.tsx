'use client';
import { useEffect, useState } from 'react';
import MushafPreviewPage from '@/app/admin/mushaf-preview/page';

// The supervisor can recite too: reuse the reciter's mushaf, seeding its setup
// from the supervisor's open session.
export default function SupervisorMushafPreviewPage() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const act = JSON.parse(localStorage.getItem('rasd_active_session') || 'null');
      const cur = JSON.parse(localStorage.getItem('sard_reciter_setup') || '{}');
      if (act?.committeeId && String(cur.committeeId || '') !== String(act.committeeId)) {
        localStorage.setItem('sard_reciter_setup', JSON.stringify({ committeeId: String(act.committeeId), name: cur.name || 'المشرف' }));
      }
    } catch {}
    setReady(true);
  }, []);
  return ready ? <MushafPreviewPage /> : null;
}
