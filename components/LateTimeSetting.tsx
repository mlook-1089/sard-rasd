'use client';
import { useEffect, useState } from 'react';

// «وقت التأخر»: من يُحضَّر بعده يُعدّ متأخرًا (يظهر للمشرف، وينحسب نصف حضور في تقرير الحضور)
export default function LateTimeSetting({ onSaved }: { onSaved?: () => void }) {
  const [val, setVal] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch('/api/programs/active', { cache: 'no-store' }).then((r) => r.json()).then((p) => { if (p?.lateTime) { setVal(p.lateTime); setSaved(p.lateTime); } }).catch(() => {});
  }, []);
  async function save(v: string) {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/circles/registration', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lateTime: v || null }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'ما انحفظ الوقت');
      setSaved(v);
      onSaved?.();
    } catch (e: any) { setErr(e?.message || 'ما انحفظ الوقت'); } finally { setBusy(false); }
  }
  return (
    <div className="u-card" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px' }}>
      <span style={{ flex: 1, minWidth: 130, fontSize: 13.5, fontWeight: 800 }}>وقت التأخر <small style={{ display: 'block', fontWeight: 600, color: 'var(--ink3)' }}>من يُحضَّر بعده متأخر، وينحسب نصف حضور</small></span>
      <input type="time" aria-label="وقت التأخر" value={val} onChange={(e) => setVal(e.target.value)} className="u-input" style={{ width: 120, height: 40 }} />
      {saved && val === saved
        ? <button type="button" className="u-btn u-btn-g sm" disabled={busy} onClick={() => { setVal(''); save(''); }}>إلغاء</button>
        : <button type="button" className="u-btn u-btn-p sm" disabled={busy || val === saved} onClick={() => save(val)}>{busy ? 'جاري…' : 'حفظ'}</button>}
      {err && <div className="u-note bad" style={{ flexBasis: '100%', margin: 0 }}>{err}</div>}
    </div>
  );
}
