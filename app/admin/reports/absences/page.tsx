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

  return (
    <div className="u-page">
      <div className="u-top" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h1>تقرير الطلاب غير الحاضرين</h1>
          <small className="u-muted" style={{ fontSize: 12 }}>البرنامج الفعّال — الغائبون ومن لم يُسجَّل حضورهم.</small>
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
        @media (max-width: 767px) {
          .ab-desktop { display: none !important; }
          .ab-mobile { display: flex; flex-direction: column; gap: 10px; }
        }
      ` }} />

      <div className="u-grid3" style={{ marginBottom: 12 }}>
        <div className="u-stat">
          <b>{rows.length}</b>
          <span>الإجمالي</span>
        </div>
        <div className="u-stat">
          <b style={{ color: 'var(--bad)' }}>{totalAbsent}</b>
          <span>سُجِّلوا غائبين</span>
        </div>
        <div className="u-stat">
          <b style={{ color: 'var(--warn)' }}>{totalUnset}</b>
          <span>لم يُسجَّل حضورهم</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' }}>
        <div className="u-search" style={{ flex: '1 1 220px', marginBottom: 0 }}>
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث باسم الطالب أو الهوية أو الجوال..." />
        </div>
        <select className="u-input" style={{ width: 'auto', minWidth: 140 }} value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)}>
          <option value="">كل اللجان</option>
          {committees.map((c) => (<option key={c} value={c}>{c}</option>))}
        </select>
        <select className="u-input" style={{ width: 'auto', minWidth: 140 }} value={circleFilter} onChange={(e) => setCircleFilter(e.target.value)}>
          <option value="">كل الحلقات</option>
          {circles.map((c) => (<option key={c} value={c}>{c}</option>))}
        </select>
        <select className="u-input" style={{ width: 'auto', minWidth: 140 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)}>
          <option value="all">الكل</option>
          <option value="غائب">غائب فقط</option>
          <option value="لم يُسجَّل">لم يُسجَّل فقط</option>
        </select>
        <button type="button" onClick={clear} className="u-btn u-btn-g sm" style={{ whiteSpace: 'nowrap' }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          <span>مسح الفلتر</span>
        </button>
      </div>

      <div className="u-card">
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
              {filtered.map((r) => (
                <div key={r.id} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12, background: 'var(--card)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <b>{r.name}</b>
                    <span className={`u-pill ${r.status === 'غائب' ? 'bad' : 'warn'}`}>{r.status}</span>
                  </div>
                  <div className="u-muted" style={{ fontSize: 12.5, lineHeight: 1.7 }}>
                    <div>اللجنة: {r.committeeName}</div>
                    <div>الحلقة: {r.circleName}</div>
                    {r.level && <div>المستوى: {r.level}</div>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
