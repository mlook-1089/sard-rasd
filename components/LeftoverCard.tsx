'use client';
import { useEffect, useMemo, useState } from 'react';

type Row = { id: number; name: string; circle: string | null; committee: string | null; left: number };

/** بطاقة «لجنة المتبقين» المؤقتة في صفحة اللجان: تفعيلها وإخفاء طلاب منها. */
export default function LeftoverCard() {
  const [enabled, setEnabled] = useState(false);
  const [hidden, setHidden] = useState<number[]>([]);
  const [shownCount, setShownCount] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    const d = await fetch('/api/leftover', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    if (d) { setEnabled(!!d.enabled); setHidden(d.hidden || []); setRows(d.students || []); setShownCount(d.shown || 0); }
    setLoaded(true);
  }
  useEffect(() => { load(); }, []);

  async function save(patch: { enabled?: boolean; hidden?: number[]; refresh?: boolean }) {
    setBusy(true);
    try {
      await fetch('/api/leftover', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
      await load();
    } finally { setBusy(false); }
  }

  const hiddenSet = useMemo(() => new Set(hidden), [hidden]);
  const list = useMemo(() => {
    const t = q.trim();
    return rows
      .filter((r) => !t || r.name.includes(t) || (r.circle || '').includes(t) || (r.committee || '').includes(t))
      .sort((a, b) => Number(hiddenSet.has(b.id)) - Number(hiddenSet.has(a.id)));
  }, [rows, q, hiddenSet]);

  if (!loaded) return null;
  return (
    <div className="u-card lo" style={{ marginBottom: 12 }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .lo-h { display: flex; align-items: center; gap: 12px; cursor: pointer; }
        .lo-h > div { flex: 1; min-width: 0; }
        .lo-h b { display: block; font-size: 15.5px; font-weight: 800; color: var(--ink); }
        .lo-h small { display: block; font-size: 12px; font-weight: 600; color: var(--ink3); line-height: 1.6; }
        .lo-sw { position: relative; width: 46px; height: 28px; flex: none; }
        .lo-sw input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
        .lo-sw i { position: absolute; inset: 0; border-radius: 99px; background: var(--line); transition: background .25s; pointer-events: none; }
        .lo-sw i::after { content: ''; position: absolute; top: 3px; inset-inline-start: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.2); transition: transform .25s cubic-bezier(.32,.72,0,1); }
        .lo-sw input:checked + i { background: var(--ok); }
        .lo-sw input:checked + i::after { transform: translateX(-18px); }
        [dir="ltr"] .lo-sw input:checked + i::after { transform: translateX(18px); }
        .lo-st { display: flex; gap: 8px; margin-top: 10px; }
        .lo-st > div { flex: 1; padding: 8px 10px; border-radius: 12px; background: var(--card2); }
        .lo-st span { display: block; font-size: 11.5px; color: var(--ink3); font-weight: 700; }
        .lo-st strong { font-size: 18px; font-weight: 900; color: var(--ink); font-variant-numeric: tabular-nums; }
        .lo-rf { width: 100%; height: 42px; margin-top: 8px; border: 0; border-radius: 12px; background: var(--brand); color: #fff; font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; }
        .lo-rf:disabled { opacity: .6; }
        .lo-d { margin-top: 10px; border: 1px solid var(--line); border-radius: 12px; interpolate-size: allow-keywords; }
        .lo-d::details-content { height: 0; overflow: hidden; transition: height .32s cubic-bezier(.32,.72,0,1), content-visibility .32s allow-discrete; }
        .lo-d[open]::details-content { height: auto; }
        .lo-d summary { list-style: none; padding: 10px 12px; font-size: 13px; font-weight: 800; color: var(--brand-ink); cursor: pointer; display: flex; justify-content: space-between; }
        .lo-d summary::-webkit-details-marker { display: none; }
        .lo-d summary svg { transition: transform .2s; } .lo-d[open] summary svg { transform: rotate(180deg); }
        .lo-in { padding: 0 10px 10px; animation: loIn .3s ease both; }
        @keyframes loIn { from { opacity: 0; transform: translateY(-4px); } }
        .lo-l { display: grid; gap: 4px; max-height: 340px; overflow-y: auto; margin-top: 8px; }
        .lo-r { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; background: var(--card2); cursor: pointer; }
        .lo-r.off { opacity: .5; }
        .lo-r input { width: 18px; height: 18px; accent-color: var(--brand); flex: none; }
        .lo-r div { flex: 1; min-width: 0; }
        .lo-r b { display: block; font-size: 13.5px; font-weight: 800; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .lo-r small { font-size: 11.5px; color: var(--ink3); font-weight: 600; }
        .lo-r em { font-style: normal; font-size: 12px; font-weight: 800; color: var(--warn); white-space: nowrap; }
      ` }} />
      <label className="lo-h">
        <div>
          <b>لجنة المتبقين (مؤقتة)</b>
          <small>تجمع كل طالب لديه أحزاب متبقية من جميع اللجان، ويبقى الطالب في لجنته الأصلية. تظهر للمسمِّعين لجنةً باسم «المتبقين»، ويُحذف منها من أتمّ عند تحديث القائمة.</small>
        </div>
        <span className="lo-sw">
          <input type="checkbox" checked={enabled} disabled={busy}
            onChange={(e) => { const v = e.target.checked; setEnabled(v); save({ enabled: v }); }} aria-label="تفعيل لجنة المتبقين" />
          <i />
        </span>
      </label>

      {enabled && (
        <>
          <div className="lo-st">
            <div><span>في القائمة حاليًا</span><strong>{shownCount}</strong></div>
            <div><span>لديهم أحزاب متبقية</span><strong>{rows.length}</strong></div>
          </div>
          <button type="button" className="lo-rf" disabled={busy} onClick={() => save({ refresh: true })}>{busy ? 'جاري التحديث…' : '↻ تحديث القائمة (حذف من أتمّ وإضافة الجدد)'}</button>
          <details className="lo-d">
            <summary>
              <span>إخفاء طلاب من القائمة</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
            </summary>
            <div className="lo-in">
              <input className="u-input" placeholder="بحث بالاسم أو الحلقة أو اللجنة" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="lo-l">
                {list.map((r) => {
                  const on = !hiddenSet.has(r.id);
                  return (
                    <label key={r.id} className={`lo-r${on ? '' : ' off'}`}>
                      <input type="checkbox" checked={on} onChange={() => {
                        const next = on ? [...hidden, r.id] : hidden.filter((x) => x !== r.id);
                        setHidden(next); save({ hidden: next });
                      }} />
                      <div><b>{r.name}</b><small>{[r.circle, r.committee].filter(Boolean).join(' · ')}</small></div>
                      <em>متبقٍّ {r.left}</em>
                    </label>
                  );
                })}
                {list.length === 0 && <div className="u-empty">لا يوجد طلاب لديهم أحزاب متبقية</div>}
              </div>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
