'use client';
import { useEffect, useState } from 'react';

type Row = {
  id: number;
  studentName: string;
  reciterName: string;
  committeeName: string | null;
  hizbNumber: number;
  startedAt: string;
  lastPingAt?: string | null;
};

function fmt(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function startedAtLabel(iso: string): string {
  try {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch { return ''; }
}

export default function LiveSessionsPanel({
  scope = 'all' as 'all' | 'mine',
  allowCancel = false
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [confirmRow, setConfirmRow] = useState<Row | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  // عتبات البطء والتعثر تأتي من الإعدادات، فتغييرها من الإعدادات يغيّر الألوان
  const [slowSec, setSlowSec] = useState(300);
  const [stuckSec, setStuckSec] = useState(600);

  async function load() {
    try {
      const res = await fetch('/api/sessions/live?scope=' + scope, { cache: 'no-store' });
      const data = await res.json();
      setRows(data.rows || []);
      if (data.thresholds) {
        if (typeof data.thresholds.slowSec === 'number') setSlowSec(data.thresholds.slowSec);
        if (typeof data.thresholds.stuckSec === 'number') setStuckSec(data.thresholds.stuckSec);
      }
    } catch {}
    setLoading(false);
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      await load();
      if (!alive) return;
    })();
    const poll = setInterval(load, 5_000);
    return () => { alive = false; clearInterval(poll); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  async function doCancel() {
    if (!confirmRow || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/sessions/${confirmRow.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'cancel' })
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setCancelError(d.error || 'تعذر إلغاء الجلسة');
        setCancelling(false);
        return;
      }
      setRows((prev) => prev.filter((r) => r.id !== confirmRow.id));
      setConfirmRow(null);
    } catch {
      setCancelError('خطأ في الاتصال بالخادم');
    } finally {
      setCancelling(false);
    }
  }

  // Escape closes the modal
  useEffect(() => {
    if (!confirmRow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cancelling) setConfirmRow(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmRow, cancelling]);

  return (
    <div className="u-card">
      <div className="u-card-h">
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: 'var(--bad)' }} />
          الجلسات المباشرة الآن
        </h3>
        {rows.length > 0 && <span className="u-muted" style={{ fontWeight: 800 }}>{rows.length}</span>}
      </div>
      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : rows.length === 0 ? (
        <div className="u-empty">لا توجد جلسات نشطة الآن</div>
      ) : (
        <div className="ls-g">
          <style dangerouslySetInnerHTML={{ __html: `
            .ls-g { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
            .ls-c { position: relative; display: flex; align-items: center; gap: 10px; padding: 10px 12px; padding-inline-start: 15px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); overflow: hidden; }
            .ls-c::before { content: ''; position: absolute; inset-block: 0; inset-inline-start: 0; width: 4px; background: var(--ok); }
            .ls-c.warn::before { background: var(--warn); }
            .ls-c.bad { border-color: color-mix(in srgb, var(--bad) 40%, var(--line)); }
            .ls-c.bad::before { background: var(--bad); }
            .ls-c b { display: block; font-size: 14.5px; font-weight: 800; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .ls-c small { display: block; margin-top: 2px; font-size: 12px; font-weight: 600; color: var(--ink3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .ls-t { flex-shrink: 0; direction: ltr; font-size: 17px; font-weight: 900; font-variant-numeric: tabular-nums; color: var(--ink); }
            .ls-c.warn .ls-t { color: var(--warn); } .ls-c.bad .ls-t { color: var(--bad); }
            .ls-x { flex-shrink: 0; border: 0; background: none; color: var(--ink3); font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; padding: 6px 2px; }
          ` }} />
          {[...rows].sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()).map((r) => {
            const seconds = Math.max(0, Math.floor((Date.now() - new Date(r.startedAt).getTime()) / 1000));
            void tick;
            const tone = stuckSec > 0 && seconds >= stuckSec ? ' bad' : slowSec > 0 && seconds >= slowSec ? ' warn' : '';
            return (
              <div key={r.id} className={`ls-c${tone}`}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b>{r.studentName}</b>
                  <small>
                    الحزب {r.hizbNumber} · {r.reciterName}
                    {r.committeeName ? ` · ${r.committeeName}` : ''}
                  </small>
                </div>
                <span className="ls-t">{fmt(seconds)}</span>
                {allowCancel && (
                  <button type="button" className="ls-x" onClick={() => { setCancelError(null); setConfirmRow(r); }}>
                    إلغاء
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirmRow && (() => {
        const ageSec = Math.max(0, Math.floor((Date.now() - new Date(confirmRow.startedAt).getTime()) / 1000));
        const ageMin = Math.floor(ageSec / 60);
        const ageLabel = ageMin >= 1 ? `${ageMin} دقيقة` : `${ageSec} ثانية`;
        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !cancelling) setConfirmRow(null);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 80,
              display: 'grid',
              placeItems: 'center',
              padding: 16,
              background: 'var(--overlay)'
            }}
          >
            <div
              className="u-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="live-cancel-title"
              style={{ margin: 0, width: '100%', maxWidth: 440 }}
            >
              <div className="u-card-h" style={{ marginBottom: 8 }}>
                <h3 id="live-cancel-title">تأكيد إلغاء الجلسة المباشرة</h3>
                <button
                  type="button"
                  onClick={() => setConfirmRow(null)}
                  disabled={cancelling}
                  className="u-icon-btn"
                  aria-label="إغلاق"
                >
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              <div style={{ background: 'var(--card2)', borderRadius: 10, padding: 12, marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink)' }}>{confirmRow.studentName}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 4, lineHeight: 1.7 }}>
                  الحزب {confirmRow.hizbNumber} · المسمع: {confirmRow.reciterName}
                  {confirmRow.committeeName ? ` · ${confirmRow.committeeName}` : ''}
                  <br />
                  بدأت الساعة {startedAtLabel(confirmRow.startedAt)} (منذ {ageLabel})
                </div>
              </div>

              <p style={{ fontSize: 13, color: 'var(--ink2)', lineHeight: 1.7, marginBottom: 12 }}>
                الإلغاء لا يُسجَّل راسباً، ويُمكِّن المسمع من فتح جلسة جديدة فوراً لنفس الطالب.
              </p>

              {cancelError && (
                <div className="u-note bad" style={{ marginBottom: 12, fontSize: 12.5 }}>⚠ {cancelError}</div>
              )}

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setConfirmRow(null)}
                  disabled={cancelling}
                  className="u-btn u-btn-g"
                >
                  تراجع
                </button>
                <button
                  type="button"
                  onClick={doCancel}
                  disabled={cancelling}
                  className="u-btn u-btn-bad"
                >
                  {cancelling ? 'جاري الإلغاء...' : 'نعم، إلغاء الجلسة'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
