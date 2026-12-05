'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { daysLeftLabel, daysUntil, formatDeadline, isValidDeadline } from '@/lib/registration';

type ProgramInfo = { id: number; name: string; deadline: string | null } | null;

type RegStudent = { id: number; name: string; state: 'reg' | 'absent' | 'none'; hizbs: number[] };

// «٥ أجزاء» and their ranges «١–٣، ٧» from a sorted hizb list.
function juzSummary(hizbs: number[]): { count: number; ranges: string } {
  const juzs = Array.from(new Set(hizbs.map((h) => Math.ceil(h / 2)))).sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < juzs.length; i++) {
    const start = juzs[i];
    let end = start;
    while (i + 1 < juzs.length && juzs[i + 1] === end + 1) end = juzs[++i];
    parts.push(end > start ? `${start}–${end}` : String(start));
  }
  return { count: juzs.length, ranges: parts.join('، ') };
}

function juzWord(n: number): string {
  if (n === 1) return 'جزء';
  if (n === 2) return 'جزءان';
  if (n >= 3 && n <= 10) return `${n} أجزاء`;
  return `${n} جزءًا`;
}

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
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const [program, setProgram] = useState<ProgramInfo>(null);
  const [deadlineBusy, setDeadlineBusy] = useState(false);
  const [editTargets, setEditTargets] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);
  const [remindCopied, setRemindCopied] = useState(false);
  const [sheet, setSheet] = useState<{ id: number; name: string } | null>(null);
  const [sheetRows, setSheetRows] = useState<RegStudent[] | null>(null);
  const [sheetErr, setSheetErr] = useState<string | null>(null);

  async function load(showSpinner = false) {
    if (showSpinner) setLoading(true);
    try {
      const d = await fetch('/api/circles', { cache: 'no-store' }).then((r) => r.json());
      setRows(d.rows || []);
      setProgram(d.program ?? null);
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
      if (res.ok) setProgram((p) => (p ? { ...p, deadline: d.deadline ?? null } : p));
    } finally {
      setDeadlineBusy(false);
    }
  }

  async function toggleTarget(id: number, targeted: boolean) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, registrationTargeted: targeted } : r)));
    const res = await fetch(`/api/circles/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ registrationTargeted: targeted })
    });
    if (!res.ok) setRows((prev) => prev.map((r) => (r.id === id ? { ...r, registrationTargeted: !targeted } : r)));
  }

  function openSheet(id: number, name: string) {
    setSheet({ id, name });
    setSheetRows(null);
    setSheetErr(null);
    fetch(`/api/circles/${id}/registration`, { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'تعذر تحميل الطلاب');
        setSheetRows(Array.isArray(d.rows) ? d.rows : []);
      })
      .catch((e: any) => setSheetErr(e?.message || 'تعذر تحميل الطلاب'));
  }

  useEffect(() => {
    if (!sheet && !remindOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setSheet(null); setRemindOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, remindOpen]);

  // Targeted circles first, least complete on top; excluded circles at the end.
  const sortedRows = useMemo(() => {
    const rate = (r: any) => (Number(r.studentsCount) > 0 ? Number(r.doneStudents ?? 0) / Number(r.studentsCount) : 1);
    return [...rows].sort((a, b) => {
      const ta = a.registrationTargeted !== false, tb = b.registrationTargeted !== false;
      if (ta !== tb) return ta ? -1 : 1;
      return rate(a) - rate(b) || String(a.name).localeCompare(String(b.name), 'ar');
    });
  }, [rows]);

  const targeted = rows.filter((r) => r.registrationTargeted !== false);
  const totalStudents = targeted.reduce((s, r) => s + Number(r.studentsCount ?? 0), 0);
  const totalDone = targeted.reduce((s, r) => s + Number(r.doneStudents ?? 0), 0);
  const lateCircles = targeted
    .filter((r) => Number(r.doneStudents ?? 0) < Number(r.studentsCount ?? 0))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  const deadline = program?.deadline && isValidDeadline(program.deadline) ? program.deadline : null;
  const deadlineDays = deadline ? daysUntil(deadline) : null;

  function remindText() {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    let t = 'السلام عليكم ورحمة الله وبركاته\nتذكير بتسجيل أجزاء طلاب الحلقات في برنامج السرد';
    if (program?.name) t += ` (${program.name})`;
    t += '\n';
    if (deadline && deadlineDays != null && deadlineDays >= 0) {
      t += `\nآخر موعد للتسجيل: ${formatDeadline(deadline)} (${daysLeftLabel(deadlineDays)})\n`;
    }
    t += '\nالحلقات التي لم تكتمل:\n';
    for (const r of lateCircles) {
      const left = Number(r.studentsCount ?? 0) - Number(r.doneStudents ?? 0);
      t += `\n• ${r.name}: باقي ${left} من ${r.studentsCount}`;
      if (r.linkToken) t += `\n${origin}/teacher/${r.linkToken}`;
      t += '\n';
    }
    return t + '\nجزاكم الله خيرًا';
  }

  function copyRemind() {
    const text = remindText();
    const mark = () => {
      setRemindCopied(true);
      setTimeout(() => setRemindCopied(false), 2200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(mark).catch(() => { fallbackCopy(text); mark(); });
    } else {
      fallbackCopy(text);
      mark();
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
      <style>{`
        .circle-row-card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; box-shadow: var(--shadow); overflow: hidden; }
        .circle-row-head { display: grid; grid-template-columns: 1fr auto auto; gap: 14px; align-items: center; padding: 14px 16px; }
        .circle-row-name { display: flex; align-items: center; gap: 10px; min-width: 0; }
        .circle-row-name .cn-title { font-size: 16px; font-weight: 800; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .circle-row-name .cn-count { background: var(--brand-soft); color: var(--brand-ink); font-weight: 800; font-size: 12.5px; padding: 3px 10px; border-radius: 99px; font-variant-numeric: tabular-nums; flex-shrink: 0; }
        .circle-row-ratio { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; font-variant-numeric: tabular-nums; }
        .circle-row-ratio .cr-main { direction: ltr; font-weight: 800; font-size: 20px; color: var(--ink); white-space: nowrap; display: inline-flex; align-items: baseline; }
        .circle-row-ratio .cr-main .sep { color: var(--ink3); margin: 0 2px; font-weight: 700; }
        .circle-row-ratio .cr-main .done { color: var(--ok); }
        .circle-row-ratio .cr-sub { display: inline-flex; align-items: baseline; gap: 4px; font-size: 11.5px; color: var(--ink3); white-space: nowrap; }
        .circle-row-ratio .cr-sub .cr-sub-label { font-weight: 600; }
        .circle-row-ratio .cr-sub b { color: var(--brand-ink); font-weight: 800; font-size: 13px; font-variant-numeric: tabular-nums; }
        .circle-row-icons { display: inline-flex; gap: 6px; align-items: center; }
        .circle-icon-btn { width: 36px; height: 36px; border-radius: 10px; display: inline-grid; place-items: center; background: var(--card2); border: 1px solid var(--line); color: var(--ink2); cursor: pointer; transition: background .12s, color .12s, border-color .12s, transform .08s; text-decoration: none; }
        .circle-icon-btn:hover { background: var(--brand-soft); color: var(--brand-ink); border-color: color-mix(in srgb, var(--brand) 30%, var(--line)); }
        .circle-icon-btn:active { transform: scale(0.97); }
        .circle-icon-btn.wa:hover { background: color-mix(in srgb, var(--ok) 14%, var(--card2)); color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); }
        .circle-icon-btn.copied { background: var(--ok-soft); color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); }
        .circle-row-track { height: 6px; background: var(--line); margin: 0 16px; border-radius: 99px; overflow: hidden; }
        .circle-row-track span { display: block; height: 100%; background: linear-gradient(90deg, var(--ok), color-mix(in srgb, var(--ok) 75%, var(--brand))); border-radius: inherit; }
        .circle-row-meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 16px 10px; flex-wrap: wrap; }
        .circle-row-meta .m-left { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; font-size: 12.5px; color: var(--ink2); }
        .circle-row-meta .m-left b { color: var(--ink); font-weight: 700; }
        .circle-row-meta .m-sep { color: var(--ink3); opacity: .55; }
        .circle-absent-strip { padding: 10px 16px 12px; border-top: 1px dashed color-mix(in srgb, var(--bad) 35%, var(--line)); background: color-mix(in srgb, var(--bad) 7%, var(--card)); }
        .circle-absent-strip .cas-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: var(--bad); font-weight: 700; }
        .circle-absent-strip .cas-head svg { flex-shrink: 0; }
        .circle-absent-strip .cas-head .cas-count { background: var(--bad); color: #fff; font-weight: 800; padding: 2px 9px; border-radius: 99px; font-variant-numeric: tabular-nums; font-size: 12px; }
        .circle-absent-strip .cas-list { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 6px; }
        .circle-absent-strip .cas-chip { background: var(--card); color: var(--bad); border: 1px solid color-mix(in srgb, var(--bad) 35%, var(--line)); padding: 4px 10px; border-radius: 99px; font-size: 12px; font-weight: 600; }
        @media (max-width: 580px) {
          .circle-absent-strip { padding: 10px 12px 12px; }
        }
        .circle-expand-toggle { background: var(--card2); color: var(--ink2); border: 1px solid var(--line); border-radius: 10px; height: 32px; padding: 0 10px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
        .circle-expand-toggle:hover { color: var(--brand-ink); border-color: color-mix(in srgb, var(--brand) 30%, var(--line)); background: var(--brand-soft); }
        .circle-expand { padding: 12px 16px 14px; border-top: 1px dashed var(--line); background: var(--card2); }
        .circle-expand .fields-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
        .circle-expand .actions-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); flex-wrap: wrap; }
        .reg-panel { padding: 16px; display: grid; gap: 14px; }
        .reg-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
        .reg-top h2 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); }
        .reg-top .reg-sub { color: var(--ink3); font-size: 12px; margin-top: 2px; }
        .reg-total { direction: ltr; font-variant-numeric: tabular-nums; font-weight: 800; font-size: 26px; color: var(--ink); display: inline-flex; align-items: baseline; gap: 2px; }
        .reg-total .of { color: var(--ink3); font-size: 16px; font-weight: 700; }
        .reg-total .done { color: var(--ok); }
        .reg-bar { height: 8px; background: var(--line); border-radius: 99px; overflow: hidden; }
        .reg-bar span { display: block; height: 100%; background: linear-gradient(90deg, var(--ok), color-mix(in srgb, var(--ok) 75%, var(--brand))); border-radius: inherit; transition: width .3s; }
        .reg-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: space-between; }
        .reg-deadline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; color: var(--ink2); }
        .reg-deadline label { font-weight: 700; color: var(--ink2); }
        .reg-deadline input { height: 40px; border: 1px solid var(--line); border-radius: 10px; padding: 0 10px; background: var(--card2); color: var(--ink); font-family: inherit; font-size: 13.5px; }
        .reg-deadline .dl-text b { color: var(--ink); }
        .reg-deadline .dl-left { font-weight: 800; padding: 3px 10px; border-radius: 99px; background: var(--brand-soft); color: var(--brand-ink); font-size: 12px; }
        .reg-deadline .dl-left.soon { background: var(--warn-soft); color: var(--warn); }
        .reg-deadline .dl-left.over { background: var(--bad-soft); color: var(--bad); }
        .reg-deadline .dl-clear { background: none; border: 0; color: var(--ink3); cursor: pointer; font-size: 12px; text-decoration: underline; font-family: inherit; padding: 0; }
        .reg-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .circle-row-card.untargeted { opacity: .6; }
        .circle-row-card.untargeted:hover { opacity: .85; }
        .circle-row-ratio.as-btn { background: none; border: 0; padding: 4px 6px; margin: -4px -6px; border-radius: 10px; cursor: pointer; font-family: inherit; }
        .circle-row-ratio.as-btn:hover { background: var(--brand-soft); }
        .target-switch { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; color: var(--ink2); cursor: pointer; background: var(--card2); border: 1px solid var(--line); border-radius: 99px; padding: 4px 10px 4px 6px; font-family: inherit; }
        .target-switch i { width: 30px; height: 18px; border-radius: 99px; background: var(--line2, var(--line)); position: relative; transition: background .15s; flex-shrink: 0; }
        .target-switch i::after { content: ''; position: absolute; top: 2px; inset-inline-start: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: inset-inline-start .15s; box-shadow: 0 1px 2px rgba(0,0,0,.25); }
        .target-switch[aria-pressed="true"] i { background: var(--ok); }
        .target-switch[aria-pressed="true"] i::after { inset-inline-start: 14px; }
        .rs-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .rs-stats > div { border: 1px solid var(--line); border-radius: 14px; padding: 10px 8px; text-align: center; background: var(--card2); }
        .rs-stats b { display: block; font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.1; }
        .rs-stats small { font-size: 11.5px; color: var(--ink2); font-weight: 700; }
        .rs-stats .ok b { color: var(--ok); }
        .rs-stats .warn b { color: var(--warn); }
        .rs-stats .bad b { color: var(--bad); }
        .rs-stats .zero b { color: var(--ink3); }
        .rs-group { font-size: 12px; font-weight: 800; padding: 10px 2px 6px; }
        .rs-group.ok { color: var(--ok); }
        .rs-group.warn { color: var(--warn); }
        .rs-group.bad { color: var(--bad); }
        .rs-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 12px; margin-bottom: 6px; background: var(--card); }
        .rs-item.reg { border-inline-start: 3px solid var(--ok); }
        .rs-item.absent { border-inline-start: 3px solid var(--warn); }
        .rs-item.none { border-inline-start: 3px solid var(--bad); }
        .rs-item .nm { font-weight: 700; font-size: 14px; color: var(--ink); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .rs-item .jz { text-align: end; flex-shrink: 0; }
        .rs-item .jz b { font-size: 13px; color: var(--ok); font-weight: 800; display: block; }
        .rs-item .jz small { font-size: 11px; color: var(--ink3); font-variant-numeric: tabular-nums; }
        @media (max-width: 580px) {
          .circle-row-head { grid-template-columns: 1fr auto; padding: 12px 12px 10px; gap: 8px; }
          .circle-row-icons { grid-column: 1 / -1; justify-content: flex-start; order: 10; }
          .circle-row-ratio { font-size: 18px; }
          .circle-row-track { margin: 0 12px; }
          .circle-row-meta { padding: 8px 12px 10px; }
        }
      `}</style>

      <div className="u-top" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1>الحلقات والمعلمون</h1>
          <div className="u-sub">تتبّع إنجاز كل حلقة، وأدر روابط المعلمين</div>
        </div>
        <div className="u-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => { setShareCopied(false); setShareOpen(true); }}
            disabled={!rows.some((r) => r.linkToken)}
            className="u-btn u-btn-p"
            style={{ minHeight: 44, padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            title="مشاركة روابط بوابات المعلمين لكل الحلقات"
          >
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v14"/></svg>
            مشاركة كل الروابط
          </button>
          <button
            type="button"
            onClick={autoLinks}
            disabled={autoLinking}
            className="u-btn u-btn-s"
            style={{ minHeight: 44, minWidth: 44, padding: '0 16px' }}
          >
            {autoLinking ? 'جاري الحفظ...' : 'إنشاء روابط تلقائياً'}
          </button>
        </div>
      </div>

      {!loading && rows.length > 0 && (
        <section className="u-card reg-panel" aria-label="متابعة تسجيل الأجزاء">
          <div className="reg-top">
            <div>
              <h2>متابعة تسجيل الأجزاء</h2>
              <div className="reg-sub">
                {program ? `البرنامج الحالي: ${program.name}` : 'لا يوجد برنامج نشط'} · {targeted.length} حلقة مستهدفة
              </div>
            </div>
            <div className="reg-total" aria-label={`سجّل ${totalDone} من ${totalStudents} طالب`}>
              <span className={totalStudents > 0 && totalDone >= totalStudents ? 'done' : ''}>{totalDone}</span>
              <span className="of">/{totalStudents}</span>
            </div>
          </div>
          <div className="reg-bar" aria-hidden="true">
            <span style={{ width: `${totalStudents > 0 ? Math.round((totalDone / totalStudents) * 100) : 0}%` }} />
          </div>
          <div className="reg-row">
            <div className="reg-deadline">
              <label htmlFor="reg-deadline">آخر موعد لتسجيل المعلمين</label>
              <input
                id="reg-deadline"
                type="date"
                value={deadline || ''}
                disabled={!program || deadlineBusy}
                onChange={(e) => saveDeadline(e.target.value || null)}
              />
              {deadline && deadlineDays != null && (
                <>
                  <span className="dl-text"><b>{formatDeadline(deadline)}</b></span>
                  <span className={`dl-left${deadlineDays < 0 ? ' over' : deadlineDays <= 2 ? ' soon' : ''}`}>
                    {deadlineDays < 0 ? 'انتهى — صفحات المعلمين مقفلة' : daysLeftLabel(deadlineDays)}
                  </span>
                  <button type="button" className="dl-clear" disabled={deadlineBusy} onClick={() => saveDeadline(null)}>إلغاء الموعد</button>
                </>
              )}
            </div>
            <div className="reg-actions">
              <button
                type="button"
                className={`u-btn ${editTargets ? 'u-btn-p' : 'u-btn-g'} sm`}
                style={{ minHeight: 40 }}
                aria-pressed={editTargets}
                onClick={() => setEditTargets((v) => !v)}
              >
                {editTargets ? '✓ تم' : 'الحلقات المستهدفة'}
              </button>
              <button
                type="button"
                className="u-btn u-btn-s sm"
                style={{ minHeight: 40 }}
                disabled={lateCircles.length === 0}
                onClick={() => { setRemindCopied(false); setRemindOpen(true); }}
              >
                {lateCircles.length > 0 ? `تذكير المتأخرين (${lateCircles.length})` : 'كل الحلقات مكتملة ✓'}
              </button>
            </div>
          </div>
        </section>
      )}

      <form onSubmit={add} className="u-card">
        <div className="u-card-h">
          <h2>إضافة حلقة جديدة</h2>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 10,
            alignItems: 'end'
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink2)', marginBottom: 4 }}>اسم الحلقة</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسم الحلقة"
              className="u-input"
              style={{ width: '100%', minWidth: 0, height: 46 }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink2)', marginBottom: 4 }}>اسم المعلم</label>
            <input
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="اسم المعلم"
              className="u-input"
              style={{ width: '100%', minWidth: 0, height: 46 }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink2)', marginBottom: 4 }}>جوال المعلم</label>
            <input
              dir="ltr"
              value={teacherPhone}
              onChange={(e) => setTeacherPhone(e.target.value)}
              placeholder="05XXXXXXXX"
              className="u-input"
              style={{ width: '100%', minWidth: 0, height: 46 }}
            />
          </div>
          <button
            type="submit"
            disabled={adding}
            className="u-btn u-btn-p"
            style={{ minHeight: 46, minWidth: 110, width: '100%' }}
          >
            {adding ? 'جاري الحفظ...' : 'إضافة'}
          </button>
        </div>
      </form>

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : rows.length === 0 ? (
        <div className="u-empty">لا توجد حلقات بعد. أضف أولى الحلقات أعلاه.</div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {sortedRows.map((r) => {
            const origin = typeof window !== 'undefined' ? window.location.origin : '';
            const url = r.linkToken ? `${origin}/teacher/${r.linkToken}` : null;
            const isBusy = busyId === r.id;
            const isCopied = copiedId === r.id;
            const wa = url ? waLink(r.teacherPhone, url) : null;
            const isExpanded = expandedId === r.id;
            const studentsCount = Number(r.studentsCount ?? 0);
            const doneStudents = Number(r.doneStudents ?? 0);
            const isTargeted = r.registrationTargeted !== false;
            const registeredJuzs = Number(r.registeredJuzs ?? 0);
            const totalMemorized = Number(r.totalMemorized ?? 0);
            const totalTarget = Number(r.totalTarget ?? 0);
            const absentCount = Number(r.absentCount ?? 0);
            const absentStudents: Array<{ id: number; name: string }> = Array.isArray(r.absentStudents) ? r.absentStudents : [];
            const completion = totalTarget > 0 ? Math.max(0, Math.min(100, Number(r.completion ?? 0))) : 0;
            // Done = the teacher assigned ajzaa or marked the student «لن يحضر».
            const registrationRate = studentsCount > 0
              ? Math.max(0, Math.min(100, Math.round((doneStudents / studentsCount) * 100)))
              : 0;
            const allRegistered = studentsCount > 0 && doneStudents >= studentsCount;

            return (
              <div key={r.id} className={`circle-row-card${isTargeted ? '' : ' untargeted'}`}>
                <div className="circle-row-head">
                  <div className="circle-row-name">
                    <span className="cn-count">{r.studentsCount ?? 0}</span>
                    <span className="cn-title">{r.name}</span>
                    {savedId === r.id && <span className="u-pill ok" style={{ fontSize: 11 }}>✓ حُفظ</span>}
                  </div>

                  <div className="circle-row-icons">
                    {wa && (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noreferrer"
                        className="circle-icon-btn wa"
                        title={`إرسال الرابط للمعلم ${r.teacherName || ''} عبر واتساب`}
                        aria-label="مشاركة رابط المعلم عبر واتساب"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M19.11 4.9A10.14 10.14 0 0 0 11.9 2a10.08 10.08 0 0 0-8.7 15.17L2 22l4.95-1.17A10.07 10.07 0 0 0 11.9 22a10.08 10.08 0 0 0 7.21-17.1zM11.9 20.14a8.37 8.37 0 0 1-4.27-1.17l-.3-.18-3.1.73.82-3.04-.2-.31a8.37 8.37 0 0 1 7.05-12.83 8.3 8.3 0 0 1 5.9 2.45 8.3 8.3 0 0 1-5.9 14.35zm4.57-6.26c-.25-.12-1.47-.72-1.7-.8-.22-.09-.39-.13-.56.13s-.65.8-.8.97c-.14.17-.3.19-.55.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.39-1.72-.14-.25-.02-.38.1-.5.1-.1.23-.3.34-.44.11-.14.14-.25.21-.42.07-.17.04-.31-.02-.44-.06-.13-.56-1.35-.76-1.85-.2-.48-.4-.42-.56-.42h-.47c-.17 0-.44.06-.67.31-.22.25-.87.85-.87 2.07 0 1.22.9 2.4 1.02 2.57.12.17 1.77 2.72 4.3 3.81.6.26 1.07.42 1.44.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.19.21-.58.21-1.08.14-1.19-.06-.1-.23-.16-.47-.28z"/></svg>
                      </a>
                    )}
                    {url ? (
                      <>
                        <button
                          type="button"
                          onClick={() => copyUrl(r.id, url)}
                          className={`circle-icon-btn${isCopied ? ' copied' : ''}`}
                          title={isCopied ? 'تم النسخ' : 'نسخ رابط المعلم'}
                          aria-label="نسخ رابط المعلم"
                        >
                          {isCopied ? (
                            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                          ) : (
                            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
                          )}
                        </button>
                        <a
                          href={`/teacher/${r.linkToken}`}
                          target="_blank"
                          rel="noreferrer"
                          className="circle-icon-btn"
                          title="فتح بوابة المعلم"
                          aria-label="فتح بوابة المعلم في تبويب جديد"
                        >
                          <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5M19 5l-8 8M10 5H5a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-5"/></svg>
                        </a>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => patch(r.id, { action: 'regenerate_token' })}
                        className="u-btn u-btn-p sm"
                        style={{ minHeight: 36, padding: '0 12px' }}
                      >
                        {isBusy ? 'جاري...' : 'إنشاء رابط'}
                      </button>
                    )}
                  </div>

                  {editTargets ? (
                    <button
                      type="button"
                      className="target-switch"
                      aria-pressed={isTargeted}
                      onClick={() => toggleTarget(r.id, !isTargeted)}
                    >
                      <i aria-hidden="true" />
                      {isTargeted ? 'مستهدفة' : 'غير مستهدفة'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="circle-row-ratio as-btn"
                      onClick={() => openSheet(r.id, r.name)}
                      title="عرض تسجيل طلاب الحلقة"
                      aria-label={`سجّل المعلم ${doneStudents} من ${studentsCount} طالب · الأجزاء المسجلة ${registeredJuzs} — عرض التفاصيل`}
                    >
                      <div className="cr-main">
                        <span className={allRegistered ? 'done' : ''}>{doneStudents}</span>
                        <span className="sep">/</span>
                        <span>{studentsCount}</span>
                      </div>
                      <div className="cr-sub">
                        <span className="cr-sub-label">الأجزاء المسجلة</span>
                        <b>{registeredJuzs}</b>
                      </div>
                    </button>
                  )}
                </div>

                {isTargeted && (
                  <div className="circle-row-track" aria-hidden="true">
                    <span style={{ width: `${registrationRate}%` }} />
                  </div>
                )}

                <div className="circle-row-meta">
                  <div className="m-left">
                    {isTargeted
                      ? <span>التسجيل <b>{registrationRate}%</b></span>
                      : <span className="u-pill mute" style={{ fontSize: 11 }}>غير مستهدفة</span>}
                    <span className="m-sep">·</span>
                    <span>الإنجاز <b>{totalMemorized}/{totalTarget || 0}</b> حزب ({completion}%)</span>
                    <span className="m-sep">·</span>
                    <span>المعلم: <b>{r.teacherName || '—'}</b></span>
                    {r.teacherPhone && (
                      <>
                        <span className="m-sep">·</span>
                        <span dir="ltr">{r.teacherPhone}</span>
                      </>
                    )}
                    {!r.linkToken && (
                      <>
                        <span className="m-sep">·</span>
                        <span className="u-pill mute" style={{ fontSize: 11 }}>بدون رابط</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    className="circle-expand-toggle"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId((cur) => (cur === r.id ? null : r.id))}
                  >
                    {isExpanded ? 'إخفاء الإعدادات' : 'إدارة الحلقة'}
                    <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2} style={{ transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
                  </button>
                </div>

                {absentCount > 0 && (
                  <div className="circle-absent-strip">
                    <div className="cas-head">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M4.93 19h14.14a2 2 0 001.74-3L13.74 4a2 2 0 00-3.48 0L3.19 16a2 2 0 001.74 3z"/></svg>
                      <span>طلاب معلَّمون بـ «لن يحضر» من المعلم</span>
                      <span className="cas-count">{absentCount}</span>
                    </div>
                    {absentStudents.length > 0 && (
                      <div className="cas-list">
                        {absentStudents.map((s) => (
                          <span key={s.id} className="cas-chip">{s.name}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {isExpanded && (
                  <div className="circle-expand">
                    <div className="fields-grid">
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink2)', marginBottom: 4 }}>اسم الحلقة</label>
                        <input
                          key={`name-${r.id}-${r.name}`}
                          defaultValue={r.name}
                          disabled={isBusy}
                          aria-label={`اسم الحلقة ${r.name}`}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== r.name) patch(r.id, { name: val });
                          }}
                          className="u-input"
                          style={{ width: '100%', minWidth: 0, height: 42 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink2)', marginBottom: 4 }}>اسم المعلم</label>
                        <input
                          key={`teacher-${r.id}-${r.teacherName || ''}`}
                          defaultValue={r.teacherName || ''}
                          disabled={isBusy}
                          placeholder="اسم المعلم"
                          aria-label={`معلم الحلقة ${r.name}`}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val !== (r.teacherName || '')) patch(r.id, { teacherName: val });
                          }}
                          className="u-input"
                          style={{ width: '100%', minWidth: 0, height: 42 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink2)', marginBottom: 4 }}>الجوال</label>
                        <input
                          key={`phone-${r.id}-${r.teacherPhone || ''}`}
                          dir="ltr"
                          defaultValue={r.teacherPhone || ''}
                          disabled={isBusy}
                          placeholder="05XXXXXXXX"
                          aria-label={`جوال معلم الحلقة ${r.name}`}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val !== (r.teacherPhone || '')) patch(r.id, { teacherPhone: val });
                          }}
                          className="u-input"
                          style={{ width: '100%', minWidth: 0, height: 42 }}
                        />
                      </div>
                    </div>

                    <div className="actions-row">
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {url && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmModal({ kind: 'regenerate', id: r.id, name: r.name })}
                            className="u-btn u-btn-s sm"
                            style={{ minHeight: 38 }}
                          >
                            {isBusy ? 'جاري...' : 'تجديد الرابط'}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmModal({ kind: 'delete', id: r.id, name: r.name })}
                        className="u-btn u-btn-bad sm"
                        style={{ minHeight: 38 }}
                      >
                        حذف الحلقة
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {sheet && (() => {
        const list = sheetRows || [];
        const reg = list.filter((s) => s.state === 'reg');
        const absent = list.filter((s) => s.state === 'absent');
        const none = list.filter((s) => s.state === 'none');
        const totalJuzs = reg.reduce((n, s) => n + juzSummary(s.hizbs).count, 0);
        const item = (s: RegStudent) => {
          const j = juzSummary(s.hizbs);
          return (
            <div key={s.id} className={`rs-item ${s.state}`}>
              <span className="nm">{s.name}</span>
              {s.state === 'reg' && (
                <span className="jz">
                  <b>{juzWord(j.count)}</b>
                  <small dir="rtl">{j.ranges}</small>
                </span>
              )}
            </div>
          );
        };
        return (
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reg-sheet-title"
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
                  <h3 id="reg-sheet-title" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>حلقة {sheet.name}</h3>
                  <div className="u-muted" style={{ fontSize: 12 }}>
                    {sheetRows ? `${list.length} طالب · ${juzWord(totalJuzs)} مسجلة` : '...'}
                  </div>
                </div>
                <button type="button" className="u-icon-btn" aria-label="إغلاق" onClick={() => setSheet(null)}>
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              {sheetErr ? (
                <div className="u-note bad" style={{ margin: 0 }}>{sheetErr}</div>
              ) : !sheetRows ? (
                <div className="u-empty">...جاري التحميل</div>
              ) : list.length === 0 ? (
                <div className="u-empty">لا يوجد طلاب في هذه الحلقة</div>
              ) : (
                <>
                  <div className="rs-stats">
                    <div className={reg.length ? 'ok' : 'zero'}><b>{reg.length}</b><small>سجّلهم المعلم</small></div>
                    <div className={absent.length ? 'warn' : 'zero'}><b>{absent.length}</b><small>لن يحضر</small></div>
                    <div className={none.length ? 'bad' : 'zero'}><b>{none.length}</b><small>لم يُسجَّل</small></div>
                  </div>
                  <div style={{ overflowY: 'auto', minHeight: 0 }}>
                    {none.length > 0 && <><div className="rs-group bad">لم يُسجَّل</div>{none.map(item)}</>}
                    {reg.length > 0 && (
                      <>
                        <div className="rs-group ok">سجّلهم المعلم</div>
                        {[...reg].sort((a, b) => b.hizbs.length - a.hizbs.length || a.name.localeCompare(b.name, 'ar')).map(item)}
                      </>
                    )}
                    {absent.length > 0 && <><div className="rs-group warn">لن يحضر</div>{absent.map(item)}</>}
                  </div>
                </>
              )}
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
            aria-labelledby="remind-title"
            style={{ background: 'var(--overlay)', display: 'grid', placeItems: 'center', padding: 16 }}
            onClick={() => setRemindOpen(false)}
          >
            <div
              className="u-card"
              style={{ maxWidth: 560, width: '100%', margin: 0, padding: 20, borderRadius: 20, boxShadow: 'var(--shadow-lg)', display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '88vh' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <h3 id="remind-title" style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>تذكير المتأخرين</h3>
                <span className="u-pill warn" style={{ fontSize: 12 }}>{lateCircles.length} حلقة</span>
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
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(text)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="u-btn u-btn-ok"
                  style={{ minHeight: 44, padding: '0 16px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  مشاركة في واتساب
                </a>
                <button type="button" onClick={copyRemind} className={`u-btn ${remindCopied ? 'u-btn-ok' : 'u-btn-p'}`} style={{ minHeight: 44, padding: '0 16px' }}>
                  {remindCopied ? '✓ تم النسخ' : 'نسخ النص'}
                </button>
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
