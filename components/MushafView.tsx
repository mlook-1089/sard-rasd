'use client';
import { useSessionHeartbeat } from '@/lib/useSessionHeartbeat';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { pagesForHizb } from '@/lib/hizbPages';
import { surahInfo } from '@/lib/surahInfo';

type Segment = {
  surah: number;
  ayah: number;
  codes: string[];
  endMarker: boolean;
  endCode: string;
  hizbMark?: boolean;
};
type Line = {
  lineNumber: number;
  segments?: Segment[];
  kind?: 'title' | 'bism';
  surah?: number;
  name?: string;
  center?: boolean;
};
type Page = {
  pageNumber: number;
  primarySurah: { number: number; name: string };
  surahsOnPage: { number: number; name: string }[];
  startsWithBismillah: { surahNumber: number; surahName: string } | null;
  banners: { afterLine: number; surahNumber: number; surahName: string }[];
  lines: Line[];
};

type MarkType = 'error' | 'alert';
// w = مفتاح الكلمة «صفحة:سطر:مقطع:كلمة»؛ بدونه العلامة على الآية كلها (الضغط على رقم الآية)
type Mark = { id: string; surah: number; ayah: number; type: MarkType; w?: string };
type PreviewStudent = {
  id: number;
  name: string;
  level: string | null;
  circleName: string | null;
  assigned: number[];
  remaining: number[];
  attendanceStatus: 'present' | 'absent' | 'unset';
};
type ActiveMushafSession = {
  id: number;
  startedAt: string;
  studentId: number;
  hizbNumber: number;
};

const MUSHAF_ACTIVE_SESSION_KEY = 'rasd_mushaf_active_session';

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toArabicDigits = (n: number) =>
  String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);

// خطوط مصحف المجمع طبعة ١٤٤١ (نفس مصحف المحراب) — خط لكل صفحة
const qcfFamily = (pageNum: number) => `QCF4_P${String(pageNum).padStart(3, '0')}`;
const qcfUrl = (pageNum: number) => `https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4/woff2/p${pageNum}.woff2`;
// البسملة من خط صفحة الفاتحة (v4: U+FC41..FC44)
const BISM_GLYPHS = ['ﱁ', 'ﱂ', 'ﱃ', 'ﱄ'];
const loadedFonts = new Set<number>();
function ensurePageFont(pageNum: number): Promise<void> {
  if (pageNum < 1 || pageNum > 604) return Promise.resolve();
  const fam = qcfFamily(pageNum);
  if (!loadedFonts.has(pageNum)) {
    loadedFonts.add(pageNum);
    const style = document.createElement('style');
    style.setAttribute('data-qcf-page', String(pageNum));
    style.textContent = `
      @font-face {
        font-family: "${fam}";
        src: url("${qcfUrl(pageNum)}") format("woff2");
        font-weight: normal;
        font-style: normal;
        font-display: block;
      }
    `;
    document.head.appendChild(style);
  }
  return document.fonts.load(`40px "${fam}"`).then(() => {});
}

// Where a word's ink actually is inside its span: QCF word glyphs carry their spacing inside the
// glyph's advance, so the span is wider than the word. Measured once per glyph and font.
let inkCtx: CanvasRenderingContext2D | null = null;
const inkCache = new Map<string, [number, number, number]>();
function inkBounds(w: HTMLElement, family: string, fsPx: number): [number, number] {
  const text = w.textContent || '';
  const key = `${family}|${text}`;
  let m = inkCache.get(key);
  if (!m) {
    inkCtx = inkCtx || document.createElement('canvas').getContext('2d');
    if (!inkCtx) return [w.offsetLeft, w.offsetLeft + w.offsetWidth];
    inkCtx.direction = 'ltr';
    inkCtx.textAlign = 'left';
    inkCtx.font = `100px ${family}`;
    const t = inkCtx.measureText(text);
    m = [t.width, -t.actualBoundingBoxLeft, t.actualBoundingBoxRight];
    inkCache.set(key, m);
  }
  const [adv, l, r] = m;
  if (!adv || !(r > l)) return [w.offsetLeft, w.offsetLeft + w.offsetWidth];
  const k = w.offsetWidth / adv;
  // never outside the span by more than a hair
  const left = Math.max(w.offsetLeft - fsPx * 0.05, w.offsetLeft + l * k);
  const right = Math.min(w.offsetLeft + w.offsetWidth + fsPx * 0.05, w.offsetLeft + r * k);
  return right > left ? [left, right] : [w.offsetLeft, w.offsetLeft + w.offsetWidth];
}

// The ayah-number ring is not centred in its line box, so a plain centred fill sits off the ring.
// Where its ink centre is and how wide it is, per glyph, in em of the font size.
const markCache = new Map<string, { x: number; y: number; d: number }>();
function markerFill(w: HTMLElement, family: string) {
  const text = w.textContent || '';
  const key = `${family}|${text}`;
  let m = markCache.get(key);
  if (!m) {
    inkCtx = inkCtx || document.createElement('canvas').getContext('2d');
    if (!inkCtx) return null;
    inkCtx.direction = 'ltr';
    inkCtx.textAlign = 'left';
    inkCtx.font = `100px ${family}`;
    const t = inkCtx.measureText(text);
    const inkL = -t.actualBoundingBoxLeft, inkR = t.actualBoundingBoxRight;
    // baseline sits at the middle of the line box shifted by half the font's (ascent − descent)
    const fA = t.fontBoundingBoxAscent ?? t.actualBoundingBoxAscent, fD = t.fontBoundingBoxDescent ?? t.actualBoundingBoxDescent;
    const inkMidAboveBase = (t.actualBoundingBoxAscent - t.actualBoundingBoxDescent) / 2;
    const baseBelowMid = (fA - fD) / 2;
    m = { x: ((inkL + inkR) / 2 - t.width / 2) / 100, y: (baseBelowMid - inkMidAboveBase) / 100, d: Math.min(inkR - inkL, t.actualBoundingBoxAscent + t.actualBoundingBoxDescent) / 100 };
    markCache.set(key, m);
  }
  return m;
}

// تظليل متصل خلف كلمات الآية (بدل مربع لكل كلمة) — على نمط المحراب
function paintHighlights(root: HTMLElement | null) {
  if (!root) return;
  root.querySelectorAll<HTMLElement>('.msline').forEach((line) => {
    const layer = line.querySelector<HTMLElement>('.ms-hl');
    if (!layer) return;
    const words = Array.from(line.querySelectorAll<HTMLElement>('.ms-seg'));
    const kind = (w: HTMLElement) =>
      w.classList.contains('is-selected') ? 's'
        : w.classList.contains('m-both') ? 'b'
        : w.classList.contains('m-error') ? 'e'
        : w.classList.contains('m-alert') ? 'a' : '';
    const cs = getComputedStyle(line);
    const fsPx = parseFloat(cs.fontSize) || 20;
    line.querySelectorAll<HTMLElement>('.ms-num').forEach((n) => {
      const f = markerFill(n, cs.fontFamily);
      if (!f) return;
      n.style.setProperty('--mx', `${f.x}em`);
      n.style.setProperty('--my', `${f.y}em`);
      n.style.setProperty('--md', `${f.d}em`);
    });
    const pad = 0.1 * fsPx;
    let html = '';
    for (let i = 0; i < words.length;) {
      const k = kind(words[i]);
      if (!k) { i++; continue; }
      let j = i;
      while (j + 1 < words.length && kind(words[j + 1]) === k) j++;
      let a = Infinity, b = -Infinity;
      // حدود الحبر نفسه (مو عرض الحرف مع فراغه): التظليل يلم الكلمة بالضبط
      for (let q = i; q <= j; q++) { const [l, r] = inkBounds(words[q], cs.fontFamily, fsPx); a = Math.min(a, l); b = Math.max(b, r); }
      html += `<i class="${k}" style="left:${a - pad}px;width:${b - a + 2 * pad}px"></i>`;
      i = j + 1;
    }
    if (layer.innerHTML !== html) layer.innerHTML = html;
  });
}

const pageCache = new Map<number, Page>();
type PageFit = { fs: number; lh: number | null; centers: number[] };
async function fetchPage(pageNum: number): Promise<Page> {
  if (pageCache.has(pageNum)) return pageCache.get(pageNum)!;
  const r = await fetch(`/data/mushaf/page-${pageNum}.json`);
  if (!r.ok) throw new Error(`page ${pageNum} not found`);
  const data: Page = await r.json();
  pageCache.set(pageNum, data);
  return data;
}

/** The mushaf of a running session shown inside the recording screen (MushafPeekSheet), not as its own page. */
export type MushafEmbed = {
  /** Back to the recording screen (the sheet slides down). */
  onClose: () => void;
  /** «حفظ الحزب»: the recording screen saves the session. */
  onFinish: () => void;
  /** Marks changed here: the recording screen takes the new marks and counts. */
  onMarks: (marks: Mark[], counts: { errors: number; alerts: number }) => void;
  /** Changes whenever the recording screen changed the session, so this re-reads it. */
  syncKey: string;
  /** Laid out and drawn: the sheet can show it. */
  onReady?: () => void;
};

export default function MushafView({ embed }: { embed?: MushafEmbed } = {}) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const searchParams = useSearchParams();
  const isReciterPreview = Boolean(embed) || pathname.startsWith('/reciter/') || pathname.startsWith('/supervisor/') || pathname.startsWith('/admin/record/');
  const recordPath = pathname.startsWith('/supervisor/') ? '/supervisor/record' : pathname.startsWith('/admin/') ? '/admin/record' : '/reciter/record';
  const isSessionViewer = Boolean(embed) || (isReciterPreview && searchParams.get('view') === 'session');
  // Leaving the mushaf: back to the recording screen, or (embedded) let the sheet slide down.
  const backToRecord = () => { if (embed) embed.onClose(); else router.push(recordPath); };
  const finishFromMushaf = () => { if (embed) embed.onFinish(); else router.push(`${recordPath}?finish=1`); };
  const [hizb, setHizb] = useState(1);
  const [pages, setPages] = useState<Page[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [confirmSave, setConfirmSave] = useState(false);
  const [sheetFor, setSheetFor] = useState<{ surah: number; ayah: number; w?: string } | null>(null);
  const [popAt, setPopAt] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const [toast, setToast] = useState<{ id: string; type: MarkType; at: number } | null>(null);
  useEffect(() => { if (!sheetFor) setPopAt(null); }, [sheetFor]);
  // النافذة الصغيرة تختفي بنعومة: تبقى لحظة وهي تتلاشى
  const [popView, setPopView] = useState<{ x: number; y: number; below: boolean; out: boolean } | null>(null);
  useEffect(() => {
    if (popAt) { setPopView({ ...popAt, out: false }); return; }
    setPopView((v) => (v ? { ...v, out: true } : v));
    const t = window.setTimeout(() => setPopView(null), 170);
    return () => window.clearTimeout(t);
  }, [popAt]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);
  const [showJson, setShowJson] = useState(false);
  const [fitReady, setFitReady] = useState(false);
  const fitCacheRef = useRef(new Map<number, PageFit>());
  const [fitVer, setFitVer] = useState(0);
  const prevTextRef = useRef<HTMLDivElement | null>(null);
  const nextTextRef = useRef<HTMLDivElement | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [previewStudents, setPreviewStudents] = useState<PreviewStudent[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | ''>('');
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [setupMissing, setSetupMissing] = useState(false);
  const [committeeId, setCommitteeId] = useState(0);
  const [reciterName, setReciterName] = useState('');
  const [activeSession, setActiveSession] = useState<ActiveMushafSession | null>(null);
  const [viewerSid, setViewerSid] = useState<number | null>(null);
  const [startingSession, setStartingSession] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<string | null>(null);
  const [viewerMode, setViewerMode] = useState(false);
  const [viewerCounts, setViewerCounts] = useState({ errors: 0, alerts: 0 });
  const [sessionStarted, setSessionStarted] = useState(!isReciterPreview);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const mushafTextRef = useRef<HTMLDivElement | null>(null);
  const mushafCardRef = useRef<HTMLDivElement | null>(null);
  const swipeRef = useRef({ startX: 0, startY: 0, moved: false });
  // تقليب مثل المحراب وآية: الصفحة تمشي مع الإصبع ثم تنزلق، والجديدة تدخل من الجهة الثانية
  const trackRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const turnedRef = useRef(false);
  const dragTo = (dx: number, animate: boolean) => {
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = animate ? 'transform .24s cubic-bezier(.2,.8,.2,1)' : 'none';
    el.style.transform = dx ? `translateX(${dx}px)` : '';
  };
  const suppressAyahTapUntilRef = useRef(0);

  // Load Amiri font once
  useEffect(() => {
    if (document.getElementById('amiri-font')) return;
    const link = document.createElement('link');
    link.id = 'amiri-font';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Amiri:wght@700&display=swap';
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    if (!isReciterPreview) return;
    let cancelled = false;
    let setupCommitteeId = 0;
    let setupReciterName = '';
    try {
      const setup = JSON.parse(localStorage.getItem('sard_reciter_setup') || '{}');
      setupCommitteeId = Math.max(0, Math.floor(Number(setup.committeeId) || 0));
      setupReciterName = String(setup.name || '').trim();
    } catch {}

    setCommitteeId(setupCommitteeId);
    setReciterName(setupReciterName);
    // عرض جلسة جارية: افتح الحزب فورًا من الجهاز، والتحقق من الخادم يكمل بالخلفية
    if (isSessionViewer) {
      try {
        const a = JSON.parse(localStorage.getItem('rasd_active_session') || 'null');
        if (a?.sessionId && a.hizbNumber) {
          const pausedAt = a.isPaused && a.pausedAt ? Number(a.pausedAt) : Date.now();
          setHizb(Number(a.hizbNumber));
          setElapsedSeconds(Math.max(0, Math.floor((pausedAt - new Date(a.startedAt).getTime() - Math.max(0, Number(a.pausedMs) || 0)) / 1000)) || 0);
          setViewerCounts({ errors: Math.max(0, Math.floor(Number(a.errors) || 0)), alerts: Math.max(0, Math.floor(Number(a.alerts) || 0)) });
          setMarks(Array.isArray(a.marks) ? a.marks : []);
          setViewerSid(Number(a.sessionId));
          setViewerMode(true);
          setSessionStarted(true);
          setTimerRunning(!a.isPaused);
        }
      } catch {}
    }
    // Inside the recording screen the session is already checked there.
    if (embed) { setStudentsLoading(false); return; }
    if (!setupCommitteeId || !setupReciterName) {
      setSetupMissing(true);
      setStudentsLoading(false);
      return;
    }

    setSetupMissing(false);
    setStudentsLoading(true);
    setStudentsError(null);
    fetch(`/api/students/for-record?committeeId=${setupCommitteeId}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذر تحميل الطلاب');
        return data;
      })
      .then(async (data) => {
        if (cancelled) return;
        const rows = (data.students || []) as PreviewStudent[];
        setPreviewStudents(rows);
        if (isSessionViewer) {
          try {
            const rawActive = localStorage.getItem('rasd_active_session');
            const savedActive = rawActive ? JSON.parse(rawActive) : null;
            const savedStudent = savedActive && rows.find((student) => student.id === Number(savedActive.studentId));
            if (savedStudent && savedActive.sessionId && savedActive.hizbNumber) {
              const check = await fetch(`/api/sessions?activeOnly=1&studentId=${savedStudent.id}`, { cache: 'no-store' });
              const checkData = check.ok ? await check.json() : { rows: [] };
              const open = (checkData.rows || []).find((row: any) => Number(row.id) === Number(savedActive.sessionId));
              if (open && !cancelled) {
                const pausedAt = savedActive.isPaused && savedActive.pausedAt ? Number(savedActive.pausedAt) : Date.now();
                const elapsed = Math.max(0, Math.floor(
                  (pausedAt - new Date(open.startedAt).getTime() - Math.max(0, Number(savedActive.pausedMs) || 0)) / 1000
                ));
                setSelectedStudentId(savedStudent.id);
                setHizb(Number(savedActive.hizbNumber));
                setElapsedSeconds(elapsed);
                setViewerCounts({
                  errors: Math.max(0, Math.floor(Number(savedActive.errors) || 0)),
                  alerts: Math.max(0, Math.floor(Number(savedActive.alerts) || 0))
                });
                setMarks(Array.isArray(savedActive.marks) ? savedActive.marks : []);
                setViewerMode(true);
                setSessionStarted(true);
                setTimerRunning(!savedActive.isPaused);
                return;
              }
            }
            setSessionError('لا توجد جلسة عادية جارية لعرض مصحفها.');
          } catch {
            setSessionError('تعذر استعادة الجلسة العادية الحالية.');
          }
          return;
        }
        try {
          const raw = localStorage.getItem(MUSHAF_ACTIVE_SESSION_KEY);
          const saved = raw ? JSON.parse(raw) : null;
          const savedStudent = saved && rows.find((student) => student.id === Number(saved.studentId));
          if (savedStudent && saved.sessionId && saved.hizbNumber) {
            const check = await fetch(`/api/sessions?activeOnly=1&studentId=${savedStudent.id}`, { cache: 'no-store' });
            const checkData = check.ok ? await check.json() : { rows: [] };
            const open = (checkData.rows || []).find((row: any) => Number(row.id) === Number(saved.sessionId));
            if (open && !cancelled) {
              setSelectedStudentId(savedStudent.id);
              setHizb(Number(saved.hizbNumber));
              setMarks(Array.isArray(saved.marks) ? saved.marks : []);
              setElapsedSeconds(Math.max(
                Math.floor(Number(saved.elapsedSeconds) || 0),
                Math.floor((Date.now() - new Date(open.startedAt).getTime()) / 1000)
              ));
              setActiveSession({
                id: Number(open.id),
                startedAt: new Date(open.startedAt).toISOString(),
                studentId: savedStudent.id,
                hizbNumber: Number(open.hizbNumber)
              });
              setSessionStarted(true);
              setTimerRunning(true);
              return;
            }
          }
          localStorage.removeItem(MUSHAF_ACTIVE_SESSION_KEY);
        } catch {}
        const first = rows.find((student) => student.assigned.length > 0) || rows[0];
        if (first) {
          setSelectedStudentId(first.id);
          if (first.assigned.length > 0) setHizb(first.remaining[0] || first.assigned[0]);
        }
      })
      .catch((loadError) => {
        if (!cancelled) setStudentsError(loadError?.message || 'تعذر تحميل الطلاب');
      })
      .finally(() => {
        if (!cancelled) setStudentsLoading(false);
      });

    return () => { cancelled = true; };
  }, [isReciterPreview, isSessionViewer]);

  // Embedded: the recording screen changed the session (quick buttons, pause) → take it from the device again.
  const embedSync = embed?.syncKey;
  const embedReady = embed?.onReady;
  useEffect(() => { if (fitReady && pages.length) embedReady?.(); }, [fitReady, pages.length, embedReady]);
  useEffect(() => {
    if (!embed) return;
    const t = window.setTimeout(() => {
      try {
        const a = JSON.parse(localStorage.getItem('rasd_active_session') || 'null');
        if (!a?.sessionId) return;
        const pausedAt = a.isPaused && a.pausedAt ? Number(a.pausedAt) : Date.now();
        setElapsedSeconds(Math.max(0, Math.floor((pausedAt - new Date(a.startedAt).getTime() - Math.max(0, Number(a.pausedMs) || 0)) / 1000)) || 0);
        setViewerCounts({ errors: Math.max(0, Math.floor(Number(a.errors) || 0)), alerts: Math.max(0, Math.floor(Number(a.alerts) || 0)) });
        setMarks(Array.isArray(a.marks) ? a.marks : []);
        setTimerRunning(!a.isPaused);
      } catch {}
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedSync]);

  useEffect(() => {
    if (!isReciterPreview || !activeSession) return;
    try {
      localStorage.setItem(MUSHAF_ACTIVE_SESSION_KEY, JSON.stringify({
        sessionId: activeSession.id,
        studentId: activeSession.studentId,
        hizbNumber: activeSession.hizbNumber,
        startedAt: activeSession.startedAt,
        elapsedSeconds,
        marks
      }));
    } catch {}
  }, [isReciterPreview, activeSession, elapsedSeconds, marks]);

  useEffect(() => {
    if (!isReciterPreview || !activeSession) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [isReciterPreview, activeSession]);

  // Fetch pages + fonts for selected hizb (only once the session started in record mode)
  useEffect(() => {
    if (isReciterPreview && !sessionStarted) return;
    let abort = false;
    setLoading(true);
    setError(null);
    setPageIndex(0);
    setFitReady(false);

    const pageNums = pagesForHizb(hizb);
    if (pageNums.length === 0) {
      setError('حزب غير صحيح');
      setLoading(false);
      return;
    }

    // Load first page's font + data in priority, then rest in background
    (async () => {
      try {
        // Load first page quickly
        const firstPage = pageNums[0];
        await Promise.all([fetchPage(firstPage), ensurePageFont(firstPage), ensurePageFont(1)]);
        if (abort) return;

        // Set the first page immediately so the user sees content ASAP
        const first = await fetchPage(firstPage);
        setPages([first]);
        setLoading(false);

        // Load the rest in parallel in background
        const rest = await Promise.all(
          pageNums.slice(1).map(async (p) => {
            await ensurePageFont(p);
            return fetchPage(p);
          })
        );
        if (abort) return;
        setPages([first, ...rest]);
      } catch (e: any) {
        if (!abort) {
          setError('تعذّر تحميل الحزب');
          setLoading(false);
        }
      }
    })();

    return () => { abort = true; };
  }, [hizb, isReciterPreview, sessionStarted]);

  const page = pages[pageIndex] || null;

  // Preload adjacent page fonts for smooth navigation
  useEffect(() => {
    if (!page || pages.length === 0) return;
    const next = pages[pageIndex + 1];
    const prev = pages[pageIndex - 1];
    if (next) ensurePageFont(next.pageNumber);
    if (prev) ensurePageFont(prev.pageNumber);
  }, [page, pageIndex, pages]);

  useEffect(() => {
    if (!timerRunning) return;
    const timer = window.setInterval(() => setElapsedSeconds((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, [timerRunning]);

  // مقاس كل صفحة يُحسب مرة ويُحفظ، وينحسب للصفحتين المجاورتين قبل ما توصل لهن،
  // فالصفحة تظهر بمقاسها الصحيح من أول لحظة بلا قفزة
  const measurePage = async (el: HTMLElement, pageNum: number): Promise<PageFit | null> => {
    try { await document.fonts.load(`80px "${qcfFamily(pageNum)}"`); } catch {}
    if (!el.isConnected) return null;
    const lines = Array.from(el.querySelectorAll<HTMLElement>('.msline'));
    const cs = getComputedStyle(el);
    const containerW = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (lines.length === 0 || containerW < 60) return null;
    const full = Boolean(el.closest('.mus-full'));
    const BASE = 80;
    const prevFs = el.style.fontSize;
    el.classList.add('measuring');
    el.style.fontSize = `${BASE}px`;
    void el.offsetWidth;
    const natural = new Map<HTMLElement, number>();
    let maxW = 0;
    for (const l of lines) {
      let w = 0;
      // طبقة التظليل (ms-hl) بعرض السطر كله، فلا تُحسب
      for (const c of Array.from(l.querySelectorAll<HTMLElement>(':scope > .ms-seg'))) w += c.offsetWidth;
      natural.set(l, w);
      if (w > maxW) maxW = w;
    }
    el.classList.remove('measuring');
    el.style.fontSize = prevFs;
    if (maxW <= 0) return null;
    let fs = Math.max(12, BASE * (containerW / maxW) * 0.995);
    let lh: number | null = null;
    // شاشة كاملة مثل المحراب: ارتفاع السطر = ارتفاع الشاشة ÷ ١٥، والخط أكبر ما يسمح به العرض
    if (full) {
      const availH = el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
      lh = Math.max(20, availH / Math.max(15, el.children.length));
      fs = Math.max(12, Math.min(fs, lh / 1.7));
    }
    fs = Math.floor(fs * 10) / 10;
    // السطر الممتلئ تتوزع كلماته على العرض، والقصير (أواخر السور) في الوسط
    const centers: number[] = [];
    lines.forEach((l) => {
      const w = (natural.get(l) || 0) * fs / BASE;
      if (l.dataset.center === '1' || w < containerW * 0.8) centers.push(Number(l.dataset.ln));
    });
    return { fs, lh, centers };
  };

  useEffect(() => {
    if (!page || (isReciterPreview && !sessionStarted)) return;
    let cancelled = false;
    const jobs: [HTMLElement | null, Page | null][] = [
      [mushafTextRef.current, page],
      [nextTextRef.current, pages[pageIndex + 1] || null],
      [prevTextRef.current, pages[pageIndex - 1] || null]
    ];
    (async () => {
      let changed = false;
      for (const [el, pg] of jobs) {
        if (!el || !pg || fitCacheRef.current.has(pg.pageNumber)) continue;
        const fit = await measurePage(el, pg.pageNumber);
        if (cancelled) return;
        if (fit) { fitCacheRef.current.set(pg.pageNumber, fit); changed = true; }
      }
      if (changed) setFitVer((v) => v + 1);
      if (!fitCacheRef.current.has(page.pageNumber)) setFitReady(true);
    })();
    return () => { cancelled = true; };
  }, [page, pages, pageIndex, isReciterPreview, sessionStarted, fitVer]);

  useEffect(() => {
    setFitReady(Boolean(page && fitCacheRef.current.has(page.pageNumber)));
  }, [page, fitVer]);

  // تغيّر مقاس الشاشة: نعيد حساب كل المقاسات
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => { fitCacheRef.current.clear(); setFitVer((v) => v + 1); }, 150);
    };
    window.addEventListener('resize', onResize);
    return () => { if (t) clearTimeout(t); window.removeEventListener('resize', onResize); };
  }, []);

  useEffect(() => {
    if (fitReady) paintHighlights(mushafTextRef.current);
  }, [fitReady, fitVer]);

  // بعد التقليب بالسحب: الصفحة الجديدة صارت بالوسط، نرجّع المسار لمكانه قبل الرسم
  useLayoutEffect(() => {
    if (!turnedRef.current) return;
    const el = trackRef.current;
    if (el) { el.style.transition = 'none'; el.style.transform = ''; }
  }, [pageIndex]);
  useEffect(() => {
    if (fitReady && turnedRef.current) { turnedRef.current = false; if (stageRef.current) delete stageRef.current.dataset.turn; }
  }, [fitReady]);

  // أعد رسم التظليل كل ما تغيّرت العلامات أو الآية المختارة
  useEffect(() => {
    if (!fitReady) return;
    paintHighlights(mushafTextRef.current);
    // the pages either side too, so their ayah markers are filled before they are swiped in
    paintHighlights(prevTextRef.current);
    paintHighlights(nextTextRef.current);
  });

  const errorCount = viewerMode ? viewerCounts.errors : marks.filter((m) => m.type === 'error').length;
  const alertCount = viewerMode ? viewerCounts.alerts : marks.filter((m) => m.type === 'alert').length;
  const selectedStudent = previewStudents.find((student) => student.id === selectedStudentId) || null;
  const availableHizbs = selectedStudent?.assigned || [];
  const previewReady = !isReciterPreview || Boolean(selectedStudent && availableHizbs.length > 0);

  const marksFor = (s: number, a: number) =>
    marks.filter((m) => m.surah === s && m.ayah === a);
  // علامات كلمة: علاماتها هي + علامات الآية كاملة. ورقم الآية: علامات الآية كاملة فقط.
  const marksForWord = (s: number, a: number, w?: string) =>
    marks.filter((m) => m.surah === s && m.ayah === a && (!m.w || (w !== undefined && m.w === w)));
  const sameTarget = (m: Mark) => !!sheetFor && m.surah === sheetFor.surah && m.ayah === sheetFor.ayah && (m.w || '') === (sheetFor.w || '');

  const persistViewerMarks = (nextMarks: Mark[], nextCounts: { errors: number; alerts: number }) => {
    setMarks(nextMarks);
    setViewerCounts(nextCounts);
    embed?.onMarks(nextMarks, nextCounts);
    try {
      const raw = localStorage.getItem('rasd_active_session');
      const active = raw ? JSON.parse(raw) : null;
      if (active?.sessionId) {
        active.errors = nextCounts.errors;
        active.alerts = nextCounts.alerts;
        active.marks = nextMarks;
        localStorage.setItem('rasd_active_session', JSON.stringify(active));
      }
    } catch {}
  };

  const addMark = (type: MarkType) => {
    if (!sheetFor) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nextMarks = [...marks, { id, surah: sheetFor.surah, ayah: sheetFor.ayah, type, ...(sheetFor.w ? { w: sheetFor.w } : {}) }];
    if (viewerMode) {
      persistViewerMarks(nextMarks, {
        errors: viewerCounts.errors + (type === 'error' ? 1 : 0),
        alerts: viewerCounts.alerts + (type === 'alert' ? 1 : 0)
      });
    } else {
      setMarks(nextMarks);
    }
    setSheetFor(null);
    if (embed) setToast({ id, type, at: Date.now() });
  };
  // تراجع عن آخر علامة من الإشعار الصغير
  const undoMark = (id: string) => {
    const m = marks.find((x) => x.id === id);
    setToast(null);
    if (!m) return;
    const nextMarks = marks.filter((x) => x.id !== id);
    if (viewerMode) {
      persistViewerMarks(nextMarks, {
        errors: Math.max(0, viewerCounts.errors - (m.type === 'error' ? 1 : 0)),
        alerts: Math.max(0, viewerCounts.alerts - (m.type === 'alert' ? 1 : 0))
      });
    } else {
      setMarks(nextMarks);
    }
  };
  const removeLastMarkOfType = (type: MarkType) => {
    if (!sheetFor) return;
    let removeIndex = -1;
    for (let index = marks.length - 1; index >= 0; index -= 1) {
      const mark = marks[index];
      if (sameTarget(mark) && mark.type === type) {
        removeIndex = index;
        break;
      }
    }
    if (removeIndex !== -1) {
      const nextMarks = marks.filter((_, index) => index !== removeIndex);
      if (viewerMode) {
        persistViewerMarks(nextMarks, {
          errors: Math.max(0, viewerCounts.errors - (type === 'error' ? 1 : 0)),
          alerts: Math.max(0, viewerCounts.alerts - (type === 'alert' ? 1 : 0))
        });
      } else {
        setMarks(nextMarks);
      }
    }
    setSheetFor(null);
  };
  const clearAyahMarks = () => {
    if (!sheetFor) return;
    const removed = marks.filter(sameTarget);
    const nextMarks = marks.filter((mark) => !sameTarget(mark));
    if (viewerMode) {
      persistViewerMarks(nextMarks, {
        errors: Math.max(0, viewerCounts.errors - removed.filter((mark) => mark.type === 'error').length),
        alerts: Math.max(0, viewerCounts.alerts - removed.filter((mark) => mark.type === 'alert').length)
      });
    } else {
      setMarks(nextMarks);
    }
    setSheetFor(null);
  };
  const resetAll = () => {
    if (marks.length === 0) return;
    if (!confirm('مسح جميع العلامات المسجّلة لهذه الجلسة التجريبية؟')) return;
    setMarks([]);
  };

  const changeHizb = (nextHizb: number) => {
    setHizb(nextHizb);
    setSessionStarted(!isReciterPreview);
    setMarks([]);
    setSheetFor(null);
    setElapsedSeconds(0);
    setTimerRunning(false);
  };

  const changePreviewStudent = (studentId: number) => {
    setSelectedStudentId(studentId);
    setSessionStarted(false);
    const student = previewStudents.find((row) => row.id === studentId);
    const nextHizb = student?.remaining[0] || student?.assigned[0];
    if (nextHizb) changeHizb(nextHizb);
    else {
      setMarks([]);
      setSheetFor(null);
      setElapsedSeconds(0);
      setTimerRunning(false);
    }
  };

  const startPreviewSession = async () => {
    if (!previewReady || loading || error || !selectedStudent || startingSession) return;
    if (!committeeId || !reciterName) {
      setSessionError('اختر اللجنة واكتب اسم المسمّع من الإعدادات أولاً.');
      return;
    }
    if (selectedStudent.attendanceStatus === 'absent') {
      setSessionError('لا يمكن تسميع طالب مسجل غائباً في التحضير.');
      return;
    }
    setStartingSession(true);
    setSessionError(null);
    setSavedResult(null);
    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          studentId: selectedStudent.id,
          hizbNumber: hizb,
          reciterName,
          committeeId,
          recordingMode: 'mushaf',
          deviceTag: getOrSetDeviceTag()
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'تعذر بدء جلسة التسميع');

      setActiveSession({
        id: Number(data.id),
        startedAt: new Date(data.startedAt).toISOString(),
        studentId: selectedStudent.id,
        hizbNumber: hizb
      });
    } catch (startError: any) {
      setSessionError(startError?.message || 'تعذر بدء جلسة التسميع');
      setStartingSession(false);
      return;
    }
    setMarks([]);
    setSheetFor(null);
    setPageIndex(0);
    setElapsedSeconds(0);
    setSessionStarted(true);
    setFinishConfirmOpen(false);
    setTimerRunning(true);
    setStartingSession(false);
    window.setTimeout(() => mushafCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  const resetSessionUi = () => {
    setFinishConfirmOpen(false);
    setSessionStarted(false);
    setTimerRunning(false);
    setElapsedSeconds(0);
    setMarks([]);
    setSheetFor(null);
    setActiveSession(null);
    try { localStorage.removeItem(MUSHAF_ACTIVE_SESSION_KEY); } catch {}
    window.setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 60);
  };

  const finishPreviewSession = async () => {
    if (!activeSession || savingSession) return;
    setSavingSession(true);
    setSessionError(null);
    try {
      // مهلة ٣٠ ثانية: ما نترك زر الحفظ عالقًا بلا نهاية إذا الشبكة ضعيفة
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 30_000) : null;
      const response = await fetch(`/api/sessions/${activeSession.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'end',
          durationSeconds: Math.max(0, Math.floor(elapsedSeconds)),
          marks: marks.map(({ surah, ayah, type }) => ({ surah, ayah, type }))
        }),
        signal: ctrl?.signal
      });
      if (timer) clearTimeout(timer);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'تعذر حفظ الجلسة');
      const passed = Boolean(data.passed);
      setPreviewStudents((current) => current.map((student) => student.id === activeSession.studentId
        ? { ...student, remaining: passed ? student.remaining.filter((number) => number !== activeSession.hizbNumber) : student.remaining }
        : student));
      setSavedResult(`تم حفظ الحزب ${toArabicDigits(activeSession.hizbNumber)} · الدرجة ${toArabicDigits(Number(data.score) || 0)} · ${passed ? 'مجتاز' : 'لم يجتز'}`);
      resetSessionUi();
    } catch (finishError: any) {
      setSessionError(finishError?.message || 'تعذر حفظ الجلسة');
    } finally {
      setSavingSession(false);
    }
  };

  const cancelPreviewSession = async () => {
    if (!activeSession || savingSession) return;
    setSavingSession(true);
    setSessionError(null);
    try {
      const response = await fetch(`/api/sessions/${activeSession.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', durationSeconds: Math.max(0, Math.floor(elapsedSeconds)) })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'تعذر إلغاء الجلسة');
      setSavedResult('تم إلغاء الجلسة دون احتسابها.');
      resetSessionUi();
    } catch (cancelError: any) {
      setSessionError(cancelError?.message || 'تعذر إلغاء الجلسة');
    } finally {
      setSavingSession(false);
    }
  };

  // المسمع وهو بالمصحف: الجلسة تبقى «مباشرة» والشاشة ما تنطفي
  useSessionHeartbeat(activeSession?.id || (viewerMode ? viewerSid : null));

  const formattedTime = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(elapsedSeconds % 60).padStart(2, '0')}`;

  const canPrev = pageIndex > 0;
  const canNext = pageIndex < pages.length - 1;
  const showMushaf = (previewReady || viewerMode) && (!isReciterPreview || sessionStarted);

  // المصحف شاشة كاملة للمسمّع: امنع تمرير الصفحة خلفه.
  const fullscreenOn = isReciterPreview && showMushaf;
  useEffect(() => {
    if (!fullscreenOn) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = prev; };
  }, [fullscreenOn]);

  const changePage = (direction: 'next' | 'previous') => {
    setSheetFor(null);
    setPageIndex((current) => {
      if (direction === 'next') return Math.min(pages.length - 1, current + 1);
      return Math.max(0, current - 1);
    });
  };

  const handleSwipeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    swipeRef.current = { startX: event.clientX, startY: event.clientY, moved: false };
  };

  const handleSwipeMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    const deltaX = event.clientX - swipeRef.current.startX;
    const deltaY = event.clientY - swipeRef.current.startY;
    if (Math.abs(deltaX) > 14 && Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
      swipeRef.current.moved = true;
      suppressAyahTapUntilRef.current = Date.now() + 450;
    }
    if (swipeRef.current.moved) {
      const allowed = deltaX > 0 ? canNext : canPrev;
      dragTo(allowed ? deltaX : deltaX * 0.25, false);
    }
  };

  const handleSwipeEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    const { startX, startY, moved } = swipeRef.current;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;
    const go = moved && Math.abs(deltaX) >= 58 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25 && (deltaX > 0 ? canNext : canPrev);
    if (!go) { if (moved) dragTo(0, true); return; }

    suppressAyahTapUntilRef.current = Date.now() + 450;
    // اتجاه المصحف عربي: السحب يميناً يتقدم، والسحب يساراً يرجع للصفحة السابقة.
    const w = stageRef.current?.clientWidth || 360;
    dragTo(deltaX > 0 ? w : -w, true);
    setTimeout(() => {
      turnedRef.current = true;
      if (stageRef.current) stageRef.current.dataset.turn = '1';
      changePage(deltaX > 0 ? 'next' : 'previous');
    }, 240);
  };

  const sheetMeta = sheetFor
    ? { surahName: page?.surahsOnPage.find((s) => s.number === sheetFor.surah)?.name || `سورة ${sheetFor.surah}` }
    : null;
  // The tapped word itself, drawn in its page's mushaf font at the top of the sheet.
  const sheetWord = (() => {
    if (!sheetFor?.w) return null;
    const [p, l, s, i] = sheetFor.w.split(':').map(Number);
    const code = pages.find((x) => x.pageNumber === p)?.lines.find((x) => x.lineNumber === l)?.segments?.[s]?.codes[i];
    return code ? { code, fam: qcfFamily(p) } : null;
  })();
  // The deductions from the admin settings (kept on the device by the recording screen).
  const sheetDeduct = (() => {
    if (!sheetFor) return null;
    try {
      const g = JSON.parse(localStorage.getItem('rasd_grading') || 'null');
      return g && typeof g.errDeduct === 'number' ? { e: g.errDeduct as number, a: g.alertDeduct as number } : null;
    } catch { return null; }
  })();
  const activeAyahMarks = sheetFor ? marks.filter(sameTarget) : [];
  // درجة الطالب الحين (للشريط اللي تحت المصحف في شاشة الرصد)
  const liveScore = (() => {
    if (!embed) return null;
    try {
      const g = JSON.parse(localStorage.getItem('rasd_grading') || 'null');
      if (!g || typeof g.total !== 'number') return null;
      const s = Math.max(0, g.total - errorCount * g.errDeduct - alertCount * g.alertDeduct);
      return { s, fail: s < g.pass };
    } catch { return null; }
  })();
  const activeErrorMarks = activeAyahMarks.filter((mark) => mark.type === 'error').length;
  const activeAlertMarks = activeAyahMarks.filter((mark) => mark.type === 'alert').length;

  const pageFontFamily = page
    ? `"${qcfFamily(page.pageNumber)}", 'Amiri Quran', 'Amiri', serif`
    : 'serif';
  // الصفحتان المجاورتان تُرسمان بجنب الصفحة، فتظهر الصفحة الثانية وأنت تسحب (مثل المحراب)
  const nextPage = pages[pageIndex + 1] || null;
  const prevPage = pages[pageIndex - 1] || null;
  const fitStyle = (pg: Page | null): React.CSSProperties => {
    const f = pg ? fitCacheRef.current.get(pg.pageNumber) : undefined;
    if (!f) return {};
    return { fontSize: `${f.fs}px`, ...(f.lh ? { ['--lh' as any]: `${f.lh}px`, lineHeight: `${f.lh}px` } : {}) };
  };
  const renderLines = (pg: Page, live: boolean) => pg.lines.map((line) => {
              if (line.kind === 'title') {
                const info = surahInfo(line.surah);
                return (
                  <div key={`title-${line.lineNumber}`} className="mus-sep">
                    <div className="in"><div className="row">
                      <span className="m">{info?.ayahs}</span>
                      <b>سورة {line.name}</b>
                      <span className="m">{info?.place}</span>
                    </div></div>
                  </div>
                );
              }
              if (line.kind === 'bism') {
                return (
                  <div key={`bism-${line.lineNumber}`} className="mus-bism qb" style={{ fontFamily: `"${qcfFamily(1)}", 'Amiri Quran', serif` }}>
                    {BISM_GLYPHS.map((g) => <span key={g}>{g}</span>)}
                  </div>
                );
              }
              return (
                <div key={`line-${line.lineNumber}`} className={`msline${(line.center || fitCacheRef.current.get(pg.pageNumber)?.centers.includes(line.lineNumber)) ? ' center' : ''}`} data-center={line.center ? '1' : undefined} data-ln={line.lineNumber}>
                  <span className="ms-hl" aria-hidden="true" />
                  {(line.segments || []).flatMap((seg, si) => {
                    const words = seg.endMarker && seg.endCode ? [...seg.codes, seg.endCode] : seg.codes;
                    const label = `سورة ${pg.surahsOnPage.find((s) => s.number === seg.surah)?.name || seg.surah}، الآية ${seg.ayah}`;
                    return words.map((w, wi) => {
                      const isNum = wi === words.length - 1 && seg.endMarker;
                      // كل كلمة لها مفتاح ثابت، ورقم الآية يحدد الآية كاملة
                      const wk = isNum ? undefined : `${pg.pageNumber}:${line.lineNumber}:${si}:${wi}`;
                      const ms = live ? marksForWord(seg.surah, seg.ayah, wk) : [];
                      const hasErr = ms.some((m) => m.type === 'error');
                      const hasAlt = ms.some((m) => m.type === 'alert');
                      const selected = live && sheetFor?.surah === seg.surah && sheetFor?.ayah === seg.ayah && (sheetFor.w ? sheetFor.w === wk : true);
                      const cls = [
                        'ms-seg',
                        selected && 'is-selected',
                        hasErr && hasAlt && 'm-both',
                        hasErr && !hasAlt && 'm-error',
                        hasAlt && !hasErr && 'm-alert',
                        isNum && 'ms-num',
                        !isNum && wi === 0 && seg.hizbMark && 'ms-hizb'
                      ].filter(Boolean).join(' ');
                      const open = (ev?: React.MouseEvent<HTMLElement>) => {
                        if (Date.now() < suppressAyahTapUntilRef.current) return;
                        if (embed && ev) {
                          // نافذة صغيرة فوق الكلمة (أو تحتها لو الكلمة في أعلى الشاشة)
                          const r = ev.currentTarget.getBoundingClientRect();
                          const below = r.top < 96;
                          setPopAt({ x: r.left + r.width / 2, y: below ? r.bottom + 6 : r.top - 6, below });
                        } else setPopAt(null);
                        setSheetFor({ surah: seg.surah, ayah: seg.ayah, ...(wk ? { w: wk } : {}) });
                      };
                      return (
                        <span
                          key={`w-${line.lineNumber}-${si}-${wi}`}
                          className={cls}
                          onClick={live ? (ev) => open(ev) : undefined}
                          role="button"
                          tabIndex={wi === 0 ? 0 : -1}
                          aria-label={wi === 0 ? label : undefined}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); }
                          }}
                        >
                          {w}
                        </span>
                      );
                    });
                  })}
                </div>
              );
            });

  return (
    <div className={embed ? 'mus-embed' : 'u-page'} style={embed ? undefined : { paddingBottom: 40 }}>
      <style dangerouslySetInnerHTML={{ __html: `
        /* داخل شاشة الرصد: المصحف يملأ اللوح اللي يطلع من تحت بدل الشاشة كلها */
        .mus-embed { position: absolute; inset: 0; }
        .mus-embed .mushaf-card.mus-full { position: absolute; inset: 0; height: 100%; z-index: auto; }
        .mushaf-card {
          --mus-paper: #FBF6E9;
          --mus-ink: #111;
          --mus-gold: #A6832B;
          --mus-line: #E0D2A9;
          --mus-band: #0E4437;
          --mus-band-ink: #F3E7C6;
          background: var(--mus-paper);
          color: var(--mus-ink);
          border: 1px solid var(--mus-gold);
          border-radius: 13px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 0 1px 3px rgba(15,27,45,.08), 0 0 0 1px rgba(166,131,43,.1);
        }
        html.dark .mushaf-card {
          --mus-paper: #10201B;
          --mus-ink: #E8E2CE;
          --mus-gold: #C9A44C;
          --mus-line: #2C4438;
          --mus-band: #0A2C24;
          --mus-band-ink: #E8D9AC;
        }
        .mus-band {
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          background: var(--mus-band);
          color: var(--mus-band-ink);
          padding: 8px 134px 8px 108px;
          min-height: 58px;
          border-bottom: 2px solid var(--mus-gold);
        }
        .mus-band .mus-orn { color: var(--mus-gold); font-size: 14px; line-height: 1; opacity: .9; }
        .mus-band .mus-sura { font-family: 'IBM Plex Sans Arabic', serif; font-size: 17px; font-weight: 700; }
        .mus-band-center { display: flex; flex-direction: column; align-items: center; min-width: 0; }
        .mus-band-title { display: flex; align-items: center; justify-content: center; gap: 9px; white-space: nowrap; }
        .mus-band-counts {
          position: absolute; left: 8px; top: 50%; transform: translateY(-50%);
          display: flex; align-items: center; justify-content: center; gap: 4px;
        }
        .mus-band-count {
          display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border-radius: 99px;
          font-family: 'IBM Plex Sans Arabic', sans-serif; font-size: 10px; font-weight: 800;
          font-variant-numeric: tabular-nums; border: 1px solid rgba(255,255,255,.12);
        }
        .mus-band-count.error { color: #FFD8D5; background: rgba(176,48,56,.3); }
        .mus-band-count.alert { color: #FFE6B2; background: rgba(183,121,31,.3); }
        .mus-band-timer {
          position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
          direction: ltr; display: flex; align-items: center; gap: 4px; padding: 4px;
          border-radius: 12px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.16);
          font-family: 'IBM Plex Sans Arabic', sans-serif;
        }
        .mus-band-timer time { min-width: 48px; text-align: center; color: var(--mus-band-ink); font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: .03em; }
        .mus-band-timer button {
          width: 30px; height: 30px; min-width: 30px; min-height: 30px; display: grid; place-items: center;
          border: 0; border-radius: 9px; cursor: pointer; background: rgba(255,255,255,.12); color: var(--mus-band-ink);
        }
        .mus-band-timer button.primary { background: var(--mus-gold); color: #fff; }
        .mus-band-timer button:disabled { opacity: .35; cursor: not-allowed; }
        .mus-band-timer svg { width: 15px; height: 15px; }
        .mus-band-timer.running { box-shadow: 0 0 0 2px rgba(176,48,56,.28); }

        .mus-text {
          margin: 0;
          padding: 18px 14px;
          color: var(--mus-ink);
          direction: rtl;
          font-size: 40px;
          line-height: 2.0;
          text-align: center;
          transition: opacity .15s ease;
        }
        .mus-text.fitting { opacity: 0; }
        .mus-text.ready { opacity: 1; }
        .mus-text .msline,
        .mus-text .msline *,
        .mus-text .mus-bism.qb span {
          font-family: inherit !important;
        }
        .mus-text .mus-sep {
          font-family: 'Amiri', 'IBM Plex Sans Arabic', serif !important;
        }
        .mus-text .mus-bism:not(.qb) {
          font-family: 'Amiri Quran', 'Amiri', serif !important;
          font-size: 0.78em;
          text-align: center;
          padding: 2px 0 6px;
          color: var(--mus-ink);
          line-height: 1.5;
          letter-spacing: .02em;
        }

        .msline {
          display: flex;
          justify-content: space-between;
          align-items: center;
          white-space: nowrap;
          padding: 0;
          min-height: 1.6em;
        }
        .msline.center { justify-content: center; }
        .mus-text.measuring .msline { justify-content: flex-start; }
        .msline > span { display: inline-block; line-height: inherit; }
        .mus-text .mus-bism.qb { display: flex; justify-content: center; gap: .2em; font-size: .95em; padding: 0; line-height: inherit; }
        /* رقم الآية بدائرة خفيفة مثل المحراب */
        /* تعبئة الفاصلة على مركز الحلقة نفسها (محسوب من الخط)، مو على وسط السطر */
        .ms-num { color: #6E5236; background: radial-gradient(circle closest-side, #F0E4D8 0 78%, transparent 82%) no-repeat;
          background-size: var(--md, 0px) var(--md, 0px); background-position: calc(50% + var(--mx, 0px)) calc(50% + var(--my, 0px)); }
        html.dark .ms-num { color: #C9A44C; background-image: radial-gradient(circle closest-side, #1C3329 0 78%, transparent 82%); }

        .ms-seg {
          cursor: pointer;
          padding: 0;
          border-radius: 4px;
          transition: background-color .12s ease;
          -webkit-tap-highlight-color: transparent;
        }
        .msline { position: relative; }
        .msline > .ms-seg { position: relative; z-index: 1; }
        .ms-hizb { margin-inline-end: .14em; }
        .ms-hl { position: absolute; inset: 0; z-index: 0; pointer-events: none; display: block; }
        /* تحديد الكلمات: تظليل أوضح + خط سفلي أعرض، ولون الحبر نفسه يتغير للكلمة المرصودة */
        .ms-hl > i { position: absolute; top: 50%; height: 1.4em; transform: translateY(-46%); border-radius: .3em; }
        .ms-hl > i.s { background: rgba(1,56,86,.13); box-shadow: inset 0 0 0 1.5px rgba(1,56,86,.5); }
        .ms-hl > i.e { background: rgba(214,52,40,.2); box-shadow: inset 0 -3px 0 #C0342A; }
        .ms-hl > i.a { background: rgba(222,140,20,.24); box-shadow: inset 0 -3px 0 #C77A0A; }
        .ms-hl > i.b { background: linear-gradient(to left, rgba(222,140,20,.24), rgba(214,52,40,.2)); box-shadow: inset 0 -3px 0 #C0342A; }
        .ms-seg.m-error, .ms-seg.m-both { color: #8E1A12; }
        .ms-seg.m-alert { color: #7A4206; }
        .ms-seg.is-selected { color: #013856; }

        /* ترويسة السورة: إطار ذهبي مثمّن، وداخله خطان منقّطان أفقيان فقط (فوق وتحت) من الطرف للطرف،
           والاسم في الوسط وعدد الآيات والمكية/المدنية على الجانبين */
        .mus-sep {
          --c: .6em;
          margin: .3em 2px; padding: 1.5px; box-sizing: border-box;
          background: var(--mus-gold);
          clip-path: polygon(var(--c) 0, calc(100% - var(--c)) 0, 100% var(--c), 100% calc(100% - var(--c)), calc(100% - var(--c)) 100%, var(--c) 100%, 0 calc(100% - var(--c)), 0 var(--c));
          font-size: 16px; font-weight: 800; line-height: 1.2; color: var(--mus-ink); white-space: nowrap;
        }
        .mus-sep .in {
          height: 100%; box-sizing: border-box; padding: 3px 0; background: var(--mus-paper);
          clip-path: polygon(calc(var(--c) - 1px) 0, calc(100% - var(--c) + 1px) 0, 100% calc(var(--c) - 1px), 100% calc(100% - var(--c) + 1px), calc(100% - var(--c) + 1px) 100%, calc(var(--c) - 1px) 100%, 0 calc(100% - var(--c) + 1px), 0 calc(var(--c) - 1px));
        }
        .mus-sep .row {
          height: 100%; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; gap: .5em; padding: 0 1em;
          border-top: 1px dashed color-mix(in srgb, var(--mus-gold) 70%, transparent);
          border-bottom: 1px dashed color-mix(in srgb, var(--mus-gold) 70%, transparent);
        }
        /* ترويسة السورة كلها بني غامق، واسم السورة أفتح منها شوي */
        .mus-sep { background: #6B4A2B; }
        .mus-sep .row { border-color: color-mix(in srgb, #6B4A2B 60%, transparent) !important; }
        .mus-sep .m { color: #6B4A2B !important; }
        .mus-sep b { font-weight: 800; font-size: .9em; color: #8A6538; }
        html.dark .mus-sep { background: #C9A46B; }
        html.dark .mus-sep .m, html.dark .mus-sep b { color: #D9B98C !important; }
        .mus-sep .m { width: 4.6em; font-size: .68em; font-weight: 600; color: color-mix(in srgb, var(--mus-gold) 80%, var(--mus-ink)); }
        .mus-sep .m:last-child { text-align: left; }
        .mus-text .mus-sep .m { font-family: 'IBM Plex Sans Arabic', sans-serif !important; }
        .mus-text:not(.mus-full *) .mus-sep { height: 2.1em; }

        /* شاشة كاملة: سطر علوي (السورة والصفحة) وسطر سفلي (رجوع، الوقت، العدّاد، حفظ) */
        .mus-top { display: none; }
        .mus-full .mus-top {
          display: flex; flex-shrink: 0; justify-content: space-between; align-items: center;
          /* يتناسب مع طول الشاشة: أقصر وأصغر على الجوالات القصيرة */
          padding: clamp(4px, 1vh, 8px) clamp(12px, 3.4vw, 30px) 0; height: clamp(26px, 4.2vh, 34px);
          font-family: 'IBM Plex Sans Arabic', sans-serif; font-size: clamp(10.5px, 1.45vh, 12px); font-weight: 700; color: var(--mus-gold);
        }
        .mus-full .mus-top span { flex: 1; }
        .mus-full .mus-top span:last-child { text-align: left; }
        .mus-full .mus-top b { font-weight: 700; white-space: nowrap; }
        .mus-bar { display: none; }
        .mus-full .mus-bar {
          display: flex; flex-shrink: 0; align-items: center; gap: 8px; padding: 6px 10px 8px;
          border-top: 1px solid color-mix(in srgb, var(--mus-gold) 25%, transparent);
          font-family: 'IBM Plex Sans Arabic', sans-serif;
        }
        .mus-bar button { font-family: inherit; cursor: pointer; }
        .mus-bar .mb-x { width: 38px; height: 38px; border: 0; border-radius: 11px; background: none; color: var(--mus-gold); display: grid; place-items: center; flex-shrink: 0; }
        .mus-bar .mb-x svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
        .mus-bar .mb-t { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 10px; border: 1px solid color-mix(in srgb, var(--mus-gold) 35%, transparent); border-radius: 11px; background: none; color: var(--mus-ink); font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; direction: ltr; }
        .mus-bar .mb-t:disabled { opacity: 1; cursor: default; }
        .mus-bar .mb-t i { width: 7px; height: 7px; border-radius: 50%; background: var(--ink3, #94A3B8); }
        .mus-bar .mb-t.on i { background: var(--bad); }
        .mus-bar .mb-c { flex: 1; min-width: 0; text-align: center; font-size: 12.5px; font-weight: 700; color: var(--ink3, #64748B); white-space: nowrap; }
        .mus-bar .mb-c b { font-size: 15px; font-weight: 800; margin: 0 2px 0 3px; }
        .mus-bar .mb-c b.a { margin-inline-start: 10px; }
        .mus-bar .mb-c b.e { color: var(--bad); }
        .mus-bar .mb-c b.a { color: var(--warn); }
        /* شاشة الرصد: الدرجة، وعدد الأخطاء بالأحمر والتنبيهات بالبرتقالي بدون كلام */
        .mus-bar .mb-live { display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
        /* الدرجة شارة مصمتة، والأخطاء والتنبيهات أرقام ملوّنة بس، وجنب كل رقم حرف صغير (خ / ت) */
        .mus-bar .mb-live { gap: 12px; }
        .mus-bar .mb-live b { margin: 0 !important; display: inline-flex; align-items: baseline; font-variant-numeric: tabular-nums; }
        /* اللي ينطّ الرقم نفسه بس، مو المربع */
        .mus-bar .mb-live b i { font-style: normal; display: inline-block; animation: mbPop .3s ease-out; }
        @keyframes mbPop { 0% { transform: none; } 40% { transform: scale(1.07); } 100% { transform: none; } }
        .mus-bar .mb-live b.sc { min-width: 34px; height: 28px; padding: 0 9px; align-items: center; justify-content: center; border-radius: 8px; background: #0F7B45; color: #fff !important; font-size: 15px; transition: background-color .3s; }
        .mus-bar .mb-live b.sc.f { background: #B42318; }
        .mus-bar .mb-live b.e, .mus-bar .mb-live b.a { gap: 2px; font-size: 16px; font-weight: 800; }
        .mus-bar .mb-live b small { font-size: 10.5px; font-weight: 700; opacity: .8; margin-inline-start: 2px; }
        .mus-bar .mb-live b.e { color: #B42318 !important; }
        .mus-bar .mb-live b.a { color: #D99400 !important; }
        .mus-bar .mb-s { height: 38px; padding: 0 16px; border: 0; border-radius: 11px; background: var(--mus-gold); color: #fff; font-size: 14px; font-weight: 800; flex-shrink: 0; }
        .mus-bar .mb-s.ask { background: #1F7A4D; }

        .preview-workspace { max-width: 780px; margin-inline: auto; }
        .preview-setup { max-width: 780px; margin-inline: auto; }
        .preview-record-section { margin: 14px -16px -16px; overflow: hidden; border-radius: 0 0 16px 16px; }
        .preview-record-bar { padding: 9px 14px; background: #063954; color: #fff; font-size: 14px; font-weight: 800; }
        .preview-hizb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(94px, 1fr)); gap: 8px; padding: 12px 14px; background: var(--card); }
        .preview-hizb-option {
          min-height: 72px; padding: 8px 10px; border-radius: 11px; text-align: start; cursor: pointer;
          display: flex; flex-direction: column; align-items: flex-start; justify-content: space-between;
          color: var(--ink2); background: var(--muted-bg); border: 1.5px dashed var(--line2); font-family: inherit;
        }
        .preview-hizb-option.selected { color: var(--brand-ink); background: var(--brand-soft); border: 2px solid var(--brand-ink); box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand) 14%, transparent); }
        .preview-hizb-option.passed:not(.selected) { color: var(--good); background: var(--good-soft); border: 1.5px solid color-mix(in srgb, var(--good) 32%, transparent); }
        .preview-hizb-option b { font-size: 13px; }
        .preview-hizb-option strong { font-size: 18px; line-height: 1.15; }
        .preview-hizb-option small { font-size: 11px; font-weight: 700; }
        .preview-start-wrap { grid-column: 1 / -1; padding-top: 8px; border-top: 1px solid var(--line); }
        .preview-session-info { max-width: 780px; margin-inline: auto; padding: 10px 14px; }
        .preview-session-info b { display: block; color: var(--ink); font-size: 14px; }
        .preview-session-info small { color: var(--ink3); font-size: 12px; }

        .mus-pagination {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
          align-items: center;
          gap: 8px;
          padding: 10px;
          border-top: 1px solid var(--mus-line);
          background: color-mix(in srgb, var(--mus-gold) 8%, var(--mus-paper));
          font-family: 'IBM Plex Sans Arabic', sans-serif;
        }
        .mus-page-button {
          min-height: 46px; padding: 7px 12px; border-radius: 13px; border: 1px solid var(--mus-line);
          display: inline-flex; align-items: center; justify-content: center; gap: 7px;
          background: var(--mus-paper); color: var(--mus-ink); font-family: inherit;
          font-size: 13px; font-weight: 800; cursor: pointer;
        }
        .mus-page-button:hover:not(:disabled) { border-color: var(--mus-gold); background: color-mix(in srgb, var(--mus-gold) 15%, var(--mus-paper)); }
        .mus-page-button:disabled { opacity: .35; cursor: not-allowed; }
        .mus-page-button svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        .mus-progress { min-width: 62px; text-align: center; color: var(--mus-ink); }
        .mus-progress b { display: block; font-size: 13px; font-variant-numeric: tabular-nums; }
        .mus-progress small { display: block; margin-top: 1px; font-size: 10px; opacity: .65; }
        .mus-swipe-zone { touch-action: pan-y; }
        .mus-stage { position: relative; overflow: hidden; display: flex; flex-direction: column; }
        .mus-track { position: relative; display: flex; flex: 1; min-height: 0; will-change: transform; }
        .mus-track > .mus-text { flex: 1; min-width: 0; width: 100%; }
        .mus-ghost { position: absolute; inset: 0; pointer-events: none; }
        .mus-ghost.next { transform: translateX(-100%); }
        .mus-ghost.prev { transform: translateX(100%); }
        .mus-stage[data-turn="1"] .mus-text.fitting { opacity: 1; }
        .mus-pg { display: block; font-size: 10.5px; font-weight: 700; opacity: .8; line-height: 1.3; font-family: 'IBM Plex Sans Arabic', sans-serif; }
        .mus-session-end { padding: 8px 10px 10px; background: color-mix(in srgb, var(--mus-gold) 5%, var(--mus-paper)); }
        .mus-session-end button {
          width: 100%; min-height: 42px; border: 1px solid color-mix(in srgb, var(--bad) 24%, var(--mus-line));
          border-radius: 12px; background: transparent; color: var(--bad); font-family: 'IBM Plex Sans Arabic', sans-serif;
          font-size: 12px; font-weight: 800; cursor: pointer;
        }
        .finish-summary { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0; }
        .finish-summary div { padding: 10px; border-radius: 12px; background: var(--muted-bg); text-align: center; }
        .finish-summary b { display: block; color: var(--ink); font-size: 15px; }
        .finish-summary small { display: block; margin-top: 2px; color: var(--ink3); font-size: 10px; }

        .ms-seg:focus-visible { outline: 2px solid var(--brand-ink); outline-offset: 2px; border-radius: 4px; }

        .preview-sheet-backdrop { position: fixed; inset: 0; z-index: 65; background: rgba(15,27,45,.32); animation: ps-fade .22s ease-out; }
        @keyframes ps-fade { from { opacity: 0; } }
        @keyframes ps-up { from { transform: translateY(100%); } }
        .preview-sheet {
          position: fixed; right: 0; left: 0; bottom: 0; z-index: 66;
          max-height: 86dvh; overflow-y: auto; padding: 8px 14px calc(16px + env(safe-area-inset-bottom));
          border-radius: 24px 24px 0 0; background: var(--card); box-shadow: var(--shadow-lg);
          animation: ps-up .28s cubic-bezier(.2,.8,.2,1);
        }
        .preview-sheet .grab { width: 42px; height: 4px; border-radius: 99px; background: var(--line2); margin: 3px auto 12px; }
        .mark-sheet-head { text-align: center; margin-bottom: 12px; }
        .mark-sheet-head h3 { margin: 0; color: var(--ink); font-size: 16px; }
        .mark-sheet-head p { margin: 3px 0 0; color: var(--ink3); font-size: 12px; }
        .mark-action-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .mark-action {
          min-height: 76px; border: 0; border-radius: 16px; display: flex; flex-direction: column;
          align-items: center; justify-content: center; gap: 6px; font-family: inherit; font-size: 14px;
          font-weight: 800; cursor: pointer; color: #fff; transition: transform .12s ease, filter .12s ease;
          -webkit-tap-highlight-color: transparent;
        }
        .mark-action:active { transform: scale(.96); filter: brightness(.92); }
        .mark-action svg { width: 25px; height: 25px; }
        .mark-action.error { background: #A3242C; }
        .mark-action.alert { background: #B26B00; }
        .mark-secondary { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
        .mark-secondary .u-btn { flex: 1 1 150px; }
        .mark-delete-alert { background: var(--warn-soft); color: var(--warn); border-color: transparent; }
        /* نافذة التحديد: الكلمة نفسها بخط المصحف، وزرّين واضحين، والعلامات المسجلة سطر تحت */
        .mk { padding-top: 6px; }
        .mk-x { position: absolute; top: 12px; left: 12px; width: 34px; height: 34px; border: 0; border-radius: 50%; background: var(--card2); color: var(--ink2); display: grid; place-items: center; cursor: pointer; }
        .mk-x svg { width: 18px; height: 18px; }
        .mk-head { display: grid; justify-items: center; gap: 4px; margin: 2px 0 14px; }
        .mk-word { min-width: 92px; padding: 2px 18px 8px; border-radius: 14px; background: #FBF6E9; border: 1px solid #E8DDBF; color: #1f1a10; font-size: 40px; line-height: 1.6; text-align: center; }
        html.dark .mk-word { background: #10201B; border-color: #2C4438; color: #E8E2CE; }
        .mk-ayah { padding: 6px 14px; border-radius: 12px; background: var(--card2); color: var(--ink2); font-size: 13px; font-weight: 700; }
        .mk-head h3 { margin: 0; color: var(--ink3); font-size: 12.5px; font-weight: 700; }
        .mk-acts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        /* نافذة صغيرة فوق الكلمة: خطأ أو تنبيه، وإشعار صغير بعدها فيه تراجع */
        .mk-pop-bg { position: fixed; inset: 0; z-index: 79; }
        .mk-pop { position: fixed; z-index: 80; display: flex; gap: 5px; padding: 5px; border-radius: 14px; background: #1F2937; transform: translate(-50%, -100%); box-shadow: 0 10px 24px -8px rgba(0,0,0,.45); animation: mkPopIn .14s ease-out; }
        .mk-pop.below { transform: translate(-50%, 0); }
        .mk-pop { transition: opacity .16s ease, scale .16s ease; }
        .mk-pop.out { opacity: 0; scale: .94; pointer-events: none; }
        @keyframes mkPopIn { from { opacity: 0; scale: .92; } }
        .mk-pop, .mk-pop button, .mk-toast, .mk-toast * { font-family: "IBM Plex Sans Arabic", system-ui, sans-serif !important; }
        .mk-pop button { height: 38px; min-width: 64px; padding: 0 14px; border: 0; border-radius: 10px; color: #fff; font-size: 14.5px; font-weight: 800; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .mk-pop button:active { filter: brightness(1.12); }
        .mk-pop .e { background: #B42318; } .mk-pop .a { background: #B54708; } .mk-pop .x { min-width: 0; background: rgba(255,255,255,.12); }
        .mk-toast { position: fixed; z-index: 81; left: 50%; bottom: calc(env(safe-area-inset-bottom, 0px) + 56px); transform: translateX(-50%); display: flex; align-items: center; gap: 10px; padding: 5px 5px 5px 12px; border-radius: 99px; background: #1F2937; color: #fff; font-size: 12.5px; font-weight: 700; white-space: nowrap; animation: mkPopIn .16s ease-out; }
        .mk-toast button { height: 26px; padding: 0 11px; border: 0; border-radius: 99px; background: rgba(255,255,255,.16); color: #fff; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
        .mk-act { --c: #C0342A; min-height: 92px; border: 1.5px solid color-mix(in srgb, var(--c) 30%, var(--card)); border-radius: 18px; background: color-mix(in srgb, var(--c) 7%, var(--card));
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: transform .12s ease, background-color .15s ease; }
        .mk-act.a { --c: #C77A0A; }
        .mk-act:active { transform: scale(.97); background: color-mix(in srgb, var(--c) 15%, var(--card)); }
        .mk-act i { width: 36px; height: 36px; border-radius: 50%; background: var(--c); color: #fff; display: grid; place-items: center; margin-bottom: 2px; }
        .mk-act i svg { width: 20px; height: 20px; }
        .mk-act b { font-size: 15.5px; font-weight: 800; color: var(--c); }
        .mk-act small { font-size: 11px; font-weight: 600; color: var(--ink3); }
        .mk-has { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 12px; padding: 10px 12px; border-radius: 14px; background: var(--card2); font-size: 12.5px; font-weight: 600; color: var(--ink2); }
        .mk-has > span { flex: 1 1 100%; }
        .mk-has b.e, .mk-has button.e { color: #C0342A; } .mk-has b.a, .mk-has button.a { color: #B86A0B; }
        .mk-has button { height: 32px; padding: 0 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--ink2); font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
        /* شاشة كاملة بلا تمرير (المسمّع والمشرف) — على نمط مصحف المحراب */
        .mushaf-card.mus-full {
          position: fixed; inset: 0; z-index: 60; height: 100vh; height: 100dvh; max-width: none; margin: 0;
          border: 0; border-radius: 0; box-shadow: none;
          padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
        }
        .mus-full .mus-band {
          flex-shrink: 0; min-height: 46px; padding: 4px 104px 0 96px;
          background: transparent; color: var(--mus-gold); border-bottom: 0;
        }
        .mus-full .mus-band .mus-sura { font-size: 14px; color: var(--mus-gold); }
        .mus-full .mus-band .mus-orn { font-size: 11px; }
        .mus-exit {
          position: absolute; right: 4px; top: 50%; transform: translateY(-50%);
          width: 40px; height: 40px; border: 0; border-radius: 12px; background: none;
          color: var(--mus-gold); display: grid; place-items: center; cursor: pointer;
        }
        .mus-exit:active { background: color-mix(in srgb, var(--mus-gold) 16%, transparent); }
        .mus-exit svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
        .mus-full .mus-band-timer { right: 44px; padding: 0; background: none; border: 0; box-shadow: none; }
        .mus-full .mus-band-timer button:disabled { display: none; }
        .mus-full .mus-band-timer time { min-width: 0; color: var(--mus-gold); font-size: 13px; }
        .mus-full .mus-band-counts { left: 64px; flex-direction: column; align-items: flex-end; gap: 0; }
        .mus-band-save { display: none; }
        .mus-full .mus-band-save {
          display: block; position: absolute; left: 6px; top: 50%; transform: translateY(-50%);
          min-width: 52px; height: 30px; padding: 0 10px; border: 0; border-radius: 9px;
          background: var(--mus-gold); color: #fff; font-family: 'IBM Plex Sans Arabic', sans-serif; font-size: 13px; font-weight: 800; cursor: pointer;
        }
        .mus-full .mus-band-save.ask { background: #1F7A4D; }
        .mus-full .mus-session-end { display: none !important; }
        .mus-full .mus-band { min-height: 38px !important; padding: 2px 100px 0 112px !important; }
        .mus-full .mus-band-center { flex-direction: row; align-items: baseline; gap: 6px; }
        .mus-full .mus-band .mus-orn { display: none; }
        .mus-full .mus-pg { display: inline; font-size: 11px; }
        .mus-full .mus-band-count { padding: 0; border: 0; background: none; font-size: 11px; line-height: 1.35; }
        .mus-full .mus-band-count.error { color: var(--bad); }
        .mus-full .mus-band-count.alert { color: var(--warn); }
        .mus-full .mus-stage { flex: 1; min-height: 0; }
        .mus-full .mus-text {
          flex: 1; min-height: 0; overflow: hidden; padding: 2px clamp(8px, 2.6vw, 28px);
          display: flex; flex-direction: column; justify-content: center; line-height: var(--lh, 1.75);
        }
        .mus-full .mus-text > * { height: var(--lh); line-height: var(--lh); min-height: 0; flex-shrink: 0; margin-top: 0; margin-bottom: 0; }
        .mus-full .mus-text > .mus-sep { height: calc(var(--lh) * .8); margin: calc(var(--lh) * .1) 2px; line-height: 1.3; padding: 1.5px; }
        .mus-full .mus-sep .in { padding: 2px 0; }
        .mus-full .mus-pagination { flex-shrink: 0; padding: 2px 8px 6px; border-top: 0; background: transparent; }
        .mus-full .mus-page-button { min-height: 40px; border: 0; background: none; color: var(--mus-gold); }
        .mus-full .mus-progress { color: var(--mus-gold); }
        .mus-session-end.save { display: flex; gap: 8px; }
        .mus-session-end.save button { color: #fff; background: var(--mus-gold); border-color: var(--mus-gold); font-size: 14px; }
        .mus-session-end.save button.ask { background: #1F7A4D; border-color: #1F7A4D; }
        .mus-full .mus-session-end { flex-shrink: 0; padding: 0 10px 8px; background: transparent; }
        @media (min-width: 768px) {
          .preview-sheet { right: auto; left: 50%; width: min(520px, calc(100vw - 32px)); translate: -50% 0; }
        }
        @media (max-width: 520px) {
          .mus-band { padding: 8px 122px 8px 102px; }
          .mus-band .mus-sura { font-size: 14px; }
          .mus-band-timer { right: 6px; }
          .mus-band-counts { left: 6px; gap: 3px; }
          .mus-band-timer time { min-width: 42px; font-size: 13px; }
          .mus-band-timer button { width: 27px; height: 27px; min-width: 27px; min-height: 27px; }
          .mus-band-count { padding: 1px 6px; font-size: 9px; }
          .mus-page-button { padding-inline: 8px; }
        }
      ` }} />

      {!isReciterPreview && (
        <div className="u-top">
          <div>
            <div className="u-sub">شكل تجريبي · لا يحفظ شيئاً</div>
            <h1>تسميع على المصحف</h1>
          </div>
        </div>
      )}

      {sessionError && <div className="u-note bad" style={{ marginBottom: 12 }}>{sessionError}</div>}
      {savedResult && !sessionStarted && <div className="u-note ok" style={{ marginBottom: 12 }}>{savedResult}</div>}

      {isReciterPreview && sessionStarted ? null : (
        <div className="u-card preview-setup">
          {isSessionViewer ? (
          <div style={{ textAlign: 'center' }}>
            {studentsLoading ? (
              <div className="u-muted" style={{ padding: 12 }}>جاري استعادة الجلسة الحالية…</div>
            ) : (
              <>
                <div className="u-note warn">ابدأ جلسة التسميع العادية أولاً، ثم افتح المصحف من زر «استعراض المصحف».</div>
                <button className="u-btn u-btn-p" onClick={() => router.push(recordPath)}>العودة إلى رصد التسميع</button>
              </>
            )}
          </div>
        ) : isReciterPreview && setupMissing ? (
          <div style={{ textAlign: 'center' }}>
            <div className="u-note warn">اختر اللجنة واكتب اسم المسمّع أولاً لعرض طلابها.</div>
            <button className="u-btn u-btn-p" onClick={() => router.push('/reciter')}>فتح إعدادات المسمّع</button>
          </div>
        ) : isReciterPreview && studentsLoading ? (
          <div className="u-muted" style={{ textAlign: 'center', padding: 12 }}>جاري تحميل طلاب اللجنة…</div>
        ) : isReciterPreview && studentsError ? (
          <div className="u-note bad">{studentsError}</div>
        ) : isReciterPreview && previewStudents.length === 0 ? (
          <div className="u-empty">لا يوجد طلاب نشطون في اللجنة المحددة.</div>
          ) : isReciterPreview ? (
            <>
              <div className="u-field">
                <label>الطالب</label>
                <select
                  className="u-input"
                  value={selectedStudentId}
                  onChange={(event) => changePreviewStudent(Number(event.target.value))}
                >
                  {previewStudents.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}{student.circleName ? ` — ${student.circleName}` : ''}{student.assigned.length === 0 ? ' — بدون أحزاب' : ''}
                    </option>
                  ))}
                </select>
              </div>
              {selectedStudent && availableHizbs.length === 0 ? (
                <div className="u-note warn" style={{ marginBottom: 0 }}>لا توجد أحزاب مسجلة لهذا الطالب.</div>
              ) : (
                <div className="preview-record-section">
                  <div className="preview-record-bar">الأحزاب المحددة</div>
                  <div className="preview-hizb-grid">
                    {availableHizbs.map((number) => {
                      const passed = Boolean(selectedStudent && !selectedStudent.remaining.includes(number));
                      const selected = hizb === number;
                      return (
                        <button
                          key={number}
                          type="button"
                          className={`preview-hizb-option${selected ? ' selected' : ''}${passed ? ' passed' : ''}`}
                          onClick={() => changeHizb(number)}
                        >
                          <b>الحزب {toArabicDigits(number)}</b>
                          <strong>{passed ? '✓' : '—'}</strong>
                          <small>{selected ? 'محدّد ✓' : passed ? 'مجتاز' : 'رصد'}</small>
                        </button>
                      );
                    })}
                    <div className="preview-start-wrap">
                      <button
                        type="button"
                        className="u-btn u-btn-p lg w"
                        onClick={startPreviewSession}
                        disabled={!previewReady || loading || Boolean(error) || startingSession}
                      >
                        {startingSession ? 'جاري بدء الجلسة…' : loading ? 'جاري تجهيز المصحف…' : `بدء التسميع — الحزب ${toArabicDigits(hizb)}`}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="u-field" style={{ marginBottom: 0 }}>
                <label>الحزب المسموع</label>
                <select className="u-input" value={hizb} onChange={(event) => changeHizb(Number(event.target.value))}>
                  {Array.from({ length: 60 }, (_, index) => index + 1).map((number) => (
                    <option key={number} value={number}>الحزب {toArabicDigits(number)}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button className="u-btn u-btn-g sm" onClick={resetAll} disabled={marks.length === 0}>مسح جميع العلامات</button>
                <button className="u-btn u-btn-s sm" onClick={() => setShowJson(true)} disabled={marks.length === 0}>عرض البيانات (JSON)</button>
                <div style={{ width: '100%', color: 'var(--ink3)', fontSize: 12 }}>اضغط على الآية لتسجيل خطأ أو تنبيه</div>
              </div>
            </>
          )}
        </div>
      )}

      {showMushaf && loading && (
        <div className="u-card" style={{ padding: 60, textAlign: 'center', color: 'var(--ink2)' }}>
          جاري تحميل الحزب…
        </div>
      )}
      {showMushaf && error && (
        <div className="u-card" style={{ padding: 40, textAlign: 'center', color: 'var(--bad)' }}>
          {error}
        </div>
      )}

      {showMushaf && !loading && !error && page && (
        <div
          className={`mushaf-card preview-workspace mus-swipe-zone${isReciterPreview ? ' mus-full' : ''}${viewerMode ? ' mus-viewer' : ''}`}
          ref={mushafCardRef}
          onPointerDown={handleSwipeStart}
          onPointerMove={handleSwipeMove}
          onPointerUp={handleSwipeEnd}
          onPointerCancel={() => { if (swipeRef.current.moved) dragTo(0, true); swipeRef.current.moved = false; }}
        >
          {isReciterPreview ? (
            /* فوق: السورة والصفحة فقط (مثل المحراب وآية) */
            <div className="mus-top">
              <span>{toArabicDigits(page.pageNumber)}</span>
              <b>الحزب {toArabicDigits(hizb)} · <span dir="ltr">{toArabicDigits(pageIndex + 1)}/{toArabicDigits(pages.length || 1)}</span></b>
              <span>سورة {page.primarySurah.name}</span>
            </div>
          ) : (
            <div className="mus-band">
              {isReciterPreview && (
                <button
                  type="button"
                  className="mus-exit"
                  aria-label={viewerMode ? 'العودة للرصد' : 'إنهاء الجلسة'}
                  onClick={() => { if (viewerMode) backToRecord(); else setFinishConfirmOpen(true); }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                </button>
              )}
              <div className={`mus-band-timer ${timerRunning ? 'running' : ''}`} aria-label="مؤقت التسميع">
                <button
                  type="button"
                  className="primary"
                  onClick={() => { if (!viewerMode) setTimerRunning((running) => !running); }}
                  disabled={viewerMode}
                  aria-label={viewerMode ? 'مؤقت الجلسة العادية' : timerRunning ? 'إيقاف مؤقت التسميع مؤقتاً' : 'بدء مؤقت التسميع'}
                  title={viewerMode ? 'يُدار المؤقت من جلسة الرصد' : timerRunning ? 'إيقاف مؤقت' : 'بدء'}
                >
                  {timerRunning ? (
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z" /></svg>
                  )}
                </button>
                <time>{formattedTime}</time>
              </div>
              <div className="mus-band-center">
                <div className="mus-band-title">
                  <span className="mus-orn">۞</span>
                  <span className="mus-sura">سورة {page.primarySurah.name}</span>
                  <span className="mus-orn">۞</span>
                </div>
                <small className="mus-pg">ص {toArabicDigits(page.pageNumber)} · {toArabicDigits(pageIndex + 1)}/{toArabicDigits(pages.length || 1)}</small>
              </div>
              <div className="mus-band-counts" aria-label="عداد العلامات">
                <span className="mus-band-count error">{toArabicDigits(errorCount)} خطأ</span>
                <span className="mus-band-count alert">{toArabicDigits(alertCount)} تنبيه</span>
              </div>
              {isReciterPreview && (
                /* زر الحفظ في الترويسة نفسها حتى تاخذ الصفحة الشاشة كلها مثل المحراب */
                <button
                  type="button"
                  className={`mus-band-save${confirmSave ? ' ask' : ''}`}
                  onClick={() => {
                    if (!viewerMode) { setFinishConfirmOpen(true); return; }
                    if (!confirmSave) { setConfirmSave(true); setTimeout(() => setConfirmSave(false), 3500); return; }
                    finishFromMushaf();
                  }}
                >
                  {viewerMode ? (confirmSave ? 'تأكيد' : 'حفظ') : 'إنهاء'}
                </button>
              )}
            </div>
  
          )}
          <div className="mus-stage" ref={stageRef}>
            <div className="mus-track" ref={trackRef}>
                {prevPage && (
                  <div ref={prevTextRef} className="mus-text mus-ghost prev" aria-hidden="true" style={{ fontFamily: `"${qcfFamily(prevPage.pageNumber)}", 'Amiri Quran', serif`, ...fitStyle(prevPage) }}>
                    {renderLines(prevPage, false)}
                  </div>
                )}
              <div
                className={`mus-text ${fitReady ? 'ready' : 'fitting'}`}
                ref={mushafTextRef}
                style={{ fontFamily: pageFontFamily, ...fitStyle(page) }}
              >
                {renderLines(page, true)}
              </div>
                {nextPage && (
                  <div ref={nextTextRef} className="mus-text mus-ghost next" aria-hidden="true" style={{ fontFamily: `"${qcfFamily(nextPage.pageNumber)}", 'Amiri Quran', serif`, ...fitStyle(nextPage) }}>
                    {renderLines(nextPage, false)}
                  </div>
                )}
            </div>
          </div>
          {isReciterPreview && (
            /* تحت: رجوع · الوقت · الأخطاء والتنبيهات · حفظ */
            <div className="mus-bar">
              <button type="button" className="mb-x" aria-label={viewerMode ? 'العودة للرصد' : 'إنهاء الجلسة'}
                onClick={() => { if (viewerMode) backToRecord(); else setFinishConfirmOpen(true); }}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
              <button type="button" className={`mb-t${timerRunning ? ' on' : ''}`} disabled={viewerMode}
                onClick={() => { if (!viewerMode) setTimerRunning((r) => !r); }} aria-label="مؤقت التسميع">
                <i />{formattedTime}
              </button>
              {liveScore ? (
                <span className="mb-c mb-live">
                  <b className={`sc${liveScore.fail ? ' f' : ''}`}><i key={`s${liveScore.s}`}>{liveScore.s}</i><small>د</small></b>
                  <b className="e" title="الأخطاء"><i key={`e${errorCount}`}>{errorCount}</i><small>خ</small></b>
                  <b className="a" title="التنبيهات"><i key={`a${alertCount}`}>{alertCount}</i><small>ت</small></b>
                </span>
              ) : (
                <span className="mb-c">
                  <b className="e">{toArabicDigits(errorCount)}</b> خطأ
                  <b className="a">{toArabicDigits(alertCount)}</b> تنبيه
                </span>
              )}
              <button type="button" className={`mb-s${confirmSave ? ' ask' : ''}`}
                onClick={() => {
                  if (!viewerMode) { setFinishConfirmOpen(true); return; }
                  if (!confirmSave) { setConfirmSave(true); setTimeout(() => setConfirmSave(false), 3500); return; }
                  finishFromMushaf();
                }}>
                {viewerMode ? (confirmSave ? 'تأكيد الحفظ' : 'حفظ الحزب') : 'إنهاء'}
              </button>
            </div>
          )}
          {isReciterPreview && !viewerMode && (
            <div className="mus-session-end">
              <button type="button" onClick={() => setFinishConfirmOpen(true)}>إنهاء الجلسة</button>
            </div>
          )}
          {viewerMode && (
            <div className="mus-session-end save">
              {/* حفظ الحزب من المصحف مباشرة: ضغطة ثم تأكيد، ويرجع للرصد ويحفظ ويعرض النتيجة */}
              <button
                type="button"
                className={confirmSave ? 'ask' : ''}
                onClick={() => {
                  if (!confirmSave) { setConfirmSave(true); setTimeout(() => setConfirmSave(false), 3500); return; }
                  finishFromMushaf();
                }}
              >
                {confirmSave ? 'اضغط للتأكيد · حفظ الحزب' : 'حفظ الحزب'}
              </button>
            </div>
          )}
        </div>
      )}

      {embed && popView && (
        <>
          {!popView.out && <div className="mk-pop-bg" onClick={() => setSheetFor(null)} />}
          <div
            className={`mk-pop${popView.below ? ' below' : ''}${popView.out ? ' out' : ''}`}
            role="dialog"
            aria-label="تسجيل على الكلمة"
            style={{ left: Math.min(Math.max(popView.x, 96), (typeof window !== 'undefined' ? window.innerWidth : 400) - 96), top: popView.y }}
          >
            <button type="button" className="e" onClick={() => addMark('error')}>خطأ</button>
            <button type="button" className="a" onClick={() => addMark('alert')}>تنبيه</button>
            {activeAyahMarks.length > 0 && <button type="button" className="x" onClick={clearAyahMarks}>مسح</button>}
          </div>
        </>
      )}

      {embed && toast && (
        <div className="mk-toast" role="status" key={toast.at}>
          <span>تم تسجيل {toast.type === 'error' ? 'خطأ' : 'تنبيه'}</span>
          <button type="button" onClick={() => undoMark(toast.id)}>تراجع</button>
        </div>
      )}

      {sheetFor && !(embed && popAt) && (
        <>
          <div className="preview-sheet-backdrop" onClick={() => setSheetFor(null)} />
          <section className="preview-sheet mk" role="dialog" aria-modal="true" aria-labelledby="mark-sheet-title">
            <div className="grab" />
            <button type="button" className="mk-x" onClick={() => setSheetFor(null)} aria-label="إغلاق">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" /></svg>
            </button>
            <div className="mk-head">
              {sheetWord
                ? <span className="mk-word" style={{ fontFamily: `"${sheetWord.fam}"` }}>{sheetWord.code}</span>
                : <span className="mk-ayah">الآية كاملة</span>}
              <h3 id="mark-sheet-title">سورة {sheetMeta?.surahName} · الآية {toArabicDigits(sheetFor.ayah)}</h3>
            </div>
            <div className="mk-acts">
              <button type="button" className="mk-act e" onClick={() => addMark('error')}>
                <i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="M17 7 7 17M7 7l10 10" strokeLinecap="round" /></svg></i>
                <b>خطأ</b>
                {sheetDeduct && <small>−{toArabicDigits(sheetDeduct.e)} من الدرجة</small>}
              </button>
              <button type="button" className="mk-act a" onClick={() => addMark('alert')}>
                <i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="M12 7v6m0 4h.01" strokeLinecap="round" /></svg></i>
                <b>تنبيه</b>
                {sheetDeduct && <small>−{toArabicDigits(sheetDeduct.a)} من الدرجة</small>}
              </button>
            </div>
            {activeAyahMarks.length > 0 && (
              <div className="mk-has">
                <span>
                  مسجّل هنا:
                  {activeErrorMarks > 0 && <b className="e"> {toArabicDigits(activeErrorMarks)} خطأ</b>}
                  {activeErrorMarks > 0 && activeAlertMarks > 0 && '،'}
                  {activeAlertMarks > 0 && <b className="a"> {toArabicDigits(activeAlertMarks)} تنبيه</b>}
                </span>
                {activeErrorMarks > 0 && <button type="button" className="e" onClick={() => removeLastMarkOfType('error')}>حذف خطأ</button>}
                {activeAlertMarks > 0 && <button type="button" className="a" onClick={() => removeLastMarkOfType('alert')}>حذف تنبيه</button>}
                {activeAyahMarks.length > 1 && <button type="button" onClick={clearAyahMarks}>مسح الكل</button>}
              </div>
            )}
          </section>
        </>
      )}

      {showJson && (
        <>
          <div className="preview-sheet-backdrop" onClick={() => setShowJson(false)} />
          <section className="preview-sheet" role="dialog" aria-modal="true" aria-labelledby="json-sheet-title">
            <div className="grab" />
            <h3 id="json-sheet-title" style={{ textAlign: 'center', fontSize: 15, margin: '0 0 12px', fontWeight: 700 }}>
              بيانات العلامات (ستُحفظ مع الجلسة لاحقاً)
            </h3>
            <pre style={{
              background: 'var(--muted-bg)', padding: 12, borderRadius: 10, fontSize: 12,
              direction: 'ltr', textAlign: 'left', overflow: 'auto', maxHeight: '55vh', margin: 0,
              fontFamily: 'ui-monospace, SFMono-Regular, monospace'
            }}>
              {JSON.stringify(
                {
                  student: isReciterPreview && selectedStudent
                    ? { id: selectedStudent.id, name: selectedStudent.name }
                    : undefined,
                  hizb,
                  totals: { errors: errorCount, alerts: alertCount },
                  marks: marks.map(({ surah, ayah, type }) => ({ surah, ayah, type }))
                },
                null,
                2
              )}
            </pre>
            <button className="u-btn u-btn-p w" onClick={() => setShowJson(false)} style={{ marginTop: 12 }}>
              إغلاق
            </button>
          </section>
        </>
      )}

      {finishConfirmOpen && (
        <>
          <div className="preview-sheet-backdrop" onClick={() => setFinishConfirmOpen(false)} />
          <section className="preview-sheet" role="dialog" aria-modal="true" aria-labelledby="finish-sheet-title">
            <div className="grab" />
            <div className="mark-sheet-head">
              <h3 id="finish-sheet-title">إنهاء جلسة {selectedStudent?.name}</h3>
              <p>الحزب {toArabicDigits(hizb)} · ستُحفظ الدرجة والمدة ومواضع العلامات</p>
            </div>
            <div className="finish-summary">
              <div><b>{formattedTime}</b><small>المدة</small></div>
              <div><b>{toArabicDigits(errorCount)} / {toArabicDigits(alertCount)}</b><small>خطأ / تنبيه</small></div>
            </div>
            <div className="mark-secondary">
              <button className="u-btn u-btn-ok" onClick={finishPreviewSession} disabled={savingSession}>
                {savingSession ? 'جاري الحفظ…' : 'إنهاء وحفظ'}
              </button>
              <button className="u-btn u-btn-g" onClick={() => setFinishConfirmOpen(false)} disabled={savingSession}>متابعة التسميع</button>
              <button className="u-btn u-btn-bad" onClick={cancelPreviewSession} disabled={savingSession}>إلغاء الجلسة دون اعتماد</button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function getOrSetDeviceTag(): string {
  try {
    let tag = localStorage.getItem('sard_device_tag');
    if (!tag) {
      tag = `dev_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('sard_device_tag', tag);
    }
    return tag;
  } catch {
    return 'dev_anon';
  }
}
