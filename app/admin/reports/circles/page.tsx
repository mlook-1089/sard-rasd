'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import PageLoading from '@/components/PageLoading';
import CirclesAttendanceReport from '@/components/CirclesAttendanceReport';
import CirclesTotalReport from '@/components/CirclesTotalReport';

function buildWhatsAppUrl(phone: string | null | undefined, text: string): string {
  const encoded = encodeURIComponent(text);
  if (!phone) return `https://wa.me/?text=${encoded}`;
  let digits = String(phone).replace(/\D+/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) {
    digits = '966' + digits.slice(1);
  } else if (digits.startsWith('5') && digits.length === 9) {
    digits = '966' + digits;
  } else if (digits.startsWith('0') && digits.length >= 9) {
    digits = '966' + digits.slice(1);
  }
  return digits.length >= 8
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

type Row = {
  id: number; name: string; teacherName: string; teacherPhone: string;
  studentsCount: number; target: number; recited: number; passed: number; failed: number;
  pending: number; totalScore: number; scoreNum: number;
};

function formatCircleWhatsApp(r: Row): string {
  const lines = ['السلام عليكم ورحمة الله', `تقرير الحلقة: ${r.name || '—'}`];
  if (r.teacherName) lines.push(`المعلم: ${r.teacherName}`);
  lines.push(
    `عدد الطلاب: ${r.studentsCount}`,
    `إجمالي الهدف: ${r.target} حزب`,
    `المرصود: ${r.recited} (مجتاز ${r.passed} · راسب ${r.failed})`,
    `المتبقي: ${r.pending}`,
    `الدرجة: ${r.recited > 0 ? `${r.scoreNum}%` : '—'}`
  );
  return lines.join('\n');
}

type SortKey = 'name' | 'studentsCount' | 'target' | 'recited' | 'pending' | 'scoreNum';

const CHEV = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
);

const VIEWS = [['progress', 'الدرجة'], ['attendance', 'الحضور'], ['total', 'الإجمالي']] as const;
type View = (typeof VIEWS)[number][0];

// تقرير الحلقات بثلاث طرق: الدرجة، والحضور، والإجمالي (الدرجة والحضور)
export default function CirclesReportPage() {
  const [view, setView] = useState<View>('progress');
  // الخيار محفوظ في الرابط، فتحديث الصفحة ما يرجّعك للأول
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('v');
    if (VIEWS.some(([k]) => k === v)) setView(v as View);
  }, []);
  function pick(v: View) {
    setView(v);
    window.history.replaceState(window.history.state, '', v === 'progress' ? window.location.pathname : `?v=${v}`);
  }
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: `
        .cv { display: grid; grid-template-columns: repeat(3, 1fr); margin-bottom: 12px; border-bottom: 1.5px solid var(--line); }
        .cv button { border: 0; background: none; font: inherit; font-size: 14.5px; font-weight: 800; color: var(--ink3); min-height: 44px; padding: 8px 4px; margin-bottom: -1.5px; border-bottom: 3px solid transparent; cursor: pointer; }
        .cv button[aria-selected=true] { color: var(--brand); border-bottom-color: var(--brand); }
      ` }} />
      <div className="u-page" style={{ paddingBottom: 0 }}>
        <div className="cv" role="tablist" aria-label="طريقة عرض تقرير الحلقات">
          {VIEWS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => pick(k)}>{label}</button>)}
        </div>
      </div>
      {view === 'progress' ? <CirclesProgressReport /> : view === 'attendance' ? <CirclesAttendanceReport /> : <CirclesTotalReport />}
    </>
  );
}

// نفس شكل تقرير الطلاب: ملخص فوق، وجدول، والضغط على حلقة يطلع زر طلابها وواتساب المعلم
function CirclesProgressReport() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('scoreNum');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/reports/circles?format=json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { rows: [] }))
      .then((d) => {
        if (!alive) return;
        setRows((d.rows || []).map((r: any) => ({
          id: r.id, name: r.name || '', teacherName: r.teacherName || '', teacherPhone: r.teacherPhone || '',
          studentsCount: Number(r.studentsCount || 0), target: Number(r.target || 0), recited: Number(r.recited || 0),
          passed: Number(r.passed || 0), failed: Number(r.failed || 0), pending: Number(r.pending || 0),
          totalScore: Number(r.totalScore || 0), scoreNum: Number(r.scoreNum || 0)
        })));
      })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir(key === 'name' ? 'asc' : 'desc'); }
  }
  const glyph = (key: SortKey) => (
    <span className={`st-sort${sortKey === key ? ' on' : ''}`}>{sortKey === key && sortDir === 'asc' ? '▲' : '▼'}</span>
  );

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    const f = rows.filter((r) => !query || r.name.toLowerCase().includes(query) || r.teacherName.toLowerCase().includes(query));
    return [...f].sort((a, b) => {
      const cmp = sortKey === 'name' ? a.name.localeCompare(b.name, 'ar') : (a[sortKey] as number) - (b[sortKey] as number);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, q, sortKey, sortDir]);

  const tot = useMemo(() => rows.reduce((a, r) => ({ s: a.s + r.studentsCount, t: a.t + r.target, m: a.m + r.recited, g: a.g + r.totalScore }), { s: 0, t: 0, m: 0, g: 0 }), [rows]);
  const grade = tot.m ? `${Math.round((tot.g / tot.t) * 10) / 10}%` : '—';
  const pct = tot.t ? Math.min(100, Math.round((tot.m / tot.t) * 100)) : 0;

  if (loading) return <PageLoading />;

  return (
    <div className="u-page pg-enter">
      <style dangerouslySetInnerHTML={{ __html: `
        .sr-info { padding: 12px 14px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #0C4A4D, #146B6C); margin-bottom: 12px; }
        .sr-info .t { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
        .sr-info .t span { font-size: 13px; font-weight: 800; }
        .sr-info .t small { font-size: 11.5px; font-weight: 600; opacity: .72; }
        .sr-info .ks { display: grid; grid-template-columns: repeat(4, 1fr); }
        .sr-info .ks > div { text-align: center; padding: 0 4px; }
        .sr-info .ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.16); }
        .sr-info .ks b { display: block; font-size: 22px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .sr-info .ks small { display: block; font-size: 11px; font-weight: 700; opacity: .72; margin-top: 2px; }
        .sr-info .pg { margin-top: 11px; height: 6px; border-radius: 6px; background: rgba(255,255,255,.16); overflow: hidden; }
        .sr-info .pg i { display: block; height: 100%; background: #4BE08A; border-radius: 6px; }
        .sr-xl { display: inline-flex; align-items: center; gap: 6px; padding: 0 13px; border-radius: 12px; background: var(--card); border: 1.5px solid color-mix(in srgb, var(--ok) 30%, var(--line)); color: var(--ok); font-weight: 800; font-size: 13px; text-decoration: none; white-space: nowrap; }
        .cr-card { background: var(--card); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; overflow: clip; box-shadow: var(--shadow); }
        .cr-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .cr-table thead tr { background: var(--brand); }
        .cr-table th { position: sticky; top: 0; z-index: 2; background: var(--brand); color: rgba(255,255,255,.82); font-size: 11.5px; font-weight: 700; padding: 10px 6px; text-align: center; white-space: nowrap; cursor: pointer; user-select: none; }
        .cr-table th:first-child, .cr-table td:first-child { text-align: start; padding-inline-start: 14px; }
        .cr-table th.ch { cursor: default; width: 1%; }
        .cr-table td { padding: 10px 6px; border-bottom: 1px solid var(--line); text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }
        .cr-table tbody tr.cr-row { cursor: pointer; }
        .cr-table tbody tr.cr-row:nth-of-type(4n+3) { background: color-mix(in srgb, var(--brand) 5%, var(--card)); }
        .cr-table td .nm { font-weight: 800; color: var(--ink); }
        .cr-table td .sub { display: block; font-size: 11.5px; color: var(--ink3); font-weight: 600; margin-top: 1px; }
        .cr-table td.ch { width: 1%; color: var(--ink3); opacity: .55; padding-inline: 2px 10px; transition: transform .15s; }
        .cr-table tr.on td.ch svg { transform: rotate(-90deg); }
        .cr-acts td { background: color-mix(in srgb, var(--brand) 4%, var(--card)); padding: 8px 12px 12px; }
        .cr-acts .b { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .cr-acts .u-btn { justify-content: center; text-decoration: none; }
        .st-sort { display: inline-block; margin-inline-start: 2px; font-size: 8px; opacity: .45; }
        .st-sort.on { opacity: 1; color: var(--gold-bright, #f5d27a); }
        @media (max-width: 640px) {
          .cr-table th { font-size: 10.5px; padding: 9px 3px; }
          .cr-table td { padding: 9px 3px; font-size: 13.5px; }
        }
      ` }} />

      <h1 style={{ margin: '0 0 10px', fontSize: 19, fontWeight: 800, color: 'var(--ink)' }}>تقرير الحلقات</h1>

      <section className="sr-info">
        <div className="t"><span>كل الحلقات</span><small>{rows.length} حلقة · {tot.s} طالب</small></div>
        <div className="ks">
          <div><b>{tot.t}</b><small>الهدف</small></div>
          <div><b style={{ color: '#8EE3B5' }}>{tot.m}</b><small>المرصود</small></div>
          <div><b style={{ color: '#FFB4B4' }}>{Math.max(0, tot.t - tot.m)}</b><small>المتبقي</small></div>
          <div><b>{grade}</b><small>الدرجة</small></div>
        </div>
        <div className="pg"><i style={{ width: `${pct}%` }} /></div>
      </section>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <div className="u-search" style={{ flex: 1, minWidth: 0 }}>
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث باسم الحلقة أو المعلم..." />
        </div>
        <a className="sr-xl" href="/api/reports/circles" download>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /><path d="M6 8h12M6 12h12M6 16h12M11 6v12" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /></svg>
          إكسل
        </a>
      </div>

      {list.length === 0 ? (
        <div className="u-empty">لا توجد حلقات مطابقة.</div>
      ) : (
        <div className="cr-card">
          <table className="cr-table">
            <thead>
              <tr>
                <th onClick={() => toggleSort('name')}>الحلقة{glyph('name')}</th>
                <th onClick={() => toggleSort('studentsCount')}>الطلاب{glyph('studentsCount')}</th>
                <th onClick={() => toggleSort('target')}>الأحزاب{glyph('target')}</th>
                <th onClick={() => toggleSort('recited')}>المرصود{glyph('recited')}</th>
                <th onClick={() => toggleSort('pending')}>المتبقي{glyph('pending')}</th>
                <th onClick={() => toggleSort('scoreNum')}>الدرجة{glyph('scoreNum')}</th>
                <th className="ch" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <Fragment key={r.id}>
                  <tr className={`cr-row${open === r.id ? ' on' : ''}`} onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <td><span className="nm">{r.name}</span>{r.teacherName && <span className="sub">{r.teacherName}</span>}</td>
                    <td>{r.studentsCount}</td>
                    <td style={{ color: 'var(--ink2)' }}>{r.target}</td>
                    <td>{r.recited}</td>
                    <td style={{ color: r.pending > 0 ? 'var(--bad)' : 'var(--ink3)', fontWeight: 800 }}>{r.pending > 0 ? r.pending : '—'}</td>
                    <td style={{ color: !r.recited ? 'var(--ink3)' : r.scoreNum >= 80 ? 'var(--ok)' : r.scoreNum >= 60 ? 'var(--warn)' : 'var(--bad)', fontWeight: 800 }}>{r.recited > 0 ? `${r.scoreNum}%` : '—'}</td>
                    <td className="ch">{CHEV}</td>
                  </tr>
                  {open === r.id && (
                    <tr className="cr-acts">
                      <td colSpan={7}>
                        <div className="b">
                          <a className="u-btn u-btn-s sm" href={`/admin/reports/students?circle=${encodeURIComponent(r.name)}`}>طلابها</a>
                          <a className="u-btn u-btn-ok sm" href={buildWhatsAppUrl(r.teacherPhone, formatCircleWhatsApp(r))} target="_blank" rel="noopener noreferrer">واتساب للمعلم</a>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
