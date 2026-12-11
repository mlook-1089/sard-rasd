'use client';
import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';

// The QR code a supervisor shows a reciter: scanning it opens the site signed in as a reciter
// with this committee chosen. The link inside lasts 12 hours; «تحديث» makes a fresh one.
export default function ReciterQR({ committeeId, committeeName }: { committeeId?: number; committeeName?: string }) {
  const [svg, setSvg] = useState('');
  const [until, setUntil] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const q = committeeId ? `?committeeId=${committeeId}` : '';
      const r = await fetch(`/api/reciter-invite${q}`, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'تعذّر إنشاء الباركود');
      setSvg(await QRCode.toString(d.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#013856', light: '#ffffff' } }));
      setUntil(d.expiresAt);
    } catch (e: any) {
      setErr(e?.message || 'تعذّر إنشاء الباركود');
    } finally {
      setBusy(false);
    }
  }, [committeeId]);

  useEffect(() => { load(); }, [load]);

  const time = until ? new Intl.DateTimeFormat('ar-SA', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(until)) : '';

  return (
    <div className="rq">
      <style dangerouslySetInnerHTML={{ __html: `
        .rq { display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; }
        .rq h2 { margin: 0; font-size: 19px; font-weight: 800; color: var(--ink); }
        .rq p { margin: 0; font-size: 13.5px; color: var(--ink2); line-height: 1.7; }
        .rq-box { width: min(78vw, 320px); aspect-ratio: 1; padding: 14px; border-radius: 22px; background: #fff; border: 1px solid var(--line); box-shadow: var(--shadow); display: grid; place-items: center; }
        .rq-box svg { width: 100%; height: 100%; display: block; }
        .rq-box.dim { opacity: .35; }
        .rq-c { display: inline-block; padding: 4px 14px; border-radius: 99px; background: var(--brand); color: #fff; font-size: 14px; font-weight: 800; }
        .rq small { font-size: 12px; color: var(--ink3); }
      ` }} />
      <h2>امسح الباركود للدخول كمسمع</h2>
      {committeeName && <span className="rq-c">{committeeName}</span>}
      <div className={`rq-box${busy ? ' dim' : ''}`} aria-label="باركود دخول المسمع" role="img" dangerouslySetInnerHTML={{ __html: svg }} />
      {err ? <div className="u-note bad">{err}</div> : (
        <p>يفتح المسمع كاميرا جواله ويوجّهها إلى الباركود، فيدخل بوابة المسمع مباشرة واللجنة محددة، ثم يكتب اسمه فقط.</p>
      )}
      {time && <small>صالح حتى الساعة {time}</small>}
      <button type="button" className="u-btn u-btn-s sm" onClick={load} disabled={busy}>{busy ? 'جاري التحديث…' : 'تحديث الباركود'}</button>
    </div>
  );
}
