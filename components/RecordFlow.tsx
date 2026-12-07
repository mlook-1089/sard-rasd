'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import SelectMenu from '@/components/SelectMenu';
import Link from 'next/link';

type AttendanceStatus = 'present' | 'absent' | 'unset';

type HizbResult = {
  sessionId: number;
  score: number;
  passed: boolean;
  errors: number;
  alerts: number;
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
};

const ACTIVE_SESSION_STORAGE_KEY = 'rasd_active_session';
const SESSION_NOTES_STORAGE_KEY = 'sard_session_notes';
const QUICK_NOTE_TAGS = [
  'تردد في المتشابهات',
  'أحكام التجويد',
  'حفظ متقن',
  'يحتاج مراجعة'
];

export default function RecordFlow({
  committeeId,
  defaultReciterName,
  committeeIdRequired = false,
  committeesForReciter = [],
  committeeName
}: {
  committeeName?: string;
  committeeId?: number;
  defaultReciterName?: string;
  committeeIdRequired?: boolean;
  committeesForReciter?: { id: number; name: string }[];
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loaded, setLoaded] = useState(false);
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
  } | null>(null);
  const [savingRecordedEdit, setSavingRecordedEdit] = useState(false);

  const hizbCardRef = useRef<HTMLDivElement | null>(null);
  const restoredOnceRef = useRef(false);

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

  const loadStudents = useCallback(async (cId?: number): Promise<Student[]> => {
    const targetCommittee = cId ?? liveCommitteeId;
    if (!targetCommittee && committeeIdRequired) return [];
    const url = committeeIdRequired
      ? `/api/students/for-record?committeeId=${targetCommittee}`
      : `/api/students/for-record`;
    try {
      const r = await fetch(url, { cache: 'no-store' });
      const d = await r.json();
      const list: Student[] = d.students || [];
      setStudents(list);
      setLoaded(true);
      return list;
    } catch {
      return [];
    }
  }, [liveCommitteeId, committeeIdRequired]);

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
          (!committeeId || !r.committeeId || Number(r.committeeId) === Number(committeeId))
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

  // Heartbeat + unload-beacon so the server can tell a live session from an
  // orphaned one. Runs for the whole lifetime of the active session.
  useEffect(() => {
    if (!active) return;
    const sessionId = active.id;
    let cancelled = false;

    const ping = (event: 'alive' | 'unload') => {
      try {
        if (event === 'unload' && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob([JSON.stringify({ event })], { type: 'application/json' });
          navigator.sendBeacon(`/api/sessions/${sessionId}/heartbeat`, blob);
          return;
        }
        fetch(`/api/sessions/${sessionId}/heartbeat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ event }),
          keepalive: true,
          cache: 'no-store'
        }).catch(() => {});
      } catch {}
    };

    // First ping right away so last_ping_at is populated before the grace window elapses.
    ping('alive');
    const iv = setInterval(() => {
      if (!cancelled) ping('alive');
    }, 30_000);

    const onHide = () => ping('unload');
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);

    return () => {
      cancelled = true;
      clearInterval(iv);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
    };
  }, [active]);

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
  const rankOf = (s: Student) => (s.activeSession ? 0 : isLeft(s) ? 1 : isDone(s) ? 2 : 3);
  // Order is fixed from the first load; finished students move down after a page refresh.
  const orderRef = useRef<Map<number, number> | null>(null);
  if (!orderRef.current && students.length > 0) {
    const sorted = [...students].sort((a, b) => rankOf(a) - rankOf(b) || a.name.localeCompare(b.name, 'ar'));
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
      setErrorMsg('لا يمكن تسميع طالب مسجل غائباً في التحضير');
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
      alerts: Math.max(0, Math.floor(Number(res.alerts) || 0))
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
      setEditingRecordedHizb(null);
    } catch {
      setErrorMsg('خطأ في الاتصال بالخادم أثناء تعديل الرصد');
    } finally {
      setSavingRecordedEdit(false);
    }
  }

  const end = useCallback(async () => {
    if (!active || savingEnd || savingCancel) return;
    setSavingEnd(true);
    setErrorMsg(null);

    const finishedSessionId = active.id;
    const finishedStudentId = active.studentId;
    const finishedStudentName = selected?.name || 'الطالب';
    const finishedHizb = active.hizbNumber;
    const trimmedNotes = notes.trim();

    try {
      const res = await fetch(`/api/sessions/${active.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'end',
          errors: Math.max(0, Math.floor(errors)),
          alerts: Math.max(0, Math.floor(alerts)),
          durationSeconds: Math.max(0, Math.floor(seconds)),
          marks: mushafMarks.map(({ surah, ayah, type }) => ({ surah, ayah, type }))
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'تعذر حفظ الجلسة');
        setSavingEnd(false);
        return;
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
        notes: trimmedNotes || undefined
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

      if (liveCommitteeId || !committeeIdRequired) {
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

  function handleSelectStudent(s: Student) {
    setSavedResult(null);
    if (s.attendanceStatus === 'absent') {
      setErrorMsg('لا يمكن تسميع طالب مسجل غائباً في التحضير');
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
    setSelected(null);
    setChosenHizb(null);
    setSavedResult(null);
  }

  function handleNextHizbSameStudent() {
    if (!savedResult) return;
    const st = students.find((s) => s.id === savedResult.studentId);
    setSavedResult(null);
    setErrorMsg(null);
    if (!st) return;
    if (st.attendanceStatus === 'absent') {
      setErrorMsg('لا يمكن تسميع طالب مسجل غائباً في التحضير');
      return;
    }
    setSelected(st);
    setChosenHizb(st.remaining.length > 0 ? st.remaining[0] : null);
    setTimeout(() => {
      hizbCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function handleNextStudent() {
    if (!savedResult) return;
    const currentIdx = students.findIndex((s) => s.id === savedResult.studentId);
    setSavedResult(null);
    setErrorMsg(null);
    if (students.length === 0) return;

    const ordered = currentIdx >= 0
      ? [...students.slice(currentIdx + 1), ...students.slice(0, currentIdx)]
      : students;
    const nextCandidate =
      ordered.find((s) => s.attendanceStatus !== 'absent' && s.remaining.length > 0) ||
      ordered.find((s) => s.attendanceStatus !== 'absent');

    if (!nextCandidate) {
      setErrorMsg('لا يوجد طالب تالٍ متاح للتسميع في هذه اللجنة');
      return;
    }
    setSelected(nextCandidate);
    setChosenHizb(null);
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
    const onPop = () => { if (!active) { setSelected(null); setChosenHizb(null); setSavedResult(null); setEditingRecordedHizb(null); } };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [active]);

  const total = 100;
  const score = Math.max(0, total - errors * 2 - alerts * 1);
  const failing = score < 60;
  const scoreColor = score >= 70 ? 'var(--ok)' : score >= 60 ? 'var(--warn)' : 'var(--bad)';
  const scoreStatusText = score >= 70 ? 'ناجح' : score >= 60 ? 'ناجح (على الحافة)' : 'راسب';


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {errorMsg && (
        <div className="u-note bad" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span>⚠ {errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="u-btn u-btn-g sm"
            style={{ height: 28, padding: '0 10px', fontSize: 12 }}
          >
            إغلاق
          </button>
        </div>
      )}

      {savedResult && !active && (() => {
        const more = (selected?.remaining?.length ?? 0) > 0 && selected?.id === savedResult.studentId;
        return (
          <div className={`rs-ov${resShown ? ' in' : ''}`} role="dialog" aria-modal="true" aria-label="نتيجة الحزب" onClick={closeResult}>
            <style>{`
              .rs-ov { position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,20,35,.45); opacity: 0; transition: opacity .24s ease; }
              .rs-ov.in { opacity: 1; }
              .rs-box { width: 100%; max-width: 380px; background: var(--card); border-radius: 20px; padding: 20px 18px 16px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); text-align: center; transform: translateY(18px) scale(.97); opacity: 0; transition: transform .32s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
              .rs-ov.in .rs-box { transform: none; opacity: 1; }
              .rs-n { font-size: 14px; font-weight: 700; color: var(--ink2); }
              .rs-s { font-size: 56px; font-weight: 900; line-height: 1.1; margin: 6px 0 2px; font-variant-numeric: tabular-nums; }
              .rs-t { font-size: 14px; font-weight: 800; }
              .rs-a { display: grid; gap: 8px; margin-top: 18px; }
              .rs-a .u-btn { min-height: 48px; font-size: 15px; }
              @media (max-width: 640px) {
                .rs-ov { align-items: flex-end; padding: 0; }
                .rs-box { max-width: none; border-radius: 22px 22px 0 0; padding-bottom: max(16px, env(safe-area-inset-bottom)); transform: translateY(100%); opacity: 1; }
              }
              @media (prefers-reduced-motion: reduce) { .rs-ov, .rs-box { transition: none; } }
            `}</style>
            <div className="rs-box" onClick={(e) => e.stopPropagation()}>
              <div className="rs-n">{savedResult.studentName} · الحزب {savedResult.hizbNumber}</div>
              <div className="rs-s" style={{ color: savedResult.passed ? 'var(--ok)' : 'var(--bad)' }}>{savedResult.score}</div>
              <div className="rs-t" style={{ color: savedResult.passed ? 'var(--ok)' : 'var(--bad)' }}>{savedResult.passed ? 'ناجح' : 'راسب'}</div>
              <div className="rs-a">
                {more && <button type="button" onClick={handleNextHizbSameStudent} className="u-btn u-btn-p">الحزب التالي</button>}
                <button type="button" onClick={handleNextStudent} className={`u-btn ${more ? 'u-btn-g' : 'u-btn-p'}`}>الطالب التالي</button>
              </div>
            </div>
          </div>
        );
      })()}

      {!!liveCommitteeId && !active && !selected && (committeeName || reciterName) && (
        <div className="rc-who">{[committeeName, reciterName].filter(Boolean).join(' · ')}</div>
      )}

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
            <style>{`
              .rp { animation: rpIn .25s ease backwards; }
              .rp .record-student-option.u-btn { min-height: 0 !important; padding: 10px 12px !important; border-radius: 12px; }
              .rs-card { display: grid; gap: 3px; width: 100%; }
              .rs-card .l1, .rs-card .l2 { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
              .rs-card .nm { font-size: 14px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
              .rs-card .pc { font-size: 13px; font-weight: 900; font-variant-numeric: tabular-nums; flex-shrink: 0; }
              .rs-card .l2 { font-size: 11.5px; color: var(--ink3); font-weight: 600; }
              .rs-card .ct { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
              .rs-card .ct b { font-size: 12.5px; font-weight: 800; color: var(--ink2); font-variant-numeric: tabular-nums; }
              .rs-card .ct i { font-style: normal; font-size: 11px; font-weight: 800; }
              .rs-card .ct i.ok { color: var(--ok); } .rs-card .ct i.bad { color: var(--bad); }
              @keyframes rpIn { from { opacity: 0; transform: translateY(6px); } }
              .rc-who { font-size: 12.5px; font-weight: 700; color: var(--ink3); margin: -2px 2px 0; }
              .rp-h { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }
              .rp-h h3 { margin: 0; font-size: 16px; font-weight: 800; color: var(--ink); }
              .rp-flt { display: flex; gap: 6px; background: var(--card2); border-radius: 10px; padding: 3px; margin-bottom: 10px; }
              .rp-flt button { flex: 1; border: 0; background: none; border-radius: 7px; padding: 8px 4px; font-family: inherit; font-size: 13px; font-weight: 600; color: var(--ink2); cursor: pointer; transition: background .2s, color .2s, box-shadow .2s; }
              .rp-flt button b { font-size: 12px; color: var(--ink3); font-weight: 600; margin-inline-start: 3px; }
              .rp-flt button[aria-pressed="true"] { background: var(--card); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
              .rp .u-search { margin-bottom: 8px; }
            `}</style>
            <div className="rp-h">
              <h3>اختر الطالب</h3>
            </div>
            <div className="rp-flt" role="tablist">
              {([['all', 'الكل', students.length], ['present', 'الحاضرون', students.filter((s) => s.attendanceStatus === 'present').length]] as const).map(([v, l, n]) => (
                <button key={v} type="button" aria-pressed={attendanceFilter === v} onClick={() => setAttendanceFilter(v)}>{l}<b>{n}</b></button>
              ))}
            </div>

            <div className="u-search">
              <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن طالب..." />
            </div>

            {!loaded ? (
              <div className="rp-sk" aria-busy="true">
                <style>{`
                  .rp-sk { display: grid; gap: 8px; }
                  .rp-sk i { display: block; height: 66px; border-radius: 14px; background: linear-gradient(90deg, var(--card2) 0%, var(--line) 50%, var(--card2) 100%); background-size: 200% 100%; animation: rpSk 1.2s ease-in-out infinite; }
                  @keyframes rpSk { from { background-position: 100% 0; } to { background-position: -100% 0; } }
                `}</style>
                <i /><i /><i /><i />
              </div>
            ) : filtered.length === 0 ? (
              <div className="u-empty">لا يوجد طلاب</div>
            ) : (
              <div className="record-student-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
                {filtered.map((s) => {
                  const on = selected?.id === s.id;
                  const att = s.attendanceStatus ?? 'unset';
                  const isAbsent = att === 'absent';
                  const inOtherSession = Boolean(s.activeSession && !isMyActiveSession(s.activeSession));
                  const inMySession = Boolean(s.activeSession && isMyActiveSession(s.activeSession));
                  const blocked = isAbsent;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectStudent(s)}
                      aria-disabled={blocked}
                      className="u-btn record-student-option"
                      style={{
                        height: 'auto',
                        padding: '12px 14px',
                        justifyContent: 'flex-start',
                        textAlign: 'start',
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        gap: 6,
                        opacity: blocked ? 0.65 : 1,
                        cursor: blocked ? 'not-allowed' : 'pointer',
                        background: on ? 'var(--brand-soft)' : ((s.assigned?.length ?? 0) > 0 && s.remaining.length === 0) ? 'color-mix(in srgb, var(--ok) 9%, var(--card))' : 'var(--card2)',
                        color: on ? 'var(--brand-ink)' : 'var(--ink)',
                        border: on ? '2px solid var(--brand)' : blocked ? '1.5px dashed var(--bad)' : inMySession ? '2px solid var(--warn)' : '2px solid transparent'
                      }}
                    >
                      {(() => {
                        const total = s.assigned?.length ?? 0;
                        const left = s.remaining.length;
                        const pct = total ? Math.round(((total - left) / total) * 100) : 0;
                        const done = total > 0 && left === 0;
                        return (
                          <div className="rs-card">
                            <div className="l1">
                              <span className="nm">{s.name}</span>
                              <span className="pc" style={{ color: done ? 'var(--ok)' : pct > 0 ? 'var(--brand-ink)' : 'var(--ink3)' }}>{done ? '✓ خلّص' : `${pct}%`}</span>
                            </div>
                            <div className="l2">
                              <span>{[s.circleName, s.level].filter(Boolean).join(' · ') || '—'}</span>
                              <span className="ct" title="عدد أحزابه / الباقي منها">
                                {att === 'present' && <i className="ok">حاضر</i>}
                                {att === 'absent' && <i className="bad">غائب</i>}
                                <b dir="ltr">{total}/{left}</b>
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                      {s.activeSession && (
                        <span
                          className={`u-pill ${inMySession ? 'warn' : 'bad'}`}
                          style={{ fontSize: 10.5, padding: '3px 8px', alignSelf: 'flex-start' }}
                        >
                          {inMySession
                            ? `▶ استئناف جلستك (حزب ${s.activeSession.hizbNumber})`
                            : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--bad)' }} />
                                يسمّع الآن: حزب {s.activeSession.hizbNumber} ({s.activeSession.reciterName})
                              </span>}
                        </span>
                      )}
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
            const circleOrLevel = [selected.circleName, selected.level].filter(Boolean).join(' · ') || 'بدون حلقة';
            return (
              <div ref={hizbCardRef} className="hz">
                <style>{`
                  .hz { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 0 0 12px; overflow: hidden; display: grid; gap: 12px; animation: hzIn .3s cubic-bezier(.2,.8,.2,1) backwards; }
                  @keyframes hzIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
                  .hz-h { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: var(--brand); color: #fff; }
                  .hz > *:not(.hz-h) { margin-inline: 12px; }
                  .hz-h b { display: block; font-size: 15px; font-weight: 800; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                  .hz-h small { display: block; font-size: 11.5px; font-weight: 600; color: rgba(255,255,255,.72); }
                  .hz-h .st { font-size: 12px; font-weight: 800; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; flex-shrink: 0; }
                  .hz-back { flex-shrink: 0; width: 36px; height: 36px; margin-inline-start: -6px; border: 0; border-radius: 10px; background: none; color: var(--ink2); display: grid; place-items: center; cursor: pointer; transition: background .2s; }
                  .hz-back:active { background: var(--card2); }
                  .hz-sw { flex-shrink: 0; height: 30px; padding: 0 10px; border-radius: 9px; border: 1px solid rgba(255,255,255,.35); background: transparent; color: #fff; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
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
                  .hz-c.on { background: #e0f2fe; border: 2px solid #07476e; color: #07476e; } .hz-c.on b { color: #07476e; }
                  .hz-busy { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 800; color: var(--bad); }
                  .hz-busy i { width: 8px; height: 8px; border-radius: 50%; background: currentColor; animation: hzBlink 1.2s ease-in-out infinite; }
                  @keyframes hzBlink { 50% { opacity: .3; } }
                  .hz-lg { display: flex; gap: 12px; justify-content: center; font-size: 11px; font-weight: 700; color: var(--ink3); }
                  .hz-lg i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-inline-end: 4px; }
                  .hz-go { height: 52px; border: 0; border-radius: 16px; background: var(--brand); color: #fff; font-family: inherit; font-size: 16px; font-weight: 800; cursor: pointer; animation: hzIn .25s ease both; }
                  .hz-go:disabled { opacity: .5; }
                `}</style>
                <div className="hz-h">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b>{selected.name}</b>
                    <small>{circleOrLevel}</small>
                  </div>
                  {(passedCount > 0 || failedCount > 0) && (
                    <div className="st"><span style={{ color: '#8EE3B5' }}>ناجح {passedCount}</span><span style={{ color: '#FFB4B4' }}>راسب {failedCount}</span></div>
                  )}
                  <button type="button" className="hz-sw" onClick={backToList}>تبديل</button>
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
                      <div className="hz-lg"><span><i style={{ background: '#b91c1c' }} />أخطاء</span><span><i style={{ background: '#d97706' }} />تنبيهات</span></div>
                    )}
                    {selected.activeSession && !isMyActiveSession(selected.activeSession) && (
                      <div className="hz-busy"><i />يسمّع الآن عند {selected.activeSession.reciterName} · الحزب {selected.activeSession.hizbNumber}</div>
                    )}
                    {chosenHizb && !(selected.activeSession && !isMyActiveSession(selected.activeSession)) && (
                      <button type="button" className="hz-go" onClick={() => start(chosenHizb)} disabled={!reciterName.trim() || starting}>
                        {starting ? 'جاري البدء…' : `ابدأ تسميع الحزب ${chosenHizb}`}
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {editingRecordedHizb && selected && (() => {
            const e = editingRecordedHizb;
            const previewScore = Math.max(0, 100 - e.errors * 2 - e.alerts * 1);
            const previewPassed = previewScore >= 60;
            const set = (k: 'errors' | 'alerts', d: number) => setEditingRecordedHizb((p) => p ? { ...p, [k]: Math.max(0, p[k] + d) } : p);
            return (
              <div className="ed-ov" role="dialog" aria-modal="true" aria-label="تعديل الرصد" onClick={() => !savingRecordedEdit && setEditingRecordedHizb(null)}>
                <style>{`
                  .ed-ov { position: fixed; inset: 0; z-index: 75; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,20,35,.45); animation: edFade .22s ease both; }
                  @keyframes edFade { from { opacity: 0; } to { opacity: 1; } }
                  .ed-box { width: 100%; max-width: 400px; background: var(--card); border-radius: 20px; padding: 18px; display: grid; gap: 14px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); animation: edUp .3s cubic-bezier(.2,.8,.2,1) both; }
                  @keyframes edUp { from { transform: translateY(18px) scale(.97); opacity: 0; } to { transform: none; opacity: 1; } }
                  .ed-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
                  .ed-h b { font-size: 16px; font-weight: 800; color: var(--ink); }
                  .ed-h small { display: block; font-size: 12px; color: var(--ink3); font-weight: 600; }
                  .ed-s { text-align: center; }
                  .ed-s b { display: block; font-size: 56px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
                  .ed-s span { font-size: 13.5px; font-weight: 800; }
                  .ed-t { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
                  .ed-c { border-radius: 16px; color: #fff; padding: 10px; display: grid; grid-template-columns: 38px 1fr 38px; align-items: center; text-align: center; }
                  .ed-c.err { background: #B42318; } .ed-c.alt { background: #B54708; }
                  .ed-c b { font-size: 34px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
                  .ed-c small { grid-column: 1 / -1; font-size: 12.5px; font-weight: 800; margin-top: 4px; }
                  .ed-c button { width: 38px; height: 38px; border-radius: 50%; border: 0; background: rgba(0,0,0,.22); color: #fff; font-size: 20px; font-weight: 900; cursor: pointer; }
                  .ed-c button:disabled { opacity: .3; }
                  .ed-a { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
                  .ed-a .u-btn { min-height: 48px; font-size: 15px; }
                  @media (max-width: 640px) {
                    .ed-ov { align-items: flex-end; padding: 0; }
                    .ed-box { max-width: none; border-radius: 22px 22px 0 0; padding-bottom: max(18px, env(safe-area-inset-bottom)); animation-name: edSheet; }
                    @keyframes edSheet { from { transform: translateY(100%); } to { transform: none; } }
                  }
                `}</style>
                <div className="ed-box" onClick={(ev) => ev.stopPropagation()}>
                  <div className="ed-h">
                    <div><b>تعديل الحزب {e.hizbNumber}</b><small>{selected.name}</small></div>
                    <button type="button" className="u-icon-btn" aria-label="إغلاق" disabled={savingRecordedEdit} onClick={() => setEditingRecordedHizb(null)}>
                      <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                  </div>
                  <div className="ed-s" style={{ color: previewPassed ? 'var(--ok)' : 'var(--bad)' }}>
                    <b>{previewScore}</b><span>{previewPassed ? 'ناجح' : 'راسب'}</span>
                  </div>
                  <div className="ed-t">
                    {([['errors', 'err', 'الأخطاء'], ['alerts', 'alt', 'التنبيهات']] as const).map(([k, c, l]) => (
                      <div key={k} className={`ed-c ${c}`}>
                        <button type="button" onClick={() => set(k, +1)} aria-label={`زيادة ${l}`}>+</button>
                        <b>{e[k]}</b>
                        <button type="button" disabled={e[k] <= 0} onClick={() => set(k, -1)} aria-label={`إنقاص ${l}`}>−</button>
                        <small>{l}</small>
                      </div>
                    ))}
                  </div>
                  <div className="ed-a">
                    <button type="button" className="u-btn u-btn-p" onClick={saveEditedRecordedHizb} disabled={savingRecordedEdit}>{savingRecordedEdit ? 'جاري الحفظ…' : 'حفظ التعديل'}</button>
                    <button type="button" className="u-btn u-btn-g" onClick={() => setEditingRecordedHizb(null)} disabled={savingRecordedEdit}>إلغاء</button>
                  </div>
                </div>
              </div>
            );
          })()}
        </>
      )}

      {active && selected && (
        <div className={`rx${errorFlash ? ' flash' : ''}`}>
          <style>{`
            .rx { display: flex; flex-direction: column; gap: 10px; min-height: calc(100dvh - 128px); animation: rxIn .28s cubic-bezier(.2,.8,.2,1) backwards; }
            .rx-tools { display: flex; gap: 8px; }
            .rx-tools > * { flex: 1; height: 38px; border-radius: 11px; border: 1px solid var(--line); background: var(--card); color: var(--ink2); font-family: inherit; font-size: 13px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; cursor: pointer; transition: background .2s, color .2s; }
            .rx-tools > .on { background: #F5D78A; border-color: #F5D78A; color: #5c4400; }
            .rx-score { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; }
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
          `}</style>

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
            {committeeIdRequired && (
              <Link href="/reciter/mushaf-preview?view=session">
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
            {([['err', 'الأخطاء', errors, '−2'], ['alt', 'التنبيهات', alerts, '−1']] as const).map(([k, label, val, d]) => (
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
