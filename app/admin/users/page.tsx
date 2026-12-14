'use client';
import { useEffect, useRef, useState } from 'react';
import { committeeNumber } from '@/lib/committeeLabel';
import { useBackClose } from '@/lib/useBackClose';
import ReciterQR from '@/components/ReciterQR';

// المستخدمون: قائمة بسيطة بالمشرفين مرتبة حسب رقم اللجنة، الاسم أولًا.
// كل التعديلات (الاسم، اسم المستخدم، اللجنة، كلمة المرور، الصلاحيات) في نافذة «تعديل» واحدة.
export default function UsersPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [committees, setCommittees] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [qrFor, setQrFor] = useState<{ id: number; name: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: number; username: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [autoResult, setAutoResult] = useState<any[] | null>(null);
  const [autoRows, setAutoRows] = useState<any[]>([]);
  const [autoRunning, setAutoRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ordering, setOrdering] = useState(false);
  const [orderErr, setOrderErr] = useState<string | null>(null);

  // نقل مشرف خانة لفوق أو لتحت، ويُحفظ الترتيب فورًا
  async function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
    setOrderErr(null);
    const r = await fetch('/api/supervisors/order', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: next.map((x) => x.id) })
    }).catch(() => null);
    if (!r || !r.ok) setOrderErr('تعذّر حفظ الترتيب، حاول مرة أخرى');
  }
  useBackClose(qrFor != null, () => setQrFor(null));

  async function load() {
    const [a, b] = await Promise.all([
      fetch('/api/supervisors', { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/committees', { cache: 'no-store' }).then((r) => r.json())
    ]);
    const num = (r: any) => (r.committeeName ? committeeNumber(r.committeeName) : null) ?? 999;
    // ترتيب المدير أولًا (إن حدده)، وإلا حسب رقم اللجنة
    const ord = (r: any) => r.sortOrder ?? 100000 + num(r);
    setRows([...(a.rows || [])].sort((x, y) => ord(x) - ord(y) || x.id - y.id));
    setCommittees(b.rows || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function confirmAndDelete() {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      await fetch(`/api/supervisors/${confirmDelete.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      setEditing(null);
      await load();
    } finally {
      setDeleting(false);
    }
  }

  async function startAuto() {
    const d = await fetch('/api/supervisors/auto-create').then((r) => r.json());
    setAutoRows((d.rows || []).map((c: any) => ({
      committeeId: c.id,
      committeeName: c.name,
      username: `sup_${c.id}`,
      password: ''
    })));
  }

  async function runAuto() {
    if (autoRunning) return;
    setAutoRunning(true);
    try {
      const d = await fetch('/api/supervisors/auto-create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          entries: autoRows.map((r) => ({
            committeeId: r.committeeId,
            username: r.username,
            password: r.password || undefined
          }))
        })
      }).then((r) => r.json());
      setAutoResult(d.created || []);
      setAutoRows([]);
      await load();
    } finally {
      setAutoRunning(false);
    }
  }

  return (
    <div className="u-page">
      <style dangerouslySetInnerHTML={{ __html: `
        .us-list { display: flex; flex-direction: column; gap: 8px; }
        .us-row { display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: var(--card); border: 1px solid var(--line); border-radius: 16px; }
        .us-c { flex: none; min-width: 52px; height: 44px; padding: 0 8px; border-radius: 12px; background: var(--brand); color: #fff; display: grid; place-items: center; text-align: center; line-height: 1.1; }
        .us-c small { display: block; font-size: 10px; font-weight: 600; opacity: .75; }
        .us-c b { font-size: 17px; font-weight: 800; }
        .us-c.none { background: var(--line); color: var(--ink3); }
        .us-who { flex: 1; min-width: 0; }
        .us-who b { display: block; font-size: 15px; font-weight: 800; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .us-who span { display: block; font-size: 12.5px; color: var(--ink3); direction: ltr; text-align: right; }
        .us-acts { display: flex; gap: 6px; flex: none; }
        .us-rec { display: flex; align-items: center; gap: 10px; padding: 12px 14px; margin-bottom: 14px; border: 1.5px dashed var(--gold); background: var(--gold-soft); border-radius: 16px; flex-wrap: wrap; }
        .us-rec .us-who { min-width: 140px; }
        .us-rec input { flex: 1 1 150px; min-width: 0; height: 40px; }
      ` }} />
      <div className="u-top">
        <div><h1>المستخدمون</h1></div>
        <div className="u-actions">
          <button onClick={() => setShowAdd(true)} className="u-btn u-btn-p sm" style={{ minHeight: 44 }}>إضافة مشرف</button>
          {rows.length > 1 && (
            <button onClick={() => setOrdering((v) => !v)} className={`u-btn sm ${ordering ? 'u-btn-ok' : 'u-btn-s'}`} style={{ minHeight: 44 }}>{ordering ? 'تم الترتيب' : 'ترتيب'}</button>
          )}
          {!loading && rows.length === 0 && <button onClick={startAuto} className="u-btn u-btn-s sm" style={{ minHeight: 44 }}>إنشاء تلقائي للجان</button>}
        </div>
      </div>

      <ReciterSharedCard />

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : rows.length === 0 ? (
        <div className="u-note mute">لا يوجد مشرفون بعد — أضف مشرفاً أو استخدم «إنشاء تلقائي للجان».</div>
      ) : (
        <div className="us-list">
          {ordering && <div className="u-note mute" style={{ marginBottom: 0 }}>رتّب المشرفين بالأسهم، ويُحفظ الترتيب تلقائيًا.</div>}
          {orderErr && <div className="u-note bad" role="alert" style={{ marginBottom: 0 }}>{orderErr}</div>}
          {rows.map((r, i) => {
            const n = r.committeeName ? committeeNumber(r.committeeName) : null;
            return (
              <div key={r.id} className="us-row">
                <div className={`us-c${r.committeeId ? '' : ' none'}`}>
                  {r.committeeId ? (n != null ? <span><small>لجنة</small><b>{n}</b></span> : <small>{r.committeeName}</small>) : <small>بدون لجنة</small>}
                </div>
                <div className="us-who">
                  <b>{r.displayName?.trim() || r.username}</b>
                  <span>{r.username}</span>
                </div>
                {ordering ? (
                <div className="us-acts">
                  <button type="button" className="u-icon-btn" aria-label="نقل لأعلى" disabled={i === 0} onClick={() => move(i, -1)} style={{ width: 40, height: 40 }}>
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.4}><path strokeLinecap="round" strokeLinejoin="round" d="M6 15l6-6 6 6" /></svg>
                  </button>
                  <button type="button" className="u-icon-btn" aria-label="نقل لأسفل" disabled={i === rows.length - 1} onClick={() => move(i, 1)} style={{ width: 40, height: 40 }}>
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.4}><path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" /></svg>
                  </button>
                </div>
                ) : (
                <div className="us-acts">
                  {r.committeeId && (
                    <button type="button" className="u-icon-btn" aria-label="باركود دخول المسمع" title="باركود دخول المسمع" style={{ width: 40, height: 40 }}
                      onClick={() => setQrFor({ id: r.committeeId, name: r.committeeName })}>
                      <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2h-2" /></svg>
                    </button>
                  )}
                  <button type="button" className="u-btn u-btn-s sm" onClick={() => setEditing(r)}>تعديل</button>
                </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <EditSupervisor
          row={editing}
          committees={committees}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
          onDelete={() => setConfirmDelete({ id: editing.id, username: editing.displayName?.trim() || editing.username })}
        />
      )}

      {qrFor && (
        <div className="fixed inset-0 grid place-items-center p-4 z-50" style={{ background: 'var(--overlay)' }}
          role="dialog" aria-modal="true" aria-label="باركود المسمع" onClick={(e) => e.target === e.currentTarget && setQrFor(null)}>
          <div style={{ background: 'var(--card)', borderRadius: 20, padding: '20px 16px', width: '100%', maxWidth: 420 }}>
            <ReciterQR committeeId={qrFor.id} committeeName={qrFor.name} />
            <button type="button" className="u-btn u-btn-g w" style={{ marginTop: 12 }} onClick={() => setQrFor(null)}>إغلاق</button>
          </div>
        </div>
      )}

      {showAdd && (
        <AddSupervisor
          committees={committees}
          onClose={() => setShowAdd(false)}
          onSaved={() => { setShowAdd(false); load(); }}
        />
      )}

      {confirmDelete && (
        <ConfirmModal
          title="تأكيد حذف مشرف اللجنة"
          message={`هل أنت متأكد من حذف المشرف «${confirmDelete.username}»؟ لا يمكن التراجع عن هذا الإجراء.`}
          confirmLabel="تأكيد الحذف"
          saving={deleting}
          onConfirm={confirmAndDelete}
          onCancel={() => !deleting && setConfirmDelete(null)}
        />
      )}

      {autoRows.length > 0 && (
        <AutoCreate
          rows={autoRows}
          setRows={setAutoRows}
          running={autoRunning}
          onRun={runAuto}
          onCancel={() => !autoRunning && setAutoRows([])}
        />
      )}
      {autoResult && (
        <div className="u-card">
          <div className="u-card-h"><h3>تم إنشاء <span className="u-num">{autoResult.length}</span> حساب</h3></div>
          <ul className="u-list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {autoResult.map((r: any) => (
              <li key={r.committeeId} className="u-item">
                <div className="u-grow">
                  <div className="u-name">{r.username}</div>
                  <div className="u-muted">كلمة المرور: <code>{r.password}</code></div>
                </div>
              </li>
            ))}
          </ul>
          <button onClick={() => setAutoResult(null)} className="u-btn u-btn-g sm" style={{ marginTop: 10 }}>إغلاق</button>
        </div>
      )}
    </div>
  );
}

function ReciterSharedCard() {
  const [pw, setPw] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    if (!pw.trim() || saving) return;
    setStatus(null);
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reciterPassword: pw })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus({ ok: false, text: data.error || `فشل التحديث (HTTP ${res.status})` });
        return;
      }
      setStatus({ ok: true, text: '✓ تم التحديث' });
      setPw('');
      setTimeout(() => setStatus(null), 2200);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="us-rec">
      <div className="us-who">
        <b>المسمع المشترك</b>
        <span style={{ direction: 'rtl' }}>كلمة مرور واحدة لجميع المسمعين</span>
      </div>
      <input
        value={pw}
        onChange={(e) => { setPw(e.target.value); setStatus(null); }}
        placeholder="كلمة مرور جديدة"
        aria-label="كلمة مرور المسمع المشترك الجديدة"
        className="u-input"
      />
      <button onClick={save} disabled={!pw.trim() || saving} className="u-btn u-btn-p sm" style={{ minHeight: 40 }}>
        {saving ? 'جاري الحفظ...' : 'تحديث'}
      </button>
      {status && (
        status.ok
          ? <div className="u-pill ok" style={{ flexBasis: '100%' }}>{status.text}</div>
          : <div className="u-note bad" role="alert" style={{ flexBasis: '100%', marginBottom: 0, fontSize: 12 }}>{status.text}</div>
      )}
    </div>
  );
}

function EditSupervisor({ row, committees, onClose, onSaved, onDelete }: { row: any; committees: any[]; onClose: () => void; onSaved: () => void; onDelete: () => void }) {
  const [displayName, setDisplayName] = useState(row.displayName || '');
  const [username, setUsername] = useState(row.username || '');
  const [committeeId, setCommitteeId] = useState(row.committeeId ? String(row.committeeId) : '');
  const [password, setPassword] = useState('');
  const [canEdit, setCanEdit] = useState(!!row.canEditRecords);
  const [canDelete, setCanDelete] = useState(!!row.canDeleteRecords);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useBackClose(true, () => !saving && onClose());

  async function save(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (saving) return;
    setErr(null);
    if (!username.trim()) { setErr('يرجى إدخال اسم المستخدم'); return; }
    const patch: any = {};
    if (displayName.trim() !== (row.displayName || '').trim()) patch.displayName = displayName.trim();
    if (username.trim() !== row.username) patch.username = username.trim();
    if ((committeeId ? Number(committeeId) : null) !== (row.committeeId ?? null)) patch.committeeId = committeeId ? Number(committeeId) : null;
    if (canEdit !== !!row.canEditRecords) patch.canEditRecords = canEdit;
    if (canDelete !== !!row.canDeleteRecords) patch.canDeleteRecords = canDelete;
    if (password.trim()) patch.password = password.trim();
    if (!Object.keys(patch).length) { onClose(); return; }
    setSaving(true);
    try {
      const res = await fetch(`/api/supervisors/${row.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data.error || `فشل الحفظ (HTTP ${res.status})`); return; }
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 grid place-items-center p-4 z-50" style={{ background: 'var(--overlay)' }}
      role="dialog" aria-modal="true" aria-labelledby="edit-sup-title"
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <form onSubmit={save} className="w-full max-w-md max-h-[90vh] flex flex-col"
        style={{ background: 'var(--card)', borderRadius: 18, border: '1px solid var(--line)' }}>
        <div className="shrink-0 flex justify-between items-center" style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
          <h3 id="edit-sup-title" className="font-bold">تعديل المشرف</h3>
          <button type="button" onClick={() => !saving && onClose()} aria-label="إغلاق" className="u-icon-btn" style={{ width: 44, height: 44 }}>
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        <div className="p-4 overflow-y-auto flex-1">
          <div className="u-field">
            <label htmlFor="es-name">اسم المشرف</label>
            <input id="es-name" value={displayName} onChange={(e) => { setDisplayName(e.target.value); setErr(null); }} placeholder="مثال: أبو عبدالله" className="u-input" />
          </div>
          <div className="u-field">
            <label htmlFor="es-user">اسم المستخدم</label>
            <input id="es-user" value={username} onChange={(e) => { setUsername(e.target.value); setErr(null); }} className="u-input" dir="ltr" style={{ textAlign: 'right' }} />
          </div>
          <div className="u-field">
            <label htmlFor="es-com">اللجنة</label>
            <select id="es-com" value={committeeId} onChange={(e) => setCommitteeId(e.target.value)} className="u-input">
              <option value="">— بدون لجنة —</option>
              <option value="-1">المتبقين (مؤقتة)</option>
              {committees.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="u-field">
            <label htmlFor="es-pw">كلمة مرور جديدة <small style={{ color: 'var(--ink3)', fontWeight: 500 }}>(اتركها فارغة لإبقاء الحالية)</small></label>
            <input id="es-pw" value={password} onChange={(e) => { setPassword(e.target.value); setErr(null); }} placeholder="••••••••" className="u-input" autoComplete="off" />
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'var(--ink2)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', minHeight: 32 }}>
              <input type="checkbox" checked={canEdit} onChange={(e) => setCanEdit(e.target.checked)} /> يستطيع تعديل الرصد
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', minHeight: 32 }}>
              <input type="checkbox" checked={canDelete} onChange={(e) => setCanDelete(e.target.checked)} /> يستطيع حذف الرصد
            </label>
          </div>
          {err && <div className="u-note bad" role="alert" style={{ marginTop: 10 }}>{err}</div>}
        </div>
        <div className="shrink-0 flex items-center gap-2" style={{ padding: 12, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onDelete} disabled={saving} className="u-btn u-btn-bad sm">حذف المشرف</button>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onClose} disabled={saving} className="u-btn u-btn-g">إلغاء</button>
          <button type="submit" disabled={saving} className="u-btn u-btn-p">{saving ? 'جاري الحفظ...' : 'حفظ'}</button>
        </div>
      </form>
    </div>
  );
}

function AddSupervisor({ committees, onClose, onSaved }: { committees: any[]; onClose: () => void; onSaved: () => void }) {
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [committeeId, setCommitteeId] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    firstInputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  async function save(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (saving) return;
    setErr(null);
    if (!username.trim()) {
      setErr('يرجى إدخال اسم المستخدم');
      return;
    }
    if (!password) {
      setErr('يرجى إدخال كلمة المرور');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/supervisors', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          displayName: displayName.trim() || null,
          password,
          committeeId: committeeId ? Number(committeeId) : null
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || `فشل الحفظ (HTTP ${res.status})`);
        return;
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 grid place-items-center p-4 z-50"
      style={{ background: 'var(--overlay)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-sup-modal-title"
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <form
        onSubmit={save}
        className="w-full max-w-md max-h-[90vh] flex flex-col"
        style={{ background: 'var(--card)', borderRadius: 18, border: '1px solid var(--line)' }}
      >
        <div className="shrink-0 flex justify-between items-center" style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
          <h3 id="add-sup-modal-title" className="font-bold">إضافة مشرف لجنة</h3>
          <button
            type="button"
            onClick={() => !saving && onClose()}
            aria-label="إغلاق"
            className="u-icon-btn"
            style={{ width: 44, height: 44 }}
          >
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        <div className="p-4 overflow-y-auto flex-1">
          <div className="u-field">
            <label htmlFor="sup-name">اسم المشرف</label>
            <input id="sup-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="مثال: أبو عبدالله" className="u-input" />
          </div>
          <div className="u-field">
            <label htmlFor="sup-username">اسم المستخدم</label>
            <input
              id="sup-username"
              ref={firstInputRef}
              value={username}
              onChange={(e) => { setUsername(e.target.value); setErr(null); }}
              placeholder="sup_1"
              className="u-input"
              required
            />
          </div>
          <div className="u-field">
            <label htmlFor="sup-password">كلمة المرور</label>
            <input
              id="sup-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setErr(null); }}
              placeholder="••••••••"
              className="u-input"
              required
            />
          </div>
          <div className="u-field">
            <label htmlFor="sup-committee">اللجنة المسؤولة</label>
            <select
              id="sup-committee"
              value={committeeId}
              onChange={(e) => setCommitteeId(e.target.value)}
              className="u-input"
            >
              <option value="">— اختر لجنة —</option>
              <option value="-1">المتبقين (مؤقتة)</option>
              {committees.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {err && <div className="u-note bad" role="alert">{err}</div>}
        </div>
        <div className="shrink-0 flex justify-end gap-2" style={{ padding: 12, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onClose} disabled={saving} className="u-btn u-btn-g">إلغاء</button>
          <button type="submit" disabled={saving} className="u-btn u-btn-p">
            {saving ? 'جاري الحفظ...' : 'حفظ'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  saving,
  onConfirm,
  onCancel
}: {
  title: string;
  message: string;
  confirmLabel: string;
  saving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    confirmBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, saving]);

  return (
    <div
      className="fixed inset-0 grid place-items-center p-4 z-50"
      style={{ background: 'var(--overlay)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={(e) => e.target === e.currentTarget && !saving && onCancel()}
    >
      <div
        className="w-full max-w-md flex flex-col"
        style={{ background: 'var(--card)', borderRadius: 18, border: '1px solid var(--line)', boxShadow: 'var(--shadow-lg)' }}
      >
        <div className="flex justify-between items-center" style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
          <h3 id="confirm-modal-title" className="font-bold">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="إغلاق"
            className="u-icon-btn"
            style={{ width: 44, height: 44 }}
          >
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        <div className="p-4">
          <p style={{ fontSize: 14.5, lineHeight: 1.7, color: 'var(--ink)' }}>{message}</p>
        </div>
        <div className="flex justify-end gap-2" style={{ padding: 12, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onCancel} disabled={saving} className="u-btn u-btn-g">إلغاء</button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            disabled={saving}
            className="u-btn u-btn-bad"
          >
            {saving ? 'جاري الحفظ...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function AutoCreate({ rows, setRows, running, onRun, onCancel }: any) {
  function update(i: number, patch: any) {
    setRows(rows.map((r: any, idx: number) => idx === i ? { ...r, ...patch } : r));
  }
  function remove(i: number) { setRows(rows.filter((_: any, idx: number) => idx !== i)); }
  return (
    <div className="u-card">
      <div className="u-card-h"><h3>إنشاء تلقائي — <span className="u-num">{rows.length}</span> لجنة</h3></div>
      <p className="u-muted" style={{ marginBottom: 10 }}>اترك كلمة المرور فارغة ليُولد قوية تلقائياً.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="w-full text-sm">
          <thead><tr><th className="p-2 text-right">اللجنة</th><th className="p-2">اسم المستخدم</th><th className="p-2">كلمة المرور</th><th className="p-2">إجراء</th></tr></thead>
          <tbody>
            {rows.map((r: any, i: number) => (
              <tr key={r.committeeId} className="border-t">
                <td className="p-2">{r.committeeName}</td>
                <td className="p-2"><input value={r.username} onChange={(e) => update(i, { username: e.target.value })} className="u-input" style={{ height: 38 }} /></td>
                <td className="p-2"><input value={r.password} onChange={(e) => update(i, { password: e.target.value })} placeholder="تلقائي" className="u-input" style={{ height: 38 }} /></td>
                <td className="p-2"><button onClick={() => remove(i)} disabled={running} className="u-btn u-btn-bad sm">استبعاد</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 6, justifyContent: 'end', marginTop: 10 }}>
        <button onClick={onCancel} disabled={running} className="u-btn u-btn-g">إلغاء</button>
        <button onClick={onRun} disabled={running} className="u-btn u-btn-p">
          {running ? 'جاري الحفظ...' : 'إنشاء'}
        </button>
      </div>
    </div>
  );
}
