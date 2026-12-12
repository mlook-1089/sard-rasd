'use client';
import { useEffect, useMemo, useState } from 'react';
import { committeeNumber } from '@/lib/committeeLabel';

type Row = {
  id: number;
  name: string;
  level: string;
  nationalId: string;
  parentPhone: string;
  circleName: string;
  committeeName: string;
  status: string;
};

type SortKey = 'name' | 'circleName' | 'committeeName' | 'status';

export default function AbsencesReportPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasActiveProgram, setHasActiveProgram] = useState(true);
  const [q, setQ] = useState('');
  const [circleFilter, setCircleFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'غائب' | 'لم يُسجَّل'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('committeeName');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [editing, setEditing] = useState<Row | null>(null);

  async function load() {
    try {
      const res = await fetch('/api/reports/absences?format=json', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        setRows(d.rows || []);
        setHasActiveProgram(Boolean(d.hasActiveProgram));
      }
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const circles = useMemo(() => Array.from(new Set(rows.map((r) => r.circleName))).sort((a, b) => a.localeCompare(b, 'ar')), [rows]);
  const committees = useMemo(() => Array.from(new Set(rows.map((r) => r.committeeName))).sort((a, b) => a.localeCompare(b, 'ar')), [rows]);

  function toggleSort(k: SortKey) {
    if (sortKey === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(k); setSortDir('asc'); }
  }

  function clear() {
    setQ(''); setCircleFilter(''); setCommitteeFilter(''); setStatusFilter('all');
    setSortKey('committeeName'); setSortDir('asc');
  }

  const filtered = useMemo(() => {
    const query = q.trim();
    const list = rows.filter((r) => {
      if (query && ![r.name, r.nationalId, r.parentPhone].some((x) => String(x || '').includes(query))) return false;
      if (circleFilter && r.circleName !== circleFilter) return false;
      if (committeeFilter && r.committeeName !== committeeFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    // اللجان تترتب برقمها (الأولى، الثانية …) لا أبجديًا
    const cmp = (a: Row, b: Row) => {
      if (sortKey === 'committeeName') {
        const na = committeeNumber(a.committeeName || '') ?? Number.MAX_SAFE_INTEGER;
        const nb = committeeNumber(b.committeeName || '') ?? Number.MAX_SAFE_INTEGER;
        if (na !== nb) return na < nb ? -1 : 1;
      }
      return String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''), 'ar');
    };
    return [...list].sort((a, b) => cmp(a, b) * dir || a.name.localeCompare(b.name, 'ar'));
  }, [rows, q, circleFilter, committeeFilter, statusFilter, sortKey, sortDir]);

  const totalAbsent = rows.filter((r) => r.status === 'غائب').length;
  const totalUnset = rows.filter((r) => r.status === 'لم يُسجَّل').length;

  function sortIcon(k: SortKey) {
    if (sortKey !== k) return <span style={{ opacity: 0.35, marginInlineStart: 4, fontSize: 11 }}>⇅</span>;
    return <span style={{ marginInlineStart: 4, fontSize: 11 }}>{sortDir === 'asc' ? '▲' : '▼'}</span>;
  }

  const filtersActive = Boolean(q.trim() || circleFilter || committeeFilter || statusFilter !== 'all');

  const scoped = rows.filter((r) => (!committeeFilter || r.committeeName === committeeFilter) && (!circleFilter || r.circleName === circleFilter));
  const nAbs = scoped.filter((r) => r.status === 'غائب').length;
  const nUnset = scoped.filter((r) => r.status === 'لم يُسجَّل').length;

  return (
    <div className="u-page">
      <style dangerouslySetInnerHTML={{ __html: `
        /* تبويب «الغائبون» فوق بنفس لون الصفحة */
        .u-subnav-tab.on[href='/admin/reports/absences'] { background: linear-gradient(135deg, #420D19, #5A1426) !important; border-color: #4A0F1C !important; color: #fff !important; }
        .ab-hero { padding: 12px 14px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #3A0B16 0%, #4E1120 55%, #651830 100%); margin-bottom: 12px; }
        .ab-hero .t { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
        .ab-hero .t span { font-size: 13px; font-weight: 800; } .ab-hero .t small { font-size: 11.5px; opacity: .72; font-weight: 600; }
        .ab-hero .ks { display: grid; grid-template-columns: repeat(3, 1fr); }
        .ab-hero .ks button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; border-radius: 10px; padding: 3px 4px 5px; text-align: center; }
        .ab-hero .ks button + button { border-inline-start: 1px solid rgba(255,255,255,.16); border-radius: 0; }
        .ab-hero .ks button.on { background: rgba(255,255,255,.14); border-radius: 10px; }
        .ab-hero .ks b { display: block; font-size: 20px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .ab-hero .ks small { display: block; font-size: 11px; font-weight: 700; opacity: .75; margin-top: 2px; }
        .sr-xl { display: inline-flex; align-items: center; gap: 6px; padding: 0 13px; border-radius: 12px; background: var(--card); border: 1.5px solid color-mix(in srgb, var(--ok) 30%, var(--line)); color: var(--ok); font-weight: 800; font-size: 13px; text-decoration: none; white-space: nowrap; }
        .ab-card { background: var(--card); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; overflow: clip; box-shadow: var(--shadow); }
        .ab-t { width: 100%; border-collapse: collapse; font-size: 14px; }
        .ab-t thead tr { background: #4A0F1C; }
        .ab-t th { position: sticky; top: 0; z-index: 2; background: #4A0F1C; color: rgba(255,255,255,.82); font-size: 11.5px; font-weight: 700; padding: 10px 14px; text-align: start; cursor: pointer; user-select: none; white-space: nowrap; }
        .ab-t th.c, .ab-t td.c { text-align: center; width: 1%; }
        .ab-t td { padding: 10px 14px; border-bottom: 1px solid var(--line); }
        .ab-t th, .ab-t td { padding-inline: 9px; }
        .ab-t td.n { font-weight: 800; color: #6A1426; font-variant-numeric: tabular-nums; }
        .ab-t td.m { color: var(--ink2); font-size: 13px; white-space: nowrap; }
        .ab-tr { cursor: pointer; } .ab-tr:active td { background: color-mix(in srgb, #8C1D33 8%, var(--card)) !important; }
        .ab-ov { position: fixed; inset: 0; z-index: 60; background: rgba(15,23,42,.45); display: flex; align-items: flex-end; justify-content: center; }
        @media (min-width: 640px) { .ab-ov { align-items: center; } }
        .ab-sh { width: 100%; max-width: 420px; background: var(--card); border-radius: 18px 18px 0 0; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); display: grid; gap: 12px; }
        @media (min-width: 640px) { .ab-sh { border-radius: 18px; } }
        .ab-sh h3 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); } .ab-sh h3 small { display: block; font-size: 12px; color: var(--ink3); font-weight: 600; margin-top: 2px; }
        .ab-opts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
        .ab-opts button { height: 44px; border-radius: 12px; border: 1.5px solid var(--line); background: var(--card); font: inherit; font-weight: 800; font-size: 13.5px; color: var(--ink2); cursor: pointer; }
        .ab-opts button.on.p { border-color: var(--ok); background: color-mix(in srgb, var(--ok) 10%, var(--card)); color: var(--ok); }
        .ab-opts button.on.a { border-color: var(--bad); background: color-mix(in srgb, var(--bad) 9%, var(--card)); color: var(--bad); }
        .ab-opts button.on.u { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 10%, var(--card)); color: var(--warn); }
        .ab-tm { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: var(--ink2); }
        .ab-tm input { height: 42px; width: 130px; }
        .ab-t tbody tr:last-child td { border-bottom: 0; }
        .ab-t tbody tr:nth-child(even) td { background: color-mix(in srgb, var(--brand) 3%, var(--card)); }
        .ab-t td b { display: block; font-size: 14px; font-weight: 800; color: var(--ink); }
        .ab-t td small { display: block; font-size: 11.5px; color: var(--ink3); font-weight: 600; margin-top: 1px; }
        .ab-dot { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 800; white-space: nowrap; }
        .ab-dot::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
        .ab-dot.bad { color: var(--bad); } .ab-dot.warn { color: var(--warn); }
        .st-sort { display: inline-block; margin-inline-start: 3px; font-size: 8px; opacity: .45; } .st-sort.on { opacity: 1; color: #f5d27a; }
      ` }} />

      {!hasActiveProgram && (
        <div className="u-card" style={{ marginBottom: 12, padding: 12, borderInlineStart: '4px solid var(--warn)' }}>
          لا يوجد برنامج فعّال الآن — كل الطلاب يظهرون بلا سجل حضور.
        </div>
      )}

      {/* الأرقام نفسها فلتر الحالة */}
      <section className="ab-hero">
        <div className="t"><span>الغائبون</span></div>
        <div className="ks">
          <button type="button" className={statusFilter === 'all' ? 'on' : ''} onClick={() => setStatusFilter('all')}><b>{scoped.length}</b><small>الكل</small></button>
          <button type="button" className={statusFilter === 'غائب' ? 'on' : ''} onClick={() => setStatusFilter(statusFilter === 'غائب' ? 'all' : 'غائب')}><b style={{ color: '#FF9A9A' }}>{nAbs}</b><small>غائب</small></button>
          <button type="button" className={statusFilter === 'لم يُسجَّل' ? 'on' : ''} onClick={() => setStatusFilter(statusFilter === 'لم يُسجَّل' ? 'all' : 'لم يُسجَّل')}><b style={{ color: '#F5D27A' }}>{nUnset}</b><small>لم يُسجَّل</small></button>
        </div>
      </section>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <div className="u-search" style={{ flex: 1, minWidth: 0, margin: 0 }}>
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الهوية أو الجوال..." />
        </div>
        <a className="sr-xl" href="/api/reports/absences" download>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /><path d="M6 8h12M6 12h12M6 16h12M11 6v12" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /></svg>
          إكسل
        </a>
      </div>

      {loading ? (
        <div className="u-card"><div className="u-empty">...جاري التحميل</div></div>
      ) : filtered.length === 0 ? (
        <div className="u-card"><div className="u-empty">{rows.length === 0 ? 'لا يوجد طلاب غير حاضرين — الحمد لله.' : 'لا توجد نتائج مطابقة للفلتر.'}{filtersActive && <> · <button type="button" onClick={clear} style={{ border: 0, background: 'none', color: 'var(--brand)', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}>مسح الفلتر</button></>}</div></div>
      ) : (
        <div className="ab-card">
          <table className="ab-t">
            <thead>
              <tr>
                <th className="c" onClick={() => toggleSort('committeeName')}>اللجنة<span className={`st-sort${sortKey === 'committeeName' ? ' on' : ''}`}>{sortKey === 'committeeName' && sortDir === 'desc' ? '▼' : '▲'}</span></th>
                <th onClick={() => toggleSort('name')}>الطالب<span className={`st-sort${sortKey === 'name' ? ' on' : ''}`}>{sortKey === 'name' && sortDir === 'desc' ? '▼' : '▲'}</span></th>
                <th onClick={() => toggleSort('circleName')}>الحلقة<span className={`st-sort${sortKey === 'circleName' ? ' on' : ''}`}>{sortKey === 'circleName' && sortDir === 'desc' ? '▼' : '▲'}</span></th>
                <th className="c" onClick={() => toggleSort('status')}>الحالة<span className={`st-sort${sortKey === 'status' ? ' on' : ''}`}>{sortKey === 'status' && sortDir === 'desc' ? '▼' : '▲'}</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="ab-tr" onClick={() => setEditing(r)}>
                  <td className="c n" title={r.committeeName}>{committeeNumber(r.committeeName || '') ?? (r.committeeName || '—')}</td>
                  <td><b>{r.name}</b></td>
                  <td className="m">{r.circleName || '—'}</td>
                  <td className="c"><span className={`ab-dot ${r.status === 'غائب' ? 'bad' : 'warn'}`}>{r.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && <EditAttendance row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

// تعديل حضور طالب من تقرير الغائبين: الحالة، ووقت الحضور (اختياري، اليوم)
function EditAttendance({ row, onClose, onSaved }: { row: Row; onClose: () => void; onSaved: () => void }) {
  const initial = row.status === 'غائب' ? 'absent' : 'unset';
  const [status, setStatus] = useState<'present' | 'absent' | 'unset'>('present');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save() {
    setBusy(true); setErr('');
    try {
      const r1 = await fetch('/api/attendance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ studentId: row.id, status }) });
      if (!r1.ok) throw new Error((await r1.json().catch(() => ({}))).error || 'فشل الحفظ');
      if (status === 'present' && time) {
        const [h, m] = time.split(':').map(Number);
        const at = new Date(); at.setHours(h, m, 0, 0);
        const r2 = await fetch('/api/attendance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ studentId: row.id, at: at.toISOString() }) });
        if (!r2.ok) throw new Error((await r2.json().catch(() => ({}))).error || 'انحفظ الحضور، بس الوقت ما انحفظ');
      }
      onSaved();
    } catch (e: any) { setErr(e?.message || 'فشل الحفظ'); setBusy(false); }
  }
  return (
    <div className="ab-ov" onClick={onClose}>
      <div className="ab-sh" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <h3>{row.name}<small>{[row.committeeName, row.circleName].filter(Boolean).join(' · ')}</small></h3>
        <div className="ab-opts">
          <button type="button" className={`p${status === 'present' ? ' on' : ''}`} onClick={() => setStatus('present')}>حاضر</button>
          <button type="button" className={`a${status === 'absent' ? ' on' : ''}`} onClick={() => setStatus('absent')}>غائب</button>
          <button type="button" className={`u${status === 'unset' ? ' on' : ''}`} onClick={() => setStatus('unset')}>لم يُسجَّل</button>
        </div>
        {status === 'present' && (
          <label className="ab-tm">وقت الحضور (اختياري)
            <input type="time" className="u-input" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        )}
        {err && <div className="u-note bad">{err}</div>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="u-btn u-btn-g" onClick={onClose} disabled={busy} style={{ flex: 1 }}>إلغاء</button>
          <button type="button" className="u-btn u-btn-p" onClick={save} disabled={busy || status === initial} style={{ flex: 2 }}>{busy ? 'جاري الحفظ...' : 'حفظ'}</button>
        </div>
      </div>
    </div>
  );
}
