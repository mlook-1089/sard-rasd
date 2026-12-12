'use client';
import { useEffect, useMemo, useState } from 'react';
import ExportButton from '@/components/ExportButton';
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

  return (
    <div className="u-page">
      <div className="u-top ab-top" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h1>تقرير الطلاب غير الحاضرين</h1>
          <div className="u-sub ab-sub">البرنامج الفعّال — الغائبون ومن لم يُسجَّل حضورهم.</div>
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
        .ab-mobile { display: none; }
        button.u-stat { font: inherit; text-align: start; cursor: pointer; width: 100%; transition: border-color .15s, box-shadow .15s; }
        button.u-stat.on { border-color: var(--brand); box-shadow: 0 0 0 1px var(--brand) inset; }
        .ab-filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; align-items: center; }
        .ab-filters .u-search { flex: 1 1 220px; margin-bottom: 0; }
        .ab-filters select.u-input { width: auto; min-width: 140px; }
        .ab-count { font-size: 12px; color: var(--ink3); margin: 0 2px 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .ab-count button { border: 0; background: none; color: var(--brand); font: inherit; font-weight: 700; cursor: pointer; padding: 4px 2px; display: none; }
        @media (max-width: 767px) {
          .ab-count button { display: inline; }
          .ab-desktop, .ab-filters > :not(.u-search), .ab-sub { display: none !important; }
          .ab-top { flex-direction: row !important; align-items: center !important; flex-wrap: nowrap !important; }
          .ab-top h1 { font-size: 16px !important; }
          .ab-top .u-actions { width: auto !important; flex-shrink: 0; }
          .ab-filters { display: block; margin-bottom: 8px; }
          .ab-grid { gap: 6px !important; margin-bottom: 8px !important; }
          .ab-grid .u-stat { padding: 7px 8px; }
          .ab-card-m { padding: 0 !important; overflow: hidden; }
          .ab-mobile { display: block; }
          .ab-mt { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12.5px; }
          .ab-mt thead th { position: sticky; top: 0; z-index: 1; background: var(--card2); color: var(--ink3); font-size: 11px; font-weight: 700; text-align: start; padding: 9px 10px; border-bottom: 1px solid var(--line); }
          .ab-mt td { padding: 9px 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
          .ab-mt tbody tr:nth-child(even) td { background: var(--card2); }
          .ab-mt tbody tr:last-child td { border-bottom: 0; }
          .ab-mt td.n { font-weight: 800; color: var(--brand); font-size: 13px; font-variant-numeric: tabular-nums; }
          .ab-mt th, .ab-mt td { padding-inline: 8px; }
          .ab-mt td b { display: block; font-size: 13px; font-weight: 700; color: var(--ink); line-height: 1.35; }
          .ab-mt td small { display: block; font-size: 10.5px; color: var(--ink3); margin-top: 1px; }
          .ab-mt td.m { color: var(--ink2); font-size: 12px; white-space: nowrap; }
          .ab-mt .c { text-align: center; width: 1%; white-space: nowrap; }
          .ab-dot { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; }
          .ab-dot::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
          .ab-dot.bad { color: var(--bad); }
          .ab-dot.warn { color: var(--warn); }
        }
      ` }} />

      {/* البطاقات نفسها فلتر الحالة: الضغط عليها يعرض الكل أو الغائبين أو من لم يُسجَّل */}
      <div className="u-grid3 ab-grid" style={{ marginBottom: 12 }}>
        <button type="button" className={`u-stat${statusFilter === 'all' ? ' on' : ''}`} onClick={() => setStatusFilter('all')}>
          <div className="l">الإجمالي</div>
          <div className="v">{rows.length}</div>
        </button>
        <button type="button" className={`u-stat${statusFilter === 'غائب' ? ' on' : ''}`} onClick={() => setStatusFilter(statusFilter === 'غائب' ? 'all' : 'غائب')}>
          <div className="l">غائب</div>
          <div className="v" style={{ color: 'var(--bad)' }}>{totalAbsent}</div>
        </button>
        <button type="button" className={`u-stat${statusFilter === 'لم يُسجَّل' ? ' on' : ''}`} onClick={() => setStatusFilter(statusFilter === 'لم يُسجَّل' ? 'all' : 'لم يُسجَّل')}>
          <div className="l">لم يُسجَّل</div>
          <div className="v" style={{ color: 'var(--warn)' }}>{totalUnset}</div>
        </button>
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
        <select className="u-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)}>
          <option value="all">الكل</option>
          <option value="غائب">غائب فقط</option>
          <option value="لم يُسجَّل">لم يُسجَّل فقط</option>
        </select>
        <button type="button" onClick={clear} className="u-btn u-btn-g sm" style={{ whiteSpace: 'nowrap' }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          <span>مسح الفلتر</span>
        </button>
      </div>

      {!loading && rows.length > 0 && filtersActive && (
        <div className="ab-count">
          <span>{`${filtered.length} من ${rows.length} طالب`}</span>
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
                    <th className="ab-th c" onClick={() => toggleSort('committeeName')}>اللجنة{sortIcon('committeeName')}</th>
                    <th className="ab-th" onClick={() => toggleSort('name')}>الطالب{sortIcon('name')}</th>
                    <th className="ab-th" onClick={() => toggleSort('circleName')}>الحلقة{sortIcon('circleName')}</th>
                    <th className="ab-th c" onClick={() => toggleSort('status')}>الحالة{sortIcon('status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id}>
                      <td className="c n" title={r.committeeName}>{committeeNumber(r.committeeName || '') ?? (r.committeeName || '—')}</td>
                      <td><b>{r.name}</b></td>
                      <td className="m">{r.circleName || '—'}</td>
                      <td className="c">
                        <span className={`ab-dot ${r.status === 'غائب' ? 'bad' : 'warn'}`}>{r.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
