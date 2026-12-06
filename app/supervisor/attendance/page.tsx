'use client';
import { useEffect, useMemo, useState } from 'react';

type Status = 'present' | 'absent' | 'unset';
type Student = { id: number; name: string; committeeId: number | null; circleName?: string | null };

export default function SupAttendance() {
  const [students, setStudents] = useState<Student[]>([]);
  const [statuses, setStatuses] = useState<Record<number, Status>>({});
  const [savedPing, setSavedPing] = useState<Record<number, number>>({});
  const [program, setProgram] = useState<{ id: number; name: string } | null>(null);
  const [programLoaded, setProgramLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [bulkSaving, setBulkSaving] = useState<Status | null>(null);
  const [savingIds, setSavingIds] = useState<Record<number, boolean>>({});

  async function load() {
    setLoading(true);
    try {
      const [stRes, atRes, pRes] = await Promise.all([
        fetch('/api/students').then((r) => r.json()),
        fetch('/api/attendance').then((r) => r.json()),
        fetch('/api/programs/active').then((r) => r.json())
      ]);
      const active = (stRes.rows || []).filter((s: any) => s.status === 'active');
      setStudents(active);
      const map: Record<number, Status> = {};
      (atRes.rows || []).forEach((r: any) => { map[r.studentId] = r.status; });
      setStatuses(map);
      setProgram(pRes && pRes.id ? pRes : null);
    } catch {
      // handle network failure gracefully
    } finally {
      setProgramLoaded(true);
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const filteredStudents = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return students;
    return students.filter((s) => (s.name || '').toLowerCase().includes(query));
  }, [students, q]);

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

  async function bulk(status: Status) {
    if (bulkSaving || filteredStudents.length === 0) return;
    setBulkSaving(status);
    try {
      for (const s of filteredStudents) {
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

      <style>{`
        .at-info { display: flex; flex-wrap: wrap; align-items: center; gap: 9px 12px; padding: 11px 14px 12px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #014A70, #002B49); margin-bottom: 12px; }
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
        .at-row { display: flex; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--line); }
        .at-row:last-child { border-bottom: 0; }
        .at-row .n { flex: 1; min-width: 0; font-size: 14.5px; font-weight: 700; color: var(--ink); }
        .at-row .n small { display: block; font-size: 11.5px; color: var(--ok); font-weight: 700; animation: atOk .3s ease; }
        @keyframes atOk { from { opacity: 0; } to { opacity: 1; } }
        .at-seg { display: flex; gap: 4px; flex-shrink: 0; }
        .at-seg button { height: 36px; min-width: 52px; padding: 0 10px; border-radius: 10px; border: 0; background: var(--card2); color: var(--ink2); font-family: inherit; font-size: 13px; font-weight: 800; cursor: pointer; transition: background .2s, color .2s; }
        .at-seg button.p { background: var(--ok); color: #fff; }
        .at-seg button.a { background: var(--bad); color: #fff; }
        .at-seg button:disabled { opacity: .6; }
      `}</style>

      <section className="at-info">
        <div className="d">
          <small>التحضير{program ? ` · ${program.name}` : ''}</small>
          <b>حضّرت {stats.present + stats.absent} من {students.length}</b>
        </div>
        <div className="k"><b><i>{stats.present}</i><span>/</span><span>{students.length}</span></b></div>
        <div className="pg" aria-hidden="true"><i style={{ width: `${students.length ? Math.round(((stats.present + stats.absent) / students.length) * 100) : 0}%` }} /></div>
        <div className="cnt"><span style={{ color: '#8EE3B5' }}>حاضر {stats.present}</span><span style={{ color: '#FFB4B4' }}>غائب {stats.absent}</span><span style={{ opacity: .7 }}>باقي {stats.unset}</span></div>
      </section>

      <div className="at-bar">
        <div className="u-search">
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن طالب..." />
        </div>
        <button type="button" onClick={() => bulk('present')} disabled={!program || filteredStudents.length === 0 || bulkSaving !== null}>
          {bulkSaving === 'present' ? 'جاري…' : 'الكل حاضر'}
        </button>
      </div>

      {!programLoaded || loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : !program ? (
        <div className="u-note bad">يجب تفعيل برنامج أولاً.</div>
      ) : students.length === 0 ? (
        <div className="u-empty">لا يوجد طلاب في لجنتك بعد</div>
      ) : filteredStudents.length === 0 ? (
        <div className="u-empty">لا توجد نتائج مطابقة للبحث</div>
      ) : (
        <div className="u-card" style={{ padding: '4px 14px' }}>
          {filteredStudents.map((s) => {
            const st: Status = statuses[s.id] || 'unset';
            const isSaving = !!savingIds[s.id] || bulkSaving !== null;
            return (
              <div key={s.id} className="at-row">
                <div className="n">{s.name}{savedPing[s.id] && <small>✓ حُفظ</small>}</div>
                <div className="at-seg">
                  <button type="button" disabled={isSaving} onClick={() => setStatus(s.id, st === 'present' ? 'unset' : 'present')} className={st === 'present' ? 'p' : ''}>حاضر</button>
                  <button type="button" disabled={isSaving} onClick={() => setStatus(s.id, st === 'absent' ? 'unset' : 'absent')} className={st === 'absent' ? 'a' : ''}>غائب</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
