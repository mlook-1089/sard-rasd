'use client';
import { useEffect, useState } from 'react';

// Back arrow shown only when the portal was opened from the admin
// «تسجيل الأجزاء» page (link carries ?back=1), as on the central exams site.
export default function TeacherBack() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      const has = new URLSearchParams(location.search).has('back');
      if (has) sessionStorage.setItem('sard:back', '1');
      if (has || sessionStorage.getItem('sard:back') === '1') {
        setShow(true);
        if (has) history.replaceState(history.state, '', location.pathname);
      }
    } catch {}
  }, []);

  if (!show) return null;
  return (
    <button
      type="button"
      aria-label="رجوع"
      onClick={() => {
        if (history.length > 1 && document.referrer.startsWith(location.origin)) history.back();
        else location.href = '/admin/registration';
      }}
      style={{ flex: 'none', display: 'grid', placeItems: 'center', width: 34, height: 34, marginInlineEnd: -4, border: 0, borderRadius: 10, background: 'none', color: 'var(--ink2)', cursor: 'pointer' }}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
    </button>
  );
}
