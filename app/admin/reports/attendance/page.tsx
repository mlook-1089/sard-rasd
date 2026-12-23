'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import PageLoading from '@/components/PageLoading';
import LateTimeSetting from '@/components/LateTimeSetting';
import type { AttendanceCount, AttendanceStudent, CircleAttendance } from '@/lib/attendanceReport';

type Data = { hasActiveProgram: boolean; lateTime: string | null; total: AttendanceCount; circles: CircleAttendance[]; students: AttendanceStudent[] };
type SortKey = 'name' | 'total' | 'onTime' | 'late' | 'absent' | 'pct';

const CHEV = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
);
// 07:05 تنعرض 7:05
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}`; };

// مقارنة حضور الحلقات: ملخص فوق، ووقت التأخر، وجدول مرتب بالنسبة، والضغط على حلقة يطلع أسماء المتأخرين والغائبين
export default function AttendanceReportPage() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('pct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/reports/attendance?format=json', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      setD(await r.json()); setErr('');
    } catch { setErr('تعذّر تحميل التقرير. حدّث الصفحة.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // الترتيب بالنسبة ثابت مهما تغيّر فرز الجدول، والنسب المتساوية تاخذ نفس المركز
  const rank = useMemo(() => new Map((d?.circles || []).map((c) => [c.id, 1 + (d?.circles || []).filter((o) => o.pct > c.pct).length])), [d]);
  const list = useMemo(() => [...(d?.circles || [])].sort((a, b) => {
    const cmp = sortKey === 'name' ? a.name.localeCompare(b.name, 'ar') : a[sortKey] - b[sortKey];
    return (sortDir === 'asc' ? cmp : -cmp) || (rank.get(a.id)! - rank.get(b.id)!);
  }), [d, sortKey, sortDir, rank]);

  if (!d) return err ? <div className="u-page"><div className="u-note bad">{err}</div></div> : <PageLoading />;

  const hasLate = Boolean(d.lateTime);
  const cols = hasLate ? 7 : 6;
  const Th = ({ k, children }: { k: SortKey; children: string }) => (
    <th aria-sort={sortKey === k ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => {
      if (sortKey === k) setSortDir((x) => (x === 'asc' ? 'desc' : 'asc'));
      else { setSortKey(k); setSortDir(k === 'name' ? 'asc' : 'desc'); }
    }}>{children}<span className={`st-sort${sortKey === k ? ' on' : ''}`}>{sortKey === k && sortDir === 'asc' ? '▲' : '▼'}</span></th>
  );

  return (
    <div className="u-page pg-enter">
      <style dangerouslySetInnerHTML={{ __html: `
        .sr-info { padding: 12px 14px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #0C4A4D, #146B6C); margin-bottom: 12px; }
        .sr-info .t { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
        .sr-info .t span { font-size: 13px; font-weight: 800; }
        .sr-info .t small { font-size: 11.5px; font-weight: 600; opacity: .72; }
        .sr-info .ks { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
        .sr-info .ks > div { text-align: center; padding: 0 4px; }
        .sr-info .ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.16); }
        .sr-info .ks b { display: block; font-size: 22px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .sr-info .ks small { display: block; font-size: 11px; font-weight: 700; opacity: .72; margin-top: 2px; }
        .sr-info .pg { margin-top: 11px; height: 6px; border-radius: 6px; background: rgba(255,255,255,.16); overflow: hidden; }
        .sr-info .pg i { display: block; height: 100%; background: #4BE08A; border-radius: 6px; }
        .at-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 10px; }
        .at-top h1 { margin: 0; font-size: 19px; font-weight: 800; color: var(--ink); }
        .sr-xl { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 13px; border-radius: 12px; background: var(--card); border: 1.5px solid color-mix(in srgb, var(--ok) 30%, var(--line)); color: var(--ok); font-weight: 800; font-size: 13px; text-decoration: none; white-space: nowrap; }
        .cr-card { background: var(--card); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; overflow: clip; box-shadow: var(--shadow); margin-top: 12px; }
        .cr-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .cr-table thead tr { background: var(--brand); }
        .cr-table th { position: sticky; top: 0; z-index: 2; background: var(--brand); color: rgba(255,255,255,.82); font-size: 11.5px; font-weight: 700; padding: 10px 6px; text-align: center; white-space: nowrap; cursor: pointer; user-select: none; }
        .cr-table th:first-child, .cr-table td:first-child { text-align: start; padding-inline-start: 12px; }
        .cr-table th.ch { cursor: default; width: 1%; }
        .cr-table td { padding: 10px 6px; border-bottom: 1px solid var(--line); text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }
        .cr-table tbody tr.cr-row { cursor: pointer; }
        .cr-table tbody tr.cr-row.z { background: color-mix(in srgb, var(--brand) 5%, var(--card)); }
        .at-n { display: flex; align-items: center; gap: 9px; }
        .at-n i { flex: none; min-width: 16px; font-style: normal; font-size: 12.5px; font-weight: 800; color: var(--ink3); text-align: center; }
        .at-n i.top { color: var(--gold); font-size: 14px; }
        .at-n b { display: block; font-weight: 800; color: var(--ink); }
        .at-n small { display: block; font-size: 11.5px; color: var(--ink3); font-weight: 600; margin-top: 1px; }
        .cr-table td.zero { color: var(--ink3); opacity: .6; }
        .cr-table td.ch { width: 1%; color: var(--ink3); opacity: .55; padding-inline: 2px 10px; }
        .cr-table tr.on td.ch svg { transform: rotate(-90deg); }
        .at-more td { background: color-mix(in srgb, var(--brand) 4%, var(--card)); padding: 10px 14px 12px; text-align: start; font-weight: 600; font-size: 13.5px; }
        .at-more dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 7px 12px; }
        .at-more dt { font-weight: 800; } .at-more dd { margin: 0; color: var(--ink); line-height: 1.75; }
        .at-more dd span { white-space: nowrap; } .at-more dd em { font-style: normal; color: var(--ink3); font-size: 12px; margin-inline-start: 4px; }
        .st-sort { display: inline-block; margin-inline-start: 2px; font-size: 8px; opacity: .45; }
        .st-sort.on { opacity: 1; color: var(--gold-bright, #f5d27a); }
        @media (max-width: 640px) {
          .cr-table th { font-size: 10.5px; padding: 9px 3px; }
          .cr-table td { padding: 9px 3px; font-size: 13.5px; }
          .at-more td { padding: 10px 12px 12px; }
        }
      ` }} />

      <div className="at-top">
        <h1>تقرير الحضور</h1>
        <a className="sr-xl" href="/api/reports/attendance" download>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /><path d="M6 8h12M6 12h12M6 16h12M11 6v12" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /></svg>
          إكسل
        </a>
      </div>

      {!d.hasActiveProgram && <div className="u-note warn" style={{ marginBottom: 12 }}>لا يوجد برنامج فعّال الآن.</div>}

      <section className="sr-info">
        <div className="t"><span>كل الحلقات</span><small>{d.circles.length} حلقة · {d.total.total} طالب</small></div>
        <div className="ks">
          <div><b style={{ color: '#8EE3B5' }}>{d.total.onTime}</b><small>حاضر</small></div>
          {hasLate && <div><b style={{ color: '#F5D27A' }}>{d.total.late}</b><small>متأخر</small></div>}
          <div><b style={{ color: '#FFB4B4' }}>{d.total.absent}</b><small>غائب</small></div>
          {d.total.unset > 0 && <div><b>{d.total.unset}</b><small>لم يُسجَّل</small></div>}
          <div><b>{d.total.pct}%</b><small>النسبة</small></div>
        </div>
        <div className="pg"><i style={{ width: `${d.total.pct}%` }} /></div>
      </section>

      <LateTimeSetting onSaved={load} />

      {list.length === 0 ? (
        <div className="u-empty">لا توجد حلقات فيها طلاب معتمدون.</div>
      ) : (
        <div className="cr-card">
          <table className="cr-table">
            <thead>
              <tr>
                <Th k="name">الحلقة</Th>
                <Th k="total">الطلاب</Th>
                <Th k="onTime">حاضر</Th>
                {hasLate && <Th k="late">متأخر</Th>}
                <Th k="absent">غائب</Th>
                <Th k="pct">النسبة</Th>
                <th className="ch" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {list.map((c, i) => {
                const mine = d.students.filter((s) => s.circleId === c.id);
                const late = mine.filter((s) => s.state === 'late').sort((a, b) => a.time.localeCompare(b.time));
                const absent = mine.filter((s) => s.state === 'absent');
                const unset = mine.filter((s) => s.state === 'unset');
                const r = rank.get(c.id)!;
                return (
                  <Fragment key={c.id}>
                    <tr className={`cr-row${i % 2 ? ' z' : ''}${open === c.id ? ' on' : ''}`} onClick={() => setOpen(open === c.id ? null : c.id)}>
                      <td><span className="at-n"><i className={r <= 3 ? 'top' : ''}>{r}</i><span><b>{c.name}</b>{c.teacherName && <small>{c.teacherName}</small>}</span></span></td>
                      <td style={{ color: 'var(--ink2)' }}>{c.total}</td>
                      <td>{c.onTime}</td>
                      {hasLate && <td className={c.late ? '' : 'zero'} style={c.late ? { color: 'var(--warn)' } : undefined}>{c.late || '—'}</td>}
                      <td className={c.absent ? '' : 'zero'} style={c.absent ? { color: 'var(--bad)' } : undefined}>{c.absent || '—'}</td>
                      <td style={{ fontWeight: 800, color: c.pct >= 90 ? 'var(--ok)' : c.pct >= 70 ? 'var(--warn)' : 'var(--bad)' }}>{c.pct}%</td>
                      <td className="ch">{CHEV}</td>
                    </tr>
                    {open === c.id && (
                      <tr className="at-more">
                        <td colSpan={cols}>
                          {late.length + absent.length + unset.length === 0 ? 'الكل حضر في الوقت.' : (
                            <dl>
                              {late.length > 0 && <><dt style={{ color: 'var(--warn)' }}>متأخر</dt><dd>{late.map((s, j) => <Fragment key={s.id}>{j > 0 && '، '}<span>{s.name}<em>{clock(s.time)}</em></span></Fragment>)}</dd></>}
                              {absent.length > 0 && <><dt style={{ color: 'var(--bad)' }}>غائب</dt><dd>{absent.map((s, j) => <Fragment key={s.id}>{j > 0 && '، '}<span>{s.name}</span></Fragment>)}</dd></>}
                              {unset.length > 0 && <><dt>لم يُسجَّل</dt><dd>{unset.map((s, j) => <Fragment key={s.id}>{j > 0 && '، '}<span>{s.name}</span></Fragment>)}</dd></>}
                            </dl>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
