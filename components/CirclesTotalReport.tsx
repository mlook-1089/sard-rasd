'use client';
import { useEffect, useMemo, useState } from 'react';
import PageLoading from '@/components/PageLoading';
import { REPORT_CSS } from '@/components/circlesReportCss';

type Row = { id: number; name: string; teacherName: string; score: number; juz: number; attendance: number; total: number };
type SortKey = 'name' | 'score' | 'juz' | 'attendance' | 'total';

// ترتيب الحلقات بالدرجة وعدد الأجزاء والحضور، كل واحد بوزنه
export default function CirclesTotalReport() {
  const [d, setD] = useState<{ rows: Row[]; all: Pick<Row, 'score' | 'juz' | 'attendance' | 'total'>; weights: { score: number; juz: number; attendance: number } } | null>(null);
  const [err, setErr] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    let alive = true;
    fetch('/api/reports/circles-total?format=json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((x) => { if (alive) setD(x); })
      .catch(() => { if (alive) setErr('تعذّر تحميل التقرير. حدّث الصفحة.'); });
    return () => { alive = false; };
  }, []);

  const rank = useMemo(() => new Map((d?.rows || []).map((r) => [r.id, 1 + (d?.rows || []).filter((o) => o.total > r.total).length])), [d]);
  const list = useMemo(() => [...(d?.rows || [])].sort((a, b) => {
    const cmp = sortKey === 'name' ? a.name.localeCompare(b.name, 'ar') : a[sortKey] - b[sortKey];
    return (sortDir === 'asc' ? cmp : -cmp) || (rank.get(a.id)! - rank.get(b.id)!);
  }), [d, sortKey, sortDir, rank]);

  if (!d) return err ? <div className="u-page"><div className="u-note bad">{err}</div></div> : <PageLoading />;

  const Th = ({ k, children }: { k: SortKey; children: string }) => (
    <th aria-sort={sortKey === k ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => {
      if (sortKey === k) setSortDir((x) => (x === 'asc' ? 'desc' : 'asc'));
      else { setSortKey(k); setSortDir(k === 'name' ? 'asc' : 'desc'); }
    }}>{children}<span className={`st-sort${sortKey === k ? ' on' : ''}`}>{sortKey === k && sortDir === 'asc' ? '▲' : '▼'}</span></th>
  );

  return (
    <div className="u-page pg-enter">
      <style dangerouslySetInnerHTML={{ __html: REPORT_CSS }} />
      <div className="at-top">
        <h1>إجمالي الحلقات</h1>
        <a className="sr-xl" href="/api/reports/circles-total" download>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /><path d="M6 8h12M6 12h12M6 16h12M11 6v12" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /></svg>
          إكسل
        </a>
      </div>

      <section className="sr-info">
        <div className="t"><span>كل الحلقات</span><small>الدرجة {d.weights.score} + الأجزاء {d.weights.juz} + الحضور {d.weights.attendance}</small></div>
        <div className="ks">
          <div><b>{d.all.score}%</b><small>الدرجة</small></div>
          <div><b>{d.all.juz}</b><small>أجزاء لكل طالب</small></div>
          <div><b>{d.all.attendance}%</b><small>الحضور</small></div>
          <div><b style={{ color: '#F5D27A' }}>{d.all.total}%</b><small>الإجمالي</small></div>
        </div>
        <div className="pg"><i style={{ width: `${d.all.total}%` }} /></div>
      </section>

      {list.length === 0 ? (
        <div className="u-empty">لا توجد حلقات فيها طلاب معتمدون.</div>
      ) : (
        <div className="cr-card">
          <table className="cr-table">
            <thead>
              <tr>
                <Th k="name">الحلقة</Th>
                <Th k="score">الدرجة</Th>
                <Th k="juz">أجزاء/طالب</Th>
                <Th k="attendance">الحضور</Th>
                <Th k="total">الإجمالي</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((c, i) => {
                const r = rank.get(c.id)!;
                return (
                  <tr key={c.id} className={i % 2 ? 'cr-row z' : 'cr-row'} style={{ cursor: 'default' }}>
                    <td><span className="at-n"><i className={r <= 3 ? 'top' : ''}>{r}</i><span><b>{c.name}</b>{c.teacherName && <small>{c.teacherName}</small>}</span></span></td>
                    <td style={{ color: 'var(--ink2)' }}>{c.score}%</td>
                    <td style={{ color: 'var(--ink2)' }}>{c.juz}</td>
                    <td style={{ color: 'var(--ink2)' }}>{c.attendance}%</td>
                    <td style={{ fontWeight: 900, fontSize: 15, color: c.total >= 90 ? 'var(--ok)' : c.total >= 70 ? 'var(--warn)' : 'var(--bad)' }}>{c.total}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
