'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Collapse from '@/components/Collapse';
import ReciterQR from '@/components/ReciterQR';
import { useBackClose } from '@/lib/useBackClose';

type Info = { enabled: boolean; shown: number; finished: number; leftHizbs: number; outside: number };
const ar = (n: number) => n.toLocaleString('ar-EG');

/** مطوية «لجنة المتبقين» في الرئيسية (المدير ومشرف المتبقين). */
export default function LeftoverPanel({ base }: { base: 'admin' | 'supervisor' }) {
  const [d, setD] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(false);
  useBackClose(qr, () => setQr(false));
  async function load() {
    const r = await fetch('/api/leftover', { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
    if (r) setD(r);
  }
  useEffect(() => { load(); }, []);
  if (!d || !d.enabled) return null;
  const pct = d.shown ? Math.round((d.finished / d.shown) * 100) : 0;
  const record = base === 'admin' ? '/admin/record?committee=-1' : '/supervisor/record';
  return (
    <section className="lp">
      <style dangerouslySetInnerHTML={{ __html: `
        .lp { background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .lp .cl-h { background: #3D5A2A; color: #fff; }
        .lp .cl-h svg { color: rgba(255,255,255,.75); }
        .lp-t { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
        .lp-t small { font-size: 12px; font-weight: 700; opacity: .8; font-variant-numeric: tabular-nums; }
        .lp-b { padding: 12px; display: grid; gap: 10px; }
        .lp-p { display: flex; align-items: center; gap: 10px; font-size: 12.5px; font-weight: 800; color: var(--ink2); }
        .lp-p > div { flex: 1; height: 8px; border-radius: 8px; background: var(--card2); overflow: hidden; }
        .lp-p i { display: block; height: 100%; background: var(--ok); border-radius: 8px; transition: width .5s ease; }
        .lp-n { font-size: 12px; font-weight: 700; color: var(--warn); }
        .lp-a { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .lp-a > * { height: 44px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font-family: inherit; font-size: 13px; font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; cursor: pointer; }
        .lp-a > .pri { background: #3D5A2A; border-color: #3D5A2A; color: #fff; }
        .lp-a > *:disabled { opacity: .6; }
        .lp-a svg { width: 17px; height: 17px; flex-shrink: 0; }
      ` }} />
      <Collapse id="leftover" title={<span className="lp-t">لجنة المتبقين<small>{ar(d.shown)} طالب · {ar(d.leftHizbs)} حزب باقي</small></span>}>
        <div className="lp-b">
          <div className="lp-p">
            <span>خلّص {ar(d.finished)}</span>
            <div><i style={{ width: `${pct}%` }} /></div>
            <span>{ar(pct)}٪</span>
          </div>
          {d.outside > 0 && <div className="lp-n">+{ar(d.outside)} طالب جديد باقي له أحزاب — حدّث القائمة</div>}
          <div className="lp-a">
            <Link href={`/${base}/leftover`} className="pri">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></svg>التقرير
            </Link>
            <Link href={record}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>الرصد
            </Link>
            <button type="button" onClick={() => setQr(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4" /></svg>الباركود
            </button>
            <button type="button" disabled={busy} onClick={async () => {
              setBusy(true);
              await fetch('/api/leftover', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: true }) }).catch(() => {});
              await load(); setBusy(false);
            }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>{busy ? 'يحدّث…' : 'تحديث'}
            </button>
          </div>
        </div>
      </Collapse>
      {qr && (
        <div className="fixed inset-0 grid place-items-center p-4 z-50" style={{ background: 'var(--overlay)' }}
          role="dialog" aria-modal="true" aria-label="باركود المتبقين" onClick={(e) => e.target === e.currentTarget && setQr(false)}>
          <div style={{ background: 'var(--card)', borderRadius: 20, padding: '20px 16px', width: '100%', maxWidth: 420 }}>
            <ReciterQR committeeId={-1} committeeName="المتبقين" />
            <button type="button" className="u-btn u-btn-g w" style={{ marginTop: 12 }} onClick={() => setQr(false)}>إغلاق</button>
          </div>
        </div>
      )}
    </section>
  );
}
