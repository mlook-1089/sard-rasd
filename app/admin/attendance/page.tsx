'use client';
import { useEffect, useState } from 'react';
import AttendanceBoard from '@/components/AttendanceBoard';
import SelectMenu from '@/components/SelectMenu';
import LateTimeSetting from '@/components/LateTimeSetting';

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
