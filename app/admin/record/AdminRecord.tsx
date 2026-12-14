'use client';
import { useEffect, useState } from 'react';
import RecordFlow from '@/components/RecordFlow';
import SelectMenu from '@/components/SelectMenu';

const KEY = 'sard_admin_committee';

/** رصد التسميع للمدير: يختار اللجنة (ويتذكرها الجهاز) ثم نفس شاشة المشرف. */
export default function AdminRecord({ name }: { name: string }) {
  const [committees, setCommittees] = useState<{ id: number; name: string }[]>([]);
  const [committeeId, setCommitteeId] = useState<number | undefined>();
  const [checked, setChecked] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');
  const [lv, setLv] = useState(0);
  const [lvBusy, setLvBusy] = useState(false);

  useEffect(() => {
    fetch('/api/committees?withLeftover=1').then((r) => r.json()).then((d) => setCommittees(d.rows || [])).catch(() => {});
    try {
      const act = JSON.parse(localStorage.getItem('rasd_active_session') || 'null');
      const saved = Number(localStorage.getItem(KEY) || 0);
      const q = Number(new URLSearchParams(window.location.search).get('committee')) || 0;
      const id = Number(act?.committeeId) || q || saved;
      if (id) setCommitteeId(id);
    } catch {}
    setChecked(true);
  }, []);

  function choose(v: string) {
    try {
      const act = JSON.parse(localStorage.getItem('rasd_active_session') || 'null');
      if (act?.sessionId) { setBusyMsg('أنهِ التسميع الجاري أولًا ثم غيّر اللجنة.'); return; }
    } catch {}
    setBusyMsg('');
    const id = Number(v) || undefined;
    setCommitteeId(id);
    try { if (id) localStorage.setItem(KEY, String(id)); } catch {}
    // نفس إعداد المسمّع حتى تعرف شاشة المصحف اللجنة والاسم
    try { if (id) localStorage.setItem('sard_reciter_setup', JSON.stringify({ committeeId: String(id), name })); } catch {}
  }

  if (!checked) return <div className="u-page" />;
  const com = committees.find((c) => c.id === committeeId);

  return (
    <div className="u-page">
      <style dangerouslySetInnerHTML={{ __html: `
        .arc { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
        .arc > span { font-size: 13px; font-weight: 700; color: var(--ink3); flex-shrink: 0; }
        .arc > div { flex: 1; min-width: 0; }
        .arc-empty { text-align: center; padding: 28px 16px; color: var(--ink3); font-size: 14px; }
      ` }} />
      <div className="arc">
        <span>اللجنة</span>
        <div>
          <SelectMenu
            value={committeeId ? String(committeeId) : ''}
            onChange={choose}
            placeholder="اختر اللجنة"
            options={committees.map((c) => ({ value: String(c.id), label: c.name }))}
          />
        </div>
      </div>
      {busyMsg && <div className="u-note warn" style={{ marginBottom: 10 }}>{busyMsg}</div>}
      {committeeId === -1 && (
        <button type="button" className="u-btn u-btn-g" style={{ width: '100%', marginBottom: 10 }} disabled={lvBusy}
          onClick={async () => { setLvBusy(true); await fetch('/api/leftover', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: true }) }).catch(() => {}); setLv((x) => x + 1); setLvBusy(false); }}>
          {lvBusy ? 'جاري التحديث…' : '↻ تحديث قائمة المتبقين (يشيل اللي خلّصوا)'}
        </button>
      )}
      {committeeId ? (
        <RecordFlow
          key={`${committeeId}-${lv}`}
          committeeId={committeeId}
          committeeName={com?.name}
          defaultReciterName={name}
          committeeIdRequired={true}
          committeesForReciter={committees}
          mushafHref="/admin/record/mushaf?view=session"
        />
      ) : (
        <div className="u-card arc-empty">اختر اللجنة التي ستُسمِّع فيها، وسيحفظها هذا الجهاز.</div>
      )}
    </div>
  );
}
