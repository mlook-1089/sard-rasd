'use client';
import { useEffect, useMemo, useRef, useState } from 'react';

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
function dayLabel(d: Date) {
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return 'اليوم';
  if (dayKey(d) === dayKey(y)) return 'أمس';
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  } catch {
    return d.toLocaleDateString('ar');
  }
}
const timeOf = (d: Date) => d.toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' });

export default function SupSessions() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const d = await fetch('/api/sessions').then((r) => r.json());
      setRows(d.rows || []);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const groups = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = rows
      .filter((r) => !onlyFailed || (r.score != null && !r.passed))
      .filter((r) => !query || [r.studentName, r.reciterName, String(r.hizbNumber)].some((x) => (x || '').toString().toLowerCase().includes(query)))
      .sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime());
    const out: { key: string; label: string; items: any[] }[] = [];
    for (const r of list) {
      const d = new Date(r.startedAt);
      const k = dayKey(d);
      let g = out[out.length - 1];
      if (!g || g.key !== k) { g = { key: k, label: dayLabel(d), items: [] }; out.push(g); }
      g.items.push(r);
    }
    return out;
  }, [rows, q, onlyFailed]);
  const shown = groups.reduce((n, g) => n + g.items.length, 0);
  const failedCount = rows.filter((r) => r.score != null && !r.passed).length;

  return (
    <div className="u-page sl-page">
      <style dangerouslySetInnerHTML={{ __html: `
        .sl-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
        .sl-head h1 { flex: 1; margin: 0; font-size: 20px; font-weight: 800; color: var(--ink); }
        .sl-xl { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border-radius: 11px; border: 1px solid var(--line); background: var(--card); color: var(--ok); font-size: 13px; font-weight: 800; text-decoration: none; }
        .sl-tools { display: flex; gap: 8px; margin-bottom: 12px; }
        .sl-tools .u-search { flex: 1 1 0; min-width: 0; margin: 0; }
        .sl-seg button { white-space: nowrap; }
        .sl-seg { display: flex; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 3px; flex-shrink: 0; }
        .sl-seg button { border: 0; background: none; font-family: inherit; font-size: 12.5px; font-weight: 800; color: var(--ink3); padding: 0 10px; border-radius: 9px; cursor: pointer; }
        .sl-seg button.on { background: var(--brand); color: #fff; }
        .sl-day { margin: 14px 4px 6px; display: flex; justify-content: space-between; font-size: 12px; font-weight: 800; color: var(--ink2); }
        .sl-day small { font-weight: 700; color: var(--ink3); }
        .sl-list { background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
        .sl-row { width: 100%; display: flex; align-items: center; gap: 11px; padding: 10px 12px; border: 0; border-top: 1px solid var(--line); background: none; font-family: inherit; text-align: start; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .sl-row:first-child { border-top: 0; }
        .sl-row:active { background: color-mix(in srgb, var(--brand) 6%, var(--card)); }
        .sl-sc { flex-shrink: 0; width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; font-size: 16px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .sl-sc.ok { background: color-mix(in srgb, var(--ok) 13%, var(--card)); color: var(--ok); }
        .sl-sc.bad { background: color-mix(in srgb, var(--bad) 12%, var(--card)); color: var(--bad); }
        .sl-sc.na { background: var(--card2, #F1F5F9); color: var(--ink3); }
        .sl-tx { flex: 1; min-width: 0; }
        .sl-tx b { display: block; font-size: 14px; font-weight: 800; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .sl-tx span { display: block; margin-top: 1px; font-size: 11.5px; color: var(--ink3); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .sl-tx .e { color: var(--bad); } .sl-tx .a { color: var(--warn); }
        .sl-tm { flex-shrink: 0; font-size: 11px; color: var(--ink3); font-weight: 700; }
      ` }} />

      <div className="sl-head">
        <h1>سجل اللجنة</h1>
        <a href="/api/reports/sessions" className="sl-xl">
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"/></svg>
          إكسل
        </a>
      </div>

      {err && (
        <div role="alert" className="u-note bad" style={{ position: 'sticky', top: 8, zIndex: 20, boxShadow: 'var(--shadow-lg)' }}>⚠ {err}</div>
      )}

      <div className="sl-tools">
        <div className="u-search">
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="طالب، مسمّع، أو رقم حزب" />
        </div>
        <div className="sl-seg" role="group" aria-label="تصفية النتائج">
          <button type="button" className={!onlyFailed ? 'on' : ''} onClick={() => setOnlyFailed(false)}>الكل</button>
          <button type="button" className={onlyFailed ? 'on' : ''} onClick={() => setOnlyFailed(true)}>راسب {failedCount > 0 ? failedCount : ''}</button>
        </div>
      </div>

      {loading ? (
        <div className="u-card"><div className="u-empty">...جاري التحميل</div></div>
      ) : rows.length === 0 ? (
        <div className="u-card"><div className="u-empty">لا توجد سجلات</div></div>
      ) : shown === 0 ? (
        <div className="u-card"><div className="u-empty">لا توجد نتائج</div></div>
      ) : (
        groups.map((g) => (
          <section key={g.key}>
            <div className="sl-day"><span>{g.label}</span><small>{g.items.length} تسميع</small></div>
            <div className="sl-list">
              {g.items.map((r) => {
                const d = new Date(r.startedAt);
                const cls = r.score == null ? 'na' : r.passed ? 'ok' : 'bad';
                return (
                  <button key={r.id} type="button" className="sl-row" onClick={() => setEditing(r)}>
                    <span className={`sl-sc ${cls}`}>{r.score ?? '—'}</span>
                    <span className="sl-tx">
                      <b>{r.studentName}</b>
                      <span>
                        حزب {r.hizbNumber}
                        {Number(r.errors) > 0 && <> · <i className="e" style={{ fontStyle: 'normal' }}>{r.errors} خطأ</i></>}
                        {Number(r.alerts) > 0 && <> · <i className="a" style={{ fontStyle: 'normal' }}>{r.alerts} تنبيه</i></>}
                        {r.reciterName ? ` · ${r.reciterName}` : ''}
                      </span>
                    </span>
                    <span className="sl-tm">{timeOf(d)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))
      )}

      {editing && (
        <EditRecordModal
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
          onDelete={() => { const r = editing; setEditing(null); setDeleting(r); }}
          onError={(m) => { setErr(m); setTimeout(() => setErr(null), 3200); }}
        />
      )}

      {deleting && (
        <DeleteConfirmModal
          row={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => { setDeleting(null); load(); }}
          onError={(m) => { setErr(m); setTimeout(() => setErr(null), 3200); }}
        />
      )}
    </div>
  );
}

function DeleteConfirmModal({ row, onClose, onDeleted, onError }: {
  row: any;
  onClose: () => void;
  onDeleted: () => void;
  onError: (m: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  async function confirmDelete() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/sessions/${row.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        onError(d.error || `فشل الحذف (HTTP ${res.status})`);
        setSaving(false);
        return;
      }
      onDeleted();
    } catch {
      onError('خطأ في الاتصال بالخادم');
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="del-modal-title"
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'grid', placeItems: 'center', padding: 16, background: 'var(--overlay)' }}
    >
      <div className="u-card" style={{ margin: 0, width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column' }}>
        <div className="u-card-h" style={{ marginBottom: 10 }}>
          <h3 id="del-modal-title">تأكيد حذف السجل</h3>
          <button type="button" onClick={onClose} disabled={saving} className="u-icon-btn" aria-label="إغلاق">
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div style={{ marginBottom: 16, lineHeight: 1.6 }}>
          هل أنت متأكد من حذف سجل التسميع للطالب <b>{row.studentName}</b> (الحزب <b>{row.hizbNumber}</b>)؟
          <div className="u-muted" style={{ marginTop: 4 }}>لا يمكن التراجع عن هذا الإجراء.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 10, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onClose} className="u-btn u-btn-g" disabled={saving}>
            إلغاء
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={confirmDelete}
            className="u-btn u-btn-bad"
            disabled={saving}
            autoFocus
          >
            {saving ? 'جاري الحفظ...' : 'تأكيد الحذف'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditRecordModal({ row, onClose, onSaved, onDelete, onError }: {
  row: any;
  onClose: () => void;
  onSaved: () => void;
  onDelete: () => void;
  onError: (m: string) => void;
}) {
  const [errors, setErrors] = useState<string>(String(row.errors ?? 0));
  const [alerts, setAlerts] = useState<string>(String(row.alerts ?? 0));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  function clamp(s: string) {
    const n = Math.floor(Number(s));
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/sessions/${row.id}`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'edit', errors: clamp(errors), alerts: clamp(alerts) })
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        onError(d.error || `فشل الحفظ (HTTP ${res.status})`);
        setSaving(false);
        return;
      }
      onSaved();
    } catch {
      onError('خطأ في الاتصال بالخادم');
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'grid', placeItems: 'center', padding: 16, background: 'var(--overlay)' }}
    >
      <div className="u-card" style={{ margin: 0, width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
        <div className="u-card-h" style={{ marginBottom: 10 }}>
          <h3>تعديل التسميع</h3>
          <button type="button" onClick={onClose} disabled={saving} className="u-icon-btn" aria-label="إغلاق">
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div style={{ overflowY: 'auto', flex: 1 }}>
          <div className="u-muted" style={{ marginBottom: 10 }}>الطالب: <b>{row.studentName}</b> · الحزب <b>{row.hizbNumber}</b>{row.reciterName ? <> · المسمّع: <b>{row.reciterName}</b></> : null}</div>
          <div className="u-field">
            <label>عدد الأخطاء</label>
            <input type="number" min={0} step={1} value={errors} onChange={(e) => setErrors(e.target.value)} className="u-input" disabled={saving} />
          </div>
          <div className="u-field">
            <label>عدد التنبيهات</label>
            <input type="number" min={0} step={1} value={alerts} onChange={(e) => setAlerts(e.target.value)} className="u-input" disabled={saving} />
          </div>
          <div className="u-muted" style={{ fontSize: 12 }}>تعديل الأعداد يعيد حساب الدرجة تلقائيًا.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 10, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onDelete} className="u-btn u-btn-g" disabled={saving} style={{ color: 'var(--bad)', marginInlineEnd: 'auto' }}>حذف السجل</button>
          <button type="button" onClick={onClose} className="u-btn u-btn-g" disabled={saving}>إلغاء</button>
          <button type="button" onClick={save} className="u-btn u-btn-p" disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ'}</button>
        </div>
      </div>
    </div>
  );
}
