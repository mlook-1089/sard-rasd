'use client';
import { useEffect, useMemo, useState } from 'react';
import ExportButton from '@/components/ExportButton';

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

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/reports/absences?format=json');
        if (res.ok) {
          const d = await res.json();
          if (alive) {
            setRows(d.rows || []);
            setHasActiveProgram(Boolean(d.hasActiveProgram));
          }
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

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
    return [...list].sort((a, b) => String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''), 'ar') * dir
      || a.name.localeCompare(b.name, 'ar'));
  }, [rows, q, circleFilter, committeeFilter, statusFilter, sortKey, sortDir]);

  const totalAbsent = rows.filter((r) => r.status === 'غائب').length;
  const totalUnset = rows.filter((r) => r.status === 'لم يُسجَّل').length;

  function sortIcon(k: SortKey) {
    if (sortKey !== k) return <span style={{ opacity: 0.35, marginInlineStart: 4, fontSize: 11 }}>⇅</span>;
    return <span style={{ marginInlineStart: 4, fontSize: 11 }}>{sortDir === 'asc' ? '▲' : '▼'}</span>;
  }

  const filtersActive = Boolean(q.trim() || circleFilter || committeeFilter || statusFilter !== 'all');

  // الجوال: تجميع النتائج حسب اللجنة، مرتبة أبجديًا
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of filtered) {
      const k = r.committeeName || 'بدون لجنة';
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    }
    // الطلاب داخل كل لجنة يحافظون على ترتيب الجدول (حسب العمود المختار)
    const gdir = sortKey === 'committeeName' && sortDir === 'desc' ? -1 : 1;
    return Array.from(m.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'ar') * gdir)
      .map(([name, list]) => ({ name, list }));
  }, [filtered, sortKey, sortDir]);

  return (
    <div className="u-page">
      <div className="u-top" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h1>تقرير الطلاب غير الحاضرين</h1>
          <div className="u-sub">البرنامج الفعّال — الغائبون ومن لم يُسجَّل حضورهم.</div>
        </div>
        <div className="u-actions" style={{ marginTop: 0 }}>
          <ExportButton href="/api/reports/absences" />
        </div>
      </div>

      {!hasActiveProgram && (
        <div className="u-card" style={{ marginBottom: 12, padding: 12, borderInlineStart: '4px solid var(--warn)' }}>
          لا يوجد برنامج فعّال الآن — كل الطلاب يظهرون بلا سجل حضور.
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .ab-th { cursor: pointer; user-select: none; white-space: nowrap; }
        .ab-th:hover { background: rgba(15, 118, 110, 0.08); }
        .ab-mobile, .ab-seg-m { display: none; }
        .ab-filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; align-items: center; }
        .ab-filters .u-search { flex: 1 1 220px; margin-bottom: 0; }
        .ab-filters select.u-input { width: auto; min-width: 140px; }
        .ab-count { font-size: 12px; color: var(--ink3); margin: 0 2px 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .ab-count button { border: 0; background: none; color: var(--brand); font: inherit; font-weight: 700; cursor: pointer; padding: 4px 2px; display: none; }
        @media (max-width: 767px) {
          .ab-count button { display: inline; }
          .ab-desktop, .ab-status-d, .ab-clear-d { display: none !important; }
          .ab-filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 7px; margin-bottom: 8px; }
          .ab-filters .u-search { grid-column: 1 / -1; }
          .ab-filters select.u-input { width: 100%; min-width: 0; }
          .ab-seg-m { display: flex; margin-bottom: 8px; }
          .ab-seg-m > button { padding: 7px 0; font-size: 12.5px; }
          .ab-card-m { padding: 0 !important; overflow: hidden; }
          .ab-mobile { display: block; }
          .ab-mt { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12.5px; }
          .ab-mt thead th { position: sticky; top: 0; z-index: 1; background: var(--card2); color: var(--ink3); font-size: 11px; font-weight: 700; text-align: start; padding: 9px 10px; border-bottom: 1px solid var(--line); }
          .ab-mt td { padding: 9px 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
          .ab-mt tbody tr:not(.ab-mt-g):nth-child(odd) td { background: var(--card2); }
          .ab-mt tbody:last-child tr:last-child td { border-bottom: 0; }
          .ab-mt td b { display: block; font-size: 13px; font-weight: 700; color: var(--ink); line-height: 1.35; }
          .ab-mt td small { display: block; font-size: 10.5px; color: var(--ink3); margin-top: 1px; }
          .ab-mt td.m { color: var(--ink2); font-size: 12px; white-space: nowrap; }
          .ab-mt .c { text-align: center; width: 1%; white-space: nowrap; }
          .ab-mt-g td { background: var(--muted-bg); padding: 6px 10px; font-size: 11.5px; font-weight: 800; color: var(--brand); }
          .ab-mt-g td span { margin-inline-end: 6px; }
          .ab-mt-g td em { font-style: normal; font-weight: 600; color: var(--ink3); font-size: 11px; }
          .ab-dot { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; }
          .ab-dot::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
          .ab-dot.bad { color: var(--bad); }
          .ab-dot.warn { color: var(--warn); }
        }
      ` }} />

      <div className="u-grid3" style={{ marginBottom: 12 }}>
        <div className="u-stat">
          <div className="l">الإجمالي</div>
          <div className="v">{rows.length}</div>
        </div>
        <div className="u-stat">
          <div className="l">سُجِّلوا غائبين</div>
          <div className="v" style={{ color: 'var(--bad)' }}>{totalAbsent}</div>
        </div>
        <div className="u-stat">
          <div className="l">لم يُسجَّل حضورهم</div>
          <div className="v" style={{ color: 'var(--warn)' }}>{totalUnset}</div>
        </div>
      </div>

      <div className="ab-filters">
        <div className="u-search">
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الهوية أو الجوال..." />
        </div>
        <select className="u-input" value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)}>
          <option value="">كل اللجان</option>
          {committees.map((c) => (<option key={c} value={c}>{c}</option>))}
        </select>
        <select className="u-input" value={circleFilter} onChange={(e) => setCircleFilter(e.target.value)}>
          <option value="">كل الحلقات</option>
          {circles.map((c) => (<option key={c} value={c}>{c}</option>))}
        </select>
        <select className="u-input ab-status-d" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)}>
          <option value="all">الكل</option>
          <option value="غائب">غائب فقط</option>
          <option value="لم يُسجَّل">لم يُسجَّل فقط</option>
        </select>
        <button type="button" onClick={clear} className="u-btn u-btn-g sm ab-clear-d" style={{ whiteSpace: 'nowrap' }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          <span>مسح الفلتر</span>
        </button>
      </div>

      <div className="u-seg ab-seg-m" role="group" aria-label="الحالة">
        <button type="button" className={statusFilter === 'all' ? 'on' : ''} onClick={() => setStatusFilter('all')}>الكل</button>
        <button type="button" className={statusFilter === 'غائب' ? 'on-bad' : ''} onClick={() => setStatusFilter('غائب')}>غائب</button>
        <button type="button" className={statusFilter === 'لم يُسجَّل' ? 'on-warn' : ''} onClick={() => setStatusFilter('لم يُسجَّل')}>لم يُسجَّل</button>
      </div>

      {!loading && rows.length > 0 && (
        <div className="ab-count">
          <span>{filtersActive ? `${filtered.length} من ${rows.length} طالب` : `${rows.length} طالب`}</span>
          {filtersActive && <button type="button" onClick={clear}>مسح الفلتر</button>}
        </div>
      )}

      <div className={`u-card${!loading && filtered.length > 0 ? ' ab-card-m' : ''}`}>
        {loading ? (
          <div className="u-empty">...جاري التحميل</div>
        ) : filtered.length === 0 ? (
          <div className="u-empty">
            {rows.length === 0 ? 'لا يوجد طلاب غير حاضرين — الحمد لله.' : 'لا توجد نتائج مطابقة للفلتر.'}
          </div>
        ) : (
          <>
            <div className="th-rpt-table-wrap ab-desktop">
              <table className="th-rpt-table">
                <thead>
                  <tr>
                    <th className="ab-th" onClick={() => toggleSort('name')}>الاسم{sortIcon('name')}</th>
                    <th className="ab-th" onClick={() => toggleSort('committeeName')}>اللجنة{sortIcon('committeeName')}</th>
                    <th className="ab-th" onClick={() => toggleSort('circleName')}>الحلقة{sortIcon('circleName')}</th>
                    <th>المستوى</th>
                    <th className="ab-th" onClick={() => toggleSort('status')}>الحالة{sortIcon('status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id}>
                      <td><b>{r.name}</b></td>
                      <td>{r.committeeName}</td>
                      <td>{r.circleName}</td>
                      <td>{r.level || '—'}</td>
                      <td>
                        <span className={`u-pill ${r.status === 'غائب' ? 'bad' : 'warn'}`}>{r.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ab-mobile">
              <table className="ab-mt">
                <thead>
                  <tr>
                    <th className="ab-th" onClick={() => toggleSort('name')}>الطالب{sortIcon('name')}</th>
                    <th className="ab-th" onClick={() => toggleSort('circleName')}>الحلقة{sortIcon('circleName')}</th>
                    <th className="ab-th c" onClick={() => toggleSort('status')}>الحالة{sortIcon('status')}</th>
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.name}>
                    <tr className="ab-mt-g">
                      <td colSpan={3}><span>{g.name}</span><em>{g.list.length}</em></td>
                    </tr>
                    {g.list.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.name}</b>
                          {r.level && <small>{r.level}</small>}
                        </td>
                        <td className="m">{r.circleName || '—'}</td>
                        <td className="c">
                          <span className={`ab-dot ${r.status === 'غائب' ? 'bad' : 'warn'}`}>{r.status === 'غائب' ? 'غائب' : 'لم يُسجَّل'}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
