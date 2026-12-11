'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export type SheetData = {
  id: number;
  name: string;
  supervisor?: string;
  rows: Array<{ id: number; name: string; circle: string; hizbs: number }>;
};

type Unit = 'juz' | 'hizb';
type SortBy = 'amount' | 'circle' | 'name';
type TitleMode = 'number' | 'name';

type BuildOpts = { unit: Unit; sort: SortBy; titleMode: TitleMode };

type Style = {
  paper: 'letter' | 'a4';
  bodyFont: string;
  titleFont: string;
  tableSize: number;
  titleSize: number;
  rowPad: number;
  headBg: string;
  accent: string;
  badgeBg: string;
  attShade: string;
  showLogos: boolean;
  showBadge: boolean;
  showAtt: boolean;
  showIdx: boolean;
  zebra: boolean;
  autoFit: boolean;
  zoom: number;
};

const DEFAULT_STYLE: Style = {
  paper: 'a4',
  bodyFont: 'Cairo',
  titleFont: 'Sakkal Majalla',
  tableSize: 10,
  titleSize: 20,
  rowPad: 1.4,
  headBg: '#444444',
  accent: '#17365D',
  badgeBg: '#C6D9F1',
  attShade: '#D9D9D9',
  showLogos: true,
  showBadge: true,
  showAtt: true,
  showIdx: false,
  zebra: true,
  autoFit: true,
  zoom: 1
};

const DEFAULT_BUILD: BuildOpts = { unit: 'juz', sort: 'amount', titleMode: 'number' };

const FONTS = [
  'Cairo', 'Sakkal Majalla', 'Traditional Arabic', 'Tajawal', 'IBM Plex Sans Arabic',
  'Almarai', 'Noto Kufi Arabic', 'Noto Naskh Arabic', 'Amiri', 'Arial'
];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48];

const PAPER = {
  letter: { w: 215.9, h: 279.4, label: 'Letter', css: 'letter' },
  a4: { w: 210, h: 297, label: 'A4', css: 'A4' }
} as const;
const MARGIN_MM = 12.7;

const DRAFT_KEY = 'sard-committee-sheets-draft-v6';
const HIJRI_YEAR = '١٤٤٨ هـ';
// Smallest auto-fit scale: table text ≈ 72% of the chosen size (10pt → ~7.2pt).
const FIT_MIN = 0.5;
const STYLE_KEY = 'sard-committee-sheets-style-v5';

// أرقام العنوان بالهندية مثل النموذج الأصلي
function arNum(n: number | string) { return String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]); }
function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function fmtAmount(hizbs: number, unit: Unit) {
  if (unit === 'hizb') return String(hizbs);
  const j = hizbs / 2;
  return Number.isInteger(j) ? String(j) : j.toFixed(1);
}

function signature(sheets: SheetData[]) {
  const s = JSON.stringify(sheets.map((c) => [c.id, c.name, c.supervisor || '', c.rows.map((r) => [r.id, r.hizbs]).sort()]));
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h);
}

const coll = new Intl.Collator('ar');

function buildHtml(sheets: SheetData[], o: BuildOpts) {
  const unitWord = o.unit === 'juz' ? 'الأجزاء' : 'الأحزاب';
  return sheets.map((c, i) => {
    const rows = [...c.rows].sort((a, b) => {
      if (o.sort === 'amount') return b.hizbs - a.hizbs || coll.compare(a.circle, b.circle) || coll.compare(a.name, b.name);
      if (o.sort === 'circle') return coll.compare(a.circle, b.circle) || b.hizbs - a.hizbs || coll.compare(a.name, b.name);
      return coll.compare(a.name, b.name);
    });
    const num = i + 1;
    const title = o.titleMode === 'number' ? `اللجنة رقم (${arNum(num)})` : esc(c.name);
    const body = rows.map((r) => rowHtml(r.name, r.circle, fmtAmount(r.hizbs, o.unit))).join('');
    return `<section class="sheet" data-committee="${c.id}">
  <div class="sheet-tools" contenteditable="false">
    <span class="st-name">${esc(c.name)}</span>
    <span class="st-over" hidden>تتجاوز صفحة واحدة</span>
    <span class="st-spacer"></span>
    <button type="button" data-act="add-row">+ صف</button>
    <button type="button" data-act="dup-sheet">تكرار الصفحة</button>
    <button type="button" data-act="del-sheet" class="danger">حذف الصفحة</button>
  </div>
  <div class="sheet-head" contenteditable="false">
    <img class="logo logo-r" src="/print/logo-right.png" alt="" />
    <div class="title-wrap">
      <div class="title-crop"><img class="title-img" src="/print/sard-title-only.png" alt="برنامج السرد" /></div>
      <div class="title-year"><i></i><span contenteditable="true">${HIJRI_YEAR}</span><i></i></div>
    </div>
    <img class="logo logo-l" src="/print/logo-left.png" alt="" />
  </div>
  <div class="sheet-title">
    <h2><span class="t-main">${title}</span> <span class="t-meta">| الطلاب: <b data-stat="count" contenteditable="false">${arNum(rows.length)}</b> | مجموع ${unitWord}: <b data-stat="sum" contenteditable="false">0</b></span></h2>
  </div>
  <div class="tbl-wrap">
  <div class="badge" contenteditable="false"><b>${num}</b></div>
  <table class="sheet-table">
    <colgroup><col class="c-idx" /><col class="c-att" /><col class="c-name" /><col class="c-circle" /><col class="c-amt" /></colgroup>
    <thead><tr><th class="c-idx">م</th><th class="c-att">التحضير</th><th class="c-name">اسم الطالب</th><th class="c-circle">الحلقة</th><th class="c-amt">عدد ${unitWord}</th></tr></thead>
    <tbody>${body}</tbody>
  </table>
  </div>
  <div class="sheet-foot">
    <span class="sf-label" contenteditable="false">مشرف اللجنة:</span>
    <span class="sf-name">${c.supervisor ? esc(c.supervisor) : ''}</span>
  </div>
</section>`;
  }).join('');
}

function rowHtml(name = '', circle = '', amount = '') {
  return `<tr><td class="c-idx" contenteditable="false"></td><td class="c-att"></td><td class="c-name">${esc(name)}</td><td class="c-circle">${esc(circle)}</td><td class="c-amt">${esc(amount)}</td></tr>`;
}

function toNumber(s: string) {
  const n = parseFloat(s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').trim());
  return Number.isFinite(n) ? n : 0;
}

function refreshStats(root: HTMLElement, pageHeightPx: number, autoFit: boolean) {
  root.querySelectorAll<HTMLElement>('.sheet').forEach((sheet) => {
    const trs = Array.from(sheet.querySelectorAll<HTMLTableRowElement>('tbody tr'));
    let count = 0;
    let sum = 0;
    trs.forEach((tr, i) => {
      const idx = tr.querySelector<HTMLElement>('.c-idx');
      if (idx) idx.textContent = String(i + 1);
      if ((tr.querySelector('.c-name')?.textContent || '').trim()) count++;
      sum += toNumber(tr.querySelector('.c-amt')?.textContent || '');
    });
    const c = sheet.querySelector('[data-stat="count"]');
    const s = sheet.querySelector('[data-stat="sum"]');
    if (c && c.textContent !== arNum(count)) c.textContent = arNum(count);
    const sumTxt = arNum(Number.isInteger(sum) ? String(sum) : sum.toFixed(1).replace('.', '٫'));
    if (s && s.textContent !== sumTxt) s.textContent = sumTxt;
    const tools = sheet.querySelector<HTMLElement>('.sheet-tools');
    // The sheet has a page-tall min-height, so measure its real content instead of scrollHeight.
    const table = sheet.querySelector<HTMLElement>('.sheet-table');
    const foot = sheet.querySelector<HTMLElement>('.sheet-foot');
    const padBottom = parseFloat(getComputedStyle(sheet).paddingBottom) || 0;
    // هامش أمان (~٨مم): الطباعة ترسم الصفوف أطول بشوي من الشاشة، فبدونه ينزل ذيل الكشف لصفحة ثانية
    const usable = pageHeightPx - 30;
    const need = () => {
      const end = table ? table.offsetTop + table.offsetHeight : sheet.scrollHeight;
      return end - (tools?.offsetHeight || 0) + (foot?.offsetHeight || 0) + padBottom;
    };
    // Room on `p` printed pages: every page break repeats the header row and may
    // push one whole row down, so subtract that for each extra page.
    const capacity = (p: number) => {
      const th = sheet.querySelector<HTMLElement>('thead')?.offsetHeight || 0;
      const tr = sheet.querySelector<HTMLElement>('tbody tr')?.offsetHeight || 0;
      // need() includes the top+bottom page margin once; each extra page brings its own margins.
      return p * (usable - 2 * padBottom) + 2 * padBottom - (p - 1) * (th + tr + 6);
    };
    let pages = 1;
    // Fit-to-page: shrink this sheet step by step until it fits on one page. If even
    // the smallest size doesn't fit, use the fewest pages at the largest size that fits.
    if (autoFit) {
      sheet.style.setProperty('--fit', '1');
      for (pages = 1; pages <= 12; pages++) {
        let f = 1;
        sheet.style.setProperty('--fit', '1');
        while (f > FIT_MIN && need() > capacity(pages)) {
          f = Math.round((f - 0.02) * 100) / 100;
          sheet.style.setProperty('--fit', String(f));
        }
        if (need() <= capacity(pages)) {
          if (f === 1) sheet.style.removeProperty('--fit');
          break;
        }
      }
      if (pages > 12) { pages = Math.ceil(need() / usable); sheet.style.removeProperty('--fit'); }
    } else {
      sheet.style.removeProperty('--fit');
      for (pages = 1; pages < 50 && need() > capacity(pages); pages++);
    }
    const over = sheet.querySelector<HTMLElement>('.st-over');
    if (over) {
      over.hidden = pages <= 1;
      const txt = pages === 2 ? 'ستُطبع على صفحتين' : `ستُطبع على ${pages} صفحات`;
      if (!over.hidden && over.textContent !== txt) over.textContent = txt;
    }
  });
}

export default function SheetsEditor({ sheets }: { sheets: SheetData[] }) {
  const docRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const saveTimer = useRef<number | null>(null);
  const sig = useRef(signature(sheets));

  const [style, setStyle] = useState<Style>(DEFAULT_STYLE);
  const [build, setBuild] = useState<BuildOpts>(DEFAULT_BUILD);
  const [staleDraft, setStaleDraft] = useState<{ html: string; savedAt: number } | null>(null);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [panel, setPanel] = useState(true);
  // على الجوال: الإعدادات مقفلة أول ما تفتح، والورقة تصغر لين تجي على عرض الشاشة
  const [fitZoom, setFitZoom] = useState(1);
  useLayoutEffect(() => { if (window.innerWidth < 760) setPanel(false); }, []);
  const [pickRow, setPickRow] = useState<HTMLTableRowElement | null>(null);
  const [hoverRow, setHoverRow] = useState<{ top: number; left: number; row: HTMLTableRowElement } | null>(null);
  const [selSize, setSelSize] = useState('');
  const [selFont, setSelFont] = useState('');

  const paper = PAPER[style.paper];
  useEffect(() => {
    const calc = () => {
      const stage = docRef.current?.parentElement;
      if (!stage) return;
      const pagePx = (paper.w * 96) / 25.4;
      setFitZoom(Math.min(1, Math.max(0.3, (stage.clientWidth - 20) / pagePx)));
    };
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, [paper.w, panel]);
  const pageHeightPx = (paper.h * 96) / 25.4;

  const refresh = useCallback(() => {
    if (docRef.current) refreshStats(docRef.current, pageHeightPx, style.autoFit);
  }, [pageHeightPx, style.autoFit]);

  const persist = useCallback(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      if (!docRef.current) return;
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ sig: sig.current, html: docRef.current.innerHTML, savedAt: Date.now() }));
      } catch {}
    }, 500);
  }, []);

  const rebuild = useCallback((opts: BuildOpts) => {
    if (!docRef.current) return;
    docRef.current.innerHTML = buildHtml(sheets, opts);
    setDirty(false);
    setRestoredAt(null);
    setHoverRow(null);
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    requestAnimationFrame(() => refresh());
  }, [sheets, refresh]);

  useLayoutEffect(() => {
    try {
      const st = localStorage.getItem(STYLE_KEY);
      if (st) setStyle({ ...DEFAULT_STYLE, ...JSON.parse(st) });
    } catch {}
    let draft: { sig: string; html: string; savedAt: number } | null = null;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) draft = JSON.parse(raw);
    } catch {}
    if (!docRef.current) return;
    if (draft && draft.sig === sig.current && draft.html) {
      docRef.current.innerHTML = draft.html;
      setRestoredAt(draft.savedAt);
      setDirty(true);
    } else {
      docRef.current.innerHTML = buildHtml(sheets, DEFAULT_BUILD);
      if (draft?.html) setStaleDraft({ html: draft.html, savedAt: draft.savedAt });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try { localStorage.setItem(STYLE_KEY, JSON.stringify(style)); } catch {}
    const t = window.setTimeout(refresh, 60);
    return () => window.clearTimeout(t);
  }, [style, refresh]);

  useEffect(() => {
    const onFonts = () => refresh();
    document.fonts?.addEventListener?.('loadingdone', onFonts);
    const imgs = docRef.current?.querySelectorAll('img') || [];
    imgs.forEach((im) => im.addEventListener('load', onFonts, { once: true }));
    return () => document.fonts?.removeEventListener?.('loadingdone', onFonts);
  }, [refresh]);

  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !docRef.current) return;
      const r = sel.getRangeAt(0);
      if (!docRef.current.contains(r.commonAncestorContainer)) return;
      savedRange.current = r.cloneRange();
      const el = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement) as HTMLElement | null;
      if (el) {
        const cs = getComputedStyle(el);
        setSelSize(String(Math.round(parseFloat(cs.fontSize) * 0.75)));
        setSelFont(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
      }
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  function restoreSel() {
    const r = savedRange.current;
    if (!r || !r.startContainer.isConnected) return false;
    docRef.current?.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    return true;
  }

  function afterEdit() {
    setDirty(true);
    refresh();
    persist();
  }

  function exec(cmd: string, value?: string) {
    restoreSel();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(cmd, false, value);
    afterEdit();
  }

  function applySelSize(pt: number) {
    if (!restoreSel() || !docRef.current) return;
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('fontSize', false, '7');
    docRef.current.querySelectorAll('font[size="7"]').forEach((f) => {
      const span = document.createElement('span');
      span.style.fontSize = `${pt}pt`;
      while (f.firstChild) span.appendChild(f.firstChild);
      f.replaceWith(span);
    });
    setSelSize(String(pt));
    afterEdit();
  }

  function applySelFont(font: string) {
    if (!restoreSel()) return;
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('fontName', false, font);
    setSelFont(font);
    afterEdit();
  }

  function onDocClick(e: React.MouseEvent) {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
    if (!btn) {
      // الضغط على صف يحدده، ويطلع لون الصف في الشريط
      const tr = (e.target as HTMLElement).closest<HTMLTableRowElement>('tbody tr');
      docRef.current?.querySelectorAll('tr.picked').forEach((r) => r.classList.remove('picked'));
      if (tr) tr.classList.add('picked');
      setPickRow(tr);
      return;
    }
    e.preventDefault();
    const sheet = btn.closest<HTMLElement>('.sheet');
    if (!sheet) return;
    const act = btn.dataset.act;
    if (act === 'add-row') {
      sheet.querySelector('tbody')?.insertAdjacentHTML('beforeend', rowHtml());
    } else if (act === 'dup-sheet') {
      const copy = sheet.cloneNode(true) as HTMLElement;
      sheet.after(copy);
    } else if (act === 'del-sheet') {
      if (!window.confirm('حذف هذه الصفحة من الكشوف؟ (لا يؤثر على بيانات المنصة)')) return;
      sheet.remove();
    }
    afterEdit();
  }

  function onDocMove(e: React.MouseEvent) {
    const tr = (e.target as HTMLElement).closest<HTMLTableRowElement>('tbody tr');
    if (!tr || !docRef.current?.contains(tr)) return;
    if (hoverRow?.row === tr) return;
    const table = tr.closest('table')!;
    const host = docRef.current.parentElement!;
    const rr = tr.getBoundingClientRect();
    const tr2 = table.getBoundingClientRect();
    const hr = host.getBoundingClientRect();
    setHoverRow({ row: tr, top: rr.top - hr.top + host.scrollTop + rr.height / 2, left: tr2.left - hr.left + host.scrollLeft });
  }

  function paintRow(color: string | null) {
    const tr = pickRow;
    if (!tr || !tr.isConnected) return;
    tr.querySelectorAll<HTMLElement>('td:not(.c-att)').forEach((td) => {
      td.style.background = color || '';
      td.style.setProperty('-webkit-print-color-adjust', 'exact');
    });
    afterEdit();
  }

  function rowAction(kind: 'above' | 'below' | 'delete') {
    const tr = hoverRow?.row;
    if (!tr || !tr.isConnected) return;
    if (kind === 'delete') tr.remove();
    else tr.insertAdjacentHTML(kind === 'above' ? 'beforebegin' : 'afterend', rowHtml());
    setHoverRow(null);
    afterEdit();
  }

  function onRebuild(next: BuildOpts) {
    if (dirty && !window.confirm('إعادة البناء من بيانات المنصة ستلغي التعديلات اليدوية على النصوص. متابعة؟')) return;
    setBuild(next);
    rebuild(next);
  }

  function restoreStale() {
    if (!staleDraft || !docRef.current) return;
    docRef.current.innerHTML = staleDraft.html;
    setRestoredAt(staleDraft.savedAt);
    setStaleDraft(null);
    setDirty(true);
    refresh();
    persist();
  }

  function onPaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  }

  const set = <K extends keyof Style>(k: K, v: Style[K]) => setStyle((s) => ({ ...s, [k]: v }));
  // كل شي يرجع مثل أول مرة: التنسيق وخيارات المحتوى والنصوص من بيانات المنصة
  const resetAll = () => {
    if (dirty && !window.confirm('ستعود الكشوف إلى وضعها الافتراضي وتُلغى التعديلات اليدوية. هل تريد المتابعة؟')) return;
    setStyle(DEFAULT_STYLE);
    setBuild(DEFAULT_BUILD);
    rebuild(DEFAULT_BUILD);
  };
  const keep = (e: React.MouseEvent) => e.preventDefault();

  const sheetCount = sheets.length;
  const studentCount = sheets.reduce((a, c) => a + c.rows.length, 0);

  const cssVars = {
    '--pw': `${paper.w}mm`,
    '--ph': `${paper.h}mm`,
    '--pm': `${MARGIN_MM}mm`,
    '--body-font': `'${style.bodyFont}', 'Cairo', 'Tajawal', sans-serif`,
    '--title-font': `'${style.titleFont}', 'Sakkal Majalla', 'Traditional Arabic', 'Amiri', serif`,
    '--tsize': `${style.tableSize}pt`,
    '--hsize': `${style.titleSize}pt`,
    '--rpad': `${style.rowPad}mm`,
    '--head-bg': style.headBg,
    '--accent': style.accent,
    '--badge-bg': style.badgeBg,
    '--att': style.attShade,
    '--zoom': String(style.zoom * fitZoom)
  } as React.CSSProperties;

  const rootCls = [
    'ps-root',
    style.showLogos ? '' : 'no-logos',
    style.showBadge ? '' : 'no-badge',
    style.showAtt ? '' : 'no-att',
    style.showIdx ? 'show-idx' : '',
    style.zebra ? 'zebra' : ''
  ].join(' ');

  return (
    <div className={rootCls} style={cssVars}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Almarai:wght@400;700;800&family=Amiri:wght@400;700&family=Noto+Kufi+Arabic:wght@400;700&family=Noto+Naskh+Arabic:wght@400;700&display=swap"
      />
      <style dangerouslySetInnerHTML={{ __html: CSS + `@media print { @page { size: ${paper.css}; margin: 0; } }` }} />

      <header className="ps-bar no-print">
        <div className="ps-bar-row">
          <a href="/admin/committees" className="ps-back" title="رجوع إلى اللجان">→ اللجان</a>
          <div className="ps-docname">
            <b>كشوف اللجان</b>
            <span>{sheetCount} لجنة · {studentCount} طالب{dirty ? ' · معدَّل' : ''}</span>
          </div>
          <div className="ps-grow" />
          <a href="/print/committee-signs" className="ps-btn ghost" style={{ textDecoration: 'none' }}>لوحات اللجان</a>
          <button type="button" className="ps-btn ghost" onClick={() => setPanel((p) => !p)}>
            {panel ? 'إخفاء الإعدادات' : 'إعدادات الصفحة'}
          </button>
          <button type="button" className="ps-btn primary" onClick={() => window.print()}>
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
            طباعة / PDF
          </button>
        </div>

        <div className="ps-ribbon" role="toolbar" aria-label="تنسيق النص">
          <div className="grp">
            <button type="button" title="تراجع (Ctrl+Z)" onMouseDown={keep} onClick={() => exec('undo')}>↶</button>
            <button type="button" title="إعادة (Ctrl+Y)" onMouseDown={keep} onClick={() => exec('redo')}>↷</button>
          </div>
          <div className="grp">
            <select aria-label="حجم النص المحدد" value={SIZES.includes(Number(selSize)) ? selSize : ''} onChange={(e) => applySelSize(Number(e.target.value))}>
              <option value="" disabled>{selSize || 'الحجم'}</option>
              {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="grp">
            <button type="button" title="غامق (Ctrl+B)" onMouseDown={keep} onClick={() => exec('bold')}><b>B</b></button>
            <label className="clr" title="لون الخط" onMouseDown={() => restoreSel()}>
              <span style={{ borderBottomColor: style.accent }}>A</span>
              <input type="color" defaultValue="#17365D" onChange={(e) => exec('foreColor', e.target.value)} />
            </label>
            <label className="clr" title="تظليل" onMouseDown={() => restoreSel()}>
              <span className="hl">▇</span>
              <input type="color" defaultValue="#FFF2A8" onChange={(e) => exec('hiliteColor', e.target.value)} />
            </label>
            <button type="button" title="إزالة التنسيق" onMouseDown={keep} onClick={() => exec('removeFormat')}>⌫</button>
          </div>
          {pickRow && pickRow.isConnected && (
            <div className="grp">
              <label className="clr" title="لون الصف">
                <span className="hl" style={{ color: '#444' }}>صف</span>
                <input type="color" defaultValue="#E8F1FA" onChange={(e) => paintRow(e.target.value)} />
              </label>
              <button type="button" title="إزالة لون الصف" onMouseDown={keep} onClick={() => paintRow(null)}>بدون</button>
            </div>
          )}
        </div>

        {restoredAt && (
          <div className="ps-note">
            تمت استعادة تعديلاتك المحفوظة ({new Date(restoredAt).toLocaleString('ar-SA')}).
            <button type="button" onClick={() => onRebuild(build)}>البدء من بيانات المنصة</button>
          </div>
        )}
        {staleDraft && (
          <div className="ps-note warn">
            لديك تعديلات محفوظة على توزيع سابق ({new Date(staleDraft.savedAt).toLocaleString('ar-SA')}) — توزيع الطلاب تغيّر منذ ذلك الحين.
            <button type="button" onClick={restoreStale}>استعادة التعديلات القديمة</button>
            <button type="button" onClick={() => { setStaleDraft(null); try { localStorage.removeItem(DRAFT_KEY); } catch {} }}>تجاهلها</button>
          </div>
        )}
      </header>

      <div className="ps-body">
        {panel && (
          <aside className="ps-panel no-print" aria-label="إعدادات الكشوف">
            <section>
              <h3>المحتوى</h3>
              <label className="f">
                <span>عمود الكمية</span>
                <select value={build.unit} onChange={(e) => onRebuild({ ...build, unit: e.target.value as Unit })}>
                  <option value="juz">عدد الأجزاء</option>
                  <option value="hizb">عدد الأحزاب</option>
                </select>
              </label>
              <label className="f">
                <span>ترتيب الطلاب</span>
                <select value={build.sort} onChange={(e) => onRebuild({ ...build, sort: e.target.value as SortBy })}>
                  <option value="amount">الأكثر أجزاءً أولاً</option>
                  <option value="circle">حسب الحلقة</option>
                  <option value="name">أبجدياً بالاسم</option>
                </select>
              </label>
              <label className="f">
                <span>عنوان كل صفحة</span>
                <select value={build.titleMode} onChange={(e) => onRebuild({ ...build, titleMode: e.target.value as TitleMode })}>
                  <option value="number">اللجنة رقم (١، ٢، …)</option>
                  <option value="name">اسم اللجنة في المنصة</option>
                </select>
              </label>
            </section>

            <section>
              <h3>المقاسات</h3>
              <Stepper label="خط الجدول" value={style.tableSize} unit="pt" min={7} max={18} step={0.5} onChange={(v) => set('tableSize', v)} />
              <Stepper label="خط العنوان" value={style.titleSize} unit="pt" min={12} max={40} step={1} onChange={(v) => set('titleSize', v)} />
              <Stepper label="ارتفاع الصفوف" value={style.rowPad} unit="mm" min={0.4} max={4} step={0.2} onChange={(v) => set('rowPad', Math.round(v * 10) / 10)} />
            </section>

            <section>
              <h3>العناصر</h3>
              <Toggle label="مربع رقم اللجنة" on={style.showBadge} onChange={(v) => set('showBadge', v)} />
              <Toggle label="ترويسة الشعارات" on={style.showLogos} onChange={(v) => set('showLogos', v)} />
              <Toggle label="عمود التحضير" on={style.showAtt} onChange={(v) => set('showAtt', v)} />
              <Toggle label="عمود الترقيم (م)" on={style.showIdx} onChange={(v) => set('showIdx', v)} />
              <Toggle label="تظليل الصفوف بالتناوب" on={style.zebra} onChange={(v) => set('zebra', v)} />
              <Toggle label="كل لجنة في صفحة واحدة" on={style.autoFit} onChange={(v) => set('autoFit', v)} />
            </section>

            <section>
              <h3>الألوان</h3>
              <ColorRow label="رأس الجدول" value={style.headBg} onChange={(v) => set('headBg', v)} />
              <ColorRow label="لون العنوان" value={style.accent} onChange={(v) => set('accent', v)} />
              <ColorRow label="خانة التحضير" value={style.attShade} onChange={(v) => set('attShade', v)} />
            </section>

            <section>
              <h3>الورق</h3>
              <div className="seg">
                {(['a4', 'letter'] as const).map((p) => (
                  <button key={p} type="button" className={style.paper === p ? 'on' : ''} onClick={() => set('paper', p)}>{PAPER[p].label}</button>
                ))}
              </div>
            </section>

            <section>
              <button type="button" className="ps-btn ghost w" onClick={resetAll}>رجوع للوضع الافتراضي</button>
            </section>
          </aside>
        )}

        <main className="ps-stage" onMouseLeave={() => setHoverRow(null)}>
          <div
            ref={docRef}
            className="ps-doc"
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            onInput={afterEdit}
            onClick={onDocClick}
            onMouseMove={onDocMove}
            onPaste={onPaste}
          />
          {hoverRow && (
            <div className="row-float no-print" style={{ top: hoverRow.top, left: hoverRow.left }} onMouseDown={keep}>
              <button type="button" title="إدراج صف فوق" onClick={() => rowAction('above')}>↑+</button>
              <button type="button" title="إدراج صف تحت" onClick={() => rowAction('below')}>↓+</button>
              <button type="button" title="حذف الصف" className="danger" onClick={() => rowAction('delete')}>×</button>
            </div>
          )}
          {sheetCount === 0 && (
            <div className="ps-empty no-print">لا توجد لجان بعد. أنشئ اللجان ووزّع الطلاب أولاً من صفحة اللجان.</div>
          )}
        </main>
      </div>
    </div>
  );
}

function Stepper({ label, value, unit, min, max, step, onChange }: {
  label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (v: number) => void;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 100) / 100));
  return (
    <div className="f">
      <span>{label}</span>
      <div className="stepper">
        <button type="button" aria-label={`إنقاص ${label}`} onClick={() => onChange(clamp(value - step))}>−</button>
        <output>{value}<small>{unit}</small></output>
        <button type="button" aria-label={`زيادة ${label}`} onClick={() => onChange(clamp(value + step))}>+</button>
      </div>
    </div>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="f row">
      <span>{label}</span>
      <span className="swatch">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <code>{value.toUpperCase()}</code>
      </span>
    </label>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="f row toggle">
      <span>{label}</span>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

const CSS = `
html, body { background: #E9ECF1 !important; }
body { margin: 0; }
.ps-root { --ui: 'IBM Plex Sans Arabic', 'Tajawal', system-ui, sans-serif; --ui-ink: #14202E; --ui-mute: #5B6878; --ui-line: #DCE1E8; --ui-brand: #0B3B5C;
  min-height: 100vh; display: flex; flex-direction: column; font-family: var(--ui); color: var(--ui-ink); color-scheme: light; }

/* ---------- top bar & ribbon ---------- */
.ps-bar { position: sticky; top: 0; z-index: 30; background: #fff; border-bottom: 1px solid var(--ui-line); box-shadow: 0 1px 6px rgba(15,27,45,.06); }
.ps-bar-row { display: flex; align-items: center; gap: 12px; padding: 10px 16px; flex-wrap: wrap; }
.ps-back { color: var(--ui-mute); text-decoration: none; font-size: 13px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--ui-line); }
.ps-back:hover { background: #F3F5F8; color: var(--ui-ink); }
.ps-docname { display: flex; flex-direction: column; line-height: 1.25; }
.ps-docname b { font-size: 15px; }
.ps-docname span { font-size: 12px; color: var(--ui-mute); }
.ps-grow { flex: 1; }
.ps-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; font: 600 13.5px var(--ui); padding: 8px 14px; border-radius: 9px; cursor: pointer; border: 1px solid var(--ui-line); background: #fff; color: var(--ui-ink); }
.ps-btn:hover { background: #F3F5F8; }
.ps-btn.primary { background: var(--ui-brand); border-color: var(--ui-brand); color: #fff; padding: 9px 18px; }
.ps-btn.primary:hover { background: #0E4A73; }
.ps-btn.w { width: 100%; margin-top: 4px; }
.ps-btn:focus-visible, .ps-ribbon button:focus-visible, .ps-panel button:focus-visible { outline: 2px solid var(--ui-brand); outline-offset: 2px; }

.ps-ribbon { display: flex; align-items: center; gap: 6px; padding: 6px 16px 8px; flex-wrap: wrap; background: #F7F8FA; border-top: 1px solid #EEF1F5; }
.ps-ribbon .grp { display: flex; align-items: center; gap: 2px; padding-inline-end: 8px; margin-inline-end: 2px; border-inline-end: 1px solid var(--ui-line); }
.ps-ribbon .grp:last-child { border: 0; }
.ps-ribbon .grp.hint { font-size: 12px; color: var(--ui-mute); border: 0; margin-inline-start: auto; }
.ps-ribbon button, .ps-ribbon .clr { min-width: 32px; height: 32px; display: inline-grid; place-items: center; border: 1px solid transparent; background: transparent; border-radius: 6px; cursor: pointer; color: var(--ui-ink); font: 600 15px var(--ui); padding: 0 6px; position: relative; }
.ps-ribbon button:hover, .ps-ribbon .clr:hover { background: #fff; border-color: var(--ui-line); }
.ps-ribbon select { height: 32px; border: 1px solid var(--ui-line); border-radius: 6px; background: #fff; font: 13px var(--ui); padding: 0 6px; color: var(--ui-ink); }
.ps-ribbon select.w-font { width: 150px; }
.ps-ribbon .clr span { border-bottom: 3px solid; line-height: 1; padding: 0 2px 1px; }
.ps-ribbon .clr .hl { border: 0; color: #F2D64B; }
.ps-ribbon .clr input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; }

.ps-note { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; padding: 8px 16px; background: #EAF3FB; color: #0B3B5C; border-top: 1px solid #D5E6F4; }
.ps-note.warn { background: #FFF6E5; color: #7A4B00; border-color: #F4DDB0; }
.ps-note button { font: 600 12.5px var(--ui); border: 1px solid currentColor; background: transparent; color: inherit; border-radius: 7px; padding: 4px 10px; cursor: pointer; }

/* ---------- layout ---------- */
.ps-body { flex: 1; display: flex; align-items: flex-start; min-height: 0; }
.ps-panel { position: sticky; top: 120px; width: 270px; flex: none; max-height: calc(100vh - 136px); overflow: auto; margin: 16px; margin-inline-end: 0; background: #fff; border: 1px solid var(--ui-line); border-radius: 14px; padding: 4px 14px 14px; }
.ps-panel section { padding: 12px 0; border-bottom: 1px solid #EEF1F5; display: flex; flex-direction: column; gap: 9px; }
.ps-panel section:last-child { border: 0; }
.ps-panel h3 { margin: 0; font: 700 13px var(--ui); color: var(--ui-brand); }
.ps-panel .sub { margin: -6px 0 0; font-size: 11.5px; color: var(--ui-mute); }
.ps-panel .f { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: var(--ui-mute); }
.ps-panel .f.row { flex-direction: row; align-items: center; justify-content: space-between; }
.ps-panel select { height: 34px; border: 1px solid var(--ui-line); border-radius: 8px; padding: 0 8px; font: 13px var(--ui); color: var(--ui-ink); background: #fff; }
.stepper { display: flex; align-items: center; border: 1px solid var(--ui-line); border-radius: 8px; overflow: hidden; height: 34px; }
.stepper button { width: 36px; height: 100%; border: 0; background: #F7F8FA; cursor: pointer; font-size: 17px; color: var(--ui-ink); }
.stepper button:hover { background: #ECEFF3; }
.stepper output { flex: 1; text-align: center; font: 600 13.5px var(--ui); color: var(--ui-ink); font-variant-numeric: tabular-nums; }
.stepper small { font-size: 10.5px; color: var(--ui-mute); margin-inline-start: 3px; font-weight: 500; }
.swatch { display: inline-flex; align-items: center; gap: 6px; }
.swatch input { width: 30px; height: 26px; border: 1px solid var(--ui-line); border-radius: 6px; padding: 1px; background: #fff; cursor: pointer; }
.swatch code { font: 11px ui-monospace, monospace; color: var(--ui-mute); direction: ltr; }
.toggle { cursor: pointer; position: relative; }
.toggle input { position: absolute; opacity: 0; pointer-events: none; }
.toggle i { width: 34px; height: 20px; border-radius: 99px; background: #CBD2DB; position: relative; transition: background .15s; flex: none; }
.toggle i::after { content: ''; position: absolute; top: 2px; right: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.2); transition: transform .15s; }
.toggle input:checked + i { background: var(--ui-brand); }
.toggle input:checked + i::after { transform: translateX(-14px); }
.toggle input:focus-visible + i { outline: 2px solid var(--ui-brand); outline-offset: 2px; }
.seg { display: flex; border: 1px solid var(--ui-line); border-radius: 8px; overflow: hidden; }
.seg button { flex: 1; height: 32px; border: 0; background: #fff; font: 600 12.5px var(--ui); cursor: pointer; color: var(--ui-mute); }
.seg button.on { background: var(--ui-brand); color: #fff; }

.ps-stage { flex: 1; min-width: 0; overflow: auto; padding: 24px 16px 64px; position: relative; }
.ps-doc { zoom: var(--zoom); outline: none; display: flex; flex-direction: column; align-items: center; gap: 28px; }
.ps-empty { text-align: center; color: var(--ui-mute); padding: 60px 16px; }

/* ---------- the paper ---------- */
.sheet { width: var(--pw); min-height: calc(var(--ph) + 38px); box-sizing: border-box; padding: var(--pm); padding-top: 0; background: #fff; color: #000;
  box-shadow: 0 1px 3px rgba(15,27,45,.12), 0 10px 30px rgba(15,27,45,.10); position: relative; font-family: var(--body-font); }
.sheet-tools { display: flex; align-items: center; gap: 6px; height: 38px; margin: 0 calc(var(--pm) * -1); padding: 0 12px; background: #F4F6F9; border-bottom: 1px dashed #D3D9E1; font: 12px var(--ui); color: var(--ui-mute); user-select: none; }
.sheet-tools .st-name { font-weight: 700; color: var(--ui-ink); }
.sheet-tools .st-over { background: #FDECEC; color: #A12A2A; border-radius: 99px; padding: 2px 9px; font-weight: 600; }
.sheet-tools .st-spacer { flex: 1; }
.sheet-tools button { font: 600 12px var(--ui); border: 1px solid #D3D9E1; background: #fff; color: var(--ui-ink); border-radius: 7px; padding: 4px 10px; cursor: pointer; }
.sheet-tools button:hover { border-color: var(--ui-brand); color: var(--ui-brand); }
.sheet-tools button.danger:hover { border-color: #B23A3A; color: #B23A3A; }

.sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 4mm; padding-top: var(--pm); height: auto; }
.sheet-head .logo-r { width: calc(42mm * (0.6 + 0.4 * var(--fit, 1))); height: auto; }
.sheet-head .title-wrap { width: calc(74mm * (0.6 + 0.4 * var(--fit, 1))); display: flex; flex-direction: column; align-items: center; }
.sheet-head .title-crop { width: 100%; aspect-ratio: 2641 / 618; overflow: hidden; }
.sheet-head .title-img { width: 100%; height: auto; display: block; }
.sheet-head .title-year { display: flex; align-items: center; gap: 3.2mm; margin-top: 2mm; color: #062A4A; font: 700 11pt/1 'Cairo', var(--body-font); }
.sheet-head .title-year i { display: block; width: 11mm; border-top: 0.35mm solid #062A4A; }
.sheet-head .title-year span { outline: none; min-width: 6mm; text-align: center; }

.sheet { display: flex; flex-direction: column; }
.sheet-foot { margin-top: auto; padding-top: calc(6mm * var(--fit, 1)); display: flex; justify-content: center; align-items: baseline; gap: 1.2mm; font: 700 calc(var(--tsize) + 3pt)/1.4 var(--body-font); color: #000; }
.sheet-foot .sf-label { color: var(--accent); }
.sheet-foot .sf-name { padding: 0; outline: none; }
.sheet-foot .sf-name:empty { min-width: 30mm; border-bottom: 0.3mm dotted #999; }
@media print { .sheet-foot .sf-name:empty { border-bottom-color: #555; } }
.sheet-head .logo-l { width: calc(52mm * (0.6 + 0.4 * var(--fit, 1))); height: auto; margin-inline-end: -4mm; }
.no-logos .sheet-head { display: none; }
.no-logos .sheet-title { padding-top: calc(var(--pm) + 2mm); }

.sheet-title { display: flex; align-items: center; justify-content: center; gap: 6mm; margin: calc(5mm * var(--fit, 1)) 0; min-height: calc(18mm * (0.5 + 0.5 * var(--fit, 1))); position: relative; }
.tbl-wrap .badge { position: absolute; top: 0; left: calc(100% + 2.5mm); width: 20.5mm; height: 20.5mm; border-radius: 4mm;
  background: var(--accent); color: #fff; display: grid; place-items: center;
  box-shadow: inset 0 0 0 0.7mm #fff, 0 0 0 0.3mm var(--accent); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tbl-wrap .badge b { font: 800 47pt/1 'Cairo', 'Calibri', sans-serif; }
.no-badge .tbl-wrap .badge { display: none; }
.sheet-title h2 { margin: 0; font: 700 calc(var(--hsize) * (0.6 + 0.4 * var(--fit, 1)))/1.3 var(--title-font); color: #000; text-align: center; padding-inline: 0; text-wrap: balance; }
.no-badge .sheet-title h2 { padding-inline: 0; }
.sheet-title .t-main { color: var(--accent); }
.sheet-title [data-stat] { font-weight: 700; }

.tbl-wrap { position: relative; width: 81.3%; margin: 0 auto; }
.ps-root:not(.no-badge) .tbl-wrap { margin-right: 17mm; margin-left: auto; }
.sheet-table { width: 100%; margin: 0; border-collapse: collapse; table-layout: fixed; font: 700 calc(var(--tsize) * (0.45 + 0.55 * var(--fit, 1)))/1.45 var(--body-font); color: #000; }
.sheet-table col.c-att { width: 11.2%; }
.sheet-table col.c-name { width: 40.5%; }
.sheet-table col.c-circle { width: 32.4%; }
.sheet-table col.c-amt { width: 15.9%; }
.sheet-table col.c-idx { width: 0; }
.sheet-table th, .sheet-table td { border: 1pt solid #000; padding: calc(var(--rpad) * var(--fit, 1) * var(--fit, 1)) 2mm; text-align: center; vertical-align: middle; word-wrap: break-word; }
.sheet-table thead th { background: var(--head-bg); color: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet-table td.c-att { background: var(--att); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.zebra .sheet-table tbody tr:nth-child(even) td:not(.c-att) { background: #F2F2F2; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet-table .c-idx { display: none; }
.show-idx .sheet-table .c-idx { display: table-cell; }
.show-idx .sheet-table col.c-idx { display: table-column; width: 7%; }
.show-idx .sheet-table td.c-idx { color: #444; font-weight: 600; }
.no-att .sheet-table .c-att { display: none; }
.no-att .sheet-table col.c-att { display: none; }
.sheet-table tr { break-inside: avoid; }
.sheet-table thead { display: table-header-group; }
.sheet-table td:focus, .sheet-title h2:focus { outline: none; }
.ps-doc [contenteditable="true"] :is(td, th, h2, .badge):hover { box-shadow: inset 0 0 0 1px rgba(11,59,92,.25); }

.ps-doc tr.picked td { box-shadow: inset 0 0 0 9999px rgba(11,59,92,.06); }
.ps-doc tr.picked { outline: 1.5px solid #2E6B9E; outline-offset: -1px; }
@media print { .ps-doc tr.picked { outline: none; } .ps-doc tr.picked td { box-shadow: none; } }
.row-float { position: absolute; transform: translate(calc(-100% - 8px), -50%); display: flex; gap: 2px; background: #fff; border: 1px solid var(--ui-line); border-radius: 8px; padding: 2px; box-shadow: 0 4px 14px rgba(15,27,45,.12); z-index: 5; }
.row-float button { width: 28px; height: 26px; border: 0; background: transparent; border-radius: 6px; cursor: pointer; font: 700 12px var(--ui); color: var(--ui-ink); }
.row-float button:hover { background: #EEF2F7; }
.row-float button.danger:hover { background: #FDECEC; color: #B23A3A; }

@media (max-width: 900px) {
  .ps-body { flex-direction: column; align-items: stretch; }
  .ps-panel { position: static; width: auto; max-height: none; margin: 12px 16px 0; }
  .ps-ribbon .grp.hint { display: none; }
}

@media print {
  html, body { background: #fff !important; }
  .no-print, .sheet-tools, .row-float { display: none !important; }
  .ps-root, .ps-body, .ps-stage { display: block; padding: 0; margin: 0; overflow: visible; min-height: 0; }
  .ps-doc { zoom: 1; display: block; }
  /* هوامش الصفحة صفر (عشان المتصفح ما يطبع التاريخ والرابط والترقيم في الأطراف)، والهامش صار حشوة داخل الكشف */
  .sheet { width: auto; min-height: calc(var(--ph) - 4mm); padding: var(--pm); box-shadow: none; break-after: page; page-break-after: always;
    -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .sheet-foot { break-inside: avoid; }
  .sheet:last-child { break-after: auto; page-break-after: auto; }
  .sheet-head { padding-top: 0; }
  .no-logos .sheet-title { padding-top: 0; }
  .ps-doc [contenteditable="true"] :is(td, th, h2, .badge):hover { box-shadow: none; }
}
`;
