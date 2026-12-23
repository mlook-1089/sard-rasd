'use client';
import { SDX_CSS } from '@/components/studentDetailCss';
import MarkWordChip from '@/components/MarkWordChip';
import { surahName } from '@/lib/quranSurahs';
import { useEffect, useMemo, useRef, useState } from 'react';
import PageLoading from '@/components/PageLoading';
import { useRouter } from 'next/navigation';
import { withViewTransition } from '@/lib/viewTransition';
import { useBackClose } from '@/lib/useBackClose';
import { committeeNumber } from '@/lib/committeeLabel';

type Student = {
  id: number; name: string; level: string | null; status: string;
  circleId: number | null; committeeId: number | null;
  circleName: string | null; committeeName: string | null;
  parentPhone?: string | null;
};
type ReportRow = {
  id: number; target: number; memorized: number; recorded: number; completionNum: number;
  avgScore: number; scoredCount: number; groupSum: number;
  errors: number; alerts: number;
};
type SessRow = {
  id: number; startedAt: string; durationSeconds: number | null;
  hizbNumber: number; errors: number; alerts: number; score: number | null;
  passed: boolean | null; reciterName: string; programId?: number | null;
  marks?: { type: 'error' | 'alert'; surah: number; ayah: number; resolved: { words: { page: number; code: string; isMark: boolean; isEnd: boolean }[]; truncatedBefore?: boolean; truncatedAfter?: boolean } | null }[];
};

type SortKey = 'name' | 'circleName' | 'target' | 'recorded' | 'left' | 'avgScore';
type SortDir = 'asc' | 'desc';

type Combined = Student & {
  target: number;
  memorized: number;
  recorded: number;
  completionNum: number;
  avgScore: number;
  scoredCount: number;
  groupSum: number;
  errors: number;
  alerts: number;
};

function fmtDate(d: string | null) {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('ar', { year: 'numeric', month: 'short', day: 'numeric' }); }
  catch { return d; }
}

// Color tier based on the AVERAGE SCORE, aligned with the grading thresholds (pass = 60)
// تدرّج عشر درجات (نفس ألوان موقع الاختبارات)
const TONES = ['#C22F2B', '#D9551F', '#E1761F', '#DE9223', '#CBAA26', '#A8B12B', '#7FAE33', '#55A03C', '#2F8F45', '#14804A'];
function pctColor(p: number): string {
  if (!p) return 'var(--ink3)';
  return TONES[Math.min(10, Math.max(1, Math.ceil(p / 10))) - 1];
}

// واتساب لولي الأمر (المدير): نفس القالب المحفوظ في الإعدادات
const DEFAULT_WA_TEMPLATE =
  'السلام عليكم ورحمة الله\nتقرير الطالب {name}\nالمنجز: {memorized} / {hizbs}\nالأخطاء: {errors} | التنبيهات: {alerts}\nنسبة الإنجاز: {completion}%';
function waUrl(phone: string | null | undefined, text: string): string {
  const encoded = encodeURIComponent(text);
  let d = String(phone || '').replace(/\D+/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('05') && d.length === 10) d = '966' + d.slice(1);
  else if (d.startsWith('5') && d.length === 9) d = '966' + d;
  else if (d.startsWith('0') && d.length >= 9) d = '966' + d.slice(1);
  return d.length >= 8 ? `https://wa.me/${d}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
function waText(tpl: string, s: Combined): string {
  // نفس نسبة الطالب في التقرير: متوسط درجات أحزابه
  const pct = s.scoredCount > 0 ? s.avgScore : 0;
  return (tpl || DEFAULT_WA_TEMPLATE)
    .replace(/\{name\}/g, s.name)
    .replace(/\{memorized\}/g, String(s.recorded))
    .replace(/\{hizbs\}/g, String(s.target))
    .replace(/\{errors\}/g, String(s.errors))
    .replace(/\{alerts\}/g, String(s.alerts))
    .replace(/\{completion\}%/g, `${pct}%`)
    .replace(/\{completion\}/g, String(pct));
}
// [رقم اللجنة] الحلقة — للمدير اللي يشوف كل اللجان
function circleSub(s: Student, admin: boolean): string {
  const c = s.circleName || '';
  if (!admin || !s.committeeName) return c;
  const n = committeeNumber(s.committeeName);
  return `[${n ?? s.committeeName}] ${c}`.trim();
}
const CHEV = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>;

// آخر بيانات محمّلة: إذا رجعت للصفحة تظهر فورًا وتتحدث بالخلفية
const reportCache = new Map<string, Combined[]>();

// اسم مشرف اللجنة بجنب العنوان: ضغطة عليه وتعدّله (حتى لو فاضي)
function SupName({ id, committeeId, name }: { id: number; committeeId: number; name: string }) {
  const router = useRouter();
  const [val, setVal] = useState(name);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async (v: string) => {
    setEdit(false);
    const t = v.trim();
    if (t === name.trim()) return;
    setBusy(true);
    // له حساب مشرف: نعدّل اسمه هناك، وإلا ينحفظ الاسم على اللجنة نفسها
    const r = await fetch(id ? `/api/supervisors/${id}` : `/api/committees/${committeeId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(id ? { displayName: t } : { supervisorName: t }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) router.refresh(); else { setVal(name); alert('تعذّر حفظ الاسم'); }
  };
  if (edit) return (
    <input autoFocus className="u-input" defaultValue={val} placeholder="اسم المشرف" style={{ height: 34, fontSize: 14, maxWidth: 170 }}
      onBlur={(e) => { setVal(e.target.value); save(e.target.value); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEdit(false); }} />
  );
  return (
    <button type="button" onClick={() => setEdit(true)} disabled={busy}
      style={{ border: 0, background: 'none', padding: '4px 0', font: 'inherit', fontSize: 14, fontWeight: 700, color: val ? 'var(--ink2)' : 'var(--ink3)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      {busy ? 'جاري الحفظ…' : (val || 'اكتب اسم المشرف')}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
    </button>
  );
}

export default function StudentsReport({ committeeId, title, backHref, onClose, supervisor, admin = false, leftover = false }: { committeeId?: number; title?: string; backHref?: string; onClose?: () => void; supervisor?: { id: number; committeeId: number; name: string }; admin?: boolean; leftover?: boolean } = {}) {
  const cacheKey = leftover ? 'leftover' : admin ? 'admin' : String(committeeId ?? 'own');
  const [comF, setComF] = useState('');
  const [cirF, setCirF] = useState(() => (admin && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('circle') || '' : ''));
  const [waTpl, setWaTpl] = useState(DEFAULT_WA_TEMPLATE);
  const cached = reportCache.get(cacheKey) ?? null;
  const [students, setStudents] = useState<Combined[]>(cached ?? []);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Combined | null>(null);
  const listScroll = useRef(0);
  const scroller = () => (typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.sr-modal-body') : null);
  const scrollTo = (y: number) => { const el = scroller(); if (el) el.scrollTop = y; else window.scrollTo(0, y); };
  function openDetail(s: Combined) { const el = scroller(); listScroll.current = el ? el.scrollTop : window.scrollY; withViewTransition(() => { setSel(s); scrollTo(0); }); }
  function closeDetail() { withViewTransition(() => { setSel(null); scrollTo(listScroll.current); }); }
  // زر الرجوع في الجوال يرجع من صفحة الطالب لقائمة التقرير
  useBackClose(sel != null, closeDetail);
  const [loading, setLoading] = useState(!cached);
  const [fresh, setFresh] = useState(() => !cached);
  useEffect(() => { if (!fresh || loading) return; const t = setTimeout(() => setFresh(false), 600); return () => clearTimeout(t); }, [fresh, loading]);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [fil, setFil] = useState<'all' | 'done' | 'left' | 'none'>('all');
  const [absentIds, setAbsentIds] = useState<Set<number>>(new Set());
  const [hideAbs, setHideAbs] = useState(true);

  useEffect(() => {
    // Isolated requests: a failed aggregates endpoint must NOT hide the student list.
    const safeJson = (url: string) =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

    Promise.all([
      safeJson('/api/students'),
      safeJson('/api/reports/students?format=json'),
      leftover ? safeJson('/api/leftover?report=1') : Promise.resolve(null)
    ])
      .then(([stData, repData, lvData]) => {
        const only = leftover ? new Set<number>(((lvData?.rows || []) as any[]).map((r) => r.id)) : null;
        if (leftover) setAbsentIds(new Set<number>(((lvData?.rows || []) as any[]).filter((r) => r.absent).map((r) => r.id)));
        const activeStudents: Student[] = ((stData?.rows || []) as any[])
          .filter((s) => s.status === 'active' && (only ? only.has(s.id) : committeeId == null || s.committeeId === committeeId));
        const repMap = new Map<number, ReportRow>();
        for (const r of (repData?.rows || [])) {
          repMap.set(r.id, {
            id: r.id,
            target: Number(r.target || 0),
            memorized: Number(r.memorized || 0),
            recorded: Number(r.recorded || 0),
            completionNum: Number(r.completionNum || 0),
            avgScore: Number(r.avgScore || 0),
            scoredCount: Number(r.scoredCount || 0),
            groupSum: Number(r.groupSum || 0),
            errors: Number(r.errors || 0),
            alerts: Number(r.alerts || 0)
          });
        }
        const combined: Combined[] = activeStudents.map((s) => {
          const rep = repMap.get(s.id);
          return {
            ...s,
            target: rep?.target ?? 0,
            memorized: rep?.memorized ?? 0,
            recorded: rep?.recorded ?? 0,
            completionNum: rep?.completionNum ?? 0,
            avgScore: rep?.avgScore ?? 0,
            scoredCount: rep?.scoredCount ?? 0,
            groupSum: rep?.groupSum ?? 0,
            errors: rep?.errors ?? 0,
            alerts: rep?.alerts ?? 0
          };
        });
        if (repData?.whatsappTemplate) setWaTpl(repData.whatsappTemplate);
        reportCache.set(cacheKey, combined);
        setStudents(combined);
      })
      .finally(() => setLoading(false));
  }, [committeeId, cacheKey]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir(key === 'name' || key === 'circleName' ? 'asc' : 'desc'); }
  }

  function sortGlyph(key: SortKey) {
    if (sortKey !== key) return <span className="st-sort">▼</span>;
    return <span className="st-sort on">{sortDir === 'asc' ? '▲' : '▼'}</span>;
  }

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = students.filter((s) => {
      if (leftover && hideAbs && absentIds.has(s.id)) return false;
      if (fil === 'done' && !(s.target > 0 && s.recorded >= s.target)) return false;
      if (fil === 'left' && !(s.recorded > 0 && s.recorded < s.target)) return false;
      if (fil === 'none' && s.recorded > 0) return false;
      if (comF && (s.committeeName || '') !== comF) return false;
      if (cirF && (s.circleName || '') !== cirF) return false;
      if (!query) return true;
      return (
        (s.name || '').toLowerCase().includes(query) ||
        (s.level || '').toLowerCase().includes(query) ||
        (s.circleName || '').toLowerCase().includes(query)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name' || sortKey === 'circleName') {
        cmp = ((a[sortKey] || '') as string).localeCompare((b[sortKey] || '') as string, 'ar');
      } else if (sortKey === 'left') {
        cmp = Math.max(0, a.target - a.recorded) - Math.max(0, b.target - b.recorded);
      } else {
        cmp = (a[sortKey] as number) - (b[sortKey] as number);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [students, q, sortKey, sortDir, fil, comF, cirF, leftover, hideAbs, absentIds]);

  // نفس الطلاب بعد فلتر اللجنة والحلقة: الملخص والعدّادات تمشي معها
  const scoped = useMemo(() => students.filter((x) => !(leftover && hideAbs && absentIds.has(x.id)) && (!comF || (x.committeeName || '') === comF) && (!cirF || (x.circleName || '') === cirF)), [students, comF, cirF, leftover, hideAbs, absentIds]);
  const comOpts = useMemo(() => Array.from(new Set(students.map((x) => x.committeeName || '').filter(Boolean))).sort((a, b) => (committeeNumber(a) ?? 99) - (committeeNumber(b) ?? 99) || a.localeCompare(b, 'ar')), [students]);
  const cirOpts = useMemo(() => Array.from(new Set(students.filter((x) => !comF || x.committeeName === comF).map((x) => x.circleName || '').filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ar')), [students, comF]);

  if (sel) return <StudentDetail student={sel} onBack={closeDetail} admin={admin} waHref={admin ? waUrl(sel.parentPhone, waText(waTpl, sel)) : undefined} />;
  if (loading && students.length === 0) return <PageLoading />;

  return (
    <div className={fresh ? 'u-page pg-enter data-in' : 'u-page pg-enter'}>
      <style dangerouslySetInnerHTML={{ __html: `
        .st-rpt-card {
          background: var(--card);
          border: 1px solid var(--line);
          border-radius: 18px;
          overflow: hidden;
          overflow: clip;
          box-shadow: var(--shadow);
        }
        .st-rpt-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        @media (max-width: 640px) { .st-rpt-scroll { overflow: visible; } }
        .st-rpt-scroll::-webkit-scrollbar { height: 4px; }
        .st-rpt-scroll::-webkit-scrollbar-thumb { background: var(--line2); border-radius: 4px; }
        .st-rpt-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 14px 16px;
          gap: 10px;
          background: var(--brand);
        }
        .st-rpt-title { font-weight: 800; font-size: 15.5px; color: #fff; }
        .st-rpt-count {
          color: rgba(255,255,255,.7);
          font-weight: 800;
          font-size: 12.5px;
          font-variant-numeric: tabular-nums;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .st-rpt-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .st-rpt-table th, .st-rpt-table td { padding: 9px 12px; text-align: start; border-bottom: 1px solid var(--line); white-space: nowrap; }
        .st-rpt-table th {
          font-size: 11.5px; letter-spacing: .6px; font-weight: 700; color: rgba(255,255,255,.82);
          background: var(--brand); position: sticky; top: 0; z-index: 2; cursor: pointer; user-select: none;
        }
        .st-rpt-table th:hover { color: #fff; }
        .st-tr { cursor: pointer; }
        .st-rpt-table thead tr { background: var(--brand); }
        .st-rpt-table th.c-p { padding-inline-start: 16px; }
        .st-rpt-table .ch { width: 1%; padding-inline: 2px 10px; cursor: default; }
        .st-rpt-table td.ch { color: var(--ink3); opacity: .55; }
        .st-rpt-table td.ch svg { display: block; }
        .sr-dds { display: flex; gap: 8px; margin-bottom: 10px; }
        .sr-dd { flex: 1; min-width: 0; position: relative; display: flex; align-items: center; gap: 6px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 0 11px; height: 42px; }
        .sr-dd .k { color: var(--ink3); font-size: 12px; font-weight: 700; flex-shrink: 0; }
        .sr-dd select { flex: 1; min-width: 0; appearance: none; -webkit-appearance: none; border: 0; background: none; font: inherit; font-size: 13.5px; font-weight: 800; color: var(--ink); padding: 0; outline: none; cursor: pointer; text-overflow: ellipsis; }
        .sr-dd svg { color: var(--ink3); flex-shrink: 0; pointer-events: none; }
        .sr-xl { display: inline-flex; align-items: center; gap: 6px; padding: 0 13px; border-radius: 12px; background: var(--card); border: 1.5px solid color-mix(in srgb, var(--ok) 30%, var(--line)); color: var(--ok); font-weight: 800; font-size: 13px; text-decoration: none; white-space: nowrap; }
        .sr-xl:hover { background: color-mix(in srgb, var(--ok) 7%, var(--card)); }
        .st-rpt-table th.nm > span { cursor: pointer; display: inline-flex; align-items: center; }
        .st-rpt-table th .nm-cc { display: none; margin-inline-start: 10px; padding-inline-start: 10px; border-inline-start: 1px solid rgba(255,255,255,.3); }
        .st-rpt-table .n { text-align: center; font-variant-numeric: tabular-nums; font-weight: 600; }
        /* إزاحة الأعمدة لليمين بطلب عمر (العنوان والقيم معًا) */
        .st-rpt-table .c-t { padding-inline: 8px 16px; }
        .st-rpt-table .c-m { padding-inline: 9px 15px; }
        .st-rpt-table .c-l { padding-inline: 10px 14px; }
        .st-rpt-table .rk { width: 1%; color: var(--ink3); font-weight: 600; font-variant-numeric: tabular-nums; cursor: default; }
        .st-rpt-table tbody tr:nth-child(even) { background: color-mix(in srgb, var(--brand) 5%, var(--card)); }
        .st-rpt-table tbody tr:hover { background: color-mix(in srgb, var(--brand) 10%, var(--card)); }
        .st-rpt-table tr:last-child td { border-bottom: 0; }
        .st-rpt-table td.cc { color: var(--ink2); }
        .st-rpt-link { background: none; border: 0; padding: 0; cursor: pointer; font-family: inherit; text-align: start; color: var(--ink); font-size: 14px; font-weight: 800; }
        .st-rpt-link:hover { color: var(--brand); }
        .st-pct { font-weight: 800; font-size: 15.5px; font-variant-numeric: tabular-nums; }
        .st-sort { display: inline-block; margin-inline-start: 4px; font-size: 9px; opacity: .35; }
        .st-sort.on { opacity: 1; color: var(--gold-bright, #f5d27a); }
        .st-circle-sub { font-size: 11.5px; color: var(--ink3); display: none; margin-top: 2px; }

        /* === Mobile (≤ 640px): switch to per-student cards === */
        .st-desktop-view { display: block; }
        .st-mobile-view { display: none; }
        @media (max-width: 640px) {
          .st-rpt-head { padding: 12px 14px; }
          .st-rpt-table th, .st-rpt-table td { padding: 8px 3px; font-size: 13px; }
          .st-rpt-table th { font-size: 10.5px; letter-spacing: 0; }
          .st-sort { margin-inline-start: 1px; font-size: 7px; }
          .st-rpt-table .c-t { padding-inline: 0 8px; }
          .st-rpt-table .c-m { padding-inline: 0 6px; }
          .st-rpt-table .c-l { padding-inline: 1px 5px; }
          .st-rpt-table .rk { display: none; }
          .st-rpt-table td.nm, .st-rpt-table th.nm { padding-inline-start: 10px; }
          .st-rpt-table td.nm .st-rpt-link { display: block; max-width: 34vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .st-rpt-table .cc { display: none; }
          .st-rpt-table th .nm-cc { display: inline-flex; }
          .st-circle-sub { display: block; font-size: 11px; margin-top: 1px; max-width: 40vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .st-rpt-table th:last-child, .st-rpt-table td:last-child { padding-inline-end: 10px; }
          .st-rpt-link { font-size: 13px; }
          .st-pct { font-size: 14px; }
        }

        .st-cards-list { display: flex; flex-direction: column; }
        .st-stu-card {
          background: var(--card);
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 9px;
          border-bottom: 1px solid var(--line);
        }
        .st-stu-card:last-child { border-bottom: 0; }
        .st-stu-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .st-stu-name {
          background: none; border: 0;
          color: var(--brand-ink); font-weight: 800; font-size: 15px;
          text-align: start; padding: 0;
          text-decoration: underline;
          text-decoration-color: color-mix(in srgb, var(--brand-ink) 40%, transparent);
          text-underline-offset: 3px;
          flex: 1; min-width: 0;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
          font-family: inherit; cursor: pointer;
        }
        .st-stu-pct {
          font-weight: 800; font-size: 14.5px;
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
          padding: 4px 11px;
          border-radius: 99px;
          background: color-mix(in srgb, currentColor 12%, transparent);
          border: 1px solid color-mix(in srgb, currentColor 30%, transparent);
        }
        .st-stu-sub { color: var(--ink3); font-size: 12px; margin-top: -2px; }
        .st-stu-meta { color: var(--ink2); font-size: 12.5px; display: flex; gap: 10px; flex-wrap: wrap; }
        .st-stu-meta .sep { color: var(--ink3); opacity: .5; }
        .st-stu-meta b { color: var(--ink); font-weight: 700; margin-inline-start: 3px; }
        .sr-info { padding: 12px 14px; border-radius: 14px; color: #fff; background: var(--brand); margin-bottom: 12px; }
        .sr-info .t { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
        .sr-info .t span { font-size: 13px; font-weight: 800; }
        .sr-info .t small { font-size: 11.5px; font-weight: 600; opacity: .72; }
        .sr-info .ks { display: grid; grid-template-columns: repeat(4, 1fr); }
        .sr-info .ks > div { text-align: center; padding: 0 4px; }
        .sr-info .ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.16); }
        .sr-info .ks b { display: block; font-size: 22px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .sr-info .ks small { display: block; font-size: 11px; font-weight: 700; opacity: .72; margin-top: 2px; }
        .sr-info .pg { margin-top: 11px; height: 6px; border-radius: 6px; background: rgba(255,255,255,.16); overflow: hidden; } .sr-info .pg i { display: block; height: 100%; background: #4BE08A; border-radius: 6px; transition: width .6s ease; }
        .sr-flt { display: flex; gap: 4px; background: var(--card2); border-radius: 10px; padding: 3px; margin-bottom: 10px; }
        .sr-flt button { flex: 1; border: 0; background: none; border-radius: 7px; padding: 7px 2px; font-family: inherit; font-size: 12px; font-weight: 700; color: var(--ink2); cursor: pointer; transition: background .2s; }
        .sr-flt button b { font-size: 11px; color: var(--ink3); margin-inline-start: 3px; }
        .sr-flt button[aria-pressed="true"] { background: var(--card); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
        .sr-abs { display: flex; align-items: center; gap: 8px; width: 100%; border: 0; background: var(--card2); border-radius: 10px; padding: 9px 12px; margin-bottom: 10px; font-family: inherit; font-size: 12.5px; font-weight: 700; color: var(--ink2); cursor: pointer; }
        .sr-abs i { width: 18px; height: 18px; border-radius: 5px; border: 1.5px solid var(--ink3); display: grid; place-items: center; font-style: normal; font-size: 12px; color: #fff; transition: background .2s, border-color .2s; }
        .sr-abs[aria-pressed="true"] i { background: var(--brand); border-color: var(--brand); }
        .sr-abs b { margin-inline-start: auto; font-size: 11px; color: var(--ink3); }
        .sr-row { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; align-items: center; width: 100%; padding: 11px 14px; border: 0; border-bottom: 1px solid var(--line); background: none; font-family: inherit; text-align: start; cursor: pointer; }
        .sr-row:last-child { border-bottom: 0; }
        .sr-row .n { font-size: 14.5px; font-weight: 800; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sr-row .p { font-size: 15px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .sr-row .m { font-size: 12px; color: var(--ink3); font-weight: 600; } .sr-row .m b { color: var(--ink2); font-variant-numeric: tabular-nums; }
        .sr-row .bar { grid-column: 1 / -1; height: 4px; border-radius: 4px; background: var(--line); overflow: hidden; } .sr-row .bar i { display: block; height: 100%; background: var(--ok); border-radius: 4px; }
      ` }} />

      {(title || backHref) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          {backHref && <a href={backHref} className="u-icon-btn" aria-label="رجوع" style={{ textDecoration: 'none' }}>→</a>}
          {title && <h1 style={{ margin: 0, flex: supervisor ? '0 1 auto' : 1, fontSize: 19, fontWeight: 800, color: 'var(--ink)' }}>{title}</h1>}
          {supervisor && <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ color: 'var(--ink3)' }}>·</span><SupName id={supervisor.id} committeeId={supervisor.committeeId} name={supervisor.name} /></span>}
          {onClose && <button type="button" onClick={onClose} className="u-icon-btn" aria-label="إغلاق" style={{ fontSize: 18 }}>✕</button>}
        </div>
      )}

      {!loading && students.length > 0 && (() => {
        const tgt = scoped.reduce((a, x) => a + x.target, 0);
        const mem = scoped.reduce((a, x) => a + x.recorded, 0);
        // متوسط درجات الأحزاب، نفس درجة الحلقة في لوحة الشرف
        const grade = mem ? `${Math.round((scoped.reduce((a, x) => a + x.groupSum, 0) / tgt) * 10) / 10}%` : '—';
        const pct = tgt ? Math.round((mem / tgt) * 100) : 0;
        return (
          <section className="sr-info">
            <div className="t"><span>{admin ? (cirF ? `حلقة ${cirF}` : comF || 'كل الطلاب') : title ? `أحزاب ${title}` : 'أحزاب اللجنة'}</span><small>رُصد {pct}%</small></div>
            <div className="ks">
              <div><b>{tgt}</b><small>الهدف</small></div>
              <div><b style={{ color: '#8EE3B5' }}>{mem}</b><small>المرصود</small></div>
              <div><b style={{ color: '#FFB4B4' }}>{Math.max(0, tgt - mem)}</b><small>المتبقي</small></div>
              <div><b>{grade}</b><small>الدرجة</small></div>
            </div>
            <div className="pg"><i style={{ width: `${pct}%` }} /></div>
          </section>
        );
      })()}

      {admin && !leftover && (
        <div className="sr-dds">
          <label className="sr-dd"><span className="k">اللجنة</span>
            <select value={comF} onChange={(e) => { setComF(e.target.value); setCirF(''); }}>
              <option value="">الكل</option>
              {comOpts.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </label>
          <label className="sr-dd"><span className="k">الحلقة</span>
            <select value={cirF} onChange={(e) => setCirF(e.target.value)}>
              <option value="">الكل</option>
              {cirOpts.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </label>
        </div>
      )}

      <div className="sr-flt">
        {([['all', 'الكل', scoped.length], ['done', 'أتمّوا', scoped.filter((x) => x.target > 0 && x.recorded >= x.target).length], ['left', 'لم يُتمّوا', scoped.filter((x) => x.recorded > 0 && x.recorded < x.target).length], ['none', 'لم يبدؤوا', scoped.filter((x) => x.recorded === 0).length]] as const).map(([v, l, n]) => (
          <button key={v} type="button" aria-pressed={fil === v} onClick={() => setFil(v)}>{l}<b>{n}</b></button>
        ))}
      </div>

      {leftover && absentIds.size > 0 && (
        <button type="button" className="sr-abs" aria-pressed={hideAbs} onClick={() => setHideAbs((v) => !v)}>
          <i aria-hidden="true">{hideAbs ? '✓' : ''}</i>إخفاء الغائبين<b>{absentIds.size}</b>
        </button>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <div className="u-search" style={{ flex: 1, minWidth: 0 }}>
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث باسم الطالب أو الحلقة..." />
        </div>
        <a className="sr-xl" href={leftover ? '/api/reports/students?leftover=1' : committeeId != null ? `/api/reports/students?committeeId=${committeeId}` : '/api/reports/students'} download>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /><path d="M6 8h12M6 12h12M6 16h12M11 6v12" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /></svg>
          إكسل
        </a>
      </div>

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : students.length === 0 ? (
        <div className="u-empty">{committeeId != null ? 'لا يوجد طلاب في هذه اللجنة' : 'لا يوجد طلاب في لجنتك'}</div>
      ) : filtered.length === 0 ? (
        <div className="u-empty">لا توجد نتائج مطابقة للبحث</div>
      ) : (
        <div className="st-rpt-card">
          <div className="st-rpt-scroll st-desktop-view">
          <table className="st-rpt-table">
            <thead>
              <tr>
                <th className="rk">#</th>
                <th className="nm"><span className="nm-k" onClick={() => toggleSort('name')}>الطالب{sortGlyph('name')}</span><span className="nm-cc" onClick={() => toggleSort('circleName')}>الحلقة{sortGlyph('circleName')}</span></th>
                <th className="cc" onClick={() => toggleSort('circleName')}>الحلقة{sortGlyph('circleName')}</th>
                <th className="n c-t" onClick={() => toggleSort('target')}>الأحزاب{sortGlyph('target')}</th>
                <th className="n c-m" onClick={() => toggleSort('recorded')}>المرصود{sortGlyph('recorded')}</th>
                <th className="n c-l" onClick={() => toggleSort('left')}>المتبقي{sortGlyph('left')}</th>
                <th className="n c-p" onClick={() => toggleSort('avgScore')}>النسبة{sortGlyph('avgScore')}</th>
                <th className="ch" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((s, i) => (
                <tr key={s.id} className="st-tr" onClick={() => openDetail(s)}>
                  <td className="rk">{i + 1}</td>
                  <td className="nm">
                    <button type="button" onClick={(e) => { e.stopPropagation(); openDetail(s); }} className="st-rpt-link">{s.name}</button>
                    {circleSub(s, admin || leftover) && <div className="st-circle-sub">{circleSub(s, admin || leftover)}</div>}
                  </td>
                  <td className="cc"><span>{circleSub(s, admin || leftover) || '—'}</span></td>
                  <td className="n c-t" style={{ color: 'var(--ink2)' }}>{s.target}</td>
                  <td className="n c-m">{s.recorded}</td>
                  {(() => { const left = Math.max(0, s.target - s.recorded); return (
                    <td className="n c-l" style={{ color: left > 0 ? 'var(--bad)' : 'var(--ink3)', fontWeight: 800 }}>{left > 0 ? left : '—'}</td>
                  ); })()}
                  <td className="n">
                    <span className="st-pct" style={{ color: pctColor(s.avgScore) }}>
                      {s.scoredCount > 0 ? `${s.avgScore}%` : '—'}
                    </span>
                  </td>
                  <td className="ch">{CHEV}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

        </div>
      )}
    </div>
  );
}

// ======================================================
// Student Detail — hizb grid view with colors + reciter
// ======================================================
type HizbStat = {
  hizb: number;
  attempts: number;
  passed: boolean;
  bestScore: number | null;
  lastDate: string | null;
  lastReciter: string | null;
  isAssigned: boolean;
  lastScore: number | null;
  lastErrors: number;
  lastAlerts: number;
};

function StudentDetail({ student, onBack, admin = false, waHref }: { student: Combined; onBack: () => void; admin?: boolean; waHref?: string }) {
  const [rows, setRows] = useState<SessRow[]>([]);
  const [targetHizbs, setTargetHizbs] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [focusHizb, setFocusHizb] = useState<number | null>(null);
  const [focusOut, setFocusOut] = useState(false);
  const closeFocus = () => { setFocusOut(true); setTimeout(() => { setFocusHizb(null); setFocusOut(false); }, 220); };
  useBackClose(focusHizb != null, closeFocus);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch(`/api/sessions?studentId=${student.id}&withMarks=1`).then((r) => r.json()),
      fetch(`/api/students/${student.id}`).then((r) => r.json())
    ])
      .then(([sessData, stData]) => {
        setRows(sessData.rows || []);
        setTargetHizbs(((stData.hizbs || []) as number[]).sort((a, b) => a - b));
      })
      .finally(() => setLoading(false));
  }, [student.id]);

  // Build per-hizb aggregate from BOTH the assigned list and every session the
  // student has ever had. Any hizb the student has actually recited always
  // appears in the grid, even if it isn't on their assigned list.
  const hizbStats: HizbStat[] = useMemo(() => {
    const assignedSet = new Set(targetHizbs);
    const byHizb = new Map<number, HizbStat>();
    for (const h of targetHizbs) {
      byHizb.set(h, { hizb: h, attempts: 0, passed: false, bestScore: null, lastDate: null, lastReciter: null, isAssigned: true, lastScore: null, lastErrors: 0, lastAlerts: 0 });
    }
    // Chronological order so lastReciter / lastDate reflect the latest session.
    const sortedRows = [...rows].sort((a, b) =>
      new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
    );
    for (const r of sortedRows) {
      let stat = byHizb.get(r.hizbNumber);
      if (!stat) {
        stat = { hizb: r.hizbNumber, attempts: 0, passed: false, bestScore: null, lastDate: null, lastReciter: null, isAssigned: assignedSet.has(r.hizbNumber), lastScore: null, lastErrors: 0, lastAlerts: 0 };
        byHizb.set(r.hizbNumber, stat);
      }
      stat.attempts++;
      if (r.passed === true) stat.passed = true;
      if (r.score != null && (stat.bestScore == null || r.score > stat.bestScore)) {
        stat.bestScore = r.score;
      }
      stat.lastDate = r.startedAt;
      if (r.score != null) { stat.lastScore = r.score; stat.lastErrors = r.errors || 0; stat.lastAlerts = r.alerts || 0; }
      stat.lastReciter = r.reciterName || stat.lastReciter;
    }
    return Array.from(byHizb.values()).sort((a, b) => a.hizb - b.hizb);
  }, [targetHizbs, rows]);

  // Sessions for the focused hizb (deep dive)
  const focusSessions = useMemo(() => {
    if (focusHizb == null) return [];
    return rows
      .filter((r) => r.hizbNumber === focusHizb)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  }, [rows, focusHizb]);

  return (
    <div className="u-page pg-enter">
      <style dangerouslySetInnerHTML={{ __html: `
        .hz-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
          gap: 6px;
        }
        .hz-card {
          background: var(--card);
          border: 1.5px solid var(--line);
          border-radius: 11px;
          padding: 6px 4px 5px;
          text-align: center;
          cursor: pointer;
          transition: transform .12s, border-color .12s;
          position: relative;
          overflow: hidden;
        }
        .hz-card:active { transform: scale(.96); }
        .hz-card .hz-num { font-size: 17px; font-weight: 800; color: var(--ink); font-variant-numeric: tabular-nums; line-height: 1.1; }
        .hz-card .hz-label { display: none; }
        .hz-card .hz-status { display: block; margin-top: 2px; font-size: 10px; font-weight: 700; }
        .hz-card.passed { background: color-mix(in srgb, var(--ok) 9%, var(--card)); border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); }
        .hz-card.passed .hz-num, .hz-card.passed .hz-status { color: var(--ok); }
        .hz-card.attempted { background: color-mix(in srgb, var(--warn) 9%, var(--card)); border-color: color-mix(in srgb, var(--warn) 40%, var(--line)); }
        .hz-card.attempted .hz-num, .hz-card.attempted .hz-status { color: var(--warn); }
        .hz-card.pending .hz-num, .hz-card.pending .hz-status { color: var(--ink3); }
        .hz-card.extra {
          border-style: dashed;
          border-color: color-mix(in srgb, var(--brand-ink) 35%, var(--line));
        }
        .hz-score { font-size: 11px; font-weight: 800; margin-top: 1px; color: var(--ink2); font-variant-numeric: tabular-nums; }
        .hz-reciter { font-size: 9.5px; margin-top: 1px; color: var(--ink3); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .hz-attempts { position: absolute; top: 3px; inset-inline-end: 4px; font-size: 9px; color: var(--ink3); font-weight: 700; }
        .hz-extra-tag { position: absolute; top: 3px; inset-inline-start: 4px; font-size: 8.5px; color: var(--brand-ink); font-weight: 700; }
        .hz-legend { display: flex; gap: 12px; flex-wrap: wrap; font-size: 12px; margin-top: 12px; color: var(--ink2); }
        .hz-legend .leg { display: inline-flex; align-items: center; gap: 5px; }
        .hz-legend .dot { width: 10px; height: 10px; border-radius: 50%; }
        .hz-legend .dot.ok { background: var(--ok); }
        .hz-legend .dot.warn { background: var(--warn); }
        .hz-legend .dot.mute { background: var(--ink3); }

        .sess-card {
          border: 1px solid var(--line);
          border-radius: 11px;
          padding: 10px 12px;
        }
        .sess-card.passed { background: var(--ok-soft); border-color: color-mix(in srgb, var(--ok) 35%, var(--line)); }
        .sess-card.failed { background: var(--bad-soft); border-color: color-mix(in srgb, var(--bad) 35%, var(--line)); }
        .sess-card.open { background: var(--muted-bg); }
        .sess-reciter {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: var(--card);
          border: 1px solid var(--line);
          padding: 3px 9px;
          border-radius: 99px;
          font-size: 11.5px;
          font-weight: 700;
          color: var(--brand-ink);
          margin-top: 6px;
        }
      ` }} />

      <style dangerouslySetInnerHTML={{ __html: `
        .sd-back { display: inline-flex; align-items: center; gap: 7px; height: 40px; padding: 0 14px; margin-bottom: 8px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--brand); font-family: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
        .sd-back:active { transform: scale(.97); }
        .sd-back svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        .sd { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 0 0 12px; overflow: hidden; display: grid; gap: 12px; }
        .sd > *:not(.sd-h) { margin-inline: 12px; }
        .sd-h { display: flex; align-items: flex-end; gap: 8px; padding: 12px 12px 10px; background: var(--brand); color: #fff; }
        .sd-h b { display: block; font-size: 15px; font-weight: 800; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sd-h small { display: block; font-size: 11.5px; font-weight: 600; color: rgba(255,255,255,.72); }
        .sd-pct { font-size: 22px; font-weight: 900; font-variant-numeric: tabular-nums; flex-shrink: 0; line-height: 1; }
        .sd-g { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
        .sd-j { border: 1.5px solid #cbd5e1; border-radius: 12px; overflow: hidden; background: #fff; }
        .sd-jl { background: var(--brand); color: #fff; font-size: 11px; font-weight: 800; text-align: center; padding: 3px 4px; }
        .sd-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; }
        .sd-c { position: relative; min-width: 0; height: 60px; padding: 3px 2px; border-radius: 8px; border: 1.5px dashed #cbd5e1; background: #f8fafc; display: grid; grid-template-rows: 13px 18px 12px; align-content: center; justify-items: center; gap: 1px; font-family: inherit; cursor: pointer; color: #334155; transition: transform .12s ease; }
        .sd-c:active { transform: scale(.95); }
        .sd-c small { font-size: 10px; font-weight: 800; }
        .sd-c b { font-size: 15px; font-weight: 900; line-height: 1.1; font-variant-numeric: tabular-nums; color: #94a3b8; }
        .sd-c em { font-style: normal; display: flex; gap: 5px; font-size: 9.5px; line-height: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .sd-c em .e { color: #b91c1c; } .sd-c em .a { color: #d97706; } .sd-c em .x { color: var(--ink3); }
        .sd-c.ok { background: #e6f4ea; border: 1.5px solid #a7f3d0; } .sd-c.ok b { color: #15803d; }
        .sd-c.bad { background: #fdecec; border: 1.5px solid #f5c2c7; } .sd-c.bad b { color: #b91c1c; }
        .sd-c.extra { border-style: dashed; border-color: color-mix(in srgb, var(--brand) 45%, transparent); }
        .sd-acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
        .sd-acts .u-btn { justify-content: center; text-decoration: none; }
        .sd-lg { display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; font-size: 11px; font-weight: 700; color: var(--ink3); }
        .sd-lg i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-inline-end: 4px; }
      ` }} />

      <button type="button" className="sd-back" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        رجوع للتقرير
      </button>

      {(() => {
        const assigned = hizbStats.filter((h) => h.isAssigned);
        const stOf = (h: HizbStat): 'passed' | 'failed' | 'remaining' => (h.passed ? 'passed' : h.attempts > 0 ? 'failed' : 'remaining');
        const nPass = assigned.filter((h) => h.passed).length;
        const nFail = assigned.filter((h) => !h.passed && h.attempts > 0).length;
        const nRem = assigned.filter((h) => h.attempts === 0).length;
        const juzs = Array.from(new Set(hizbStats.map((h) => Math.ceil(h.hizb / 2))));
        const target = student.target || assigned.length;
        const recorded = student.recorded;
        const pct = student.scoredCount || student.avgScore ? Math.round((student.avgScore || 0) * 10) / 10 : 0;
        const withScore = hizbStats.filter((h) => h.lastScore != null);
        const avg = withScore.length ? Math.round((withScore.reduce((t, h) => t + (h.lastScore as number), 0) / withScore.length) * 10) / 10 : null;
        const totE = hizbStats.reduce((t, h) => t + h.lastErrors, 0);
        const totA = hizbStats.reduce((t, h) => t + h.lastAlerts, 0);
        const anyMulti = hizbStats.some((h) => h.attempts > 1);
        const nH = hizbStats.length;
        return (
          <>
            <section className="sdx-h">
              <div className="sdx-top">
                <div className="sdx-id">
                  <small>تقرير الطالب</small>
                  <h2>{student.name}</h2>
                  <div className="sdx-tags">
                    <span><b>الحلقة</b>{student.circleName || 'بدون حلقة'}</span>
                    {student.level && <span><b>المستوى</b>{student.level}</span>}
                    {student.committeeName && <span><b>اللجنة</b>{student.committeeName.replace(/^\s*ال?لجنة\s+/, '') || student.committeeName}</span>}
                  </div>
                </div>
                <div className="sdx-pct"><strong dir="ltr">{pct}%</strong><span>النسبة</span></div>
              </div>
              <div className="sdx-ks">
                <div><strong>{target}</strong><span>الهدف</span></div>
                <div><strong style={{ color: '#8EE3B5' }}>{recorded}</strong><span>المرصود</span></div>
                <div><strong style={{ color: '#FFB4B4' }}>{Math.max(0, target - recorded)}</strong><span>المتبقي</span></div>
              </div>
            </section>

            {admin && (
              <div className="sd-acts">
                <a className="u-btn u-btn-ok sm" href={waHref} target="_blank" rel="noopener noreferrer">واتساب لولي الأمر</a>
                <a className="u-btn u-btn-s sm" href={`/admin/students?edit=${student.id}`}>تعديل الطالب وأحزابه</a>
              </div>
            )}

            <section className="sdx-c">
              {loading ? (
                <div className="u-empty">...جاري التحميل</div>
              ) : hizbStats.length === 0 ? (
                <div className="u-empty">لا توجد أحزاب مسندة ولا جلسات مسجّلة لهذا الطالب</div>
              ) : (
                <>
                  <div className="jx-chips">
                    <span className="passed">مجتاز <b>{nPass}</b></span>
                    <span className="failed">غير مجتاز <b>{nFail}</b></span>
                    <span className="remaining">متبقٍ <b>{nRem}</b></span>
                  </div>
                  <div className="jx-grid">
                    {juzs.map((j) => {
                      const hs = hizbStats.filter((h) => Math.ceil(h.hizb / 2) === j);
                      return (
                        <div key={j} className="jx">
                          <div className="jx-hd">الجزء {j}</div>
                          <div className={`jx-hs${hs.length === 1 ? ' one' : ''}`}>
                            {hs.map((h) => (
                              <button
                                key={h.hizb}
                                type="button"
                                className={`jx-h ${stOf(h)}${!h.isAssigned ? ' extra' : ''}${focusHizb === h.hizb ? ' selected' : ''}`}
                                onClick={() => setFocusHizb(h.hizb)}
                                title={!h.isAssigned ? 'خارج الأحزاب المحددة' : undefined}
                              >
                                <small>حزب {h.hizb}</small>
                                <b>{h.lastScore ?? '—'}</b>
                                <em>
                                  {h.lastErrors > 0 && <span className="e">{h.lastErrors}</span>}
                                  {h.lastAlerts > 0 && <span className="a">{h.lastAlerts}</span>}
                                  {h.attempts > 1 && <span className="x">×{h.attempts}</span>}
                                </em>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="jx-lg">
                    <span className="t">المجموع:</span>
                    <span><em className="s">{avg ?? '—'}</em>متوسط الدرجات</span>
                    <span><em className="e">{totE}</em>أخطاء</span>
                    <span><em className="a">{totA}</em>تنبيهات</span>
                    {anyMulti && <span><em className="x">×{rows.length}</em>محاولات</span>}
                  </div>
                </>
              )}
            </section>
          </>
        );
      })()}

      {/* تفاصيل الحزب: نافذة عائمة */}
      {focusHizb != null && (() => {
        const h = hizbStats.find((x) => x.hizb === focusHizb);
        const st = h ? (h.passed ? 'passed' : h.attempts > 0 ? 'failed' : 'remaining') : 'remaining';
        const fmtD = (sec: number | null) => (sec == null ? '—' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} د`);
        return (
          <>
            <div className={`jx-bg${focusOut ? ' out' : ''}`} onClick={closeFocus} />
            <div className={`jx-float ${st}${focusOut ? ' out' : ''}`} role="dialog" aria-label={`تفاصيل الحزب ${focusHizb}`}>
              <div className="jf-h">
                <div className="jf-n"><b>{focusHizb}</b></div>
                <div className="jf-t">
                  <h3>الحزب {focusHizb}</h3>
                  <span>الجزء {Math.ceil(focusHizb / 2)}{focusSessions.length > 1 ? ` · ${focusSessions.length} محاولات` : ''}{h && !h.isAssigned ? ' · خارج الأحزاب المحددة' : ''}</span>
                </div>
                {st !== 'remaining' && <span className={`jf-st ${st}`}>{st === 'passed' ? 'مجتاز' : 'غير مجتاز'}</span>}
                <button type="button" className="jf-x" onClick={closeFocus} aria-label="إغلاق">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m7 7 10 10M17 7 7 17"/></svg>
                </button>
              </div>
              {focusSessions.length === 0 ? (
                <div className="u-empty" style={{ margin: '18px 0' }}>لم يُسمَّع هذا الحزب بعد</div>
              ) : (
                focusSessions.map((r, i) => {
                  const cls = r.passed === true ? 'passed' : r.passed === false ? 'failed' : 'open';
                  return (
                    <div key={r.id} className="jf-a">
                      <div className="jf-ah">
                        {focusSessions.length > 1 && <b>{i === 0 ? 'أحدث محاولة' : `المحاولة ${focusSessions.length - i}`}</b>}
                        <b className="dt">{fmtDate(r.startedAt)}</b>
                        <span>المسمّع: {r.reciterName || '—'}</span>
                        {(focusSessions.length > 1 || cls === 'open') && <i className={`jf-st ${cls}`}>{cls === 'passed' ? 'مجتاز' : cls === 'failed' ? 'غير مجتاز' : 'مفتوحة'}</i>}
                      </div>
                      <div className="jf-m">
                        <div><span>الدرجة</span><b className={cls === 'passed' ? 'ok' : cls === 'failed' ? 'bad' : ''}>{r.score ?? '—'}</b></div>
                        <div><span>الأخطاء</span><b className={r.errors > 0 ? 'e' : ''}>{r.errors}</b></div>
                        <div><span>التنبيهات</span><b className={r.alerts > 0 ? 'a' : ''}>{r.alerts}</b></div>
                        <div><span>المدة</span><b>{fmtD(r.durationSeconds)}</b></div>
                      </div>
                      {Array.isArray(r.marks) && r.marks.length > 0 && (
                        <details className="jf-mk">
                          <summary>
                            <span>مواضع الأخطاء والتنبيهات <i>({r.marks.length})</i></span>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m8 10 4 4 4-4"/></svg>
                          </summary>
                          <div className="jf-mk-l">
                            {r.marks.map((mark, index) => (
                              <div key={`${r.id}-${index}`} className={mark.type}>
                                {mark.type === 'error' ? 'خطأ' : 'تنبيه'} · سورة {surahName(mark.surah)} · الآية {mark.ayah}
                                {mark.resolved && <span className="w"><MarkWordChip words={mark.resolved.words} kind={mark.type} truncatedBefore={mark.resolved.truncatedBefore} truncatedAfter={mark.resolved.truncatedAfter} /></span>}
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        );
      })()}
      <style dangerouslySetInnerHTML={{ __html: SDX_CSS }} />
    </div>
  );
}
