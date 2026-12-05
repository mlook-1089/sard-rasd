'use client';
import { useEffect, useMemo, useState } from 'react';
import { daysLeftLabel, daysUntil, formatDeadline, isValidDeadline, riyadhToday } from '@/lib/registration';

type State = 'reg' | 'absent' | 'none';
type Program = { id: number; name: string; deadline: string | null } | null;
type Circle = { id: number; name: string; teacherName: string | null; linkToken: string | null; targeted: boolean };
type Student = { id: number; name: string; circleId: number; state: State; juzs: number[] };
type CircleStat = Circle & { all: number; done: number };

const LABEL: Record<State, string> = { reg: 'سجّلوا', absent: 'لن يحضر', none: 'لم يسجّلوا' };
const ORDER: State[] = ['none', 'reg', 'absent'];

function juzWord(n: number): string {
  if (n === 1) return 'جزء';
  if (n === 2) return 'جزءان';
  if (n >= 3 && n <= 10) return `${n} أجزاء`;
  return `${n} جزءًا`;
}

const isoAdd = (iso: string, n: number) => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const hPart = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', ...o }).format(new Date(`${iso}T12:00:00Z`));
const hDay = (iso: string) => parseInt(hPart(iso, { day: 'numeric' }).replace(/\D/g, ''), 10);
const WEEK = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const QUICK: Array<[number, string]> = [[0, 'بلا موعد'], [3, 'بعد ٣ أيام'], [7, 'بعد أسبوع'], [14, 'بعد أسبوعين']];

export default function RegistrationPage() {
  const [dlSel, setDlSel] = useState<string | null>(null);
  const [program, setProgram] = useState<Program>(null);
  const [circles, setCircles] = useState<Circle[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editDate, setEditDate] = useState(false);
  const [editTargets, setEditTargets] = useState(false);
  const [sheet, setSheet] = useState<{ kind: 'circle'; id: number } | { kind: 'state'; state: State } | null>(null);

  async function load() {
    try {
      const r = await fetch('/api/registration', { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'تعذّر التحميل');
      setProgram(d.program ?? null);
      setCircles(d.circles || []);
      setStudents(d.students || []);
      setErr(null);
    } catch (e: any) {
      setErr(e?.message || 'تعذّر التحميل');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  const { list, byId } = useMemo(() => {
    const byId = new Map<number, CircleStat>();
    for (const c of circles) byId.set(c.id, { ...c, all: 0, done: 0 });
    for (const s of students) {
      const o = byId.get(s.circleId);
      if (!o) continue;
      o.all++;
      if (s.state !== 'none') o.done++;
    }
    const rate = (o: CircleStat) => (o.all ? o.done / o.all : 1);
    const list = Array.from(byId.values()).sort((a, b) =>
      (a.targeted === b.targeted ? 0 : a.targeted ? -1 : 1) || rate(a) - rate(b) || a.name.localeCompare(b.name, 'ar'));
    return { list, byId };
  }, [circles, students]);

  const targeted = new Set(circles.filter((c) => c.targeted).map((c) => c.id));
  const tStudents = students.filter((s) => targeted.has(s.circleId));
  const count: Record<State, number> = { reg: 0, absent: 0, none: 0 };
  for (const s of tStudents) count[s.state]++;
  const total = tStudents.length;
  const done = count.reg + count.absent;

  const deadline = program?.deadline && isValidDeadline(program.deadline) ? program.deadline : null;
  const days = deadline ? daysUntil(deadline) : null;

  async function saveDeadline(value: string | null) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/circles/registration', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deadline: value })
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setProgram((p) => (p ? { ...p, deadline: d.deadline ?? null } : p));
        setEditDate(false);
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleTarget(id: number, on: boolean) {
    setCircles((prev) => prev.map((c) => (c.id === id ? { ...c, targeted: on } : c)));
    const res = await fetch(`/api/circles/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ registrationTargeted: on })
    });
    if (!res.ok) setCircles((prev) => prev.map((c) => (c.id === id ? { ...c, targeted: !on } : c)));
  }

  return (
    <div className="u-page">
      <style>{`
        .rg-card { padding: 16px; display: grid; gap: 14px; }
        .rg-dl { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; border: 1px solid var(--line); border-radius: 14px; background: var(--card2); padding: 10px 12px; cursor: pointer; font-family: inherit; text-align: start; }
        .rg-dl:hover:not(:disabled) { border-color: color-mix(in srgb, var(--brand) 30%, var(--line)); }
        .rg-dl small { display: block; font-size: 11.5px; color: var(--ink3); font-weight: 700; }
        .rg-dl b { font-size: 15px; color: var(--ink); }
        .rg-dl b.none { color: var(--ink3); font-weight: 600; }
        .dlq { display: flex; gap: 6px; }
        .dlq button { flex: 1; min-width: 0; white-space: nowrap; border: 1px solid var(--line); background: var(--card2); border-radius: 10px; padding: 7px 2px; font-size: 12px; font-weight: 700; color: var(--ink2); cursor: pointer; font-family: inherit; }
        .dlq button.on { background: var(--brand); border-color: var(--brand); color: #fff; }
        .cal-m { font-size: 13.5px; font-weight: 700; color: var(--ink); text-align: center; }
        .cal { display: grid; grid-template-columns: repeat(7, 1fr); row-gap: 6px; }
        .cal .wd { font-size: 11px; color: var(--ink3); text-align: center; padding-bottom: 2px; }
        .cal button { height: 38px; padding: 0; border: 0; background: none; font-size: 14.5px; font-weight: 600; color: var(--ink); cursor: pointer; font-family: inherit; font-variant-numeric: tabular-nums; border-radius: 0; }
        .cal button.today { color: var(--brand-ink); font-weight: 800; text-decoration: underline; text-underline-offset: 4px; }
        .cal button.rng { background: color-mix(in srgb, var(--brand) 9%, var(--card)); }
        .cal button.on { background: var(--brand); color: #fff; border-radius: 99px; text-decoration: none; }
        .dlf { display: flex; align-items: center; gap: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
        .dlf span { flex: 1; font-size: 12.5px; color: var(--ink2); line-height: 1.6; }
        .dlf b { color: var(--ink); }
        .rg-left { font-weight: 800; padding: 2px 9px; border-radius: 99px; background: var(--brand-soft); color: var(--brand-ink); font-size: 12px; margin-inline-start: 6px; white-space: nowrap; }
        .rg-left.soon { background: var(--warn-soft); color: var(--warn); }
        .rg-left.over { background: var(--bad-soft); color: var(--bad); }
        .rg-a { background: none; border: 0; color: var(--brand-ink); font-weight: 700; font-size: 13px; cursor: pointer; font-family: inherit; padding: 4px 0; white-space: nowrap; }
        .rg-a.mute { color: var(--ink3); }
        .rg-total { display: flex; align-items: center; gap: 12px; }
        .rg-total .n { direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 22px; color: var(--ink); white-space: nowrap; }
        .rg-total .n i { font-style: normal; color: var(--ink3); font-size: 15px; }
        .rg-bar { flex: 1; height: 8px; background: var(--line); border-radius: 99px; overflow: hidden; }
        .rg-bar span { display: block; height: 100%; background: var(--ok); border-radius: inherit; }
        .rg-k { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .rg-k button { border: 1px solid var(--line); border-radius: 14px; padding: 10px 6px; background: var(--card2); cursor: pointer; font-family: inherit; }
        .rg-k button:disabled { cursor: default; }
        .rg-k b { display: block; font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--ink3); }
        .rg-k .reg b { color: var(--ok); } .rg-k .absent b { color: var(--warn); } .rg-k .none b { color: var(--bad); }
        .rg-k span { font-size: 12px; color: var(--ink2); font-weight: 700; }
        .rg-sec { display: flex; align-items: center; justify-content: space-between; margin: 18px 4px 8px; }
        .rg-sec h2 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); }
        .rg-list { background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
        .rg-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px 12px; padding: 13px 14px; border-bottom: 1px solid var(--line); cursor: pointer; }
        .rg-row:last-child { border-bottom: 0; }
        .rg-row:hover { background: var(--card2); }
        .rg-row.nt { opacity: .5; }
        .rg-row .t { font-weight: 700; font-size: 15px; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rg-n { direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 16px; color: var(--ink); }
        .rg-n i { font-style: normal; color: var(--ink3); font-weight: 700; font-size: 13px; }
        .rg-n.full { color: var(--ok); }
        .rg-row .tr { grid-column: 1 / -1; height: 4px; background: var(--line); border-radius: 99px; overflow: hidden; }
        .rg-row .tr span { display: block; height: 100%; background: var(--ok); }
        .rg-sw { width: 40px; height: 24px; border-radius: 99px; border: 0; background: var(--line); position: relative; cursor: pointer; }
        .rg-sw::after { content: ''; position: absolute; top: 3px; inset-inline-start: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: inset-inline-start .15s; }
        .rg-sw[aria-pressed="true"] { background: var(--ok); }
        .rg-sw[aria-pressed="true"]::after { inset-inline-start: 19px; }
        .rs-h { font-size: 12.5px; font-weight: 800; padding: 12px 2px 6px; }
        .rs-h.reg { color: var(--ok); } .rs-h.absent { color: var(--warn); } .rs-h.none { color: var(--bad); }
        .rs-i { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--line); }
        .rs-i b { font-size: 14px; color: var(--ink); }
        .rs-i small { font-size: 12px; color: var(--ink3); white-space: nowrap; }
      `}</style>

      <div className="u-top">
        <div><h1>تسجيل الأجزاء</h1></div>
      </div>

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : err ? (
        <div className="u-note bad">{err} · <button className="rg-a" onClick={load}>إعادة</button></div>
      ) : (
        <>
          <section className="u-card rg-card">
            <button
              type="button"
              className="rg-dl"
              disabled={!program}
              onClick={() => { setDlSel(deadline); setEditDate(true); }}
              aria-label="آخر موعد لإدخال المعلمين"
            >
              <span>
                <small>{deadline && days != null && days < 0 ? 'انتهى الإدخال' : 'نهاية الإدخال'}</small>
                {deadline ? <b>{formatDeadline(deadline)}</b> : <b className="none">بلا موعد</b>}
              </span>
              {deadline && days != null && (
                <span className={`rg-left${days < 0 ? ' over' : days <= 2 ? ' soon' : ''}`}>{days < 0 ? 'مقفلة' : daysLeftLabel(days)}</span>
              )}
            </button>

            <div className="rg-total">
              <span className="n">{done}<i>/{total}</i></span>
              <div className="rg-bar"><span style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
            </div>

            <div className="rg-k">
              {(['reg', 'absent', 'none'] as State[]).map((k) => (
                <button key={k} className={count[k] ? k : ''} disabled={!count[k]} onClick={() => setSheet({ kind: 'state', state: k })}>
                  <b>{count[k]}</b>
                  <span>{LABEL[k]}</span>
                </button>
              ))}
            </div>
          </section>

          <div className="rg-sec">
            <h2>الحلقات</h2>
            <button className="rg-a" onClick={() => setEditTargets((v) => !v)}>
              {editTargets ? 'تم' : 'تحديد المستهدفة'}
            </button>
          </div>

          {list.length === 0 ? (
            <div className="u-empty">لا توجد حلقات بعد.</div>
          ) : (
            <div className="rg-list">
              {list.map((o) => (
                <div
                  key={o.id}
                  className={`rg-row${o.targeted ? '' : ' nt'}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => (editTargets ? toggleTarget(o.id, !o.targeted) : setSheet({ kind: 'circle', id: o.id }))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    editTargets ? toggleTarget(o.id, !o.targeted) : setSheet({ kind: 'circle', id: o.id });
                  }}
                >
                  <span className="t">{o.name}</span>
                  {editTargets ? (
                    <span className="rg-sw" role="switch" aria-pressed={o.targeted} aria-label={`${o.name} مستهدفة`} />
                  ) : (
                    <span className={`rg-n${o.all > 0 && o.done >= o.all ? ' full' : ''}`}>{o.done}<i>/{o.all}</i></span>
                  )}
                  {o.targeted && !editTargets && <span className="tr"><span style={{ width: `${o.all ? (o.done / o.all) * 100 : 0}%` }} /></span>}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {editDate && (() => {
        const t0 = riyadhToday();
        const cells: JSX.Element[] = [];
        const pad = new Date(`${t0}T12:00:00Z`).getUTCDay();
        for (let i = 0; i < pad; i++) cells.push(<span key={`p${i}`} />);
        const span = 28 - pad;
        for (let i = 0; i < span; i++) {
          const d = isoAdd(t0, i);
          cells.push(
            <button
              key={d}
              type="button"
              className={[dlSel === d ? 'on' : dlSel && d < dlSel ? 'rng' : '', i === 0 ? 'today' : ''].join(' ')}
              onClick={() => setDlSel(d)}
            >
              {hDay(d)}
            </button>
          );
        }
        const m1 = hPart(t0, { month: 'long' });
        const m2 = hPart(isoAdd(t0, span - 1), { month: 'long', year: 'numeric' });
        const monthLabel = m2.startsWith(m1) ? m2 : `${m1} – ${m2}`;
        const n = dlSel ? daysUntil(dlSel) : 0;
        return (
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            aria-label="آخر موعد لإدخال المعلمين"
            style={{ background: 'var(--overlay)', display: 'grid', placeItems: 'center', padding: 16 }}
            onClick={() => setEditDate(false)}
          >
            <div
              className="u-card"
              style={{ maxWidth: 440, width: '100%', margin: 0, padding: 18, borderRadius: 20, boxShadow: 'var(--shadow-lg)', display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '90vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>آخر موعد لإدخال المعلمين</h3>
                  <div className="u-muted" style={{ fontSize: 12 }}>بعد نهاية اليوم المختار تُقفل صفحة المعلمين للاطلاع فقط</div>
                </div>
                <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => setEditDate(false)}>
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
              <div className="dlq">
                {QUICK.map(([q, l]) => {
                  const v = q ? isoAdd(t0, q) : null;
                  return <button key={l} type="button" className={dlSel === v ? 'on' : ''} onClick={() => setDlSel(v)}>{l}</button>;
                })}
              </div>
              <div className="cal-m">{monthLabel}</div>
              <div className="cal">
                {WEEK.map((w) => <span key={w} className="wd">{w}</span>)}
                {cells}
              </div>
              <div className="dlf">
                <span>
                  {dlSel
                    ? <>إدخال المعلمين حتى نهاية <b>{formatDeadline(dlSel)}</b> · {daysLeftLabel(n)}</>
                    : 'بلا موعد: يبقى الإدخال مفتوحًا'}
                </span>
                <button type="button" className="u-btn u-btn-p" disabled={busy || dlSel === deadline} onClick={() => saveDeadline(dlSel)} style={{ minHeight: 42, minWidth: 84 }}>
                  حفظ
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {sheet && (() => {
        const isCircle = sheet.kind === 'circle';
        const circle = isCircle ? byId.get(sheet.id) : null;
        const rows = isCircle ? students.filter((s) => s.circleId === sheet.id) : tStudents.filter((s) => s.state === sheet.state);
        const circleName = (id: number) => byId.get(id)?.name || '';
        const sorted = (items: Student[]) => [...items].sort((a, b) =>
          (isCircle ? 0 : circleName(a.circleId).localeCompare(circleName(b.circleId), 'ar')) || a.name.localeCompare(b.name, 'ar'));
        const item = (s: Student) => (
          <div key={s.id} className="rs-i">
            <b>{s.name}</b>
            <small>{isCircle ? (s.state === 'reg' ? juzWord(s.juzs.length) : '') : circleName(s.circleId)}</small>
          </div>
        );
        return (
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            style={{ background: 'var(--overlay)', display: 'grid', placeItems: 'center', padding: 16 }}
            onClick={() => setSheet(null)}
          >
            <div
              className="u-card"
              style={{ maxWidth: 480, width: '100%', margin: 0, padding: 18, borderRadius: 20, boxShadow: 'var(--shadow-lg)', display: 'flex', flexDirection: 'column', gap: 4, maxHeight: '85vh' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>
                  {isCircle ? circle?.name : `${LABEL[sheet.state]} (${rows.length})`}
                </h3>
                <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => setSheet(null)}>
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
              <div style={{ overflowY: 'auto', minHeight: 0 }}>
                {rows.length === 0 ? (
                  <div className="u-empty">لا يوجد طلاب</div>
                ) : isCircle ? (
                  ORDER.map((k) => {
                    const items = rows.filter((s) => s.state === k);
                    return items.length > 0 && (
                      <div key={k}>
                        <div className={`rs-h ${k}`}>{LABEL[k]} ({items.length})</div>
                        {sorted(items).map(item)}
                      </div>
                    );
                  })
                ) : (
                  sorted(rows).map(item)
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
