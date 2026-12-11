'use client';
import { useEffect, useState } from 'react';
import AttendanceBoard from '@/components/AttendanceBoard';
import SelectMenu from '@/components/SelectMenu';

// نفس تحضير المشرف، مع اختيار اللجنة (يتذكرها الجهاز، ومشتركة مع رصد التسميع).
const KEY = 'sard_admin_committee';

export default function AdminAttendance() {
  const [committees, setCommittees] = useState<{ id: number; name: string }[]>([]);
  const [cid, setCid] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/committees').then((r) => r.json()).then((d) => setCommittees(d.rows || [])).catch(() => {});
    try { setCid(localStorage.getItem(KEY) || ''); } catch { setCid(''); }
  }, []);

  function choose(v: string) {
    setCid(v);
    try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch {}
  }

  if (cid === null) return <div className="u-page" />;

  const picker = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink3)', flexShrink: 0 }}>اللجنة</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <SelectMenu
          value={cid}
          onChange={choose}
          placeholder="كل اللجان"
          options={[{ value: '', label: 'كل اللجان' }, ...committees.map((c) => ({ value: String(c.id), label: c.name }))]}
        />
      </div>
    </div>
  );

  return (
    <>
      <AttendanceBoard key={cid || 'all'} committeeId={cid ? Number(cid) : undefined} top={picker} />
      <div className="u-page" style={{ paddingTop: 0 }}><LateTimeSetting /></div>
    </>
  );
}

// «وقت التأخر»: attendance marked after this time shows as late for supervisors.
function LateTimeSetting() {
  const [val, setVal] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/programs/active', { cache: 'no-store' }).then((r) => r.json()).then((p) => { if (p?.lateTime) { setVal(p.lateTime); setSaved(p.lateTime); } }).catch(() => {});
  }, []);
  async function save(v: string) {
    setBusy(true);
    try {
      const r = await fetch('/api/circles/registration', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lateTime: v || null }) });
      if (r.ok) setSaved(v);
    } finally { setBusy(false); }
  }
  return (
    <div className="u-card" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px' }}>
      <span style={{ flex: 1, fontSize: 13.5, fontWeight: 800 }}>وقت التأخر <small style={{ fontWeight: 600, color: 'var(--ink3)' }}>من يُحضَّر بعده يُعدّ متأخرًا</small></span>
      <input type="time" value={val} onChange={(e) => setVal(e.target.value)} className="u-input" style={{ width: 120, height: 40 }} />
      <button type="button" className="u-btn u-btn-p sm" disabled={busy || val === saved} onClick={() => save(val)}>{busy ? 'جاري…' : 'حفظ'}</button>
      {saved && <button type="button" className="u-btn u-btn-g sm" disabled={busy} onClick={() => { setVal(''); save(''); }}>إلغاء</button>}
    </div>
  );
}
