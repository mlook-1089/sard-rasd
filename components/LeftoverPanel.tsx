'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Collapse from '@/components/Collapse';

type Info = { enabled: boolean; shown: number; finished: number; leftHizbs: number; outside: number };

/** مطوية «لجنة المتبقين» في الرئيسية (المدير ومشرف المتبقين): الأرقام وزر التحديث. */
export default function LeftoverPanel({ recordHref }: { recordHref: string }) {
  const [d, setD] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  async function load() {
    const r = await fetch('/api/leftover', { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
    if (r) setD(r);
  }
  useEffect(() => { load(); }, []);
  if (!d || !d.enabled) return null;
  return (
    <section className="lp">
      <style dangerouslySetInnerHTML={{ __html: `
        .lp { background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .lp .cl-h { background: #5B4A12; color: #fff; }
        .lp .cl-h svg { color: rgba(255,255,255,.75); }
        .lp-g { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 12px; }
        .lp-g > div { padding: 8px 10px; border-radius: 12px; background: var(--card2); text-align: center; }
        .lp-g b { display: block; font-size: 20px; font-weight: 900; color: var(--ink); font-variant-numeric: tabular-nums; }
        .lp-g span { font-size: 11.5px; font-weight: 700; color: var(--ink3); }
        .lp-a { display: flex; gap: 8px; padding: 0 12px 12px; }
        .lp-a > * { flex: 1; height: 42px; border-radius: 12px; font-family: inherit; font-size: 13px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; text-decoration: none; cursor: pointer; }
        .lp-a button { border: 0; background: var(--brand); color: #fff; }
        .lp-a button:disabled { opacity: .6; }
        .lp-a a { border: 1px solid var(--line); background: var(--card); color: var(--ink2); }
        .lp-n { padding: 0 12px 12px; font-size: 12px; font-weight: 700; color: var(--ink3); }
      ` }} />
      <Collapse id="leftover" title="لجنة المتبقين">
        <div className="lp-g">
          <div><b>{d.shown}</b><span>في القائمة</span></div>
          <div><b style={{ color: 'var(--ok)' }}>{d.finished}</b><span>خلّصوا منها</span></div>
          <div><b style={{ color: 'var(--warn)' }}>{d.leftHizbs}</b><span>حزب باقي</span></div>
        </div>
        {d.outside > 0 && <div className="lp-n">فيه {d.outside} طالب صار باقي له أحزاب وما هو بالقائمة — حدّثها عشان ينضاف.</div>}
        <div className="lp-a">
          <button type="button" disabled={busy} onClick={async () => {
            setBusy(true);
            await fetch('/api/leftover', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: true }) }).catch(() => {});
            await load(); setBusy(false);
          }}>{busy ? 'جاري التحديث…' : '↻ تحديث القائمة'}</button>
          <Link href={recordHref}>رصد المتبقين</Link>
        </div>
      </Collapse>
    </section>
  );
}
