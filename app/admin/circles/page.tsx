'use client';
import { useEffect, useRef, useState } from 'react';

type ConfirmAction = {
  kind: 'regenerate' | 'delete';
  id: number;
  name: string;
};

export default function CirclesPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherPhone, setTeacherPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [autoLinking, setAutoLinking] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  async function load(showSpinner = false) {
    if (showSpinner) setLoading(true);
    try {
      const d = await fetch('/api/circles', { cache: 'no-store' }).then((r) => r.json());
      setRows(d.rows || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(true);
  }, []);

  useEffect(() => {
    if (!confirmModal) return;
    const t = setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 10);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmBusy) {
        setConfirmModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [confirmModal, confirmBusy]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (adding || !name.trim()) return;
    setAdding(true);
    try {
      const res = await fetch('/api/circles', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), teacherName: teacherName.trim(), teacherPhone: teacherPhone.trim(), generateLink: true })
      });
      if (res.ok) {
        setName('');
        setTeacherName('');
        setTeacherPhone('');
        setAddOpen(false);
        await load(false);
      }
    } finally {
      setAdding(false);
    }
  }

  async function autoLinks() {
    if (autoLinking) return;
    setAutoLinking(true);
    try {
      await fetch('/api/circles/auto-tokens', { method: 'POST' });
      await load(false);
    } finally {
      setAutoLinking(false);
    }
  }

  async function patch(id: number, patchBody: any) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/circles/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patchBody)
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.row) {
        setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...d.row } : r)));
        setSavedId(id);
        setTimeout(() => setSavedId((cur) => (cur === id ? null : cur)), 1800);
      }
      await load(false);
    } finally {
      setBusyId(null);
    }
  }

  async function executeConfirmedAction() {
    if (!confirmModal || confirmBusy) return;
    setConfirmBusy(true);
    setBusyId(confirmModal.id);
    try {
      if (confirmModal.kind === 'regenerate') {
        const res = await fetch(`/api/circles/${confirmModal.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'regenerate_token' })
        });
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.row) {
          setRows((prev) => prev.map((r) => (r.id === confirmModal.id ? { ...r, ...d.row } : r)));
        }
      } else if (confirmModal.kind === 'delete') {
        await fetch(`/api/circles/${confirmModal.id}`, { method: 'DELETE' });
        setRows((prev) => prev.filter((r) => r.id !== confirmModal.id));
      }
      setConfirmModal(null);
      await load(false);
    } finally {
      setConfirmBusy(false);
      setBusyId(null);
    }
  }

  function copyUrl(id: number, url: string) {
    const markCopied = () => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(markCopied).catch(() => {
        fallbackCopy(url);
        markCopied();
      });
    } else {
      fallbackCopy(url);
      markCopied();
    }
  }

  function fallbackCopy(text: string) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch {
      // ignore
    }
  }

  function buildAllLinksText() {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const withLinks = rows.filter((r) => r.linkToken);
    const header = 'السلام عليكم ورحمة الله\nهذه روابط بوابات معلمي الحلقات:\n';
    const body = withLinks
      .map((r) => {
        const url = `${origin}/teacher/${r.linkToken}`;
        const teacher = r.teacherName ? ` — ${r.teacherName}` : '';
        return `• حلقة ${r.name}${teacher}\n  ${url}`;
      })
      .join('\n\n');
    return `${header}\n${body}`;
  }

  function copyAllLinks() {
    const text = buildAllLinksText();
    const mark = () => {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(mark).catch(() => {
        fallbackCopy(text);
        mark();
      });
    } else {
      fallbackCopy(text);
      mark();
    }
  }

  function waLink(phone: string | null, url: string) {
    if (!phone) return null;
    let p = phone.replace(/\D/g, '');
    if (!p) return null;
    if (p.startsWith('00')) p = p.slice(2);
    if (p.startsWith('0')) p = '966' + p.slice(1);
    const text = encodeURIComponent(`السلام عليكم، هذا رابطكم لإدارة أحزاب طلاب حلقتكم:\n${url}`);
    return `https://wa.me/${p}?text=${text}`;
  }

  return (
    <div className="u-page">
      <style dangerouslySetInnerHTML={{ __html: `
        .ci-bar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
        .ci-bar .grow { flex: 1; font-size: 13px; font-weight: 700; color: var(--ink3); }
        .ci-add { height: 40px; padding: 0 14px; border-radius: 12px; border: 0; background: var(--brand); color: #fff; font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
        .ci-ib { width: 40px; height: 40px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--ink2); display: inline-grid; place-items: center; cursor: pointer; text-decoration: none; transition: background .2s, color .2s; flex-shrink: 0; }
        .ci-ib:hover { color: var(--brand-ink); }
        .ci-ib.ok { color: var(--ok); }
        .ci-ib.sm { width: 34px; height: 34px; border: 0; background: none; border-radius: 10px; }
        .ci-list { background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
        .ci-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 4px 10px; padding: 12px 14px; border-bottom: 1px solid var(--line); cursor: pointer; transition: background .2s; }
        .ci-row:last-child { border-bottom: 0; }
        .ci-row:hover { background: var(--card2); }
        .ci-row .t { font-size: 15px; font-weight: 800; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ci-row .t small { font-size: 12px; font-weight: 600; color: var(--ink3); margin-inline-start: 6px; }
        .ci-row .m { grid-column: 1; font-size: 12px; color: var(--ink3); font-weight: 600; }
        .ci-row .m b { color: var(--ink2); }
        .ci-row .e { grid-row: 1 / 3; grid-column: 2; display: inline-flex; align-items: center; gap: 2px; }
        .ci-row .n { direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 16px; color: var(--ink); margin-inline-end: 4px; }
        .ci-row .n i { font-style: normal; color: var(--ink3); font-weight: 700; font-size: 13px; }
        .ci-row .n.full { color: var(--ok); }
        .ci-row .n { display: inline-grid; justify-items: center; line-height: 1.1; direction: rtl; }
        .ci-row .n .nv { direction: rtl; unicode-bidi: isolate; }
        .ci-row .n small { font-size: 9px; font-weight: 600; color: var(--ink3); }
        .ci-row .nolink { font-size: 12px; font-weight: 800; color: var(--warn); }
        .ci-ov { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 16px; background: rgba(0,20,35,.45); animation: ciFade .22s ease both; }
        @keyframes ciFade { from { opacity: 0; } to { opacity: 1; } }
        .ci-box { width: 100%; max-width: 420px; background: var(--card); border-radius: 20px; padding: 18px; display: grid; gap: 12px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); animation: ciUp .3s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes ciUp { from { transform: translateY(16px) scale(.97); opacity: 0; } to { transform: none; opacity: 1; } }
        .ci-box h3 { margin: 0; font-size: 17px; font-weight: 800; }
        .ci-box label { display: block; font-size: 12px; font-weight: 700; color: var(--ink2); margin-bottom: 4px; }
        .ci-box .u-input { width: 100%; height: 44px; }
        .ci-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 4px; }
        .ci-link { border: 0; background: none; font-family: inherit; font-size: 13px; font-weight: 800; cursor: pointer; padding: 6px 2px; color: var(--brand-ink); }
        .ci-link.bad { color: var(--bad); }
        .ci-hero { padding: 12px 14px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #0C4A4D, #146B6C); margin-bottom: 12px; }
        .ci-hero .t { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 6px; }
        .ci-hero .t span { font-size: 13px; font-weight: 800; } .ci-hero .t small { font-size: 11.5px; opacity: .72; font-weight: 600; }
        .ci-hero .r { display: flex; align-items: baseline; gap: 8px; }
        .ci-hero .r b { font-size: 22px; font-weight: 900; font-variant-numeric: tabular-nums; direction: rtl; unicode-bidi: isolate; } .ci-hero .r b i { font-style: normal; font-size: 14px; opacity: .65; }
        .ci-hero .r span { flex: 1; font-size: 12px; opacity: .8; font-weight: 700; }
        .ci-hero .r strong { font-size: 18px; font-weight: 900; }
        .ci-hero .pg { margin-top: 8px; height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; } .ci-hero .pg i { display: block; height: 100%; background: #4BE08A; border-radius: 5px; }
      ` }} />

      <div className="ci-bar">
        <span className="grow" />
        <button type="button" className="ci-ib" onClick={() => { setShareCopied(false); setShareOpen(true); }} disabled={!rows.some((r) => r.linkToken)} title="مشاركة كل الروابط" aria-label="مشاركة كل الروابط">
          <svg width="17" height="17" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v14"/></svg>
        </button>
        <button type="button" className="ci-add" onClick={() => setAddOpen(true)}>
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.4}><path strokeLinecap="round" d="M12 5v14M5 12h14"/></svg>
          حلقة
        </button>
      </div>

      {!loading && rows.length > 0 && (() => {
        // ملخص تسجيل الأحزاب لكل الحلقات (بلون تقرير الحلقات)
        const st = rows.reduce((a, r) => a + Number(r.studentsCount ?? 0), 0);
        const reg = rows.reduce((a, r) => a + Number(r.registeredStudents ?? 0), 0);
        const pct = st ? Math.round((reg / st) * 100) : 0;
        return (
          <section className="ci-hero">
            <div className="t"><span>تسجيل الأحزاب</span><small>{rows.length} حلقة · {st} طالب</small></div>
            <div className="r"><b>{reg}<i>{"\u200F"}/{st}</i></b><span>طالب سُجّلت أحزابهم</span><strong>{pct}%</strong></div>
            <div className="pg"><i style={{ width: `${pct}%` }} /></div>
          </section>
        );
      })()}

      {rows.some((r) => !r.linkToken) && (
        <div className="u-note warn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
          <span>{rows.filter((r) => !r.linkToken).length} حلقة بدون رابط</span>
          <button type="button" className="ci-link" onClick={autoLinks} disabled={autoLinking}>{autoLinking ? 'جاري…' : 'إنشاء الروابط'}</button>
        </div>
      )}

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : rows.length === 0 ? (
        <div className="u-empty">لا توجد حلقات بعد.</div>
      ) : (
        <div className="ci-list">
          {rows.map((r) => {
            const origin = typeof window !== 'undefined' ? window.location.origin : '';
            const url = r.linkToken ? `${origin}/teacher/${r.linkToken}` : null;
            const isCopied = copiedId === r.id;
            const wa = url ? waLink(r.teacherPhone, url) : null;
            const studentsCount = Number(r.studentsCount ?? 0);
            const registeredStudents = Number(r.registeredStudents ?? 0);
            const totalMemorized = Number(r.totalMemorized ?? 0);
            const totalTarget = Number(r.totalTarget ?? 0);
            const full = studentsCount > 0 && registeredStudents >= studentsCount;
            return (
              <div key={r.id} className="ci-row" role="button" tabIndex={0} onClick={() => setExpandedId(r.id)} onKeyDown={(e) => { if (e.key === 'Enter') setExpandedId(r.id); }}>
                <span className="t">{r.name}{savedId === r.id && <small style={{ color: 'var(--ok)' }}>✓ حُفظ</small>}</span>
                <span className="e" onClick={(e) => e.stopPropagation()}>
                  <span className={`n${full ? ' full' : ''}`} title="الطلاب الذين سُجّلت أحزابهم من إجمالي طلاب الحلقة"><span className="nv">{registeredStudents}<i>{"\u200F"}/{studentsCount}</i></span><small>سجّل أحزابهم</small></span>
                  {url ? (
                    <>
                      {wa && (
                        <a href={wa} target="_blank" rel="noreferrer" className="ci-ib sm" aria-label="إرسال الرابط للمعلم عبر واتساب">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M19.11 4.9A10.14 10.14 0 0 0 11.9 2a10.08 10.08 0 0 0-8.7 15.17L2 22l4.95-1.17A10.07 10.07 0 0 0 11.9 22a10.08 10.08 0 0 0 7.21-17.1zM11.9 20.14a8.37 8.37 0 0 1-4.27-1.17l-.3-.18-3.1.73.82-3.04-.2-.31a8.37 8.37 0 0 1 7.05-12.83 8.3 8.3 0 0 1 5.9 2.45 8.3 8.3 0 0 1-5.9 14.35zm4.57-6.26c-.25-.12-1.47-.72-1.7-.8-.22-.09-.39-.13-.56.13s-.65.8-.8.97c-.14.17-.3.19-.55.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.39-1.72-.14-.25-.02-.38.1-.5.1-.1.23-.3.34-.44.11-.14.14-.25.21-.42.07-.17.04-.31-.02-.44-.06-.13-.56-1.35-.76-1.85-.2-.48-.4-.42-.56-.42h-.47c-.17 0-.44.06-.67.31-.22.25-.87.85-.87 2.07 0 1.22.9 2.4 1.02 2.57.12.17 1.77 2.72 4.3 3.81.6.26 1.07.42 1.44.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.19.21-.58.21-1.08.14-1.19-.06-.1-.23-.16-.47-.28z"/></svg>
                        </a>
                      )}
                      <button type="button" onClick={() => copyUrl(r.id, url)} className={`ci-ib sm${isCopied ? ' ok' : ''}`} aria-label="نسخ رابط المعلم">
                        {isCopied
                          ? <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                          : <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>}
                      </button>
                      <a href={`/teacher/${r.linkToken}?back=1`} className="ci-ib sm" aria-label="فتح بوابة المعلم">
                        <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5M19 5l-8 8M10 5H5a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-5"/></svg>
                      </a>
                    </>
                  ) : <span className="nolink">بدون رابط</span>}
                </span>
                <span className="m">{r.teacherName || 'بدون معلم'}{totalTarget > 0 && <> · المرصود <b>{totalMemorized} من {totalTarget}</b></>}</span>
              </div>
            );
          })}
        </div>
      )}

      {addOpen && (
        <div className="ci-ov" role="dialog" aria-modal="true" aria-label="حلقة جديدة" onClick={() => !adding && setAddOpen(false)}>
          <form className="ci-box" onSubmit={add} onClick={(e) => e.stopPropagation()}>
            <h3>حلقة جديدة</h3>
            <div><label>اسم الحلقة</label><input required autoFocus value={name} onChange={(e) => setName(e.target.value)} className="u-input" /></div>
            <div><label>اسم المعلم</label><input value={teacherName} onChange={(e) => setTeacherName(e.target.value)} className="u-input" /></div>
            <div><label>جوال المعلم</label><input dir="ltr" value={teacherPhone} onChange={(e) => setTeacherPhone(e.target.value)} placeholder="05XXXXXXXX" className="u-input" /></div>
            <div className="ci-foot">
              <button type="button" className="ci-link" style={{ color: 'var(--ink3)' }} onClick={() => setAddOpen(false)}>إلغاء</button>
              <button type="submit" disabled={adding} className="u-btn u-btn-p" style={{ minWidth: 110, minHeight: 44 }}>{adding ? 'جاري…' : 'إضافة'}</button>
            </div>
          </form>
        </div>
      )}

      {expandedId != null && (() => {
        const r = rows.find((x) => x.id === expandedId);
        if (!r) return null;
        const isBusy = busyId === r.id;
        return (
          <div className="ci-ov" role="dialog" aria-modal="true" aria-label={r.name} onClick={() => setExpandedId(null)}>
            <div className="ci-box" onClick={(e) => e.stopPropagation()}>
              <h3>{r.name}</h3>
              <div><label>اسم الحلقة</label><input key={`n-${r.id}-${r.name}`} defaultValue={r.name} disabled={isBusy} className="u-input" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.name) patch(r.id, { name: v }); }} /></div>
              <div><label>اسم المعلم</label><input key={`t-${r.id}-${r.teacherName || ''}`} defaultValue={r.teacherName || ''} disabled={isBusy} className="u-input" onBlur={(e) => { const v = e.target.value.trim(); if (v !== (r.teacherName || '')) patch(r.id, { teacherName: v }); }} /></div>
              <div><label>جوال المعلم</label><input key={`p-${r.id}-${r.teacherPhone || ''}`} dir="ltr" defaultValue={r.teacherPhone || ''} disabled={isBusy} placeholder="05XXXXXXXX" className="u-input" onBlur={(e) => { const v = e.target.value.trim(); if (v !== (r.teacherPhone || '')) patch(r.id, { teacherPhone: v }); }} /></div>
              <div className="ci-foot">
                <button type="button" className="ci-link bad" disabled={isBusy} onClick={() => { setExpandedId(null); setConfirmModal({ kind: 'delete', id: r.id, name: r.name }); }}>حذف الحلقة</button>
                {r.linkToken
                  ? <button type="button" className="ci-link" disabled={isBusy} onClick={() => { setExpandedId(null); setConfirmModal({ kind: 'regenerate', id: r.id, name: r.name }); }}>تجديد الرابط</button>
                  : <button type="button" className="ci-link" disabled={isBusy} onClick={() => patch(r.id, { action: 'regenerate_token' })}>{isBusy ? 'جاري…' : 'إنشاء رابط'}</button>}
                <button type="button" className="u-btn u-btn-p" style={{ minWidth: 90, minHeight: 42 }} onClick={() => setExpandedId(null)}>تم</button>
              </div>
            </div>
          </div>
        );
      })()}

      {shareOpen && (() => {
        const linked = rows.filter((r) => r.linkToken);
        const missing = rows.filter((r) => !r.linkToken);
        const text = buildAllLinksText();
        const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
        return (
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-modal-title"
            style={{
              background: 'var(--overlay)',
              display: 'grid',
              placeItems: 'center',
              padding: 16
            }}
            onClick={() => setShareOpen(false)}
          >
            <div
              className="u-card"
              style={{
                maxWidth: 560,
                width: '100%',
                margin: 0,
                padding: 20,
                borderRadius: 20,
                boxShadow: 'var(--shadow-lg)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                maxHeight: '88vh'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <h3 id="share-modal-title" style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
                  مشاركة روابط جميع الحلقات
                </h3>
                <span className="u-pill brand" style={{ fontSize: 12 }}>{linked.length} رابط</span>
              </div>

              {missing.length > 0 && (
                <div className="u-note warn" style={{ margin: 0, fontSize: 12.5 }}>
                  هناك {missing.length} حلقة بدون رابط ({missing.map((m) => m.name).join('، ')}). استخدم «إنشاء روابط تلقائياً» لتوليدها.
                </div>
              )}

              <textarea
                readOnly
                value={text}
                dir="rtl"
                style={{
                  width: '100%',
                  minHeight: 220,
                  maxHeight: '45vh',
                  resize: 'vertical',
                  border: '1px solid var(--line)',
                  borderRadius: 12,
                  padding: '10px 12px',
                  fontFamily: 'inherit',
                  fontSize: 13.5,
                  lineHeight: 1.7,
                  color: 'var(--ink)',
                  background: 'var(--card2)',
                  boxSizing: 'border-box'
                }}
                onFocus={(e) => e.currentTarget.select()}
              />

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="u-btn u-btn-g"
                  style={{ minHeight: 44, padding: '0 16px' }}
                >
                  إغلاق
                </button>
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="u-btn u-btn-ok"
                  style={{ minHeight: 44, padding: '0 16px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19.11 4.9A10.14 10.14 0 0 0 11.9 2a10.08 10.08 0 0 0-8.7 15.17L2 22l4.95-1.17A10.07 10.07 0 0 0 11.9 22a10.08 10.08 0 0 0 7.21-17.1zM11.9 20.14a8.37 8.37 0 0 1-4.27-1.17l-.3-.18-3.1.73.82-3.04-.2-.31a8.37 8.37 0 0 1 7.05-12.83 8.3 8.3 0 0 1 5.9 2.45 8.3 8.3 0 0 1-5.9 14.35z"/></svg>
                  مشاركة في واتساب
                </a>
                <button
                  type="button"
                  onClick={copyAllLinks}
                  className={`u-btn ${shareCopied ? 'u-btn-ok' : 'u-btn-p'}`}
                  style={{ minHeight: 44, padding: '0 16px' }}
                >
                  {shareCopied ? '✓ تم النسخ' : 'نسخ النص'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {confirmModal && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          style={{
            background: 'var(--overlay)',
            display: 'grid',
            placeItems: 'center',
            padding: 16
          }}
          onClick={() => !confirmBusy && setConfirmModal(null)}
        >
          <div
            className="u-card"
            style={{
              maxWidth: 420,
              width: '100%',
              margin: 0,
              padding: 20,
              borderRadius: 20,
              boxShadow: 'var(--shadow-lg)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="confirm-modal-title"
              style={{
                fontSize: 17,
                fontWeight: 700,
                color: confirmModal.kind === 'delete' ? 'var(--bad)' : 'var(--ink)',
                margin: '0 0 8px'
              }}
            >
              {confirmModal.kind === 'regenerate' ? 'تأكيد تجديد رابط المعلم' : 'تأكيد حذف الحلقة'}
            </h3>
            <p style={{ fontSize: 14, color: 'var(--ink2)', lineHeight: 1.6, margin: '0 0 18px' }}>
              {confirmModal.kind === 'regenerate'
                ? `سيتم إبطال الرابط الحالي فوراً وتوليد رابط جديد لحلقة «${confirmModal.name}». هل تريد المتابعة؟`
                : `هل أنت متأكد من حذف حلقة «${confirmModal.name}»؟ لا يمكن التراجع عن هذا الإجراء.`}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmModal(null)}
                className="u-btn u-btn-g"
                style={{ minHeight: 44, minWidth: 84, padding: '0 16px' }}
              >
                إلغاء
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                disabled={confirmBusy}
                onClick={executeConfirmedAction}
                className={`u-btn ${confirmModal.kind === 'delete' ? 'u-btn-bad' : 'u-btn-p'}`}
                style={{ minHeight: 44, minWidth: 110, padding: '0 16px' }}
              >
                {confirmBusy
                  ? 'جاري الحفظ...'
                  : confirmModal.kind === 'regenerate'
                    ? 'تأكيد التجديد'
                    : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
