'use client';
import { useEffect, useMemo, useState } from 'react';
import { committeeNumber } from '@/lib/committeeLabel';

type Row = { id: number; name: string; circle: string | null; committee: string | null; planned: number; done: number; left: number };
type Sort = 'left' | 'circle' | 'committee' | 'name';
const SORTS: [Sort, string][] = [['left', 'الأكثر باقي'], ['circle', 'الحلقة'], ['committee', 'اللجنة'], ['name', 'الاسم']];
// نفس التقارير: [رقم اللجنة] الحلقة
const sub = (r: Row) => `${r.committee ? `[${committeeNumber(r.committee) ?? r.committee}] ` : ''}${r.circle || ''}`.trim();
const ar = (n: number) => n.toLocaleString('ar-EG');

/** تقرير طلاب «لجنة المتبقين»: ترتيب وتجميع حسب الحلقة/اللجنة/الباقي. */
export default function LeftoverReport() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [sort, setSort] = useState<Sort>('left');
  const [q, setQ] = useState('');
  const [hideDone, setHideDone] = useState(false);

  useEffect(() => {
    fetch('/api/leftover?report=1', { cache: 'no-store' }).then((r) => r.json()).then((d) => setRows(d.rows || [])).catch(() => setRows([]));
  }, []);

  const groups = useMemo(() => {
    if (!rows) return [];
    const t = q.trim();
    const list = rows.filter((r) => (!hideDone || r.left > 0) && (!t || r.name.includes(t) || (r.circle || '').includes(t)));
    const byLeft = (a: Row, b: Row) => b.left - a.left || a.name.localeCompare(b.name, 'ar');
    if (sort === 'left') return [{ key: '', rows: [...list].sort(byLeft) }];
    if (sort === 'name') return [{ key: '', rows: [...list].sort((a, b) => a.name.localeCompare(b.name, 'ar')) }];
    const m = new Map<string, Row[]>();
    for (const r of list) {
      const k = (sort === 'circle' ? r.circle : r.committee) || 'بدون';
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    }
    return Array.from(m, ([key, rs]) => ({ key, rows: rs.sort(byLeft) })).sort((a, b) => a.key.localeCompare(b.key, 'ar', { numeric: true }));
  }, [rows, sort, q, hideDone]);

  const tot = useMemo(() => {
    const r = rows || [];
    return { n: r.length, done: r.filter((x) => x.left === 0).length, left: r.reduce((t, x) => t + x.left, 0) };
  }, [rows]);

  return (
    <div className="lr">
      <style dangerouslySetInnerHTML={{ __html: `
        .lr { display: grid; gap: 12px; }
        .lr-top { background: #3D5A2A; color: #fff; border-radius: 16px; padding: 14px; display: grid; gap: 10px; }
        .lr-top h1 { margin: 0; font-size: 18px; font-weight: 900; }
        .lr-k { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; }
        .lr-k b { display: block; font-size: 20px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .lr-k span { font-size: 11.5px; font-weight: 700; opacity: .75; }
        .lr-k > div + div { border-inline-start: 1px solid rgba(255,255,255,.18); }
        .lr-s { display: grid; grid-template-columns: repeat(4, 1fr); background: var(--card2); border-radius: 12px; padding: 3px; gap: 3px; }
        .lr-s button { border: 0; background: none; height: 36px; border-radius: 10px; font-family: inherit; font-size: 12.5px; font-weight: 800; color: var(--ink3); cursor: pointer; }
        .lr-s button.on { background: var(--card); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.08); }
        .lr-f { display: flex; gap: 8px; align-items: center; }
        .lr-f input[type=search] { flex: 1; min-width: 0; height: 40px; border: 1px solid var(--line); border-radius: 12px; padding: 0 12px; font-family: inherit; font-size: 14px; background: var(--card); color: var(--ink); }
        .lr-f label { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: var(--ink2); white-space: nowrap; flex-shrink: 0; }
        .lr-g { background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .lr-gh { display: flex; justify-content: space-between; padding: 9px 14px; background: var(--card2); font-size: 13px; font-weight: 900; color: var(--ink); }
        .lr-gh span { font-weight: 700; color: var(--ink3); font-size: 12px; }
        .lr-r { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; padding: 10px 14px; align-items: center; }
        .lr-r + .lr-r { border-top: 1px solid var(--line); }
        .lr-n { font-size: 14px; font-weight: 800; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex-shrink: 0; }
        .lr-m { font-size: 11.5px; font-weight: 700; color: var(--ink3); grid-column: 1; }
        .lr-v { grid-row: 1 / span 3; grid-column: 2; text-align: center; min-width: 54px; }
        .lr-v b { display: block; font-size: 18px; font-weight: 900; color: var(--warn); font-variant-numeric: tabular-nums; line-height: 1.1; }
        .lr-v small { font-size: 10.5px; font-weight: 700; color: var(--ink3); }
        .lr-v.ok b { color: var(--ok); font-size: 14px; }
        .lr-bar { grid-column: 1; height: 4px; border-radius: 4px; background: var(--card2); overflow: hidden; margin-top: 3px; }
        .lr-bar i { display: block; height: 100%; background: var(--ok); border-radius: 4px; }
        .lr-e { text-align: center; padding: 30px 10px; color: var(--ink3); font-weight: 700; font-size: 13px; }
      ` }} />
      <div className="lr-top">
        <h1>تقرير لجنة المتبقين</h1>
        <div className="lr-k">
          <div><b>{ar(tot.n)}</b><span>طالب</span></div>
          <div><b>{ar(tot.done)}</b><span>خلّصوا</span></div>
          <div><b>{ar(tot.left)}</b><span>حزب باقي</span></div>
        </div>
      </div>
      <div className="lr-s" role="tablist" aria-label="الترتيب">
        {SORTS.map(([k, l]) => <button key={k} type="button" className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}
      </div>
      <div className="lr-f">
        <input type="search" placeholder="ابحث باسم الطالب أو الحلقة" value={q} onChange={(e) => setQ(e.target.value)} />
        <label><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> إخفاء المنتهين</label>
      </div>
      {!rows ? <div className="lr-e">جاري التحميل…</div>
        : !groups.some((g) => g.rows.length) ? <div className="lr-e">ما فيه طلاب</div>
        : groups.map((g) => (
          <div className="lr-g" key={g.key || 'all'}>
            {g.key && <div className="lr-gh">{g.key}<span>{ar(g.rows.length)} طالب · {ar(g.rows.reduce((t, r) => t + r.left, 0))} حزب</span></div>}
            {g.rows.map((r) => (
              <div className="lr-r" key={r.id}>
                <div className="lr-n">{r.name}</div>
                <div className={r.left ? 'lr-v' : 'lr-v ok'}>{r.left ? <><b>{ar(r.left)}</b><small>من {ar(r.planned)}</small></> : <b>✓ خلّص</b>}</div>
                <div className="lr-m">{sub(r) || ' '}</div>
                <div className="lr-bar"><i style={{ width: `${r.planned ? Math.round((r.done / r.planned) * 100) : 0}%` }} /></div>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
