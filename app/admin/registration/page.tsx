'use client';
import { useEffect, useMemo, useState } from 'react';
import { daysLeftLabel, daysUntil, formatDeadline, isValidDeadline } from '@/lib/registration';

type State = 'reg' | 'absent' | 'none';
type Program = { id: number; name: string; deadline: string | null } | null;
type Circle = { id: number; name: string; teacherName: string | null; teacherPhone: string | null; linkToken: string | null; targeted: boolean };
type Student = { id: number; name: string; circleId: number; state: State; juzs: number[] };
type CircleStat = Circle & { all: number; done: number; reg: number; absent: number; juzs: number };

const STATE_LABEL: Record<State, string> = { reg: 'سجّلهم المعلمون', absent: 'لن يحضر', none: 'لم يُسجَّلوا' };

function juzWord(n: number): string {
  if (n === 1) return 'جزء';
  if (n === 2) return 'جزءان';
  if (n >= 3 && n <= 10) return `${n} أجزاء`;
  return `${n} جزءًا`;
}

// «1–3، 7» from a sorted juz list.
function ranges(juzs: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < juzs.length; i++) {
    const start = juzs[i];
    let end = start;
    while (i + 1 < juzs.length && juzs[i + 1] === end + 1) end = juzs[++i];
    parts.push(end > start ? `${start}–${end}` : String(start));
  }
  return parts.join('، ');
}

function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).catch(() => fallback(text));
  fallback(text);
  return Promise.resolve();
  function fallback(t: string) {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
  }
}

const IC = {
  open: <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5M19 5l-8 8M10 5H5a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-5" /></svg>,
  copy: <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>,
  check: <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>,
  pen: <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" /></svg>,
  x: <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
};

export default function RegistrationPage() {
  const [program, setProgram] = useState<Program>(null);
  const [circles, setCircles] = useState<Circle[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [deadlineBusy, setDeadlineBusy] = useState(false);
  const [editDate, setEditDate] = useState(false);
  const [editTargets, setEditTargets] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [sheet, setSheet] = useState<{ kind: 'circle'; id: number } | { kind: 'state'; state: State } | null>(null);
  const [remindOpen, setRemindOpen] = useState(false);
  const [remindCopied, setRemindCopied] = useState(false);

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
    if (!sheet && !remindOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setSheet(null); setRemindOpen(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, remindOpen]);

  const stats = useMemo(() => {
    const by = new Map<number, CircleStat>();
    for (const c of circles) by.set(c.id, { ...c, all: 0, done: 0, reg: 0, absent: 0, juzs: 0 });
    for (const s of students) {
      const o = by.get(s.circleId);
      if (!o) continue;
      o.all++;
      if (s.state !== 'none') o.done++;
      if (s.state === 'reg') { o.reg++; o.juzs += s.juzs.length; }
      if (s.state === 'absent') o.absent++;
    }
    const rate = (o: CircleStat) => (o.all ? o.done / o.all : 1);
    const list = Array.from(by.values()).sort((a, b) =>
      (a.targeted === b.targeted ? 0 : a.targeted ? -1 : 1) || rate(a) - rate(b) || a.name.localeCompare(b.name, 'ar'));
    return { list, by };
  }, [circles, students]);

  const targetedIds = new Set(circles.filter((c) => c.targeted).map((c) => c.id));
  const tStudents = students.filter((s) => targetedIds.has(s.circleId));
  const count = { reg: 0, absent: 0, none: 0 } as Record<State, number>;
  for (const s of tStudents) count[s.state]++;
  const total = tStudents.length;
  const done = count.reg + count.absent;
  const late = stats.list.filter((o) => o.targeted && o.done < o.all);

  const deadline = program?.deadline && isValidDeadline(program.deadline) ? program.deadline : null;
  const days = deadline ? daysUntil(deadline) : null;

  async function saveDeadline(value: string | null) {
    if (deadlineBusy) return;
    setDeadlineBusy(true);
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
      setDeadlineBusy(false);
    }
  }

  async function toggleTarget(id: number, targeted: boolean) {
    setCircles((prev) => prev.map((c) => (c.id === id ? { ...c, targeted } : c)));
    const res = await fetch(`/api/circles/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ registrationTargeted: targeted })
    });
    if (!res.ok) setCircles((prev) => prev.map((c) => (c.id === id ? { ...c, targeted: !targeted } : c)));
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const linkOf = (c: Circle) => (c.linkToken ? `${origin}/teacher/${c.linkToken}` : null);

  function copyLink(c: Circle) {
    const url = linkOf(c);
    if (!url) return;
    copyText(url).then(() => {
      setCopiedId(c.id);
      setTimeout(() => setCopiedId((v) => (v === c.id ? null : v)), 2000);
    });
  }

  function remindText() {
    let t = 'السلام عليكم ورحمة الله وبركاته\nتذكير بتسجيل أجزاء طلاب الحلقات في برنامج السرد';
    if (program?.name) t += ` (${program.name})`;
    t += '\n';
    if (deadline && days != null && days >= 0) t += `\nآخر موعد للتسجيل: ${formatDeadline(deadline)} (${daysLeftLabel(days)})\n`;
    t += '\nالحلقات التي لم تكتمل:\n';
    for (const o of [...late].sort((a, b) => a.name.localeCompare(b.name, 'ar'))) {
      t += `\n• ${o.name}: باقي ${o.all - o.done} من ${o.all}`;
      const url = linkOf(o);
      if (url) t += `\n${url}`;
      t += '\n';
    }
    return t + '\nجزاكم الله خيرًا';
  }

  const circleName = (id: number) => stats.by.get(id)?.name || '';

  return (
    <div className="u-page">
      <style>{`
        .rg-head { display: grid; gap: 14px; padding: 16px; }
        .rg-dl { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
        .rg-dl small { display: block; color: var(--ink3); font-size: 12px; font-weight: 700; }
        .rg-dl b { font-size: 15px; color: var(--ink); }
        .rg-left { font-weight: 800; padding: 3px 10px; border-radius: 99px; background: var(--brand-soft); color: var(--brand-ink); font-size: 12px; margin-inline-start: 6px; }
        .rg-left.soon { background: var(--warn-soft); color: var(--warn); }
        .rg-left.over { background: var(--bad-soft); color: var(--bad); }
        .rg-link { background: none; border: 0; color: var(--brand-ink); font-weight: 700; font-size: 12.5px; cursor: pointer; font-family: inherit; padding: 4px 2px; }
        .rg-link.mute { color: var(--ink3); }
        .rg-date { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
        .rg-date input { height: 40px; border: 1px solid var(--line); border-radius: 10px; padding: 0 10px; background: var(--card2); color: var(--ink); font-family: inherit; }
        .rg-total { display: flex; align-items: center; gap: 12px; }
        .rg-total .num { direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 22px; color: var(--ink); white-space: nowrap; }
        .rg-total .num i { font-style: normal; color: var(--ink3); font-size: 15px; }
        .rg-bar { flex: 1; height: 8px; background: var(--line); border-radius: 99px; overflow: hidden; }
        .rg-bar span { display: block; height: 100%; background: var(--ok); border-radius: inherit; transition: width .3s; }
        .rg-k { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .rg-k button { border: 1px solid var(--line); border-radius: 14px; padding: 10px 6px; background: var(--card2); cursor: pointer; font-family: inherit; text-align: center; }
        .rg-k button:disabled { cursor: default; opacity: .7; }
        .rg-k button:not(:disabled):hover { border-color: color-mix(in srgb, var(--brand) 30%, var(--line)); }
        .rg-k b { display: block; font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.15; color: var(--ink3); }
        .rg-k .ok b { color: var(--ok); } .rg-k .warn b { color: var(--warn); } .rg-k .bad b { color: var(--bad); }
        .rg-k span { font-size: 11.5px; color: var(--ink2); font-weight: 700; }
        .rg-sec { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 18px 2px 8px; }
        .rg-sec h2 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); display: inline-flex; align-items: center; gap: 6px; }
        .rg-pen { width: 32px; height: 32px; border-radius: 10px; border: 1px solid transparent; background: none; color: var(--ink3); display: inline-grid; place-items: center; cursor: pointer; }
        .rg-pen[aria-pressed="true"] { background: var(--ok-soft); color: var(--ok); }
        .rg-list { background: var(--card); border: 1px solid var(--line); border-radius: 16px; box-shadow: var(--shadow); overflow: hidden; }
        .rg-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 4px 10px; padding: 12px 14px 10px; border-bottom: 1px solid var(--line); cursor: pointer; }
        .rg-row:last-child { border-bottom: 0; }
        .rg-row:hover { background: var(--card2); }
        .rg-row.nt { opacity: .55; }
        .rg-row .t { min-width: 0; }
        .rg-row .t b { display: block; font-size: 15px; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rg-row .t small { color: var(--ink3); font-size: 12px; }
        .rg-row .end { display: inline-flex; align-items: center; gap: 6px; }
        .rg-n { direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 17px; color: var(--ink); min-width: 52px; text-align: center; }
        .rg-n i { font-style: normal; color: var(--ink3); font-weight: 700; font-size: 13px; }
        .rg-n.full { color: var(--ok); }
        .rg-ib { width: 34px; height: 34px; border-radius: 10px; display: inline-grid; place-items: center; background: none; border: 1px solid transparent; color: var(--ink3); cursor: pointer; text-decoration: none; }
        .rg-ib:hover { background: var(--brand-soft); color: var(--brand-ink); }
        .rg-ib.copied { color: var(--ok); background: var(--ok-soft); }
        .rg-row .tr { grid-column: 1 / -1; height: 4px; background: var(--line); border-radius: 99px; overflow: hidden; }
        .rg-row .tr span { display: block; height: 100%; background: var(--ok); border-radius: inherit; }
        .rg-sw { width: 40px; height: 24px; border-radius: 99px; border: 0; background: var(--line); position: relative; cursor: pointer; flex-shrink: 0; }
        .rg-sw::after { content: ''; position: absolute; top: 3px; inset-inline-start: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: inset-inline-start .15s; }
        .rg-sw[aria-pressed="true"] { background: var(--ok); }
        .rg-sw[aria-pressed="true"]::after { inset-inline-start: 19px; }
        .rs-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .rs-stats > div { border: 1px solid var(--line); border-radius: 14px; padding: 8px; text-align: center; background: var(--card2); }
        .rs-stats b { display: block; font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--ink3); }
        .rs-stats .ok b { color: var(--ok); } .rs-stats .warn b { color: var(--warn); } .rs-stats .bad b { color: var(--bad); }
        .rs-stats small { font-size: 11.5px; color: var(--ink2); font-weight: 700; }
        .rs-group { font-size: 12px; font-weight: 800; padding: 10px 2px 6px; }
        .rs-group.reg { color: var(--ok); } .rs-group.absent { color: var(--warn); } .rs-group.none { color: var(--bad); }
        .rs-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 12px; margin-bottom: 6px; background: var(--card); }
        .rs-item.reg { border-inline-start: 3px solid var(--ok); }
        .rs-item.absent { border-inline-start: 3px solid var(--warn); }
        .rs-item.none { border-inline-start: 3px solid var(--bad); }
        .rs-item .nm { min-width: 0; }
        .rs-item .nm b { display: block; font-size: 14px; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rs-item .nm small { font-size: 11.5px; color: var(--ink3); }
        .rs-item .jz { text-align: end; flex-shrink: 0; }
        .rs-item .jz b { font-size: 13px; color: var(--ok); font-weight: 800; display: block; }
        .rs-item .jz small { font-size: 11px; color: var(--ink3); font-variant-numeric: tabular-nums; }
      `}</style>

      <div className="u-top">
        <div>
          <h1>تسجيل الأجزاء</h1>
          <div className="u-sub">من سجّل ومن لم يسجّل في كل حلقة</div>
        </div>
      </div>

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : err ? (
        <div className="u-note bad">{err} · <button className="rg-link" onClick={load}>إعادة</button></div>
      ) : (
        <>
          <section className="u-card rg-head">
            <div className="rg-dl">
              <div>
                <small>آخر موعد لتسجيل المعلمين</small>
                {deadline && days != null ? (
                  <b>
                    {formatDeadline(deadline)}
                    <span className={`rg-left${days < 0 ? ' over' : days <= 2 ? ' soon' : ''}`}>
                      {days < 0 ? 'انتهى، الصفحات مقفلة' : daysLeftLabel(days)}
                    </span>
                  </b>
                ) : (
                  <b style={{ color: 'var(--ink3)' }}>لم يُحدَّد</b>
                )}
              </div>
              {!editDate && program && (
                <button className="rg-link" onClick={() => setEditDate(true)}>{deadline ? 'تغيير' : 'تحديد موعد'}</button>
              )}
            </div>
            {editDate && (
              <div className="rg-date">
                <input
                  type="date"
                  defaultValue={deadline || ''}
                  disabled={deadlineBusy}
                  onChange={(e) => e.target.value && saveDeadline(e.target.value)}
                  aria-label="آخر موعد لتسجيل المعلمين"
                />
                {deadline && <button className="rg-link mute" disabled={deadlineBusy} onClick={() => saveDeadline(null)}>إلغاء الموعد</button>}
                <button className="rg-link mute" onClick={() => setEditDate(false)}>رجوع</button>
              </div>
            )}

            <div className="rg-total" aria-label={`اكتمل ${done} من ${total} طالب`}>
              <span className="num">{done}<i>/{total}</i></span>
              <div className="rg-bar"><span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
            </div>

            <div className="rg-k">
              {(['reg', 'absent', 'none'] as State[]).map((k) => (
                <button
                  key={k}
                  className={count[k] ? (k === 'reg' ? 'ok' : k === 'absent' ? 'warn' : 'bad') : ''}
                  disabled={!count[k]}
                  onClick={() => setSheet({ kind: 'state', state: k })}
                >
                  <b>{count[k]}</b>
                  <span>{STATE_LABEL[k]}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              className="u-btn u-btn-s"
              style={{ minHeight: 44 }}
              disabled={late.length === 0}
              onClick={() => { setRemindCopied(false); setRemindOpen(true); }}
            >
              {late.length ? `تذكير المتأخرين (${late.length} حلقة)` : 'كل الحلقات مكتملة ✓'}
            </button>
          </section>

          <div className="rg-sec">
            <h2>
              روابط المعلمين
              <button
                className="rg-pen"
                aria-pressed={editTargets}
                aria-label={editTargets ? 'تم' : 'تعديل الحلقات المستهدفة'}
                title={editTargets ? 'تم' : 'تعديل الحلقات المستهدفة'}
                onClick={() => setEditTargets((v) => !v)}
              >
                {editTargets ? IC.check : IC.pen}
              </button>
            </h2>
          </div>

          {stats.list.length === 0 ? (
            <div className="u-empty">لا توجد حلقات بعد.</div>
          ) : (
            <div className="rg-list">
              {stats.list.map((o) => {
                const url = linkOf(o);
                const full = o.all > 0 && o.done >= o.all;
                return (
                  <div
                    key={o.id}
                    className={`rg-row${o.targeted ? '' : ' nt'}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => !editTargets && setSheet({ kind: 'circle', id: o.id })}
                    onKeyDown={(e) => { if (!editTargets && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSheet({ kind: 'circle', id: o.id }); } }}
                  >
                    <span className="t">
                      <b>{o.name}</b>
                      <small>{o.teacherName || '—'}{o.targeted ? '' : ' · غير مستهدفة'}</small>
                    </span>
                    <span className="end" onClick={(e) => e.stopPropagation()}>
                      <span className={`rg-n${full ? ' full' : ''}`}>{o.done}<i>/{o.all}</i></span>
                      {editTargets ? (
                        <button
                          className="rg-sw"
                          role="switch"
                          aria-pressed={o.targeted}
                          aria-label={`${o.name} مستهدفة`}
                          onClick={() => toggleTarget(o.id, !o.targeted)}
                        />
                      ) : url ? (
                        <>
                          <a className="rg-ib" href={url} target="_blank" rel="noreferrer" aria-label="فتح رابط المعلم">{IC.open}</a>
                          <button className={`rg-ib${copiedId === o.id ? ' copied' : ''}`} aria-label="نسخ رابط المعلم" onClick={() => copyLink(o)}>
                            {copiedId === o.id ? IC.check : IC.copy}
                          </button>
                        </>
                      ) : null}
                    </span>
                    {o.targeted && <span className="tr"><span style={{ width: `${o.all ? (o.done / o.all) * 100 : 0}%` }} /></span>}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {sheet && (() => {
        const isCircle = sheet.kind === 'circle';
        const circle = isCircle ? stats.by.get(sheet.id) : null;
        const list = isCircle
          ? students.filter((s) => s.circleId === sheet.id)
          : tStudents.filter((s) => s.state === sheet.state);
        const groups = (['none', 'reg', 'absent'] as State[]).map((k) => ({
          k,
          items: list
            .filter((s) => s.state === k)
            .sort((a, b) => (isCircle ? 0 : circleName(a.circleId).localeCompare(circleName(b.circleId), 'ar')) || b.juzs.length - a.juzs.length || a.name.localeCompare(b.name, 'ar'))
        }));
        const title = isCircle ? circle?.name || '' : STATE_LABEL[sheet.state];
        const sub = isCircle
          ? `${circle?.teacherName ? circle.teacherName + ' · ' : ''}${list.length} طالب`
          : `${list.length} طالب`;
        return (
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            style={{ background: 'var(--overlay)', display: 'grid', placeItems: 'center', padding: 16 }}
            onClick={() => setSheet(null)}
          >
            <div
              className="u-card"
              style={{ maxWidth: 520, width: '100%', margin: 0, padding: 18, borderRadius: 20, boxShadow: 'var(--shadow-lg)', display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '88vh' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>{title}</h3>
                  <div className="u-muted" style={{ fontSize: 12 }}>{sub}</div>
                </div>
                <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => setSheet(null)}>{IC.x}</button>
              </div>
              {isCircle && list.length > 0 && (
                <div className="rs-stats">
                  <div className={circle?.reg ? 'ok' : ''}><b>{circle?.reg || 0}</b><small>سجّلهم المعلم</small></div>
                  <div className={circle?.absent ? 'warn' : ''}><b>{circle?.absent || 0}</b><small>لن يحضر</small></div>
                  <div className={(circle && circle.all - circle.done) ? 'bad' : ''}><b>{circle ? circle.all - circle.done : 0}</b><small>لم يُسجَّل</small></div>
                </div>
              )}
              <div style={{ overflowY: 'auto', minHeight: 0 }}>
                {list.length === 0 ? (
                  <div className="u-empty">لا يوجد طلاب</div>
                ) : groups.map((g) => g.items.length > 0 && (
                  <div key={g.k}>
                    {isCircle && <div className={`rs-group ${g.k}`}>{g.k === 'reg' ? 'سجّلهم المعلم' : g.k === 'absent' ? 'لن يحضر' : 'لم يُسجَّل'}</div>}
                    {g.items.map((s) => (
                      <div key={s.id} className={`rs-item ${s.state}`}>
                        <span className="nm">
                          <b>{s.name}</b>
                          {!isCircle && <small>{circleName(s.circleId)}</small>}
                        </span>
                        {s.state === 'reg' && (
                          <span className="jz">
                            <b>{juzWord(s.juzs.length)}</b>
                            <small dir="ltr">{ranges(s.juzs)}</small>
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {remindOpen && (() => {
        const text = remindText();
        return (
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            aria-label="تذكير المتأخرين"
            style={{ background: 'var(--overlay)', display: 'grid', placeItems: 'center', padding: 16 }}
            onClick={() => setRemindOpen(false)}
          >
            <div
              className="u-card"
              style={{ maxWidth: 560, width: '100%', margin: 0, padding: 20, borderRadius: 20, boxShadow: 'var(--shadow-lg)', display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '88vh' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>تذكير المتأخرين</h3>
                <span className="u-pill warn" style={{ fontSize: 12 }}>{late.length} حلقة</span>
              </div>
              <textarea
                readOnly
                value={text}
                dir="rtl"
                style={{ width: '100%', minHeight: 220, maxHeight: '45vh', resize: 'vertical', border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px', fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.7, color: 'var(--ink)', background: 'var(--card2)', boxSizing: 'border-box' }}
                onFocus={(e) => e.currentTarget.select()}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setRemindOpen(false)} className="u-btn u-btn-g" style={{ minHeight: 44, padding: '0 16px' }}>إغلاق</button>
                <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="u-btn u-btn-ok" style={{ minHeight: 44, padding: '0 16px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                  مشاركة في واتساب
                </a>
                <button
                  type="button"
                  onClick={() => copyText(text).then(() => { setRemindCopied(true); setTimeout(() => setRemindCopied(false), 2200); })}
                  className={`u-btn ${remindCopied ? 'u-btn-ok' : 'u-btn-p'}`}
                  style={{ minHeight: 44, padding: '0 16px' }}
                >
                  {remindCopied ? '✓ تم النسخ' : 'نسخ النص'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
