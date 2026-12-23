'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

type Status = 'present' | 'absent' | 'unset';
type Student = { id: number; name: string; committeeId: number | null; circleName?: string | null };

// Last loaded data, so returning to the tab shows it at once while it refreshes.
type AttCache = { students: Student[]; statuses: Record<number, Status>; times: Record<number, number>; program: { id: number; name: string; lateTime?: string | null } | null };
const attCaches = new Map<string, AttCache>();

/** التحضير: المشرف للجنته، والمدير يمرّر committeeId ويضع اختيار اللجنة في top. */
export default function AttendanceBoard({ committeeId, top }: { committeeId?: number; top?: React.ReactNode } = {}) {
  const cacheKey = String(committeeId ?? 'own');
  const attCache = attCaches.get(cacheKey) ?? null;
  const [fresh] = useState(() => !attCache);
  const [students, setStudents] = useState<Student[]>(() => attCache?.students ?? []);
  const [statuses, setStatuses] = useState<Record<number, Status>>(() => attCache?.statuses ?? {});
  const [savedPing, setSavedPing] = useState<Record<number, number>>({});
  const [program, setProgram] = useState<{ id: number; name: string; lateTime?: string | null } | null>(() => attCache?.program ?? null);
  const [programLoaded, setProgramLoaded] = useState(() => !!attCache);
  const [loading, setLoading] = useState(() => !attCache);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [bulkSaving, setBulkSaving] = useState<Status | null>(null);
  const [savingIds, setSavingIds] = useState<Record<number, boolean>>({});
  // When each student was marked (for arrival order and the time label).
  const [times, setTimes] = useState<Record<number, number>>(() => attCache?.times ?? {});
  const [ask, setAsk] = useState<{ id: number; name: string; status: Status } | null>(null);
  const [askAll, setAskAll] = useState(false);
  // تعديل وقت الحضور بالضغط عليه
  const [editT, setEditT] = useState<{ id: number; name: string; hm: string } | null>(null);
  async function saveTime(id: number, hm: string) {
    const base = times[id] || Date.now();
    const day = new Date(base).toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
    const at = new Date(`${day}T${hm}:00+03:00`);
    if (isNaN(at.getTime())) return;
    const prev = times[id];
    setTimes((p) => ({ ...p, [id]: at.getTime() }));
    const res = await fetch('/api/attendance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ studentId: id, at: at.toISOString() }) }).catch(() => null);
    if (!res || !res.ok) {
      setTimes((p) => ({ ...p, [id]: prev }));
      const d = res ? await res.json().catch(() => ({})) : {};
      setErrorMsg((d as any).error || 'فشل تعديل الوقت');
      setTimeout(() => setErrorMsg(null), 4000);
    }
  }
  // The list reorders a beat after a tap, so the row first lights up, then glides to its place.
  const [orderStatuses, setOrderStatuses] = useState<Record<number, Status>>(() => attCache?.statuses ?? {});
  useEffect(() => { const t = setTimeout(() => setOrderStatuses(statuses), 420); return () => clearTimeout(t); }, [statuses]);

  async function load() {
    if (!attCaches.get(cacheKey)) setLoading(true);
    try {
      const [stRes, atRes, pRes] = await Promise.all([
        fetch('/api/students').then((r) => r.json()),
        fetch(committeeId ? `/api/attendance?committeeId=${committeeId}` : '/api/attendance').then((r) => r.json()),
        fetch('/api/programs/active').then((r) => r.json())
      ]);
      const active = (stRes.rows || []).filter((s: any) => s.status === 'active' && (!committeeId || s.committeeId === committeeId));
      setStudents(active);
      const map: Record<number, Status> = {};
      const tm: Record<number, number> = {};
      (atRes.rows || []).forEach((r: any) => { map[r.studentId] = r.status; if (r.at) tm[r.studentId] = Date.parse(r.at); });
      setStatuses(map);
      setOrderStatuses(map);
      setTimes(tm);
      setProgram(pRes && pRes.id ? pRes : null);
      attCaches.set(cacheKey, { students: active, statuses: map, times: tm, program: pRes && pRes.id ? pRes : null });
    } catch {
      // handle network failure gracefully
    } finally {
      setProgramLoaded(true);
      setLoading(false);
    }
  }
  useEffect(() => {
    // تبديل اللجنة: اعرض المحفوظ لها فورًا ثم حدّث
    const c = attCaches.get(cacheKey);
    setStudents(c?.students ?? []); setStatuses(c?.statuses ?? {}); setOrderStatuses(c?.statuses ?? {}); setTimes(c?.times ?? {});
    if (c) setProgram(c.program);
    setLoading(!c);
    load();
  }, [cacheKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const c = attCaches.get(cacheKey); if (c) attCaches.set(cacheKey, { ...c, statuses, times }); }, [statuses, times, cacheKey]);

  const filteredStudents = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = query ? students.filter((s) => (s.name || '').toLowerCase().includes(query)) : students;
    const rank = (st: Status) => (st === 'present' ? 0 : st === 'unset' ? 1 : 2);
    return [...list].sort((a, b) => {
      const sa = orderStatuses[a.id] || 'unset', sb = orderStatuses[b.id] || 'unset';
      if (rank(sa) !== rank(sb)) return rank(sa) - rank(sb);
      if (sa === 'present') return (times[a.id] || 0) - (times[b.id] || 0);
      return (a.name || '').localeCompare(b.name || '', 'ar');
    });
  }, [students, q, orderStatuses, times]);
  const arrival = useMemo(() => {
    const ids = students.filter((s) => statuses[s.id] === 'present').sort((a, b) => (times[a.id] || 0) - (times[b.id] || 0)).map((s) => s.id);
    return new Map(ids.map((id, i) => [id, i + 1]));
  }, [students, statuses, times]);
  const riyadhHM = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hour12: false });
  const isLate = (ms?: number) => !!(ms && program?.lateTime && riyadhHM(ms) > program.lateTime);
  // Smooth reordering: animate rows from their old position to the new one (FLIP).
  const rowRefs = useRef(new Map<number, HTMLDivElement>());
  const lastTops = useRef(new Map<number, number>());
  useLayoutEffect(() => {
    const now = new Map<number, number>();
    rowRefs.current.forEach((el, id) => {
      const top = el.offsetTop;
      now.set(id, top);
      const prev = lastTops.current.get(id);
      if (prev != null && Math.abs(prev - top) > 2) {
        el.animate([{ transform: `translateY(${prev - top}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    });
    lastTops.current = now;
  });
  const hhmm = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/s?[ap]m/i, '') : '');

  const stats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let unset = 0;
    for (const s of filteredStudents) {
      const st = statuses[s.id] || 'unset';
      if (st === 'present') present++;
      else if (st === 'absent') absent++;
      else unset++;
    }
    return { present, absent, unset };
  }, [filteredStudents, statuses]);

  async function setStatus(studentId: number, status: Status): Promise<boolean> {
    const prev = statuses[studentId] || 'unset';
    setStatuses((p) => ({ ...p, [studentId]: status }));
    setTimes((p) => ({ ...p, [studentId]: Date.now() }));
    setSavingIds((p) => ({ ...p, [studentId]: true }));
    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ studentId, status })
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setStatuses((p) => ({ ...p, [studentId]: prev }));
        setErrorMsg(d.error || `فشل الحفظ (HTTP ${res.status})`);
        setTimeout(() => setErrorMsg(null), 4000);
        return false;
      }
      setSavedPing((p) => ({ ...p, [studentId]: Date.now() }));
      setTimeout(() => setSavedPing((p) => {
        const next = { ...p };
        delete next[studentId];
        return next;
      }), 1200);
      return true;
    } catch {
      setStatuses((p) => ({ ...p, [studentId]: prev }));
      setErrorMsg('خطأ في الاتصال بالخادم');
      setTimeout(() => setErrorMsg(null), 4000);
      return false;
    } finally {
      setSavingIds((p) => {
        const next = { ...p };
        delete next[studentId];
        return next;
      });
    }
  }

  // «الكل حاضر» للذين لم يُسجَّلوا بعد فقط: لا يغيّر غائبًا ولا وقت من حُضِّر
  const pending = useMemo(() => filteredStudents.filter((s) => (statuses[s.id] || 'unset') === 'unset'), [filteredStudents, statuses]);
  async function bulk(status: Status) {
    if (bulkSaving || pending.length === 0) return;
    setBulkSaving(status);
    try {
      for (const s of pending) {
        const ok = await setStatus(s.id, status);
        if (!ok) break;
      }
    } finally {
      setBulkSaving(null);
    }
  }

  return (
    <div className="u-page">
      {errorMsg && (
        <div
          role="alert"
          className="u-note bad"
          style={{ position: 'sticky', top: 8, zIndex: 20, boxShadow: 'var(--shadow-lg)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
        >
          <span>⚠ {errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="u-icon-btn" title="إغلاق" aria-label="إغلاق" style={{ width: 32, height: 32 }}>
            <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      )}

      {top}

      <style dangerouslySetInnerHTML={{ __html: `
        .at-info { display: flex; flex-wrap: wrap; align-items: center; gap: 9px 12px; padding: 11px 14px 12px; border-radius: 14px; color: #fff; background: var(--brand); margin-bottom: 12px; }
        .at-info .d { flex: 1; min-width: 0; }
        .at-info .d small { display: block; font-size: 11px; opacity: .75; }
        .at-info .d b { display: block; font-size: 17px; font-weight: 700; }
        .at-info .k { text-align: center; padding-inline-start: 12px; border-inline-start: 1px solid rgba(255,255,255,.18); }
        .at-info .k b { display: inline-flex; direction: rtl; gap: 1px; font-size: 21px; line-height: 1.2; font-weight: 700; font-variant-numeric: tabular-nums; }
        .at-info .k b i { font-style: normal; opacity: .55; }
        .at-info .k b span:first-of-type { opacity: .55; }
        .at-info .pg { flex-basis: 100%; margin-top: -3px; height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .at-info .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; transition: width .5s ease; }
        .at-info .cnt { flex-basis: 100%; display: flex; gap: 14px; font-size: 12.5px; font-weight: 700; }
        .at-bar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
        .at-bar .u-search { flex: 1 1 auto; min-width: 0; width: auto; margin: 0; }
        .at-bar button { flex-shrink: 0; height: 42px; padding: 0 14px; border-radius: 12px; border: 0; background: var(--ok); color: #fff; font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; }
        .at-bar button:disabled { opacity: .5; }
        .at-row { display: flex; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--line); background: var(--card); position: relative; will-change: transform; }
        .at-row:last-child { border-bottom: 0; }
        .at-row .n { flex: 1; min-width: 0; font-size: 14.5px; font-weight: 700; color: var(--ink); }
        .at-row .n small { display: block; font-size: 11.5px; color: var(--ok); font-weight: 700; animation: atOk .3s ease; }
        @keyframes atOk { from { opacity: 0; } to { opacity: 1; } }
        .at-ov { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 20px; background: rgba(0,20,35,.45); animation: atF .2s ease both; }
        @keyframes atF { from { opacity: 0; } }
        .at-box { width: 100%; max-width: 320px; background: var(--card); border-radius: 18px; padding: 18px; text-align: center; animation: atU .28s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes atU { from { transform: translateY(12px) scale(.97); opacity: 0; } }
        .at-box p { margin: 2px 0 16px; font-size: 15px; font-weight: 700; color: var(--ink2); line-height: 1.7; }
        .at-box p b { color: var(--ink); }
        .at-acts { display: flex; gap: 8px; } .at-acts .u-btn { flex: 1; min-height: 44px; }
        .at-row .n small { color: var(--ok); font-variant-numeric: tabular-nums; }
        .at-row .n small.late { color: #B45309; }
        .at-no { flex-shrink: 0; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--ok); color: #fff; font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .at-no.late { background: #B45309; }
        .at-seg button.l { background: #B45309; color: #fff; }
        .at-seg { display: flex; gap: 4px; flex-shrink: 0; }
        .at-row .n small.at-t { display: block; width: fit-content; cursor: pointer; padding: 1px 0; }
        .at-box input[type=time] { width: 100%; height: 48px; box-sizing: border-box; font-size: 20px; font-weight: 800; text-align: center; margin-bottom: 14px; }
        .at-seg button { height: 36px; min-width: 52px; padding: 0 10px; border-radius: 10px; border: 0; background: var(--card2); color: var(--ink2); font-family: inherit; font-size: 13px; font-weight: 800; cursor: pointer; transition: background .2s, color .2s; }
        .at-seg button.p { background: var(--ok); color: #fff; }
        .at-seg button.a { background: var(--bad); color: #fff; }
        .at-seg button:disabled { opacity: .6; }
      ` }} />

      <section className="at-info">
        <div className="d">
          <small>التحضير{program ? ` · ${program.name}` : ''}</small>
          <b>حضّرت {stats.present + stats.absent} من {students.length}</b>
        </div>
        <div className="k"><b><i>{stats.present}</i><span>/</span><span>{students.length}</span></b></div>
        <div className="pg" aria-hidden="true"><i style={{ width: `${students.length ? Math.round(((stats.present + stats.absent) / students.length) * 100) : 0}%` }} /></div>
        <div className="cnt"><span style={{ color: '#8EE3B5' }}>حاضر {stats.present}</span><span style={{ color: '#FFB4B4' }}>غائب {stats.absent}</span><span style={{ opacity: .7 }}>المتبقي {stats.unset}</span></div>
      </section>

      <div className="at-bar">
        <div className="u-search">
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن طالب..." />
        </div>
        <button type="button" onClick={() => setAskAll(true)} disabled={!program || pending.length === 0 || bulkSaving !== null}>
          {bulkSaving === 'present' ? 'جاري…' : 'الكل حاضر'}
        </button>
      </div>

      {!programLoaded || loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : !program ? (
        <div className="u-note bad">يجب تفعيل برنامج أولاً.</div>
      ) : students.length === 0 ? (
        <div className="u-empty">{committeeId ? 'لا يوجد طلاب في هذه اللجنة' : 'لا يوجد طلاب في لجنتك بعد'}</div>
      ) : filteredStudents.length === 0 ? (
        <div className="u-empty">لا توجد نتائج مطابقة للبحث</div>
      ) : (
        <div className={fresh ? 'u-card data-in' : 'u-card'} style={{ padding: '4px 14px' }}>
          {filteredStudents.map((s) => {
            const st: Status = statuses[s.id] || 'unset';
            const isSaving = bulkSaving !== null;
            const tap = (want: Status) => {
              if (st === want) { setAsk({ id: s.id, name: s.name, status: want }); return; }
              setStatus(s.id, want);
            };
            return (
              <div key={s.id} className="at-row" ref={(el) => { if (el) rowRefs.current.set(s.id, el); else rowRefs.current.delete(s.id); }}>
                {st === 'present' && <span className={`at-no${isLate(times[s.id]) ? ' late' : ''}`}>{arrival.get(s.id)}</span>}
                <div className="n">
                  {s.name}
                  {st === 'present' && <small className={isLate(times[s.id]) ? 'late at-t' : 'at-t'} role="button" title="تعديل الوقت" onClick={() => setEditT({ id: s.id, name: s.name, hm: riyadhHM(times[s.id] || Date.now()) })}>{isLate(times[s.id]) ? 'متأخر · ' : ''}{hhmm(times[s.id])}</small>}
                  {st === 'absent' && <small style={{ color: 'var(--bad)' }}>غائب · {hhmm(times[s.id])}</small>}
                </div>
                <div className="at-seg">
                  <button type="button" disabled={isSaving} onClick={() => tap('present')} className={st === 'present' ? (isLate(times[s.id]) ? 'l' : 'p') : ''}>حاضر</button>
                  <button type="button" disabled={isSaving} onClick={() => tap('absent')} className={st === 'absent' ? 'a' : ''}>غائب</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {editT && (
        <div className="at-ov" role="dialog" aria-modal="true" onClick={() => setEditT(null)}>
          <div className="at-box" onClick={(e) => e.stopPropagation()}>
            <p>وقت حضور<br /><b>{editT.name}</b></p>
            <input type="time" className="u-input" value={editT.hm} onChange={(e) => setEditT({ ...editT, hm: e.target.value })} />
            <div className="at-acts">
              <button type="button" className="u-btn u-btn-p" disabled={!editT.hm} onClick={() => { saveTime(editT.id, editT.hm); setEditT(null); }}>حفظ</button>
              <button type="button" className="u-btn u-btn-g" onClick={() => setEditT(null)}>تراجع</button>
            </div>
          </div>
        </div>
      )}
      {askAll && (
        <div className="at-ov" role="dialog" aria-modal="true" onClick={() => setAskAll(false)}>
          <div className="at-box" onClick={(e) => e.stopPropagation()}>
            <p>تسجيل المتبقين حاضرين الآن<br /><b>عددهم {pending.length}</b>؟</p>
            <div className="at-acts">
              <button type="button" className="u-btn u-btn-p" onClick={() => { setAskAll(false); bulk('present'); }}>تأكيد</button>
              <button type="button" className="u-btn u-btn-g" onClick={() => setAskAll(false)}>تراجع</button>
            </div>
          </div>
        </div>
      )}
      {ask && (
        <div className="at-ov" role="dialog" aria-modal="true" onClick={() => setAsk(null)}>
          <div className="at-box" onClick={(e) => e.stopPropagation()}>
            <p>إلغاء {ask.status === 'present' ? 'تحضير' : 'تغييب'}<br /><b>{ask.name}</b>؟</p>
            <div className="at-acts">
              <button type="button" className="u-btn u-btn-p" onClick={() => { setStatus(ask.id, 'unset'); setAsk(null); }}>تأكيد</button>
              <button type="button" className="u-btn u-btn-g" onClick={() => setAsk(null)}>تراجع</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
