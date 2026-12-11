'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { daysUntil, hijriMonthDay, hijriSlash, isValidDeadline, riyadhToday, weekdayAr, whenLabel } from '@/lib/registration';

type State = 'reg' | 'absent' | 'none';
type Program = { id: number; name: string; deadline: string | null; examDate: string | null } | null;
type Circle = { id: number; name: string; teacherName: string | null; linkToken: string | null; targeted: boolean };
type Student = { id: number; name: string; circleId: number; state: State; juzs: number[]; missing?: number[]; exam?: number[] };

function rangesOf(a: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(i === j ? String(a[i]) : `${a[i]}–${a[j]}`);
    i = j;
  }
  return out.join('، ');
}
type CircleStat = Circle & { all: number; done: number };
type SheetData = { kind: 'circle'; id: number } | { kind: 'state'; state: State };

const LABEL: Record<State, string> = { reg: 'سجّلوا', absent: 'لن يحضر', none: 'لم يسجّلوا' };
const ORDER: State[] = ['none', 'reg', 'absent'];
const WEEK = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

function juzWord(n: number): string {
  if (n === 1) return 'جزء';
  if (n === 2) return 'جزءان';
  if (n >= 3 && n <= 10) return `${n} أجزاء`;
  return `${n} جزءًا`;
}

// ----- Hijri (Umm al-Qura) calendar helpers, on Gregorian ISO dates -----
const isoAdd = (iso: string, n: number) => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const hPart = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', ...o }).format(new Date(`${iso}T12:00:00Z`));
const hDay = (iso: string) => parseInt(hPart(iso, { day: 'numeric' }).replace(/\D/g, ''), 10);
/** First Gregorian day of the Hijri month containing iso. */
const monthStart = (iso: string) => isoAdd(iso, 1 - hDay(iso));
const nextMonth = (start: string) => monthStart(isoAdd(start, 32));
const prevMonth = (start: string) => monthStart(isoAdd(start, -1));

// Overlay that fades and slides in, and plays the same motion back on close.
function Modal({ open, onClose, label, width = 480, children }: { open: boolean; onClose: () => void; label: string; width?: number; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(r);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 260);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;
  return (
    <div className={`rg-ov${shown ? ' in' : ''}`} role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <div className="u-card rg-modal" style={{ maxWidth: width }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

const IC = {
  pen: <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" /></svg>,
  check: <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>,
  open: <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5M19 5l-8 8M10 5H5a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-5" /></svg>,
  share: <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v14" /></svg>
};

function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch {}
  document.body.removeChild(ta);
  return Promise.resolve();
}

const CloseIcon = (
  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
);

export default function RegistrationPage() {
  const [program, setProgram] = useState<Program>(null);
  const [circles, setCircles] = useState<Circle[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editTargets, setEditTargets] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [sheet, setSheet] = useState<SheetData | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [gapsOpen, setGapsOpen] = useState(false);
  // Sync with the circles site: central-exam ajzaa from Nazem, and the «منارة» circle.
  const [syncBusy, setSyncBusy] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [manaraCount, setManaraCount] = useState(0);
  const [askOp, setAskOp] = useState<'move' | 'return' | null>(null);
  async function loadManara() {
    const d = await fetch('/api/rajhi', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    if (d && typeof d.moved === 'number') setManaraCount(d.moved);
  }
  useEffect(() => { loadManara(); }, []);
  async function rajhi(op: 'exam' | 'move' | 'return') {
    if (syncBusy) return;
    setSyncBusy(op);
    setSyncMsg(null);
    try {
      const res = await fetch('/api/rajhi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'تعذّرت العملية');
      if (op === 'exam') setSyncMsg(`حُدِّثت أجزاء الاختبار المركزي لـ ${d.updated} طالب`);
      if (op === 'move') setSyncMsg(`في منارة ${d.inCircle} طالب${d.unmatched?.length ? ` · لم يُطابَق: ${d.unmatched.join('، ')}` : ''}`);
      if (op === 'return') setSyncMsg(`رجع ${d.returned} طالب لحلقاتهم`);
      await Promise.all([load(), loadManara()]);
    } catch (e: any) {
      setSyncMsg(e?.message || 'تعذّرت العملية');
    } finally {
      setSyncBusy(null);
    }
  }
  const [edit, setEdit] = useState<Student | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editSel, setEditSel] = useState<Set<number>>(new Set());
  const [editBusy, setEditBusy] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);

  // The gaps list steps aside while a student's grid is open, then returns.
  function openEdit(s: Student) {
    setGapsOpen(false);
    setEdit(s);
    setEditSel(new Set(s.juzs));
    setEditErr(null);
    setTimeout(() => setEditOpen(true), 200);
  }
  function closeEdit() {
    setEditOpen(false);
    setTimeout(() => setGapsOpen(true), 220);
  }
  function toggleJuz(j: number) {
    setEditSel((prev) => {
      const n = new Set(prev);
      if (n.has(j)) n.delete(j); else n.add(j);
      return n;
    });
  }
  function toggleExamJuzs() {
    const ex = edit?.exam || [];
    setEditSel((prev) => {
      const n = new Set(prev);
      if (ex.every((j) => n.has(j))) ex.forEach((j) => n.delete(j)); else ex.forEach((j) => n.add(j));
      return n;
    });
  }
  async function saveEdit() {
    if (!edit || editBusy) return;
    setEditBusy(true);
    setEditErr(null);
    const juzs = Array.from(editSel).sort((a, b) => a - b);
    try {
      const res = await fetch(`/api/students/${edit.id}/hizbs`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ hizbs: juzs.flatMap((j) => [j * 2 - 1, j * 2]) })
      });
      if (!res.ok) throw new Error('تعذّر الحفظ');
      setStudents((prev) => prev.map((x) => {
        if (x.id !== edit.id) return x;
        const state: State = x.state === 'absent' ? 'absent' : juzs.length ? 'reg' : 'none';
        const missing = state === 'reg' ? (x.exam || []).filter((j) => !juzs.includes(j)) : [];
        return { ...x, juzs, state, missing };
      }));
      closeEdit();
    } catch (e: any) {
      setEditErr(e?.message || 'تعذّر الحفظ');
    } finally {
      setEditBusy(false);
    }
  }
  const [dateOpen, setDateOpen] = useState(false);
  const [dlSel, setDlSel] = useState<string | null>(null);
  const [dateKind, setDateKind] = useState<'deadline' | 'exam'>('deadline');
  const [calStart, setCalStart] = useState<string>(() => monthStart(riyadhToday()));
  const [calDir, setCalDir] = useState<'next' | 'prev' | ''>('');

  // A refresh that fails (phone asleep, network blip) keeps what is on screen;
  // the error only replaces the page when nothing has loaded yet.
  const loaded = useRef(false);
  async function load() {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch('/api/registration', { cache: 'no-store' });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'تعذّر التحميل');
        setProgram(d.program ?? null);
        setCircles(d.circles || []);
        setStudents(d.students || []);
        loaded.current = true;
        setErr(null);
        break;
      } catch (e: any) {
        // fetch() rejects with a TypeError (e.g. «Failed to fetch») when there is no response.
        const network = e instanceof TypeError;
        if (network && attempt < 2) {
          await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
          continue;
        }
        if (!loaded.current) setErr(network ? 'تعذّر الاتصال، تأكد من الإنترنت' : e?.message || 'تعذّر التحميل');
        break;
      }
    }
    setLoading(false);
  }

  function retry() {
    setErr(null);
    setLoading(true);
    load();
  }

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 60000);
    const onShow = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, []);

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
  const gaps = tStudents.filter((s) => s.missing && s.missing.length > 0);
  const done = count.reg + count.absent;

  const deadline = program?.deadline && isValidDeadline(program.deadline) ? program.deadline : null;
  const days = deadline ? daysUntil(deadline) : null;
  const examDate = program?.examDate && isValidDeadline(program.examDate) ? program.examDate : null;
  const examDays = examDate ? daysUntil(examDate) : null;
  const curDate = dateKind === 'exam' ? examDate : deadline;
  const dateTitle = dateKind === 'exam' ? 'موعد يوم السرد' : 'نهاية الإدخال';
  const today = riyadhToday();

  // Share sheet on phones; copy to clipboard elsewhere.
  async function shareLink(c: CircleStat) {
    const url = `${window.location.origin}/teacher/${c.linkToken}`;
    const text = `رابط تسجيل أجزاء طلاب ${c.name}`;
    if (navigator.share) {
      try { await navigator.share({ title: c.name, text, url }); return; } catch (e: any) { if (e?.name === 'AbortError') return; }
    }
    await copyText(`${text}:\n${url}`).catch(() => {});
    setCopiedId(c.id);
    setTimeout(() => setCopiedId((v) => (v === c.id ? null : v)), 1800);
  }

  function openSheet(s: SheetData) {
    setSheet(s);
    setSheetOpen(true);
  }

  function openDate(kind: 'deadline' | 'exam') {
    const cur = kind === 'exam' ? examDate : deadline;
    setDateKind(kind);
    setDlSel(cur);
    setCalStart(monthStart(cur && cur > today ? cur : today));
    setCalDir('');
    setDateOpen(true);
  }

  function goMonth(dir: 'next' | 'prev') {
    setCalDir(dir);
    setCalStart((s) => (dir === 'next' ? nextMonth(s) : prevMonth(s)));
  }

  async function saveDeadline(value: string | null) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/circles/registration', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(dateKind === 'exam' ? { examDate: value } : { deadline: value })
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setProgram((p) => (p ? { ...p, deadline: d.deadline ?? null, examDate: d.examDate ?? null } : p));
        setDateOpen(false);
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

  // Calendar grid for the shown Hijri month.
  const calDays: string[] = [];
  for (let d = calStart, i = 0; i < 30 && (i === 0 || hDay(d) !== 1); d = isoAdd(d, 1), i++) calDays.push(d);
  const calPad = new Date(`${calStart}T12:00:00Z`).getUTCDay();
  const calTitle = hPart(calStart, { month: 'long', year: 'numeric' });
  const canPrev = calStart > monthStart(today);

  return (
    <div className="u-page">
      <style dangerouslySetInnerHTML={{ __html: `
        .rg-fade { animation: rgFade .35s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes rgFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        .rg-a { background: none; border: 0; color: var(--brand-ink); font-weight: 700; font-size: 13px; cursor: pointer; font-family: inherit; padding: 4px 0; white-space: nowrap; }
        .rg-a.mute { color: var(--ink3); }
        .rg-info { display: flex; flex-wrap: wrap; align-items: center; gap: 9px 12px; padding: 11px 14px 12px; margin-bottom: 12px; border-radius: 14px; color: #fff; background: var(--brand); }
        .rg-info .d { flex: 1; min-width: 0; border: 0; background: none; color: inherit; padding: 0; text-align: start; font-family: inherit; cursor: pointer; }
        .rg-info .d small { display: block; font-size: 11px; opacity: .75; }
        .rg-info .d b { display: block; font-size: 17px; font-weight: 700; }
        .rg-info .d b.none { opacity: .6; font-size: 15px; }
        .rg-info .k { text-align: center; padding-inline-start: 12px; border-inline-start: 1px solid rgba(255,255,255,.18); }
        .rg-info .k b { display: inline-flex; direction: rtl; gap: 1px; font-size: 21px; line-height: 1.2; white-space: nowrap; font-weight: 700; font-variant-numeric: tabular-nums; }
        .rg-info .k b i { font-style: normal; opacity: .55; }
        .rg-info .k b span:first-of-type { opacity: .55; }
        .rg-info .pg { flex-basis: 100%; margin-top: -3px; height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .rg-info .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; transition: width .5s ease; }
        .rg-dlx { display: flex; align-items: center; gap: 6px; margin: -4px 4px 12px; padding: 0; border: 0; background: none; font-family: inherit; font-size: 12px; color: var(--ink3); cursor: pointer; text-align: start; }
        .rg-dlx svg { width: 14px; height: 14px; flex: none; fill: none; stroke: #8B2A20; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        .rg-dlx b { font-weight: 700; }
        .rg-dlx.near { color: var(--warn); } .rg-dlx.end { color: var(--bad); }
        .rg-k { display: grid; grid-template-columns: repeat(3, 1fr); background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
        .rg-k button { border: 0; border-inline-start: 1px solid var(--line); padding: 10px 6px; background: none; cursor: pointer; font-family: inherit; transition: background .2s; }
        .rg-k button:first-child { border-inline-start: 0; }
        .rg-k button:hover:not(:disabled) { background: var(--card2); }
        .rg-k button:disabled { cursor: default; }
        .rg-k b { display: block; font-size: 20px; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--ink3); line-height: 1.3; }
        .rg-k .reg b { color: var(--ok); } .rg-k .absent b { color: var(--warn); } .rg-k .none b { color: var(--bad); }
        .rg-k span { font-size: 12px; color: var(--ink2); font-weight: 700; }
        .rg-sec { display: flex; align-items: center; justify-content: space-between; margin: 18px 4px 8px; }
        .rg-sec h2 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); }
        .rg-list { background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
        .rg-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px 12px; padding: 13px 14px; border-bottom: 1px solid var(--line); cursor: pointer; transition: background .2s, opacity .3s; }
        .rg-row:last-child { border-bottom: 0; }
        .rg-row:hover { background: var(--card2); }
        .rg-row.nt { opacity: .5; }
        .rg-row .t { font-weight: 700; font-size: 15px; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rg-n { direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 16px; color: var(--ink); }
        .rg-n i { font-style: normal; color: var(--ink3); font-weight: 700; font-size: 13px; }
        .rg-n.full { color: var(--ok); }
        .rg-row .end { display: inline-flex; align-items: center; gap: 4px; }
        .rg-row .rg-n { margin-inline-end: 4px; }
        .rg-ib { width: 34px; height: 34px; border-radius: 10px; border: 0; background: none; color: var(--ink3); display: inline-grid; place-items: center; cursor: pointer; text-decoration: none; transition: background .2s, color .2s, transform .15s; }
        .rg-ib:hover { background: var(--brand-soft); color: var(--brand-ink); }
        .rg-ib:active { transform: scale(.92); }
        .rg-ib.on, .rg-ib.ok { background: var(--ok-soft); color: var(--ok); }
        .rg-row .tr { grid-column: 1 / -1; height: 4px; background: var(--line); border-radius: 99px; overflow: hidden; }
        .rg-row .tr span { display: block; height: 100%; background: var(--ok); border-radius: inherit; transition: width .6s cubic-bezier(.2,.8,.2,1); }
        .rg-sw { width: 40px; height: 24px; border-radius: 99px; background: var(--line); position: relative; transition: background .25s; }
        .rg-sw::after { content: ''; position: absolute; top: 3px; inset-inline-start: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: inset-inline-start .25s cubic-bezier(.2,.8,.2,1); }
        .rg-sw[aria-pressed="true"] { background: var(--ok); }
        .rg-sw[aria-pressed="true"]::after { inset-inline-start: 19px; }

        .rg-ov { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 16px; background: var(--overlay); opacity: 0; transition: opacity .26s ease; }
        .rg-ov.in { opacity: 1; }
        .rg-modal { width: 100%; margin: 0; padding: 18px; border-radius: 20px; box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: 12px; max-height: 88vh; overflow: hidden; transform: translateY(18px) scale(.97); opacity: 0; transition: transform .3s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
        .rg-ov.in .rg-modal { transform: none; opacity: 1; }
        .rg-mh { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
        .rg-mh h3 { font-size: 17px; font-weight: 800; margin: 0; }
        .rg-scroll { overflow-y: auto; min-height: 0; margin: 0 -4px; padding: 0 4px; }

        .cal-h { display: flex; align-items: center; justify-content: space-between; }
        .cal-h b { font-size: 14.5px; color: var(--ink); }
        .cal-nav { width: 36px; height: 36px; border-radius: 50%; border: 0; background: none; color: var(--ink2); display: grid; place-items: center; cursor: pointer; transition: background .2s, opacity .2s; }
        .cal-nav:hover:not(:disabled) { background: var(--card2); }
        .cal-nav:disabled { opacity: .25; cursor: default; }
        .cal { display: grid; grid-template-columns: repeat(7, 1fr); row-gap: 4px; }
        .cal.next { animation: calNext .3s cubic-bezier(.2,.8,.2,1); }
        .cal.prev { animation: calPrev .3s cubic-bezier(.2,.8,.2,1); }
        @keyframes calNext { from { opacity: 0; transform: translateX(-18px); } to { opacity: 1; transform: none; } }
        @keyframes calPrev { from { opacity: 0; transform: translateX(18px); } to { opacity: 1; transform: none; } }
        .cal .wd { font-size: 11px; color: var(--ink3); text-align: center; padding-bottom: 4px; }
        .cal button { height: 40px; padding: 0; border: 0; background: none; font-size: 14.5px; font-weight: 600; color: var(--ink); cursor: pointer; font-family: inherit; font-variant-numeric: tabular-nums; border-radius: 99px; transition: background .2s, color .2s; }
        .cal button:hover:not(:disabled):not(.on) { background: var(--card2); }
        .cal button:disabled { color: var(--ink3); opacity: .4; cursor: default; }
        .cal button.today { color: var(--brand-ink); font-weight: 800; text-decoration: underline; text-underline-offset: 4px; }
        .cal button.rng { background: color-mix(in srgb, var(--brand) 9%, var(--card)); border-radius: 0; }
        .cal button.on { background: var(--brand); color: #fff; text-decoration: none; }
        .dlf { display: flex; align-items: center; gap: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
        .dlf span { flex: 1; font-size: 12.5px; color: var(--ink2); line-height: 1.6; }
        .dlf b { color: var(--ink); }

        .rg-sync { margin-top: 8px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); }
        .rg-sync .row { display: flex; align-items: center; gap: 10px; padding: 7px 12px; border-bottom: 1px solid var(--line); }
        .rg-sync .row:last-of-type { border-bottom: 0; }
        .rg-sync .sep { width: 1px; align-self: stretch; background: var(--line); margin: 0 2px; }
        .rg-sync .row span { flex: 1; white-space: nowrap; font-size: 12.5px; font-weight: 600; color: var(--ink2); }
        .rg-sync .row span b { color: var(--ink3); font-weight: 600; }
        .rg-sync .row button { border: 0; background: none; color: var(--brand-ink); font-family: inherit; font-size: 12.5px; font-weight: 800; cursor: pointer; padding: 4px 2px; transition: opacity .2s; }
        .rg-sync .row button.mute { color: var(--ink3); }
        .rg-sync .row button:disabled { opacity: .5; cursor: default; }
        .rg-sync .msg { padding: 7px 12px; border-top: 1px solid var(--line); font-size: 12.5px; color: var(--ink2); line-height: 1.6; }
        .rg-gapb { display: flex; align-items: center; gap: 8px; width: 100%; margin-top: 16px; padding: 9px 12px; border: 1px solid rgba(184,145,46,.45); border-radius: 14px; background: transparent; color: #8A6B1E; font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; text-align: start; transition: background .2s, transform .15s; }
        .rg-gapb span { flex: 1; }
        .rg-gapb b { font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .rg-gapb:active { transform: scale(.99); }
        .ask { text-align: center; padding: 4px 0 0; }
        .ask p { margin: 4px 0 16px; font-size: 15px; font-weight: 700; color: var(--ink); line-height: 1.6; }
        .ask-a { display: flex; gap: 8px; }
        .ask-a .u-btn { flex: 1; min-height: 44px; }
        .gp { font-size: 13.5px; }
        .gp-h { display: grid; grid-template-columns: 1fr auto 14px; gap: 10px; padding: 0 4px 6px; font-size: 11.5px; font-weight: 700; color: var(--ink3); border-bottom: 1px solid var(--line); }
        .gp-h span:last-child { grid-column: 2 / 4; }
        .gp-c { display: flex; align-items: center; gap: 6px; padding: 12px 4px 4px; font-size: 12px; font-weight: 800; color: var(--brand-ink); }
        .gp-c i { font-style: normal; font-weight: 700; color: var(--ink3); font-size: 11.5px; }
        .gp-r { display: grid; grid-template-columns: 1fr auto 14px; align-items: center; gap: 10px; width: 100%; padding: 9px 4px; border: 0; border-bottom: 1px solid var(--line); background: none; font-family: inherit; text-align: start; cursor: pointer; color: var(--ink3); transition: background .2s; }
        .gp-g:last-child .gp-r:last-child { border-bottom: 0; }
        .gp-r:hover { background: var(--card2); }
        .gp-r b { font-size: 14px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .gp-r em { font-style: normal; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 13px; color: #8A6B1E; white-space: nowrap; }
        button.rg-gap { width: 100%; border: 0; border-bottom: 1px solid var(--line); background: none; font-family: inherit; text-align: start; cursor: pointer; padding: 11px 2px; transition: background .2s; }
        button.rg-gap:hover { background: var(--card2); }
        .jz-sum { margin-top: 3px; font-size: 13px; font-weight: 700; color: var(--brand-ink); }
        .jz-sum small { color: var(--ink3); font-weight: 600; font-size: 12px; font-variant-numeric: tabular-nums; }
        .jz-grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 5px; }
        .jz-c { aspect-ratio: 1; min-width: 0; border: 0; border-radius: 9px; background: var(--card2); color: var(--ink); font-family: inherit; font-size: 13.5px; font-weight: 700; font-variant-numeric: tabular-nums; cursor: pointer; transition: background .2s, color .2s, transform .15s; }
        .jz-c:active:not(:disabled) { transform: scale(.9); }
        .jz-c.exam { background: rgba(184,145,46,.2); color: #6E5214; }
        .jz-c.on { background: var(--brand); color: #fff; }
        .jz-c.exam.on { box-shadow: inset 0 -3px 0 #D9B45A; }
        .jz-exam { width: 100%; height: 40px; border-radius: 12px; border: 1.5px solid rgba(184,145,46,.55); background: transparent; color: #8A6B1E; font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; transition: background .2s, color .2s; }
        .jz-exam i { width: 12px; height: 12px; border-radius: 4px; background: rgba(184,145,46,.35); }
        .jz-exam.on { background: #B8912E; border-color: #B8912E; color: #fff; }
        .jz-exam.on i { background: rgba(255,255,255,.55); }
        .jz-save { width: 100%; height: 46px; border: 0; border-radius: 14px; background: var(--brand); color: #fff; font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer; transition: opacity .2s; }
        .jz-save:disabled { opacity: .4; cursor: default; }
        .rg-gap { padding: 11px 14px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .rg-gap:last-child { border-bottom: 0; }
        .rg-gap b { display: block; font-size: 14.5px; color: var(--ink); }
        .rg-gap small { font-size: 12px; color: var(--ink3); }
        .rg-gap em { font-style: normal; direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 13px; color: #8A6B1E; white-space: nowrap; }
        .rs-h { font-size: 12.5px; font-weight: 800; padding: 12px 2px 6px; }
        .rs-h.reg { color: var(--ok); } .rs-h.absent { color: var(--warn); } .rs-h.none { color: var(--bad); }
        .rs-i { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--line); }
        .rs-i b { font-size: 14px; color: var(--ink); }
        .rs-i small { font-size: 12px; color: var(--ink3); white-space: nowrap; }

        @media (prefers-reduced-motion: reduce) {
          .rg-fade, .cal.next, .cal.prev { animation: none; }
          .rg-ov, .rg-modal, .rg-info .pg i, .rg-row .tr span { transition: none; }
        }
      ` }} />

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : err ? (
        <div className="u-note bad">{err} · <button className="rg-a" onClick={retry}>إعادة</button></div>
      ) : (
        <div className="rg-fade">
          <section className="rg-info">
            <button type="button" className="d" disabled={!program} onClick={() => openDate('exam')} aria-label="موعد يوم السرد">
              <small>موعد يوم السرد{examDate && examDays != null && examDays >= 0 ? ` · ${whenLabel(examDays)}` : ''}</small>
              {examDate ? <b><bdi dir="ltr">{hijriSlash(examDate)}</bdi> هـ</b> : <b className="none">حدّد الموعد</b>}
            </button>
            <div className="k"><b><i>{done}</i><span>/</span><span>{total}</span></b></div>
            <div className="pg" aria-hidden="true"><i style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
          </section>
          <button type="button" className={`rg-dlx${deadline && days != null ? (days < 0 ? ' end' : days <= 2 ? ' near' : '') : ''}`} disabled={!program} onClick={() => openDate('deadline')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
            <span>
              {!deadline ? 'حدّد نهاية الإدخال' : days != null && days < 0 ? 'انتهى وقت الإدخال'
                : <>نهاية الإدخال <b>{weekdayAr(deadline)} <bdi dir="ltr">{hijriMonthDay(deadline)}</bdi></b> · {whenLabel(days ?? 0)}</>}
            </span>
          </button>
          <div className="rg-k">
            {(['reg', 'absent', 'none'] as State[]).map((k) => (
              <button key={k} className={count[k] ? k : ''} disabled={!count[k]} onClick={() => openSheet({ kind: 'state', state: k })}>
                <b>{count[k]}</b>
                <span>{LABEL[k]}</span>
              </button>
            ))}
          </div>

          <div className="rg-sec">
            <h2 key={editTargets ? 'e' : 'n'} className="rg-fade">{editTargets ? 'تحديد الحلقات المستهدفة' : 'الحلقات'}</h2>
            <button
              type="button"
              className={`rg-ib${editTargets ? ' on' : ''}`}
              aria-pressed={editTargets}
              aria-label={editTargets ? 'تم' : 'تحديد الحلقات المستهدفة'}
              title={editTargets ? 'تم' : 'تحديد الحلقات المستهدفة'}
              onClick={() => setEditTargets((v) => !v)}
            >
              {editTargets ? IC.check : IC.pen}
            </button>
          </div>

          {list.length === 0 ? (
            <div className="u-empty">لا توجد حلقات بعد.</div>
          ) : (
            <div className="rg-list">
              {list.map((o) => {
                const act = () => (editTargets ? toggleTarget(o.id, !o.targeted) : openSheet({ kind: 'circle', id: o.id }));
                return (
                  <div
                    key={o.id}
                    className={`rg-row${o.targeted ? '' : ' nt'}`}
                    role="button"
                    tabIndex={0}
                    onClick={act}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } }}
                  >
                    <span className="t">{o.name}</span>
                    <span className="end">
                      <span className={`rg-n${o.all > 0 && o.done >= o.all ? ' full' : ''}`}>{o.done}<i>/{o.all}</i></span>
                      {editTargets ? (
                        <span className="rg-sw" role="switch" aria-pressed={o.targeted} aria-label={`${o.name} مستهدفة`} />
                      ) : o.linkToken ? (
                        <span className="end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                          <a className="rg-ib" href={`/teacher/${o.linkToken}?back=1`} aria-label={`فتح رابط ${o.name}`}>{IC.open}</a>
                          <button type="button" className={`rg-ib${copiedId === o.id ? ' ok' : ''}`} aria-label={`مشاركة رابط ${o.name}`} onClick={() => shareLink(o)}>
                            {copiedId === o.id ? IC.check : IC.share}
                          </button>
                        </span>
                      ) : null}
                    </span>
                    {o.targeted && !editTargets && <span className="tr"><span style={{ width: `${o.all ? (o.done / o.all) * 100 : 0}%` }} /></span>}
                  </div>
                );
              })}
            </div>
          )}

          {gaps.length > 0 && (
            <button type="button" className="rg-gapb" onClick={() => setGapsOpen(true)}>
              <span>لم تُسجَّل أجزاء المركزي كاملة</span>
              <b>{gaps.length}</b>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" /></svg>
            </button>
          )}
          <div className="rg-sync">
            <div className="row">
              <span>أجزاء المركزي</span>
              <button type="button" disabled={!!syncBusy} onClick={() => rajhi('exam')}>{syncBusy === 'exam' ? 'جاري…' : 'تحديث'}</button>
              <i className="sep" aria-hidden="true" />
              <span>منارة{manaraCount ? <b> · {manaraCount}</b> : ''}</span>
              <button type="button" disabled={!!syncBusy} onClick={() => (manaraCount ? rajhi('move') : setAskOp('move'))}>{syncBusy === 'move' ? 'جاري…' : manaraCount ? 'تحديث' : 'نقل'}</button>
              {manaraCount > 0 && <button type="button" className="mute" disabled={!!syncBusy} onClick={() => setAskOp('return')}>{syncBusy === 'return' ? 'جاري…' : 'إرجاع'}</button>}
            </div>
            {syncMsg && <div className="msg rg-fade">{syncMsg}</div>}
          </div>
        </div>
      )}

      <Modal open={!!askOp} onClose={() => setAskOp(null)} label="تأكيد" width={340}>
        <div className="ask">
          <p>{askOp === 'return' ? 'إرجاع طلاب منارة لحلقاتهم؟' : 'نقل طلاب منارة لحلقة منارة؟'}</p>
          <div className="ask-a">
            <button type="button" className="u-btn u-btn-p" onClick={() => { const op = askOp!; setAskOp(null); rajhi(op); }}>تأكيد</button>
            <button type="button" className="u-btn u-btn-g" onClick={() => setAskOp(null)}>إلغاء</button>
          </div>
        </div>
      </Modal>

      <Modal open={gapsOpen} onClose={() => setGapsOpen(false)} label="أجزاء المركزي الناقصة">
        <div className="rg-mh" style={{ alignItems: 'center' }}>
          <h3>لم تُسجَّل أجزاء المركزي كاملة</h3>
          <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => setGapsOpen(false)}>{CloseIcon}</button>
        </div>
        <div className="rg-scroll">
          {gaps.length === 0 ? <div className="u-empty">اكتملت ✓</div> : (() => {
            const groups = new Map<number, Student[]>();
            for (const s of gaps) groups.set(s.circleId, [...(groups.get(s.circleId) || []), s]);
            const order = Array.from(groups.keys()).sort((a, b) => (byId.get(a)?.name || '').localeCompare(byId.get(b)?.name || '', 'ar'));
            return (
              <div className="gp">
                <div className="gp-h"><span>الطالب</span><span>الناقص</span></div>
                {order.map((cid) => (
                  <div key={cid} className="gp-g">
                    <div className="gp-c">{byId.get(cid)?.name}<i>{groups.get(cid)!.length}</i></div>
                    {groups.get(cid)!.sort((a, b) => a.name.localeCompare(b.name, 'ar')).map((s) => (
                      <button key={s.id} type="button" className="gp-r" onClick={() => openEdit(s)}>
                        <b>{s.name}</b>
                        <em dir="ltr">{rangesOf(s.missing || [])}</em>
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" /></svg>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </Modal>

      <Modal open={editOpen} onClose={() => !editBusy && closeEdit()} label="الأجزاء" width={460}>
        {edit && (() => {
          const chosen = Array.from(editSel).sort((a, b) => a - b);
          const ex = edit.exam || [];
          const changed = chosen.length !== edit.juzs.length || chosen.some((j) => !edit.juzs.includes(j));
          return (
            <>
              <div className="rg-mh">
                <div>
                  <h3>{edit.name}</h3>
                  <div className="jz-sum">{chosen.length ? <>{juzWord(chosen.length)} <small dir="ltr">{rangesOf(chosen)}</small></> : 'لم تُحدَّد أجزاء'}</div>
                </div>
                <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => !editBusy && closeEdit()}>{CloseIcon}</button>
              </div>
              <div className="jz-grid">
                {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                  <button key={j} type="button" disabled={editBusy} aria-pressed={editSel.has(j)}
                    className={`jz-c${ex.includes(j) ? ' exam' : ''}${editSel.has(j) ? ' on' : ''}`} onClick={() => toggleJuz(j)}>{j}</button>
                ))}
              </div>
              {ex.length > 0 && (
                <button type="button" className={`jz-exam${ex.every((j) => editSel.has(j)) ? ' on' : ''}`} disabled={editBusy} onClick={toggleExamJuzs}>
                  <i aria-hidden="true" />تحديد أجزاء الاختبار المركزي
                </button>
              )}
              {editErr && <div style={{ color: 'var(--bad)', fontSize: 13, fontWeight: 700 }}>{editErr}</div>}
              <button type="button" className="jz-save" disabled={editBusy || !changed} onClick={saveEdit}>{editBusy ? 'جاري الحفظ…' : 'حفظ'}</button>
            </>
          );
        })()}
      </Modal>

      <Modal open={dateOpen} onClose={() => setDateOpen(false)} label={dateTitle} width={400}>
        <div className="rg-mh" style={{ alignItems: 'center' }}>
          <h3>{dateTitle}</h3>
          <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => setDateOpen(false)}>{CloseIcon}</button>
        </div>
        <div className="cal-h">
          <button type="button" className="cal-nav" disabled={!canPrev} onClick={() => goMonth('prev')} aria-label="الشهر السابق">
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" /></svg>
          </button>
          <b>{calTitle}</b>
          <button type="button" className="cal-nav" onClick={() => goMonth('next')} aria-label="الشهر التالي">
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" /></svg>
          </button>
        </div>
        <div key={calStart} className={`cal ${calDir}`}>
          {WEEK.map((w) => <span key={w} className="wd">{w}</span>)}
          {Array.from({ length: calPad }, (_, i) => <span key={`p${i}`} />)}
          {calDays.map((d) => (
            <button
              key={d}
              type="button"
              disabled={d < today}
              className={[dlSel === d ? 'on' : dateKind === 'deadline' && dlSel && d >= today && d < dlSel ? 'rng' : '', d === today ? 'today' : ''].join(' ')}
              onClick={() => setDlSel(d)}
            >
              {hDay(d)}
            </button>
          ))}
        </div>
        <div className="dlf">
          <span>
            {curDate && <button type="button" className="rg-a mute" disabled={busy} onClick={() => saveDeadline(null)}>إلغاء الموعد</button>}
          </span>
          <button type="button" className="u-btn u-btn-p" disabled={busy || !dlSel || dlSel === curDate} onClick={() => saveDeadline(dlSel)} style={{ minHeight: 42, minWidth: 84 }}>
            حفظ
          </button>
        </div>
      </Modal>

      <Modal open={sheetOpen} onClose={() => setSheetOpen(false)} label="الطلاب">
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
            <>
              <div className="rg-mh" style={{ alignItems: 'center' }}>
                <h3>{isCircle ? circle?.name : `${LABEL[sheet.state]} (${rows.length})`}</h3>
                <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => setSheetOpen(false)}>{CloseIcon}</button>
              </div>
              <div className="rg-scroll">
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
            </>
          );
        })()}
      </Modal>
    </div>
  );
}
