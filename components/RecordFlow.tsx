'use client';
import { useSessionHeartbeat } from '@/lib/useSessionHeartbeat';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import SelectMenu from '@/components/SelectMenu';
import Link from 'next/link';
import { withViewTransition } from '@/lib/viewTransition';
import { pagesForHizb } from '@/lib/hizbPages';
import MushafPeekSheet from '@/components/MushafPeekSheet';

// أول ما يبدأ التسميع: نسخّن صفحات هذا الحزب وخطوطه بالخلفية فقط، فيفتح المصحف فورًا
function warmHizb(hizb: number) {
  try {
    const idle = (window as any).requestIdleCallback || ((fn: () => void) => setTimeout(fn, 300));
    idle(() => {
      for (const p of pagesForHizb(hizb)) {
        fetch(`/data/mushaf/page-${p}.json`).catch(() => {});
        fetch(`https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4/woff2/p${p}.woff2`, { mode: 'cors' }).catch(() => {});
      }
    });
  } catch {}
}

type AttendanceStatus = 'present' | 'absent' | 'unset';

type HizbResult = {
  sessionId: number;
  score: number;
  passed: boolean;
  errors: number;
  alerts: number;
  reciterName?: string;
  startedAt?: string;
  durationSeconds?: number | null;
  editedBy?: string | null;
  editedAt?: string | null;
};

type Student = {
  id: number;
  name: string;
  level: string | null;
  circleName?: string | null;
  assigned?: number[];
  recited?: number[];
  remaining: number[];
  memorized: number;
  target: number;
  hizbResults?: Record<number, HizbResult>;
  attendanceStatus?: AttendanceStatus;
  attendedAt?: string | null;
  activeSession?: {
    id: number;
    hizbNumber: number;
    reciterName: string;
    deviceTag: string | null;
    startedAt: string;
  } | null;
};

type ActiveSession = {
  id: number;
  startedAt: string;
  studentId: number;
  hizbNumber: number;
};

type MushafMark = {
  id?: string;
  w?: string;
  surah: number;
  ayah: number;
  type: 'error' | 'alert';
};

type PersistedActiveSession = {
  sessionId: number;
  studentId: number;
  studentName?: string;
  studentLevel?: string | null;
  committeeId?: number;
  hizbNumber: number;
  startedAt: string;
  errors: number;
  alerts: number;
  pausedMs: number;
  isPaused: boolean;
  pausedAt: number | null;
  notes: string;
  actionHistory: ('err' | 'alt')[];
  marks?: MushafMark[];
  reciterName?: string;
};

type SavedResult = {
  text: string;
  score: number;
  passed: boolean;
  studentId: number;
  studentName: string;
  hizbNumber: number;
  notes?: string;
  queued?: boolean; // انحفظ في الجوال وينتظر النت
};

// Last student list per URL, so returning to the tab shows it at once while it refreshes.
const studentsCache = new Map<string, any[]>();

const ACTIVE_SESSION_STORAGE_KEY = 'rasd_active_session';
// تسميع انتهى والنت طايح: يُحفظ هنا ويُرفع تلقائيًا أول ما يرجع النت.
const PENDING_ENDS_KEY = 'sard_pending_ends';
type PendingEnd = { sessionId: number; studentId: number; studentName: string; hizbNumber: number; body: Record<string, unknown>; at: number };
function readPending(): PendingEnd[] {
  try { const v = JSON.parse(localStorage.getItem(PENDING_ENDS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writePending(list: PendingEnd[]) {
  try { if (list.length) localStorage.setItem(PENDING_ENDS_KEY, JSON.stringify(list)); else localStorage.removeItem(PENDING_ENDS_KEY); } catch {}
}
const SESSION_NOTES_STORAGE_KEY = 'sard_session_notes';
const QUICK_NOTE_TAGS = [
  'تردد في المتشابهات',
  'أحكام التجويد',
  'حفظ متقن',
  'يحتاج مراجعة'
];

type Grading = { total: number; pass: number; errDeduct: number; alertDeduct: number; unreadScore?: number };
const GRADING_KEY = 'rasd_grading';
const DEFAULT_GRADING: Grading = { total: 100, pass: 60, errDeduct: 2, alertDeduct: 1 };
const scoreOf = (g: Grading, errors: number, alerts: number) => Math.max(0, g.total - errors * g.errDeduct - alerts * g.alertDeduct);
function cachedGrading(): Grading {
  try {
    const g = JSON.parse(localStorage.getItem(GRADING_KEY) || 'null');
    if (g && [g.total, g.pass, g.errDeduct, g.alertDeduct].every((n) => typeof n === 'number')) return g;
  } catch {}
  return DEFAULT_GRADING;
}
/** Students (by id) who get a trial of the new recording screen, and which one. */
// شاشة الرصد الجديدة (مع المصحف تحتها) صارت لكل الطلاب
const RX_TRIAL = 1 as const;
const RX_OK = '#0F7B45';
const RX_BAD = '#B42318';
const toAr = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
const ABSENT_MARK = 'غائب في التحضير';
const absentMsg = (name: string) => `${name} ${ABSENT_MARK}، فلا يمكن تسميعه`;

export default function RecordFlow({
  committeeId,
  defaultReciterName,
  committeeIdRequired = false,
  committeesForReciter = [],
  committeeName,
  mushafHref
}: {
  mushafHref?: string;
  committeeName?: string;
  committeeId?: number;
  defaultReciterName?: string;
  committeeIdRequired?: boolean;
  committeesForReciter?: { id: number; name: string }[];
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loaded, setLoaded] = useState(false);
  // The list fades in only when it first arrives from the network.
  const [listFresh, setListFresh] = useState(true);
  const [resShown, setResShown] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [chosenCommittee, setChosenCommittee] = useState<number | undefined>(committeeId);
  const [reciterName, setReciterName] = useState(defaultReciterName || '');
  const [q, setQ] = useState('');
  const [attendanceFilter, setAttendanceFilter] = useState<'all' | 'present'>('all');
  const [selected, setSelected] = useState<Student | null>(null);
  const [chosenHizb, setChosenHizb] = useState<number | null>(null);
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [errors, setErrors] = useState(0);
  const [alerts, setAlerts] = useState(0);
  const [actionHistory, setActionHistory] = useState<('err' | 'alt')[]>([]);
  const [mushafMarks, setMushafMarks] = useState<MushafMark[]>([]);
  const [pausedMs, setPausedMs] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [pulse, setPulse] = useState(false);
  const [errorFlash, setErrorFlash] = useState(false);
  const [tick, setTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // The floating notice hides itself after a few seconds (tap closes it sooner).
  useEffect(() => {
    if (!errorMsg) return;
    const t = setTimeout(() => setErrorMsg(null), 5000);
    return () => clearTimeout(t);
  }, [errorMsg]);
  const [savedResult, setSavedResult] = useState<SavedResult | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [starting, setStarting] = useState(false);
  const [savingEnd, setSavingEnd] = useState(false);
  const [savingCancel, setSavingCancel] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [editingRecordedHizb, setEditingRecordedHizb] = useState<{
    hizbNumber: number;
    sessionId: number;
    errors: number;
    alerts: number;
    res: HizbResult;
  } | null>(null);
  const [savingRecordedEdit, setSavingRecordedEdit] = useState(false);
  const [edOut, setEdOut] = useState(false);
  const closeEdit = () => { setEdOut(true); setTimeout(() => { setEditingRecordedHizb(null); setEdOut(false); }, 220); };

  const hizbCardRef = useRef<HTMLDivElement | null>(null);
  const restoredOnceRef = useRef(false);

  // خصم الخطأ والتنبيه وحد الرسوب من الإعدادات؛ آخر قيم تنحفظ في الجوال عشان تشتغل بدون نت
  const [grading, setGrading] = useState<Grading>(DEFAULT_GRADING);
  useEffect(() => {
    setGrading(cachedGrading());
    fetch('/api/grading', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((g) => {
        if (!g || typeof g.total !== 'number') return;
        const next: Grading = { total: g.total, pass: g.pass, errDeduct: g.errDeduct, alertDeduct: g.alertDeduct, unreadScore: g.unreadScore };
        setGrading(next);
        try { localStorage.setItem(GRADING_KEY, JSON.stringify(next)); } catch {}
      })
      .catch(() => {});
  }, []);

  // شاشة التسميع ثابتة بلا تمرير (الصفحة تنقفل ما دامت الجلسة مفتوحة)
  const recordingScreen = Boolean(active && selected);
  const rxRef = useRef<HTMLDivElement>(null);
  // تجربة شاشة الرصد الجديدة على طلاب محددين (موقع التجربة)، والباقي على الشاشة الحالية.
  // ١: العدّادات صفوف، ٢: العدّادات بطاقتين
  const rxTrial = selected ? RX_TRIAL : undefined;
  // المصحف الحقيقي تحت الشاشة: مفتوح أو طرفه بس
  const [mushafOpen, setMushafOpen] = useState(false);
  const [pkFree, setPkFree] = useState(160);
  useEffect(() => {
    if (!recordingScreen) return;
    const root = document.documentElement;
    root.classList.add('rx-lock');
    window.scrollTo(0, 0);
    // طرف المصحف ياخذ المساحة الفاضية تحت الأزرار (مع فراغ ٢٤px)
    const fit = () => {
      const el = rxRef.current;
      if (!el || el.classList.contains('away')) return;
      const vh = window.visualViewport?.height || window.innerHeight;
      // offsetTop/offsetHeight: بلا أثر حركة الدخول
      let top = 0;
      for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
      // فراغ بين زر الحفظ ولسان «فتح المصحف» (اللسان طوله ٣٠)
      const free = vh - (top + el.offsetHeight - window.scrollY) - 44;
      setPkFree(Math.round(Math.min(vh * 0.6, free)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (rxRef.current) ro.observe(rxRef.current);
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    return () => {
      root.classList.remove('rx-lock');
      setMushafOpen(false);
      ro.disconnect();
      window.removeEventListener('resize', fit);
      window.visualViewport?.removeEventListener('resize', fit);
    };
  }, [recordingScreen]);

  // Sync props when parent updates committeeId or defaultReciterName
  useEffect(() => {
    if (committeeId && !active) {
      setChosenCommittee(committeeId);
    }
  }, [committeeId, active]);

  useEffect(() => {
    if (defaultReciterName) {
      setReciterName(defaultReciterName);
    }
  }, [defaultReciterName]);

  useEffect(() => {
    const iv = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(iv);
  }, []);

  const liveCommitteeId = chosenCommittee;

  // لجنة المتبقين: اللي يخلّص يبقى ظاهر لين «تحديث»
  const keepRef = useRef<number[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const loadStudents = useCallback(async (cId?: number, fresh = false): Promise<Student[]> => {
    const targetCommittee = cId ?? liveCommitteeId;
    if (!targetCommittee && committeeIdRequired) return [];
    const url = committeeIdRequired
      ? `/api/students/for-record?committeeId=${targetCommittee}`
      : `/api/students/for-record`;
    const keep = targetCommittee === -1 && !fresh && keepRef.current.length ? `&keep=${keepRef.current.join(',')}` : '';
    try {
      const r = await fetch(url + keep, { cache: 'no-store' });
      const d = await r.json();
      const list: Student[] = d.students || [];
      if (targetCommittee === -1) keepRef.current = list.map((s) => s.id);
      setStudents(list);
      setLoaded(true);
      studentsCache.set(url, list);
      return list;
    } catch {
      return [];
    }
  }, [liveCommitteeId, committeeIdRequired]);

  useLayoutEffect(() => {
    if (committeeIdRequired && !liveCommitteeId) return;
    const url = committeeIdRequired ? `/api/students/for-record?committeeId=${liveCommitteeId}` : `/api/students/for-record`;
    const hit = studentsCache.get(url);
    if (hit) { setStudents(hit as Student[]); setLoaded(true); setListFresh(false); }
  }, [liveCommitteeId, committeeIdRequired]);

  useEffect(() => {
    if (!loaded || !listFresh) return;
    const t = setTimeout(() => setListFresh(false), 600);
    return () => clearTimeout(t);
  }, [loaded, listFresh]);

  useEffect(() => {
    if (committeeIdRequired && !liveCommitteeId) return;
    loadStudents(liveCommitteeId);
    if (active) return;
    const iv = setInterval(() => {
      loadStudents(liveCommitteeId);
    }, 8000);
    return () => clearInterval(iv);
  }, [liveCommitteeId, committeeIdRequired, loadStudents, active]);

  // Restore active session on mount from localStorage or server so navigation never orphans a session
  useEffect(() => {
    if (restoredOnceRef.current) return;
    restoredOnceRef.current = true;

    async function tryRestore() {
      try {
        const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
        if (raw) {
          const saved: PersistedActiveSession = JSON.parse(raw);
          if (saved && saved.sessionId && saved.studentId && saved.hizbNumber) {
            if (saved.committeeId && !chosenCommittee) {
              setChosenCommittee(saved.committeeId);
            }
            if (saved.reciterName && !reciterName) {
              setReciterName(saved.reciterName);
            }
            setActive({
              id: saved.sessionId,
              startedAt: saved.startedAt,
              studentId: saved.studentId,
              hizbNumber: saved.hizbNumber
            });
            setChosenHizb(saved.hizbNumber);
            setErrors(Math.max(0, Math.floor(Number(saved.errors) || 0)));
            setAlerts(Math.max(0, Math.floor(Number(saved.alerts) || 0)));
            setPausedMs(Math.max(0, Math.floor(Number(saved.pausedMs) || 0)));
            setIsPaused(Boolean(saved.isPaused));
            setPausedAt(saved.pausedAt ? Number(saved.pausedAt) : null);
            setNotes(saved.notes || '');
            setActionHistory(Array.isArray(saved.actionHistory) ? saved.actionHistory : []);
            setMushafMarks(Array.isArray(saved.marks) ? saved.marks : []);
            setSelected((prev) => prev ?? {
              id: saved.studentId,
              name: saved.studentName || 'طالب',
              level: saved.studentLevel ?? null,
              remaining: [saved.hizbNumber],
              memorized: 0,
              target: 1,
              attendanceStatus: 'present'
            });

            // Verify on server that the session is still open
            const checkRes = await fetch(`/api/sessions?activeOnly=1&studentId=${saved.studentId}`, { cache: 'no-store' });
            if (checkRes.ok) {
              const checkData = await checkRes.json();
              const stillOpen = (checkData.rows || []).some((r: any) => Number(r.id) === Number(saved.sessionId));
              if (!stillOpen) {
                localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
                setActive(null);
              }
            }
            return;
          }
        }

        // Fallback: check server for an un-ended session from this device/reciter within last 2 hours
        const tag = getOrSetDeviceTag();
        const params = new URLSearchParams({ activeOnly: '1', deviceTag: tag });
        if (defaultReciterName) params.set('reciterName', defaultReciterName);
        const res = await fetch(`/api/sessions?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
        const openRow = (data.rows || []).find((r: any) =>
          !r.endedAt &&
          !r.cancelled &&
          new Date(r.startedAt).getTime() > twoHoursAgo &&
          (!committeeId || committeeId === -1 || !r.committeeId || Number(r.committeeId) === Number(committeeId))
        );
        if (openRow) {
          if (openRow.committeeId && !chosenCommittee) {
            setChosenCommittee(Number(openRow.committeeId));
          }
          setActive({
            id: openRow.id,
            startedAt: openRow.startedAt,
            studentId: openRow.studentId,
            hizbNumber: openRow.hizbNumber
          });
          setChosenHizb(openRow.hizbNumber);
          setErrors(Math.max(0, Number(openRow.errors) || 0));
          setAlerts(Math.max(0, Number(openRow.alerts) || 0));
          setSelected((prev) => prev ?? {
            id: openRow.studentId,
            name: openRow.studentName || 'طالب',
            level: null,
            remaining: [openRow.hizbNumber],
            memorized: 0,
            target: 1,
            attendanceStatus: 'present'
          });
        }
      } catch {}
    }

    tryRestore();
  }, [chosenCommittee, committeeId, defaultReciterName, reciterName]);

  // Once students list loads, sync full student object into `selected` if active or selected matches by id
  useEffect(() => {
    if (students.length === 0) return;
    if (active) {
      const match = students.find((s) => s.id === active.studentId);
      if (match && (!selected || selected.id !== match.id || selected.name !== match.name)) {
        setSelected(match);
      }
    } else if (selected) {
      const match = students.find((s) => s.id === selected.id);
      if (match && match !== selected) {
        setSelected(match);
      }
    }
  }, [students, active, selected]);

  // Persist active session state to localStorage whenever it changes
  useEffect(() => {
    if (!active) return;
    try {
      const payload: PersistedActiveSession = {
        sessionId: active.id,
        studentId: active.studentId,
        studentName: selected?.name,
        studentLevel: selected?.level,
        committeeId: liveCommitteeId,
        hizbNumber: active.hizbNumber,
        startedAt: active.startedAt,
        errors,
        alerts,
        pausedMs,
        isPaused,
        pausedAt,
        notes,
        actionHistory,
        marks: mushafMarks,
        reciterName
      };
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }, [active, selected, liveCommitteeId, errors, alerts, pausedMs, isPaused, pausedAt, notes, actionHistory, mushafMarks, reciterName]);

  // Warn before closing/reloading browser tab while a session is active
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);

  // نبض الجلسة: يبقيها «مباشرة» ويمنع انطفاء الشاشة طول التسميع
  useSessionHeartbeat(active?.id);

  useEffect(() => {
    if (!selected) { setHistory([]); return; }
    fetch(`/api/sessions?studentId=${selected.id}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setHistory(d.rows || []))
      .catch(() => {});
  }, [selected]);

  // «باقي عليهم» = still has hizbs to recite and not absent; «خلّصوا» = nothing left.
  const isLeft = (s: Student) => (s.attendanceStatus ?? 'unset') !== 'absent' && s.remaining.length > 0;
  const isDone = (s: Student) => (s.assigned?.length ?? 0) > 0 && s.remaining.length === 0;
  // الجلسة المفتوحة فوق، ثم الحاضرون (الأبكر حضورًا أول)، ثم غير المحدد، ثم الغائبون
  const attRank = (s: Student) => (s.attendanceStatus === 'present' ? 0 : s.attendanceStatus === 'absent' ? 2 : 1);
  const rankOf = (s: Student) => (s.activeSession ? 0 : 1 + attRank(s));
  const timeOf = (s: Student) => (s.attendanceStatus === 'present' && s.attendedAt ? s.attendedAt : '~');
  // Order is fixed from the first load; finished students move down after a page refresh.
  const orderRef = useRef<Map<number, number> | null>(null);
  if (!orderRef.current && students.length > 0) {
    const sorted = [...students].sort((a, b) => rankOf(a) - rankOf(b) || timeOf(a).localeCompare(timeOf(b)) || a.name.localeCompare(b.name, 'ar'));
    orderRef.current = new Map(sorted.map((x, i) => [x.id, i]));
  }
  const posOf = (s: Student) => orderRef.current?.get(s.id) ?? 1e6;
  const filtered = students
    .filter((s) => {
      if (q && !s.name.includes(q.trim())) return false;
      const att = s.attendanceStatus ?? 'unset';
      if (attendanceFilter === 'present') return att === 'present';
      return true;
    })
    .sort((a, b) => posOf(a) - posOf(b) || a.name.localeCompare(b.name, 'ar'));

  // Compute active elapsed timer seconds (accounting for pauses)
  const nowMs = isPaused && pausedAt ? pausedAt : Date.now();
  const elapsedMs = active ? Math.max(0, nowMs - new Date(active.startedAt).getTime() - pausedMs) : 0;
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
  void tick;

  function togglePause() {
    if (!active) return;
    if (!isPaused) {
      setIsPaused(true);
      setPausedAt(Date.now());
    } else {
      const extra = pausedAt ? Math.max(0, Date.now() - pausedAt) : 0;
      setPausedMs((prev) => prev + extra);
      setIsPaused(false);
      setPausedAt(null);
    }
  }

  const bumpCounter = useCallback((kind: 'err' | 'alt', delta: number) => {
    const markedMinimum = mushafMarks.filter((mark) => mark.type === (kind === 'err' ? 'error' : 'alert')).length;
    if (kind === 'err') {
      setErrors((v) => Math.max(markedMinimum, v + delta));
    } else {
      setAlerts((v) => Math.max(markedMinimum, v + delta));
    }

    if (delta > 0) {
      setActionHistory((prev) => [...prev, kind]);
      setPulse(true);
      setTimeout(() => setPulse(false), 360);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(kind === 'err' ? 60 : 25); } catch {}
      }
      if (kind === 'err') {
        setErrorFlash(true);
        setTimeout(() => setErrorFlash(false), 380);
      }
    } else if (delta < 0) {
      setActionHistory((prev) => {
        const idx = prev.lastIndexOf(kind);
        if (idx === -1) return prev;
        const copy = [...prev];
        copy.splice(idx, 1);
        return copy;
      });
    }
  }, [mushafMarks]);

  const undoLastAction = useCallback(() => {
    setActionHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last === 'err') {
        setErrors((v) => Math.max(0, v - 1));
      } else {
        setAlerts((v) => Math.max(0, v - 1));
      }
      return prev.slice(0, -1);
    });
  }, []);

  function toggleQuickNoteTag(tag: string) {
    setNotes((prev) => {
      const parts = prev
        .split('،')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.includes(tag)) {
        return parts.filter((p) => p !== tag).join('، ');
      }
      return [...parts, tag].join('، ');
    });
  }

  async function start(hizbOverride?: number) {
    const targetHizb = hizbOverride ?? chosenHizb;
    if (!selected || !targetHizb || starting) return;
    if (!reciterName.trim()) {
      setChosenHizb(targetHizb);
      setErrorMsg('يرجى كتابة اسمك كمسمع أولاً قبل بدء الرصد');
      return;
    }
    if (selected.attendanceStatus === 'absent') {
      setErrorMsg(absentMsg(selected.name));
      return;
    }
    setChosenHizb(targetHizb);
    setStarting(true);
    setErrorMsg(null);
    setSavedResult(null);

    try {
      const body: any = {
        studentId: selected.id,
        hizbNumber: Math.max(1, Math.floor(Number(targetHizb) || 1)),
        reciterName: reciterName.trim(),
        deviceTag: getOrSetDeviceTag()
      };
      if (committeeIdRequired || liveCommitteeId) body.committeeId = liveCommitteeId;

      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'تعذر بدء جلسة التسميع');
        setStarting(false);
        return;
      }
      setActive({
        id: data.id,
        startedAt: data.startedAt,
        studentId: selected.id,
        hizbNumber: targetHizb
      });
      warmHizb(targetHizb);
      setErrors(0);
      setAlerts(0);
      setActionHistory([]);
      setMushafMarks([]);
      setPausedMs(0);
      setIsPaused(false);
      setPausedAt(null);
      setNotes('');
    } catch {
      setErrorMsg('خطأ في الاتصال بالخادم');
    } finally {
      setStarting(false);
    }
  }

  function openEditRecordedHizbModal(hizbNumber: number, res: HizbResult) {
    setChosenHizb(null);
    setErrorMsg(null);
    setEditingRecordedHizb({
      hizbNumber,
      sessionId: res.sessionId,
      errors: Math.max(0, Math.floor(Number(res.errors) || 0)),
      alerts: Math.max(0, Math.floor(Number(res.alerts) || 0)),
      res
    });
  }

  async function saveEditedRecordedHizb() {
    if (!selected || !editingRecordedHizb || savingRecordedEdit) return;
    setSavingRecordedEdit(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sessions/${editingRecordedHizb.sessionId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'edit',
          errors: Math.max(0, Math.floor(Number(editingRecordedHizb.errors) || 0)),
          alerts: Math.max(0, Math.floor(Number(editingRecordedHizb.alerts) || 0)),
          deviceTag: getOrSetDeviceTag(),
          reciterName: reciterName.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'تعذر حفظ تعديل الحزب');
        setSavingRecordedEdit(false);
        return;
      }
      const updatedList = await loadStudents(liveCommitteeId);
      const refreshed = updatedList.find((s) => s.id === selected.id);
      if (refreshed) setSelected(refreshed);
      closeEdit();
    } catch {
      setErrorMsg('خطأ في الاتصال بالخادم أثناء تعديل الرصد');
    } finally {
      setSavingRecordedEdit(false);
    }
  }

  const [pendingCount, setPendingCount] = useState(0);
  const flushingRef = useRef(false);
  const flushPending = useCallback(async () => {
    if (flushingRef.current) return;
    const list = readPending();
    setPendingCount(list.length);
    if (!list.length) return;
    flushingRef.current = true;
    let sent = 0;
    try {
      for (const p of list) {
        let drop = false;
        try {
          const res = await fetch(`/api/sessions/${p.sessionId}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(p.body)
          });
          // نجح، أو رفضه الخادم نهائيًا (ملغاة/غير موجودة): نشيله من الانتظار
          if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 408 && res.status !== 429)) drop = true;
          if (res.ok) sent++;
        } catch {
          break; // لسا ما فيه نت
        }
        if (drop) writePending(readPending().filter((x) => x.sessionId !== p.sessionId));
      }
    } finally {
      flushingRef.current = false;
      setPendingCount(readPending().length);
    }
    if (sent > 0) loadStudents(liveCommitteeId);
  }, [loadStudents, liveCommitteeId]);

  useEffect(() => {
    flushPending();
    const onOnline = () => flushPending();
    window.addEventListener('online', onOnline);
    const iv = setInterval(() => { if (readPending().length) flushPending(); }, 15000);
    return () => { window.removeEventListener('online', onOnline); clearInterval(iv); };
  }, [flushPending]);

  const end = useCallback(async () => {
    if (!active || savingEnd || savingCancel) return;
    setSavingEnd(true);
    setErrorMsg(null);

    const finishedSessionId = active.id;
    const finishedStudentId = active.studentId;
    const finishedStudentName = selected?.name || 'الطالب';
    const finishedHizb = active.hizbNumber;
    const trimmedNotes = notes.trim();

    const endBody = {
      action: 'end',
      errors: Math.max(0, Math.floor(errors)),
      alerts: Math.max(0, Math.floor(alerts)),
      durationSeconds: Math.max(0, Math.floor(seconds)),
      endedAt: new Date().toISOString(),
      marks: mushafMarks.map(({ surah, ayah, type, w }) => ({ surah, ayah, type, ...(w ? { word: w } : {}) }))
    };

    try {
      let data: any;
      let queued = false;
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
        // مهلة ٣٠ ثانية: إذا الخادم بطيء ما نخلي الزر عالقًا لأنفاس إلى ما لا نهاية
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 30_000) : null;
        const res = await fetch(`/api/sessions/${active.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(endBody),
          signal: ctrl?.signal
        });
        if (timer) clearTimeout(timer);
        data = await res.json().catch(() => ({}));
        if (!res.ok) {
          // الجلسة لم تعد موجودة على الخادم (محذوفة) أو مغلقة ولا يمكن استعادتها:
          // ننظّف الحالة المحلية حتى لا يبقى المسمع عالقًا على جلسة ميتة.
          if (res.status === 404 || res.status === 409) {
            try { localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY); } catch {}
            setActive(null);
            setChosenHizb(null);
            setErrors(0);
            setAlerts(0);
            setActionHistory([]);
            setMushafMarks([]);
            setPausedMs(0);
            setIsPaused(false);
            setPausedAt(null);
            setNotes('');
            setErrorMsg(data.error || 'هذه الجلسة لم تعد متاحة — ابدأ تسميعًا جديدًا');
            setSavingEnd(false);
            if (liveCommitteeId || !committeeIdRequired) {
              loadStudents(liveCommitteeId).catch(() => {});
            }
            return;
          }
          setErrorMsg(data.error || 'تعذر حفظ الجلسة');
          setSavingEnd(false);
          return;
        }
      } catch {
        // النت طايح: نحفظ التسميع في الجوال ونكمل، ويرتفع تلقائيًا لاحقًا.
        writePending([...readPending().filter((p) => p.sessionId !== finishedSessionId), {
          sessionId: finishedSessionId, studentId: finishedStudentId, studentName: finishedStudentName,
          hizbNumber: finishedHizb, body: endBody, at: Date.now()
        }]);
        setPendingCount(readPending().length);
        queued = true;
        const localScore = scoreOf(grading, endBody.errors, endBody.alerts);
        data = { score: localScore, passed: localScore >= grading.pass };
      }

      // درع احتياطي: إذا الخادم رجّع 200 بلا درجة، نحسبها محليًا حتى لا تظهر «undefined».
      if (data == null || typeof data !== 'object') data = {};
      if (typeof data.score !== 'number') {
        const localScore = scoreOf(grading, endBody.errors, endBody.alerts);
        data.score = localScore;
        if (typeof data.passed !== 'boolean') data.passed = localScore >= grading.pass;
      }

      try {
        localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
        if (trimmedNotes) {
          const existingNotes = JSON.parse(localStorage.getItem(SESSION_NOTES_STORAGE_KEY) || '{}');
          existingNotes[String(finishedSessionId)] = trimmedNotes;
          localStorage.setItem(SESSION_NOTES_STORAGE_KEY, JSON.stringify(existingNotes));
        }
      } catch {}

      setSavedResult({
        text: `تم الحفظ. الدرجة: ${data.score} ${data.passed ? '(ناجح)' : '(راسب)'}`,
        score: data.score,
        passed: Boolean(data.passed),
        studentId: finishedStudentId,
        studentName: finishedStudentName,
        hizbNumber: finishedHizb,
        notes: trimmedNotes || undefined,
        queued
      });
      setActive(null);
      setChosenHizb(null);
      setErrors(0);
      setAlerts(0);
      setActionHistory([]);
      setMushafMarks([]);
      setPausedMs(0);
      setIsPaused(false);
      setPausedAt(null);
      setNotes('');

      if (!queued && (liveCommitteeId || !committeeIdRequired)) {
        const refreshedList = await loadStudents(liveCommitteeId);
        const updatedStudent = refreshedList.find((s) => s.id === finishedStudentId);
        if (updatedStudent) setSelected(updatedStudent);
      }
    } catch {
      setErrorMsg('خطأ في الاتصال بالخادم أثناء الحفظ');
    } finally {
      setSavingEnd(false);
    }
  }, [active, savingEnd, savingCancel, selected, notes, errors, alerts, seconds, mushafMarks, liveCommitteeId, committeeIdRequired, loadStudents]);

  // «حفظ الحزب» من المصحف: يرجع هنا بـ ?finish=1 فنحفظ مباشرة ونعرض النتيجة
  const autoFinishRef = useRef(false);
  useEffect(() => {
    if (autoFinishRef.current || !active || savingEnd) return;
    if (typeof window === 'undefined' || new URLSearchParams(window.location.search).get('finish') !== '1') return;
    autoFinishRef.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    end();
  }, [active, end, savingEnd]);

  // المصحف داخل الشاشة: علاماته تصير هي علامات الجلسة وعدّاداتها، و«حفظ الحزب» منه يحفظ هنا
  const takeMushafMarks = useCallback((marks: MushafMark[], counts: { errors: number; alerts: number }) => {
    setMushafMarks(marks);
    setErrors(counts.errors);
    setAlerts(counts.alerts);
  }, []);
  const endRef = useRef(end);
  endRef.current = end;
  // «تأكيد الحفظ» من المصحف: المصحف يتلاشى بدون ما ترجع شاشة الرصد، ونحفظ ونطلع لقائمة أحزاب الطالب مع النتيجة
  const [finishing, setFinishing] = useState(false);
  const finishFromMushaf = useCallback(() => {
    setFinishing(true);
    setMushafOpen(false);
    window.setTimeout(async () => {
      try { await endRef.current(); } finally { setFinishing(false); }
    }, 160);
  }, []);

  async function confirmCancelSession() {
    if (!active || savingCancel || savingEnd) return;
    setSavingCancel(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sessions/${active.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel',
          durationSeconds: Math.max(0, Math.floor(seconds))
        })
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErrorMsg(d.error || 'تعذر إلغاء الجلسة');
        setSavingCancel(false);
        return;
      }
      try { localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY); } catch {}
      setActive(null);
      setErrors(0);
      setAlerts(0);
      setActionHistory([]);
      setMushafMarks([]);
      setPausedMs(0);
      setIsPaused(false);
      setPausedAt(null);
      setNotes('');
      setConfirmCancelOpen(false);
    } catch {
      setErrorMsg('خطأ في الاتصال بالخادم أثناء إلغاء الجلسة');
    } finally {
      setSavingCancel(false);
    }
  }

  // Keyboard shortcuts during an active session (when focus is not in an input/textarea/select)
  useEffect(() => {
    if (!active || confirmCancelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          // Still allow Ctrl+Enter / Cmd+Enter to finish even from notes input
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            end();
          }
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        undoLastAction();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        end();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'e' || e.key === 'E' || e.key === ' ') {
        e.preventDefault();
        bumpCounter('err', +1);
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        bumpCounter('alt', +1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, confirmCancelOpen, bumpCounter, undoLastAction, end]);

  // Escape key closes the cancel confirmation modal
  useEffect(() => {
    if (!confirmCancelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingCancel) {
        setConfirmCancelOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmCancelOpen, savingCancel]);

  function isMyActiveSession(act?: Student['activeSession']) {
    if (!act) return false;
    const myTag = getOrSetDeviceTag();
    if (myTag && act.deviceTag && act.deviceTag === myTag) return true;
    if (!act.deviceTag && reciterName.trim() && act.reciterName === reciterName.trim()) return true;
    return false;
  }

  // فتح بطاقة الطالب بانتقال متداخل بدل تبديل مفاجئ
  function handleSelectStudent(s: Student) {
    // An absent student only gets the notice: the list stays where it is.
    if (s.attendanceStatus === 'absent') { selectStudentNow(s); return; }
    withViewTransition(() => { selectStudentNow(s); window.scrollTo(0, 0); });
  }

  function selectStudentNow(s: Student) {
    setSavedResult(null);
    if (s.attendanceStatus === 'absent') {
      setErrorMsg(absentMsg(s.name));
      return;
    }
    if (s.activeSession) {
      if (isMyActiveSession(s.activeSession)) {
        setErrorMsg(null);
        setSelected(s);
        setChosenHizb(s.activeSession.hizbNumber);
        setActive({
          id: s.activeSession.id,
          startedAt: s.activeSession.startedAt,
          studentId: s.id,
          hizbNumber: s.activeSession.hizbNumber
        });
        return;
      }
      // Being recited elsewhere: open the card to view only (no new session).
      setErrorMsg(null);
      setSelected(s);
      setChosenHizb(null);
      setShowPicker(false);
      try { if (!window.history.state?.rfStudent) window.history.pushState({ ...(window.history.state || {}), rfStudent: true }, ''); } catch {}
      return;
    }
      setErrorMsg(null);
      setSelected(s);
      setChosenHizb(null);
      setShowPicker(false);
      // Let the phone's back gesture return to the student list.
      try { if (!window.history.state?.rfStudent) window.history.pushState({ ...(window.history.state || {}), rfStudent: true }, ''); } catch {}
  }

  function backToList() {
    try { if (window.history.state?.rfStudent) { window.history.back(); return; } } catch {}
    withViewTransition(() => {
      setSelected(null);
      setChosenHizb(null);
      setSavedResult(null);
    });
  }

  function handleNextHizbSameStudent() {
    if (!savedResult) return;
    const st = students.find((s) => s.id === savedResult.studentId);
    setSavedResult(null);
    setErrorMsg(null);
    if (!st) return;
    if (st.attendanceStatus === 'absent') {
      setErrorMsg(absentMsg(st.name));
      return;
    }
    setSelected(st);
    setChosenHizb(st.remaining.length > 0 ? st.remaining[0] : null);
    setTimeout(() => {
      hizbCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  useEffect(() => {
    if (savedResult && !active) { const t = requestAnimationFrame(() => setResShown(true)); return () => cancelAnimationFrame(t); }
    setResShown(false);
  }, [savedResult, active]);
  function closeResult() { setResShown(false); setTimeout(() => setSavedResult(null), 240); }

  useEffect(() => {
    const onPop = () => { if (!active) withViewTransition(() => { setSelected(null); setChosenHizb(null); setSavedResult(null); setEditingRecordedHizb(null); }); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [active]);

  // الضغط على تبويب «رصد التسميع» وأنت داخل صفحة طالب يرجّعك للقائمة (إلا وقت جلسة جارية).
  useEffect(() => {
    const onHome = () => { if (!active && selected) backToList(); };
    window.addEventListener('sard:tab-home', onHome);
    return () => window.removeEventListener('sard:tab-home', onHome);
  });


  // الدرجة حسب إعدادات المدير (نفس حساب السيرفر في lib/grading.ts)
  const score = scoreOf(grading, errors, alerts);
  const failing = score < grading.pass;
  const scoreColor = failing ? 'var(--bad)' : 'var(--ok)';
  const scoreStatusText = failing ? 'راسب' : 'ناجح';

  // نافذة «رسب الطالب» أول ما تنزل الدرجة تحت حد النجاح
  const [failOpen, setFailOpen] = useState(false);
  const [failOut, setFailOut] = useState(false);
  // تقفل بنعومة: تتلاشى أول ثم تنشال
  const closeFail = (then?: () => void) => {
    setFailOut(true);
    window.setTimeout(() => { setFailOpen(false); setFailOut(false); then?.(); }, 200);
  };
  const markSeen = useRef<{ id: number | null; failing: boolean }>({ id: null, failing: false });
  useEffect(() => {
    const seen = markSeen.current;
    const id = active?.id ?? null;
    if (seen.id === id && failing && !seen.failing) setFailOpen(true);
    markSeen.current = { id, failing };
  }, [active?.id, failing]);
  useEffect(() => { if (!active) setFailOpen(false); }, [active]);


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {pendingCount > 0 && (
        <div className="u-note warn" role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span>{pendingCount === 1 ? 'تسميع واحد' : `${pendingCount} تسميعات`} بانتظار الاتصال، وسيُرفع تلقائيًا</span>
          <button type="button" onClick={flushPending} className="u-btn u-btn-g sm" style={{ height: 28, padding: '0 10px', fontSize: 12 }}>أعد المحاولة</button>
        </div>
      )}
      {errorMsg && (
        <div className={`rf-toast${errorMsg.includes(ABSENT_MARK) ? ' warn' : ''}`} role="alert" onClick={() => setErrorMsg(null)}>
          <style dangerouslySetInnerHTML={{ __html: `
            .rf-toast { position: fixed; z-index: 80; inset-inline: 12px; top: calc(12px + env(safe-area-inset-top)); max-width: 460px; margin-inline: auto; display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 14px; border-radius: 16px; background: var(--card); border: 1.5px solid color-mix(in srgb, var(--bad) 35%, transparent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--bad) 6%, transparent), 0 12px 32px -16px rgba(0,30,50,.4); cursor: pointer; animation: rfToast .32s cubic-bezier(.2,.8,.2,1) both; }
            @keyframes rfToast { from { opacity: 0; transform: translateY(-14px) scale(.98); } to { opacity: 1; transform: none; } }
            .rf-toast .ic { width: 36px; height: 36px; flex: none; border-radius: 12px; display: grid; place-items: center; background: var(--bad); color: #fff; }
            .rf-toast.warn { border-color: color-mix(in srgb, var(--warn) 40%, transparent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--warn) 6%, transparent), 0 12px 32px -16px rgba(0,30,50,.4); }
            .rf-toast.warn .ic { background: var(--warn); color: #fff; }
            .rf-toast .ic svg { width: 20px; height: 20px; }
            .rf-toast p { flex: 1; margin: 0; font-size: 14px; font-weight: 700; line-height: 1.55; color: var(--ink); }
            .rf-toast .x { width: 28px; height: 28px; flex: none; border: 0; border-radius: 50%; background: none; color: var(--ink3); display: grid; place-items: center; cursor: pointer; }
            @media (prefers-reduced-motion: reduce) { .rf-toast { animation: none; } }
          ` }} />
          <span className="ic" aria-hidden="true">
            <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v5m0 3.5v.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
          </span>
          <p>{errorMsg}</p>
          <button type="button" className="x" aria-label="إغلاق" onClick={(e) => { e.stopPropagation(); setErrorMsg(null); }}>
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      )}

      {savedResult && !active && (() => {
        const more = (selected?.remaining?.length ?? 0) > 0 && selected?.id === savedResult.studentId;
        return (
          <div className={`rs-ov${resShown ? ' in' : ''}`} role="dialog" aria-modal="true" aria-label="نتيجة الحزب" onClick={closeResult}>
            <style dangerouslySetInnerHTML={{ __html: `
              .rs-ov { position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,20,35,.45); opacity: 0; transition: opacity .24s ease; }
              .rs-ov.in { opacity: 1; }
              .rs-box { width: 100%; max-width: 380px; background: var(--card); border-radius: 20px; padding: 20px 18px 16px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); text-align: center; transform: translateY(18px) scale(.97); opacity: 0; transition: transform .32s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
              .rs-ov.in .rs-box { transform: none; opacity: 1; }
              .rs-n { font-size: 14px; font-weight: 700; color: var(--ink2); }
              .rs-s { font-size: 56px; font-weight: 900; line-height: 1.1; margin: 6px 0 2px; font-variant-numeric: tabular-nums; }
              .rs-t { font-size: 14px; font-weight: 800; }
              .rs-a { display: grid; gap: 8px; margin-top: 18px; }
              .rs-a .u-btn { min-height: 48px; font-size: 15px; }
              .rs-q { margin-top: 12px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--warn) 12%, var(--card)); color: var(--warn); font-size: 13px; font-weight: 700; line-height: 1.6; }
              @media (max-width: 640px) {
                .rs-ov { align-items: flex-end; padding: 0; }
                .rs-box { max-width: none; border-radius: 22px 22px 0 0; padding-bottom: max(16px, env(safe-area-inset-bottom)); transform: translateY(100%); opacity: 1; }
              }
              @media (prefers-reduced-motion: reduce) { .rs-ov, .rs-box { transition: none; } }
            ` }} />
            <div className="rs-box" onClick={(e) => e.stopPropagation()}>
              <div className="rs-n">{savedResult.studentName} · الحزب {savedResult.hizbNumber}</div>
              <div className="rs-s" style={{ color: savedResult.passed ? 'var(--ok)' : 'var(--bad)' }}>{savedResult.score}</div>
              <div className="rs-t" style={{ color: savedResult.passed ? 'var(--ok)' : 'var(--bad)' }}>{savedResult.passed ? 'ناجح' : 'راسب'}</div>
              {savedResult.queued && <div className="rs-q">لا يوجد اتصال بالإنترنت؛ حُفظ التسميع على الجهاز وسيُرفع تلقائيًا عند عودة الاتصال</div>}
              <div className="rs-a">
                {more && <button type="button" onClick={handleNextHizbSameStudent} className="u-btn u-btn-p">الحزب التالي ({selected?.remaining?.[0]})</button>}
                <button type="button" onClick={closeResult} className={`u-btn ${more ? 'u-btn-g' : 'u-btn-p'}`}>تم</button>
              </div>
            </div>
          </div>
        );
      })()}


      {committeeIdRequired && !chosenCommittee && (
        <div className="u-card">
          <div className="u-card-h"><h3>١) اختر اللجنة</h3></div>
          <div className="u-field">
            <label>اللجنة</label>
            <SelectMenu
              value=""
              disabled={!!active}
              onChange={(v) => { if (!active) setChosenCommittee(Number(v)); }}
              placeholder="اختر اللجنة"
              options={committeesForReciter.map((c) => ({ value: String(c.id), label: c.name }))}
            />
          </div>
          <div className="u-field" style={{ marginBottom: 0 }}>
            <label>اسمك كمسمع</label>
            <input value={reciterName} onChange={(e) => setReciterName(e.target.value)} placeholder="أبو عبدالله" className="u-input" />
          </div>
        </div>
      )}

      {!!liveCommitteeId && !active && (
        <>

          {(!selected || showPicker) && (
          <div className="u-card record-student-picker-card rp">
            <style dangerouslySetInnerHTML={{ __html: `
              .rp { animation: rpIn .38s ease-out backwards; }
              .sl { display: grid; gap: 6px; padding: 2px; }
              .sl-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 10px; width: 100%; padding: 9px 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); font-family: inherit; text-align: start; cursor: pointer; transition: border-color .2s, background .2s, transform .12s; }
              .sl-row:active { transform: scale(.99); }
              .sl-row.on { border-color: var(--brand); box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand) 18%, transparent); }
              .sl-row.done { background: color-mix(in srgb, var(--ok) 7%, var(--card)); border-color: color-mix(in srgb, var(--ok) 25%, var(--line)); }
              .sl-row.off { opacity: .55; cursor: not-allowed; }
              .sl-row .rg { position: relative; width: 38px; height: 38px; flex-shrink: 0; }
              .sl-row .rg svg { width: 38px; height: 38px; max-width: none; max-height: none; }
              .sl-row .rg b { position: absolute; inset: 0; display: grid; place-items: center; font-size: 10px; font-weight: 900; color: var(--ink2); font-variant-numeric: tabular-nums; }
              .sl-row.done .rg b { color: var(--ok); font-size: 13px; }
              .sl-row .tx { min-width: 0; display: grid; gap: 1px; }
              .sl-row .nm { display: flex; align-items: center; gap: 6px; font-size: 14.5px; font-weight: 800; color: var(--ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
              .sl-row .nm .rx-trial-tag { flex: none; font-style: normal; font-size: 10.5px; font-weight: 800; color: #8A6A1F; padding: 1px 6px; border: 1px dashed #C9AE6A; border-radius: 6px; }
              .sl-row .nm i { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; } .sl-row .nm i.p { background: var(--ok); } .sl-row .nm i.a { background: var(--bad); }
              .sl-row .sb { font-size: 11.5px; font-weight: 600; color: var(--ink3); }
              .sl-row .lv { font-size: 11.5px; font-weight: 800; color: var(--warn); }
              .sl-row { position: relative; overflow: hidden; padding-inline-start: 16px; }
              .sl-row::before { content: ''; position: absolute; inset-block: 0; inset-inline-start: 0; width: 5px; background: #CBD5E1; }
              .sl-row.part::before { background: var(--brand); }
              .sl-row.done::before { background: var(--ok); }
              .sl-row.live::before { background: var(--warn); }
              .sl-row.off::before { background: var(--bad); }
              .sl-row.part { background: color-mix(in srgb, var(--brand) 4%, var(--card)); }
              .sl-row .ct { min-width: 48px; padding: 5px 6px; border-radius: 10px; display: grid; justify-items: center; line-height: 1.1; background: #F1F5F9; color: #64748B; font-variant-numeric: tabular-nums; }
              .sl-row .ct { gap: 2px; }
              .sl-row .ct small { font-size: 8.5px; font-weight: 600; opacity: .7; }
              .sl-row .ct b { display: flex; direction: rtl; gap: 1px; font-size: 16px; font-weight: 900; }
              .sl-row .ct b em { font-style: normal; opacity: .55; }
              .sl-row.part .ct { background: color-mix(in srgb, var(--brand) 12%, var(--card)); color: var(--brand); }
              .sl-row.done .ct { background: color-mix(in srgb, var(--ok) 15%, var(--card)); color: var(--ok); }
              @keyframes rpIn { from { opacity: 0; transform: translateY(6px); } }
              .rc-who { font-size: 12.5px; font-weight: 700; color: var(--ink3); margin: -2px 2px 0; }
              .rp-h { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }
              .rp-h h3 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); }
              .rp-flt { display: flex; gap: 6px; background: var(--card2); border-radius: 10px; padding: 3px; margin-bottom: 10px; }
              .rp-flt button { flex: 1; border: 0; background: none; border-radius: 7px; padding: 8px 4px; font-family: inherit; font-size: 13px; font-weight: 600; color: var(--ink2); cursor: pointer; transition: background .2s, color .2s, box-shadow .2s; }
              .rp-flt button b { font-size: 12px; color: var(--ink3); font-weight: 600; margin-inline-start: 3px; }
              .rp-flt button[aria-pressed="true"] { background: var(--card); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
              .rp .u-search { margin-bottom: 8px; }
              .rp { overflow: hidden; }
              .rp-top { margin: -14px -14px 12px; padding: 14px 14px 12px; background: var(--brand); }
              .rp-top .rp-h h3 { color: #fff; }
              .rp-top .rp-h small { font-size: 12px; font-weight: 700; color: rgba(255,255,255,.7); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; margin-inline-start: 10px; }
              .rp-rf { width: 100%; height: 38px; border: 0; border-radius: 10px; background: rgba(255,255,255,.14); color: #fff; font-family: inherit; font-size: 13px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; gap: 7px; cursor: pointer; transition: background .2s; }
              .rp-rf:active { background: rgba(255,255,255,.24); }
              .rp-rf .spin { animation: rpSpin .8s linear infinite; }
              @keyframes rpSpin { to { transform: rotate(360deg); } }
              .rp-top .rp-flt { margin-bottom: 0; background: rgba(255,255,255,.12); }
              .rp-top .rp-flt button { color: rgba(255,255,255,.8); }
              .rp-top .rp-flt button b { color: rgba(255,255,255,.6); }
              .rp-top .rp-flt button[aria-pressed="true"] { background: #fff; color: var(--brand); box-shadow: none; }
              .rp-top .rp-flt button[aria-pressed="true"] b { color: var(--brand); opacity: .7; }
            ` }} />
            <div className="rp-top">
              <div className="rp-h">
                <h3>اختر الطالب</h3>
                {/* المشرف يرى لجنته في الشريط العلوي؛ المسمّع لا، فنذكرها هنا مرة واحدة */}
                {committeeIdRequired && (committeeName || reciterName) && (
                  <small>{[committeeName, reciterName].filter(Boolean).join(' · ')}</small>
                )}
              </div>
              {liveCommitteeId === -1 ? (
                <button type="button" className="rp-rf" disabled={refreshing} onClick={async () => { setRefreshing(true); await loadStudents(-1, true); setRefreshing(false); }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={refreshing ? 'spin' : ''}><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></svg>
                  {refreshing ? 'جاري التحديث…' : `تحديث القائمة · ${students.length} طالب`}
                </button>
              ) : (
              <div className="rp-flt" role="tablist">
                {([['all', 'الكل', students.length], ['present', 'الحاضرون', students.filter((s) => s.attendanceStatus === 'present').length]] as const).map(([v, l, n]) => (
                  <button key={v} type="button" aria-pressed={attendanceFilter === v} onClick={() => setAttendanceFilter(v)}>{l}<b>{n}</b></button>
                ))}
              </div>
              )}
            </div>

            <div className="u-search">
              <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن طالب..." />
            </div>

            {!loaded ? (
              <div className="rp-sk" aria-busy="true">
                <style dangerouslySetInnerHTML={{ __html: `
                  .rp-sk { display: grid; gap: 8px; }
                  .rp-sk i { display: block; height: 66px; border-radius: 14px; background: linear-gradient(90deg, var(--card2) 0%, var(--line) 50%, var(--card2) 100%); background-size: 200% 100%; animation: rpSk 1.2s ease-in-out infinite; }
                  @keyframes rpSk { from { background-position: 100% 0; } to { background-position: -100% 0; } }
                ` }} />
                <i /><i /><i /><i />
              </div>
            ) : filtered.length === 0 ? (
              <div className="u-empty">لا يوجد طلاب</div>
            ) : (
              <div className={listFresh ? 'sl data-in' : 'sl'}>
                {filtered.map((s) => {
                  const on = selected?.id === s.id;
                  const att = s.attendanceStatus ?? 'unset';
                  const isAbsent = att === 'absent';
                  const inMySession = Boolean(s.activeSession && isMyActiveSession(s.activeSession));
                  const total = s.assigned?.length ?? 0;
                  const left = s.remaining.length;
                  const pct = total ? Math.round(((total - left) / total) * 100) : 0;
                  const done = total > 0 && left === 0;
                  const R = 15, C = 2 * Math.PI * R;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectStudent(s)}
                      aria-disabled={isAbsent}
                      className={`sl-row${on ? ' on' : ''}${done ? ' done' : left < total ? ' part' : ''}${s.activeSession ? ' live' : ''}${inMySession ? ' mine' : ''}${isAbsent ? ' off' : ''}`}
                    >
                      <span className="tx">
                        <span className="nm">
                          {att !== 'unset' && <i className={att === 'present' ? 'p' : 'a'} title={att === 'present' ? 'حاضر' : 'غائب'} />}
                          {s.name}
                        </span>
                        <span className="sb">{s.circleName || s.level || '—'}{isAbsent ? ' · غائب' : ''}</span>
                        {s.activeSession && (
                          <span className={`lv${inMySession ? ' mine' : ''}`}>
                            {inMySession ? `▶ استئناف جلستك · حزب ${s.activeSession.hizbNumber}` : `يسمّع الآن · حزب ${s.activeSession.hizbNumber} · ${s.activeSession.reciterName}`}
                          </span>
                        )}
                      </span>
                      <span className="ct">
                        <small>الأحزاب</small>
                        <b><em>{total - left}</em><span>/</span><span>{total}</span></b>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {selected && (() => {
            const assignedList = (Array.isArray(selected.assigned) && selected.assigned.length > 0
              ? selected.assigned
              : selected.remaining || []
            ).slice().sort((a, b) => a - b);
            const hizbResults = selected.hizbResults || {};
            const passedCount = assignedList.filter((h) => hizbResults[h]?.passed === true).length;
            const failedCount = assignedList.filter((h) => hizbResults[h] && hizbResults[h].passed === false).length;
            const circleOrLevel = selected.circleName || 'بدون حلقة';
            const earned = assignedList.reduce((acc, h) => acc + (hizbResults[h] ? hizbResults[h].score : (grading.unreadScore ?? 0)), 0);
            const pctNum = assignedList.length ? Math.round((earned / (assignedList.length * (grading.total || 100))) * 1000) / 10 : 0;
            return (
              <div className="hz-wrap">
              <button type="button" className="hz-sw" onClick={backToList}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
                تبديل الطالب
              </button>
              <div ref={hizbCardRef} className="hz">
                <style dangerouslySetInnerHTML={{ __html: `
                  .hz { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 0 0 12px; overflow: hidden; display: grid; gap: 12px; animation: hzIn .4s cubic-bezier(.2,.8,.2,1) backwards; }
                  @keyframes hzIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
                  .hz-h { position: relative; display: flex; align-items: flex-end; gap: 8px; padding: 12px 12px 10px; background: var(--brand); color: #fff; }
                  .hz-pct { font-size: 22px; font-weight: 900; font-variant-numeric: tabular-nums; flex-shrink: 0; line-height: 1; }
                  .hz > *:not(.hz-h) { margin-inline: 12px; }
                  .hz-h b { display: block; font-size: 15px; font-weight: 800; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                  .hz-h small { display: block; font-size: 11.5px; font-weight: 600; color: rgba(255,255,255,.72); }
                  .hz-h .st { font-size: 12px; font-weight: 800; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; flex-shrink: 0; }
                  .hz-back { flex-shrink: 0; width: 36px; height: 36px; margin-inline-start: -6px; border: 0; border-radius: 10px; background: none; color: var(--ink2); display: grid; place-items: center; cursor: pointer; transition: background .2s; }
                  .hz-back:active { background: var(--card2); }
                  .hz-wrap { display: grid; gap: 8px; justify-items: start; }
                  .hz-wrap > .hz { width: 100%; }
                  .hz-sw { display: inline-flex; align-items: center; gap: 7px; height: 40px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--brand); font-family: inherit; font-size: 14px; font-weight: 800; cursor: pointer; transition: transform .12s ease, background .2s; }
                  .hz-sw:active { transform: scale(.97); background: var(--card2); }
                  .hz-sw svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
                  .hz-g { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
                  .hz-j { border: 1.5px solid #cbd5e1; border-radius: 12px; overflow: hidden; background: #fff; }
                  .hz-jl { background: var(--brand); color: #fff; font-size: 11px; font-weight: 800; text-align: center; padding: 3px 4px; }
                  .hz-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; }
                  .hz-c { min-width: 0; height: 56px; padding: 3px 2px; border-radius: 8px; border: 1.5px dashed #cbd5e1; background: #f8fafc; display: grid; grid-template-rows: 13px 18px 12px; align-content: center; justify-items: center; gap: 1px; font-family: inherit; cursor: pointer; color: #334155; transition: background .22s ease, border-color .22s ease, transform .12s ease; }
                  .hz-c:active { transform: scale(.95); }
                  .hz-c small { font-size: 10px; font-weight: 800; }
                  .hz-c b { font-size: 15px; font-weight: 900; line-height: 1.1; font-variant-numeric: tabular-nums; color: #94a3b8; }
                  .hz-c em { font-style: normal; display: flex; gap: 5px; font-size: 9.5px; line-height: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
                  .hz-c em .e { color: #b91c1c; } .hz-c em .a { color: #d97706; }
                  .hz-c.ok { background: #e6f4ea; border: 1.5px solid #a7f3d0; } .hz-c.ok b { color: #15803d; }
                  .hz-c.bad { background: #fdecec; border: 1.5px solid #f5c2c7; } .hz-c.bad b { color: #b91c1c; }
                  .hz-c { position: relative; }
                  .hz-c .md { position: absolute; top: 4px; inset-inline-start: 4px; width: 6px; height: 6px; border-radius: 50%; background: #07476e; }
                  .hz-c.on { background: #e0f2fe; border: 2px solid #07476e; color: #07476e; } .hz-c.on b { color: #07476e; }
                  .hz-busy { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 800; color: var(--warn); }
                  .hz-busy i { width: 8px; height: 8px; border-radius: 50%; background: currentColor; animation: hzBlink 1.2s ease-in-out infinite; }
                  @keyframes hzBlink { 50% { opacity: .3; } }
                  .hz-lg { display: flex; gap: 12px; justify-content: center; font-size: 11px; font-weight: 700; color: var(--ink3); }
                  .hz-lg i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-inline-end: 4px; }
                  /* Floats above the bottom nav so it shows without scrolling past many ajzaa. */
                  .hz-go { justify-self: stretch; width: 100%; height: 54px; border: 0; border-radius: 16px; background: var(--brand); color: #fff; font-family: inherit; font-size: 16px; font-weight: 800; cursor: pointer; animation: hzIn .25s ease both; }
                  .hz-go:disabled { background: color-mix(in srgb, var(--brand) 55%, var(--card)); }
                  @media (max-width: 767px) {
                    .hz-wrap:has(.hz-go) { padding-bottom: 72px; }
                    .hz-go { position: fixed; z-index: 30; inset-inline: 14px; bottom: calc(14px + env(safe-area-inset-bottom)); width: auto; box-shadow: 0 10px 28px -8px rgba(0,30,50,.55), 0 0 0 4px var(--bg); animation: hzFab .3s cubic-bezier(.2,.8,.2,1) both; }
                    body:has(.u-nav) .hz-go { bottom: calc(78px + env(safe-area-inset-bottom)); }
                    @keyframes hzFab { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
                  }
                ` }} />
                <div className="hz-h">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b>{selected.name}</b>
                    <small>{circleOrLevel} · {assignedList.length} حزب · تم {passedCount + failedCount}</small>
                  </div>
                  <span className="hz-pct" dir="ltr" style={{ color: pctNum >= 70 ? '#8EE3B5' : pctNum >= 60 ? '#F5D78A' : pctNum > 0 ? '#FFB4B4' : 'rgba(255,255,255,.55)' }}>{pctNum % 1 === 0 ? pctNum.toFixed(0) : pctNum.toFixed(1)}%</span>
                </div>

                {!defaultReciterName && (
                  <div className="u-field" style={{ marginBottom: 0 }}>
                    <label>اسمك كمسمع</label>
                    <input value={reciterName} onChange={(e) => setReciterName(e.target.value)} placeholder="أبو عبدالله" className="u-input" />
                  </div>
                )}

                {selected.attendanceStatus === 'absent' ? (
                  <div className="u-note bad" style={{ marginBottom: 0 }}>لا يمكن تسميع طالب مسجل غائباً في التحضير</div>
                ) : assignedList.length === 0 ? (
                  <div className="u-empty">لم تُحدد أحزاب لهذا الطالب بعد.</div>
                ) : (
                  <>
                    <div className="hz-g">
                      {Array.from(new Set(assignedList.map((h) => Math.ceil(h / 2)))).map((j) => (
                        <div key={j} className="hz-j">
                          <div className="hz-jl">الجزء {j}</div>
                          <div className="hz-pair">
                            {assignedList.filter((h) => Math.ceil(h / 2) === j).map((n) => {
                              const res = hizbResults[n];
                              const isChosen = chosenHizb === n;
                              const cls = res ? (res.passed ? ' ok' : ' bad') : isChosen ? ' on' : '';
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  disabled={!res && starting}
                                  className={`hz-c${cls}`}
                                  title={res ? 'اضغط لتعديل الرصد' : undefined}
                                  onClick={() => { if (res) openEditRecordedHizbModal(n, res); else { setChosenHizb(n); setErrorMsg(null); } }}
                                >
                                  {res?.editedAt && <i className="md" title="معدّل" />}
                                  <small>حزب {n}</small>
                                  <b>{res ? res.score : '—'}</b>
                                  <em>{res && res.errors > 0 && <span className="e">{res.errors}</span>}{res && res.alerts > 0 && <span className="a">{res.alerts}</span>}</em>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                    {Object.keys(hizbResults).length > 0 && (
                      <div className="hz-lg"><span><i style={{ background: '#b91c1c' }} />أخطاء</span><span><i style={{ background: '#d97706' }} />تنبيهات</span>{Object.values(hizbResults).some((r) => r.editedAt) && <span><i style={{ background: '#07476e' }} />معدّل</span>}</div>
                    )}
                    {selected.activeSession && !isMyActiveSession(selected.activeSession) && (
                      <div className="hz-busy"><i />يسمّع الآن عند {selected.activeSession.reciterName} · الحزب {selected.activeSession.hizbNumber}</div>
                    )}
                  </>
                )}
              </div>
              {selected.attendanceStatus !== 'absent' && assignedList.length > 0 && chosenHizb && !(selected.activeSession && !isMyActiveSession(selected.activeSession)) && (
                <button type="button" className="hz-go" onClick={() => start(chosenHizb)} disabled={!reciterName.trim() || starting}>
                  {starting ? 'جاري البدء…' : `ابدأ تسميع الحزب ${chosenHizb}`}
                </button>
              )}
              </div>
            );
          })()}

          {editingRecordedHizb && selected && (() => {
            const e = editingRecordedHizb;
            const o = e.res;
            const previewScore = scoreOf(grading, e.errors, e.alerts);
            const previewPassed = previewScore >= grading.pass;
            const changed = e.errors !== o.errors || e.alerts !== o.alerts;
            const set = (k: 'errors' | 'alerts', d: number) => setEditingRecordedHizb((p) => p ? { ...p, [k]: Math.max(0, p[k] + d) } : p);
            const fmtAt = (iso?: string | null) => {
              if (!iso) return '—';
              const d = new Date(iso);
              return d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
            };
            const dur = o.durationSeconds != null ? `${Math.floor(o.durationSeconds / 60)}:${String(o.durationSeconds % 60).padStart(2, '0')} د` : '—';
            return (
              <div className={`ed-ov${edOut ? ' out' : ''}`} role="dialog" aria-modal="true" aria-label="تعديل الرصد" onClick={() => !savingRecordedEdit && closeEdit()}>
                <style dangerouslySetInnerHTML={{ __html: `
                  .ed-ov { position: fixed; inset: 0; z-index: 75; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,20,35,.45); animation: edFade .24s ease both; }
                  .ed-ov.out { animation: edFadeOut .22s ease both; }
                  .ed-ov.out .ed-box { animation: edDown .22s cubic-bezier(.4,0,1,1) both; }
                  @keyframes edFadeOut { from { opacity: 1; } to { opacity: 0; } }
                  @keyframes edDown { from { transform: none; } to { transform: translateY(40px); opacity: 0; } }
                  @keyframes edFade { from { opacity: 0; } to { opacity: 1; } }
                  .ed-box { width: 100%; max-width: 400px; max-height: 100%; overflow-y: auto; background: var(--bg, var(--card)); border-radius: 20px; padding: 10px; display: grid; gap: 8px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); animation: edUp .34s cubic-bezier(.32,.72,0,1) both; }
                  @keyframes edUp { from { transform: translateY(18px) scale(.97); opacity: 0; } to { transform: none; opacity: 1; } }
                  .ed-hd { border-radius: 16px; padding: 10px 12px 11px; color: #fff; background: #013856; box-shadow: 0 10px 24px -16px rgba(1,56,86,.9); }
                  .ed-h1 { display: flex; align-items: center; gap: 10px; }
                  .ed-who { flex: 1; min-width: 0; }
                  .ed-who b { display: block; font-size: 15px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                  .ed-who small { display: block; font-size: 11.5px; font-weight: 600; opacity: .72; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                  .ed-x { width: 32px; height: 32px; flex: none; border: 0; border-radius: 50%; background: rgba(255,255,255,.14); color: #fff; display: grid; place-items: center; cursor: pointer; }
                  .ed-h2 { display: flex; align-items: flex-end; gap: 10px; margin-top: 8px; }
                  .ed-sc { display: flex; align-items: baseline; gap: 8px; }
                  .ed-sc b { font-size: 32px; font-weight: 900; line-height: .95; color: #fff; font-variant-numeric: tabular-nums; }
                  .ed-sc span { align-self: center; padding: 3px 10px; border-radius: 99px; color: #fff; font-size: 12.5px; font-weight: 800; }
                  .ed-was { margin-inline-start: auto; font-size: 11.5px; font-weight: 600; opacity: .75; padding-bottom: 3px; }
                  .ed-bar { position: relative; height: 5px; margin-top: 8px; border-radius: 99px; background: rgba(255,255,255,.14); }
                  .ed-bar i { position: absolute; inset-block: 0; inset-inline-start: 0; border-radius: inherit; transition: width .35s ease, background-color .3s; }
                  .ed-bar u { position: absolute; top: -3px; bottom: -3px; width: 2px; border-radius: 1px; background: rgba(255,255,255,.75); }
                  .ed-md { padding: 7px 12px; border-radius: 12px; background: #FFF7E0; color: #7A5A00; font-size: 12px; font-weight: 800; }
                  .ed-inf { border-radius: 16px; background: var(--card); border: 1px solid var(--line); overflow: hidden; }
                  .ed-inf > div { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; font-size: 13px; }
                  .ed-inf > div + div { border-top: 1px solid var(--line); }
                  .ed-inf span { color: var(--ink3); font-weight: 700; }
                  .ed-inf b { color: var(--ink); font-weight: 800; text-align: end; }
                  .ed-inf .md { background: #FFF7E0; } .ed-inf .md span, .ed-inf .md b { color: #7A5A00; }
                  .ed-cnt { border-radius: 16px; background: var(--card); border: 1px solid var(--line); overflow: hidden; }
                  .ed-row { display: flex; align-items: center; gap: 10px; padding: 7px 10px; }
                  .ed-row + .ed-row { border-top: 1px solid var(--line); }
                  .ed-lbl { min-width: 64px; }
                  .ed-lbl b { display: block; font-size: 14px; font-weight: 800; color: var(--ink); }
                  .ed-lbl small { font-size: 11.5px; font-weight: 600; color: var(--ink3); }
                  .ed-num { margin-inline-start: auto; min-width: 34px; text-align: center; font-size: 22px; font-weight: 900; color: var(--c); font-variant-numeric: tabular-nums; }
                  .ed-row button { border: 0; font-family: inherit; cursor: pointer; display: grid; place-items: center; touch-action: manipulation; transition: transform .12s ease, opacity .2s; }
                  .ed-row button:active { transform: scale(.93); }
                  .ed-min { width: 38px; height: 38px; border-radius: 12px; background: var(--card2); color: var(--ink2); font-size: 22px; font-weight: 700; }
                  .ed-min:disabled { opacity: .35; cursor: default; }
                  .ed-add { width: 56px; height: 38px; border-radius: 12px; background: var(--c); color: #fff; font-size: 26px; font-weight: 600; line-height: 1; }
                  .ed-a { display: flex; gap: 8px; }
                  .ed-save { flex: 1; height: 44px; border: 0; border-radius: 14px; background: var(--ok); color: #fff; font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
                  .ed-save:disabled { opacity: .5; cursor: default; }
                  .ed-cl { height: 44px; padding: 0 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); color: var(--ink2); font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; }
                  @media (max-width: 640px) {
                    .ed-ov { align-items: flex-end; padding: 0; }
                    .ed-box { max-width: none; border-radius: 22px 22px 0 0; padding-bottom: max(10px, env(safe-area-inset-bottom)); animation-name: edSheet; }
                    @keyframes edSheet { from { transform: translateY(100%); } to { transform: none; } }
                    .ed-ov.out .ed-box { animation-name: edSheetOut; }
                    @keyframes edSheetOut { from { transform: none; } to { transform: translateY(100%); } }
                  }
                ` }} />
                <div className="ed-box" onClick={(ev) => ev.stopPropagation()}>
                  <div className="ed-hd">
                    <div className="ed-h1">
                      <div className="ed-who">
                        <b>{selected.name}</b>
                        <small>الحزب {toAr(e.hizbNumber)} · {o.reciterName || '—'}</small>
                        <small>{fmtAt(o.startedAt)} · {dur}</small>
                      </div>
                      <button type="button" className="ed-x" aria-label="إغلاق" disabled={savingRecordedEdit} onClick={closeEdit}>
                        <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24"><path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" /></svg>
                      </button>
                    </div>
                    <div className="ed-h2">
                      <div className="ed-sc">
                        <b>{previewScore}</b>
                        <span style={{ background: previewPassed ? RX_OK : RX_BAD }}>{previewPassed ? 'ناجح' : 'راسب'}</span>
                      </div>
                      <span className="ed-was">{changed ? `كانت ${o.score}` : `النجاح من ${grading.pass}`}</span>
                    </div>
                    <div className="ed-bar" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, (previewScore / Math.max(1, grading.total)) * 100)}%`, background: previewPassed ? '#2FA866' : '#E0483D' }} />
                      <u style={{ insetInlineStart: `${Math.min(100, (grading.pass / Math.max(1, grading.total)) * 100)}%` }} />
                    </div>
                  </div>

                  {o.editedAt && <div className="ed-md">✎ عدّله {o.editedBy || '—'} · {fmtAt(o.editedAt)}</div>}

                  <div className="ed-cnt">
                    {([
                      ['errors', 'أخطاء', grading.errDeduct, 'خطأ', '#C0342A'],
                      ['alerts', 'تنبيهات', grading.alertDeduct, 'تنبيه', '#C77A0A']
                    ] as const).map(([k, label, d, one, c]) => (
                      <div key={k} className="ed-row" style={{ ['--c' as string]: c }}>
                        <button type="button" className="ed-add" onClick={() => set(k, +1)} aria-label={`إضافة ${one}`}>+</button>
                        <div className="ed-lbl"><b>{label}</b><small>−{toAr(d)} لكل {one}</small></div>
                        <span className="ed-num">{e[k]}</span>
                        <button type="button" className="ed-min" disabled={e[k] <= 0} onClick={() => set(k, -1)} aria-label={`إنقاص ${label}`}>−</button>
                      </div>
                    ))}
                  </div>

                  <div className="ed-a">
                    <button type="button" className="ed-save" onClick={saveEditedRecordedHizb} disabled={savingRecordedEdit || !changed}>{savingRecordedEdit ? 'جاري الحفظ…' : changed ? `حفظ التعديل · ${previewScore}` : 'ما فيه تعديل'}</button>
                    <button type="button" className="ed-cl" onClick={closeEdit} disabled={savingRecordedEdit}>إلغاء</button>
                  </div>
                </div>
              </div>
            );
          })()}
        </>
      )}

      {active && selected && !rxTrial && (
        <div ref={rxRef} className={`rx${errorFlash ? ' flash' : ''}`}>
          <style dangerouslySetInnerHTML={{ __html: `
            .rx { display: flex; flex-direction: column; gap: 10px; animation: rxIn .28s cubic-bezier(.2,.8,.2,1) backwards; }
            .rx-tools { display: flex; gap: 8px; }
            .rx-tools > * { flex: 1; height: 38px; border-radius: 11px; border: 1px solid var(--line); background: var(--card); color: var(--ink2); font-family: inherit; font-size: 13px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; cursor: pointer; transition: background .2s, color .2s; }
            .rx-tools > .on { background: #F5D78A; border-color: #F5D78A; color: #5c4400; }
            .rx-score { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 4px 0; flex: 1; min-height: 0; }
            @keyframes rxIn { from { opacity: 0; transform: translateY(8px); } }
            .rx-top { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 14px; color: #fff; background: var(--brand); }
            .rx-top .who { flex: 1; min-width: 0; }
            .rx-top .who b { display: block; font-size: 15px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .rx-top .who small { font-size: 12px; opacity: .75; }
            .rx-time { font-size: 17px; font-weight: 800; font-variant-numeric: tabular-nums; direction: ltr; }
            .rx-time.warn { color: #F5D78A; } .rx-time.bad { color: #FF9C9C; }
            .rx-ib { height: 32px; padding: 0 9px; border-radius: 10px; border: 0; background: rgba(255,255,255,.14); color: #fff; font-family: inherit; font-size: 12px; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; cursor: pointer; text-decoration: none; transition: background .2s; flex-shrink: 0; }
            .rx-ib.on { background: #F5D78A; color: #002B49; }
            .rx-score { text-align: center; }
            .rx-score b { display: block; font-size: 54px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; transition: color .3s; }
            .rx-score b.pulse { animation: rxPulse .35s ease; }
            @keyframes rxPulse { 40% { transform: scale(1.08); } }
            .rx-score span { font-size: 13px; font-weight: 800; }
            .rx-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
            .rx-tile { position: relative; height: 112px; border: 0; border-radius: 16px; color: #fff; font-family: inherit; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; user-select: none; -webkit-tap-highlight-color: transparent; touch-action: manipulation; transition: transform .12s, filter .12s; }
            .rx-tile:active { transform: scale(.96); filter: brightness(1.08); }
            .rx-tile.err { background: #B42318; } .rx-tile.alt { background: #B54708; }
            .rx-tile b { font-size: 38px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
            .rx-tile span { font-size: 13.5px; font-weight: 800; }
            .rx-tile small { font-size: 10.5px; font-weight: 700; opacity: .75; }
            .rx-minus { position: absolute; top: 8px; inset-inline-start: 8px; width: 30px; height: 30px; border-radius: 50%; border: 0; background: rgba(0,0,0,.22); color: #fff; font-size: 20px; font-weight: 900; line-height: 1; display: grid; place-items: center; cursor: pointer; }
            .rx-minus:disabled { opacity: .3; cursor: default; }
            .rx-undo { align-self: center; border: 0; background: none; color: var(--ink2); font-family: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; padding: 4px 10px; }
            .rx-undo:disabled { opacity: .35; cursor: default; }
            .rx-end { height: 48px; border: 0; border-radius: 14px; background: var(--ok); color: #fff; font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer; transition: transform .12s, opacity .2s; }
            .rx-end:active { transform: scale(.98); }
            .rx-end:disabled { opacity: .6; }
            .rx-end.ask { background: #0F5132; box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 30%, transparent); }
            .rx-cancel { align-self: center; border: 0; background: none; color: var(--ink3); font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; padding: 0 8px; }
            .rx.flash .rx-score b { color: var(--bad) !important; }
            html.rx-lock, html.rx-lock body { overflow: hidden; overscroll-behavior: none; }
            html.rx-lock .app-shell { min-height: 0; }
            @media (max-height: 620px) {
              .rx { gap: 8px; }
              .rx-tile { height: 92px; }
              .rx-score b { font-size: 44px; }
            }
          ` }} />

          <div className="rx-top">
            <div className="who">
              <b>{selected.name}</b>
              <small>الحزب {active.hizbNumber}{isPaused ? ' · متوقف' : ''}</small>
            </div>
            <span className={`rx-time${seconds >= 600 ? ' bad' : seconds >= 300 ? ' warn' : ''}`}>
              {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
            </span>
          </div>

          <div className="rx-tools">
            <button type="button" onClick={togglePause} className={isPaused ? 'on' : ''}>
              {isPaused
                ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg>}
              {isPaused ? 'استئناف التسميع' : 'إيقاف مؤقت'}
            </button>
            {(
              <Link href={mushafHref || (committeeIdRequired ? '/reciter/mushaf-preview?view=session' : '/supervisor/mushaf-preview?view=session')}>
                <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5m0-13C14 5 17 4.5 20 5v13c-3-.5-6 0-8 1.5m0-13v13" /></svg>
                فتح المصحف
              </Link>
            )}
          </div>

          <div className="rx-score">
            <b className={pulse ? 'pulse' : ''} style={{ color: scoreColor }}>{score}</b>
            <span style={{ color: scoreColor }}>{failing ? 'راسب' : 'ناجح'}</span>
          </div>

          <div className="rx-tiles">
            {([['err', 'الأخطاء', errors, `−${grading.errDeduct}`], ['alt', 'التنبيهات', alerts, `−${grading.alertDeduct}`]] as const).map(([k, label, val, d]) => (
              <div key={k} role="button" tabIndex={0} className={`rx-tile ${k}`} onClick={() => bumpCounter(k, +1)} aria-label={`إضافة ${label}`}>
                <button type="button" className="rx-minus" disabled={val <= 0} onClick={(e) => { e.stopPropagation(); if (val > 0) bumpCounter(k, -1); }} aria-label={`إنقاص ${label}`}>−</button>
                <b>{val}</b>
                <span>{label}</span>
                <small>{d} لكل واحد</small>
              </div>
            ))}
          </div>

          <button
            type="button"
            className={`rx-end${confirmEnd ? ' ask' : ''}`}
            disabled={savingEnd || savingCancel}
            onClick={() => {
              if (!confirmEnd) { setConfirmEnd(true); setTimeout(() => setConfirmEnd(false), 3500); return; }
              setConfirmEnd(false); end();
            }}
          >
            {savingEnd ? 'جاري الحفظ…' : confirmEnd ? `تأكيد الحفظ · ${score}` : 'إنهاء وحفظ'}
          </button>
          <button type="button" className="rx-cancel" onClick={() => setConfirmCancelOpen(true)} disabled={savingEnd || savingCancel}>
            {savingCancel ? 'جاري الإلغاء…' : 'إلغاء الجلسة'}
          </button>
        </div>
      )}

      {active && selected && rxTrial && (
        <div ref={rxRef} className={`rx${mushafOpen || finishing ? ' away' : ''}`}>
          <style dangerouslySetInnerHTML={{ __html: `
            .rx { display: flex; flex-direction: column; gap: 10px; animation: rxIn .28s cubic-bezier(.2,.8,.2,1) backwards; transition: opacity .3s ease, transform .42s cubic-bezier(.32,.72,0,1); }
            @keyframes rxIn { from { opacity: 0; transform: translateY(8px); } }
            /* المصحف يطلع: الشاشة تطلع لفوق وتتلاشى */
            .rx.away { opacity: 0; transform: translateY(-48px); pointer-events: none; }

            /* الترويسة: الطالب والوقت، وتحتها الدرجة وشريطها مع علامة حد النجاح */
            .rx-head { border-radius: 20px; padding: 12px 14px 14px; color: #fff; background: #013856; box-shadow: 0 10px 24px -16px rgba(1,56,86,.9); }
            .rx-h1 { display: flex; align-items: center; gap: 10px; }
            .rx-who { flex: 1; min-width: 0; }
            .rx-who b { display: block; font-size: 16px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .rx-who small { font-size: 12px; font-weight: 600; opacity: .7; }
            /* كبسولة الوقت: الوقت ثم زر الإيقاف في آخرها من اليسار */
            .rx-clock { display: flex; align-items: center; gap: 6px; padding: 3px; padding-inline-start: 12px; border-radius: 99px; background: rgba(255,255,255,.12); }
            .rx-time { font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; direction: ltr; min-width: 42px; text-align: center; }
            .rx-time.warn { color: #F5D78A; } .rx-time.bad { color: #FF9C9C; }
            .rx-pause { width: 28px; height: 28px; border: 0; border-radius: 50%; background: rgba(255,255,255,.18); color: #fff; display: grid; place-items: center; cursor: pointer; transition: background .2s; }
            .rx-pause.on { background: #F5D78A; color: #013856; }
            .rx-h2 { display: flex; align-items: flex-end; gap: 10px; margin-top: 12px; }
            .rx-sc { display: flex; align-items: baseline; gap: 8px; }
            .rx-sc b { font-size: 40px; font-weight: 900; line-height: .95; font-variant-numeric: tabular-nums; transition: color .3s; }
            .rx-sc b.pulse { animation: rxPulse .35s ease; }
            @keyframes rxPulse { 40% { transform: scale(1.08); } }
            .rx-sc span { font-size: 14px; font-weight: 800; }
            .rx-pass { margin-inline-start: auto; font-size: 11.5px; font-weight: 600; opacity: .7; padding-bottom: 3px; }
            .rx-bar { position: relative; height: 6px; margin-top: 10px; border-radius: 99px; background: rgba(255,255,255,.14); }
            /* الدرجة بالأبيض، وحالتها في شارة أخضر غامق أو أحمر غامق */
            .rx-sc b { color: #fff; }
            .rx-sc span { align-self: center; padding: 3px 10px; border-radius: 99px; color: #fff; font-size: 12.5px; }
            .rx-bar i { position: absolute; inset-block: 0; inset-inline-start: 0; border-radius: inherit; transition: width .35s ease, background-color .3s; }
            .rx-bar u { position: absolute; top: -3px; bottom: -3px; width: 2px; border-radius: 1px; background: rgba(255,255,255,.75); }

            /* العدّادات: صف لكل نوع، الرقم وزر − وزر + */
            .rx-cnt { border-radius: 20px; background: var(--card); border: 1px solid var(--line); overflow: hidden; }
            .rx-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; }
            .rx-row + .rx-row { border-top: 1px solid var(--line); }
            .rx-row i { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--c); }
            .rx-lbl { min-width: 64px; }
            .rx-row .rx-num { margin-inline-start: auto; }
            .rx-lbl b { display: block; font-size: 14.5px; font-weight: 800; color: var(--ink); }
            .rx-lbl small { font-size: 11.5px; font-weight: 600; color: var(--ink3); }
            .rx-num { min-width: 34px; text-align: center; font-size: 26px; font-weight: 900; color: var(--c); font-variant-numeric: tabular-nums; }
            .rx-num.pulse { animation: rxPulse .35s ease; }
            .rx-row button { border: 0; font-family: inherit; cursor: pointer; display: grid; place-items: center; -webkit-tap-highlight-color: transparent; touch-action: manipulation; transition: transform .12s ease, opacity .2s; }
            .rx-row button:active { transform: scale(.93); }
            .rx-min { width: 40px; height: 44px; border-radius: 12px; background: var(--card2); color: var(--ink2); font-size: 22px; font-weight: 700; }
            .rx-min:disabled { opacity: .35; cursor: default; }
            .rx-add { width: 64px; height: 44px; border-radius: 12px; background: var(--c); color: #fff; font-size: 26px; font-weight: 600; line-height: 1; box-shadow: 0 6px 12px -8px var(--c); }

            .rx-endrow { display: flex; gap: 8px; }
            .rx-end { flex: 1; height: 50px; border: 0; border-radius: 14px; background: var(--ok); color: #fff; font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer; transition: transform .12s, opacity .2s; }
            .rx-end:active { transform: scale(.98); }
            .rx-end:disabled { opacity: .6; }
            .rx-end.ask { background: #0F5132; box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 30%, transparent); }
            .rx-cancel { height: 50px; display: inline-flex; align-items: center; gap: 5px; border: 1px solid color-mix(in srgb, var(--bad) 30%, var(--line)); border-radius: 14px; background: var(--card); color: var(--bad); font-family: inherit; font-size: 13px; font-weight: 800; cursor: pointer; padding: 0 14px; }
            .rx-cancel:disabled { opacity: .5; }
            html.rx-lock, html.rx-lock body { overflow: hidden; overscroll-behavior: none; }
            html.rx-lock .app-shell { min-height: 0; }
            html.rx-lock .u-nav { display: none !important; }
            @media (max-height: 640px) {
              .rx { gap: 8px; }
              .rx-sc b { font-size: 34px; }
              .rx-row { padding: 7px 12px; }
            }
          ` }} />

          <div className="rx-head">
            <div className="rx-h1">
              <div className="rx-who">
                <b>{selected.name}</b>
                <small>الحزب {toAr(active.hizbNumber)}{isPaused ? ' · متوقف' : ''}</small>
              </div>
              <div className="rx-clock">
                <span className={`rx-time${seconds >= 600 ? ' bad' : seconds >= 300 ? ' warn' : ''}`}>
                  {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={togglePause}
                  className={`rx-pause${isPaused ? ' on' : ''}`}
                  aria-label={isPaused ? 'استئناف التسميع' : 'إيقاف مؤقت'}
                  title={isPaused ? 'استئناف التسميع' : 'إيقاف مؤقت'}
                >
                  {isPaused
                    ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                    : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg>}
                </button>
              </div>
            </div>
            <div className="rx-h2">
              <div className="rx-sc">
                <b className={pulse ? 'pulse' : ''}>{score}</b>
                <span style={{ background: failing ? RX_BAD : RX_OK }}>{failing ? 'راسب' : 'ناجح'}</span>
              </div>
              <span className="rx-pass">النجاح من {grading.pass}</span>
            </div>
            <div className="rx-bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, (score / Math.max(1, grading.total)) * 100)}%`, background: failing ? '#E0483D' : '#2FA866' }} />
              <u style={{ insetInlineStart: `${Math.min(100, (grading.pass / Math.max(1, grading.total)) * 100)}%` }} />
            </div>
          </div>

          <div className="rx-cnt">
            {([
              ['err', 'أخطاء', errors, grading.errDeduct, 'خطأ', '#C0342A'],
              ['alt', 'تنبيهات', alerts, grading.alertDeduct, 'تنبيه', '#C77A0A']
            ] as const).map(([k, label, val, d, one, c]) => (
              <div key={k} className="rx-row" style={{ ['--c' as string]: c }}>
                <button type="button" className="rx-add" onClick={() => bumpCounter(k, +1)} aria-label={`إضافة ${one}`}>+</button>
                <div className="rx-lbl">
                  <b>{label}</b>
                  <small>−{toAr(d)} لكل {one}</small>
                </div>
                <span className="rx-num">{val}</span>
                <button type="button" className="rx-min" disabled={val <= 0} onClick={() => { if (val > 0) bumpCounter(k, -1); }} aria-label={`إنقاص ${label}`}>−</button>
              </div>
            ))}
          </div>

          <div className="rx-endrow">
            <button
              type="button"
              className={`rx-end${confirmEnd ? ' ask' : ''}`}
              disabled={savingEnd || savingCancel}
              onClick={() => {
                if (!confirmEnd) { setConfirmEnd(true); setTimeout(() => setConfirmEnd(false), 3500); return; }
                setConfirmEnd(false); end();
              }}
            >
              {savingEnd ? 'جاري الحفظ…' : confirmEnd ? `تأكيد الحفظ · ${score}` : 'إنهاء وحفظ'}
            </button>
            <button type="button" className="rx-cancel" onClick={() => setConfirmCancelOpen(true)} disabled={savingEnd || savingCancel}>
              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              {savingCancel ? 'جاري الإلغاء…' : 'إلغاء'}
            </button>
          </div>
        </div>
      )}

      {active && selected && rxTrial && (
        <MushafPeekSheet
          free={pkFree}
          open={mushafOpen}
          hide={finishing}
          onOpenChange={setMushafOpen}
          onFinish={finishFromMushaf}
          onMarks={takeMushafMarks}
          syncKey={`${active.id}:${errors}:${alerts}:${isPaused ? 1 : 0}:${pausedMs}`}
        />
      )}

      {/* طبقة واضحة أثناء الحفظ: المسمع يشوف أن المنصة تشتغل، ما يحس أن الصفحة علقت */}
      {(savingEnd || finishing) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 95,
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            background: 'rgba(1,56,86,.58)',
            backdropFilter: 'blur(3px)',
            WebkitBackdropFilter: 'blur(3px)'
          }}
        >
          <div
            style={{
              background: 'var(--card)',
              borderRadius: 20,
              padding: '22px 26px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              boxShadow: '0 30px 60px -18px rgba(0,0,0,.45)'
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: '3px solid var(--line)',
                borderTopColor: 'var(--brand)',
                animation: 'rx-spin 0.8s linear infinite'
              }}
            />
            <style dangerouslySetInnerHTML={{ __html: `@keyframes rx-spin { to { transform: rotate(360deg); } }` }} />
            <b style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)' }}>جاري حفظ الجلسة…</b>
          </div>
        </div>
      )}

      {active && selected && rxTrial && (
        <>
          <style dangerouslySetInnerHTML={{ __html: `
            .rx-fail { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 20px; background: rgba(0,0,0,.4); animation: rxFade .2s ease; transition: opacity .2s ease; }
            .rx-fail.out { opacity: 0; }
            .rx-fail.out > div { transform: scale(.95); }
            @keyframes rxFade { from { opacity: 0; } }
            .rx-fail > div { width: min(340px, 100%); border-radius: 22px; background: var(--card); padding: 20px 18px 16px; text-align: center; box-shadow: 0 30px 60px -18px rgba(0,0,0,.55), 0 10px 24px -10px rgba(0,0,0,.35); animation: rxPop .25s cubic-bezier(.2,.8,.2,1); transition: transform .2s ease; }
            @keyframes rxPop { from { transform: scale(.94); opacity: 0; } }
            .rx-fail h3 { margin: 0; font-size: 19px; font-weight: 900; color: ${RX_BAD}; }
            .rx-fail p { margin: 6px 0 16px; font-size: 13.5px; font-weight: 600; color: var(--ink2); }
            .rx-fail button { width: 100%; height: 48px; border: 0; border-radius: 14px; font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
            .rx-fail .end { background: ${RX_BAD}; color: #fff; }
            .rx-fail .go { margin-top: 8px; background: var(--card2); color: var(--ink2); }
          ` }} />
          {failOpen && (
            <div className={`rx-fail${failOut ? ' out' : ''}`} role="alertdialog" aria-modal="true">
              <div>
                <h3>رسب الطالب في الحزب</h3>
                <p>درجته {score}، والنجاح من {grading.pass}.</p>
                <button type="button" className="end" disabled={savingEnd} onClick={() => closeFail(() => { if (mushafOpen) finishFromMushaf(); else end(); })}>إنهاء وحفظ</button>
                <button type="button" className="go" onClick={() => closeFail()}>متابعة التسميع</button>
              </div>
            </div>
          )}
        </>
      )}

      {confirmCancelOpen && active && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingCancel) setConfirmCancelOpen(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            display: 'grid',
            placeItems: 'center',
            padding: 16,
            background: 'var(--overlay)'
          }}
        >
          <div
            className="u-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-session-title"
            style={{ margin: 0, width: '100%', maxWidth: 400 }}
          >
            <div className="u-card-h" style={{ marginBottom: 8 }}>
              <h3 id="cancel-session-title">تأكيد إلغاء الجلسة</h3>
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(false)}
                disabled={savingCancel}
                className="u-icon-btn"
                aria-label="إغلاق"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--ink2)', lineHeight: 1.6, marginBottom: 16 }}>
              هل أنت متأكد من إلغاء جلسة التسميع الحالية للطالب <b>{selected?.name}</b> (الحزب <b>{active.hizbNumber}</b>)؟ لن يتم حفظ أو احتساب الدرجة.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(false)}
                disabled={savingCancel}
                className="u-btn u-btn-g"
              >
                تراجع
              </button>
              <button
                type="button"
                onClick={confirmCancelSession}
                disabled={savingCancel}
                className="u-btn u-btn-bad"
              >
                {savingCancel ? 'جاري الحفظ...' : 'نعم، إلغاء الجلسة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function getOrSetDeviceTag(): string {
  try {
    let t = localStorage.getItem('sard_device_tag');
    if (!t) {
      t = 'dev_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('sard_device_tag', t);
    }
    return t;
  } catch { return 'dev_anon'; }
}
