'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** أول مرة يدخل المدير من جهاز: يكتب اسمه، ويبقى محفوظ على الجهاز سنة. */
export default function AdminNameGate() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const v = name.trim();
    if (!v) return;
    setSaving(true);
    document.cookie = `sard_admin_name=${encodeURIComponent(v.slice(0, 40))}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    router.refresh();
  }

  return (
    <div className="ang" role="dialog" aria-modal="true" aria-label="اسم المدير">
      <style dangerouslySetInnerHTML={{ __html: `
        .ang { position: fixed; inset: 0; z-index: 200; display: grid; place-items: center; padding: 20px; background: rgba(11,59,92,.55); backdrop-filter: blur(3px); animation: angIn .25s ease-out; }
        .ang form { width: 100%; max-width: 360px; background: var(--card); border-radius: 18px; padding: 22px 18px 18px; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
        .ang h2 { margin: 0 0 4px; font-size: 18px; font-weight: 800; color: var(--ink); }
        .ang p { margin: 0 0 14px; font-size: 13px; color: var(--ink3); line-height: 1.6; }
        .ang .u-input { width: 100%; height: 46px; box-sizing: border-box; font-size: 16px; margin-bottom: 12px; }
        @keyframes angIn { from { opacity: 0; } }
      ` }} />
      <form onSubmit={save}>
        <h2>ما اسمك؟</h2>
        <p>يُكتب مرة واحدة على هذا الجهاز، ويُحفظ مع كل تسميع أو تعديل تُجريه.</p>
        <input className="u-input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أبو عبدالله" maxLength={40} />
        <button type="submit" className="u-btn u-btn-p w" disabled={!name.trim() || saving}>{saving ? 'جاري الحفظ...' : 'حفظ'}</button>
      </form>
    </div>
  );
}
