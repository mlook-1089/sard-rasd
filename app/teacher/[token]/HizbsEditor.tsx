'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { JUZ_PRESETS, hizbsForJuz, juzsForHizbs } from '@/lib/hizbPresets';
import { surahName } from '@/lib/quranSurahs';

export type TeacherAttendance = 'present' | 'absent' | 'unset';

// Teacher-registration deadline of the active program (null = no deadline set).
export type TeacherRegistration = { closed: boolean; label: string; left: string } | null;

export type TeacherStudentRow = {
  id: number;
  name: string;
  nationalId: string | null;
  parentPhone: string | null;
  committeeId?: number | null;
  status: string;
  hizbsSet: number[];
  mandatoryHizbs: number[];
  hizbsLocked: boolean;
  target: number;
  memorized: number;
  errors: number;
  alerts: number;
  completion: number;
  avgScore: number;
  scoredCount: number;
  attendance: TeacherAttendance;
};

// Color tier based on the average score (aligned with the grading threshold pass=60)
function pctColor(p: number): string {
  if (p >= 85) return 'var(--ok)';
  if (p >= 60) return 'var(--warn)';
  if (p > 0) return '#D9551F';
  return 'var(--bad)';
}

type StudentSessionResult = {
  id: number;
  hizbNumber: number;
  reciterName: string;
  recordingMode: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number | null;
  errors: number;
  alerts: number;
  score: number | null;
  passed: boolean | null;
  marks: { surah: number; ayah: number; type: 'error' | 'alert' }[];
};

type HizbResultRow = {
  hizbNumber: number;
  latest: StudentSessionResult | null;
  attempts: number;
};

function waNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '966' + d.slice(1);
  return d;
}

function fillTemplate(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

function formatResultDate(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-SA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

function formatResultDuration(seconds: number | null): string {
  if (seconds == null) return '—';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}د ${remainder}ث`;
}

// ======================================================
// Student Detail — hizb grid view with colors + reciter
// Full-page inline view (same model as the supervisor report)
// ======================================================
type HizbStat = {
  hizb: number;
  attempts: number;
  passed: boolean;
  bestScore: number | null;
  lastDate: string | null;
  lastReciter: string | null;
  isAssigned: boolean;
};

function StudentDetail({
  token,
  student,
  circleName,
  waTemplate,
  closed,
  onBack,
  onSaved
}: {
  token: string;
  student: TeacherStudentRow;
  circleName: string;
  waTemplate: string;
  closed: boolean;
  onBack: () => void;
  onSaved: (newHizbs: number[], newStatus?: string) => void;
}) {
  const [sessions, setSessions] = useState<StudentSessionResult[]>([]);
  const [assigned, setAssigned] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focusHizb, setFocusHizb] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/teacher/${token}/students/${student.id}/results`, { cache: 'no-store' })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'تعذر تحميل نتائج الطالب');
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        setAssigned(Array.isArray(data.assignedHizbs) ? data.assignedHizbs : []);
      })
      .catch((e: any) => setError(e?.message || 'تعذر تحميل النتائج'))
      .finally(() => setLoading(false));
  }, [token, student.id]);

  const hizbStats: HizbStat[] = useMemo(() => {
    const assignedSet = new Set(assigned);
    const byHizb = new Map<number, HizbStat>();
    for (const h of assigned) {
      byHizb.set(h, { hizb: h, attempts: 0, passed: false, bestScore: null, lastDate: null, lastReciter: null, isAssigned: true });
    }
    const sorted = [...sessions].sort((a, b) =>
      new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
    );
    for (const r of sorted) {
      let stat = byHizb.get(r.hizbNumber);
      if (!stat) {
        stat = { hizb: r.hizbNumber, attempts: 0, passed: false, bestScore: null, lastDate: null, lastReciter: null, isAssigned: assignedSet.has(r.hizbNumber) };
        byHizb.set(r.hizbNumber, stat);
      }
      stat.attempts++;
      if (r.passed === true) stat.passed = true;
      if (r.score != null && (stat.bestScore == null || r.score > stat.bestScore)) {
        stat.bestScore = r.score;
      }
      stat.lastDate = r.startedAt;
      stat.lastReciter = r.reciterName || stat.lastReciter;
    }
    return Array.from(byHizb.values()).sort((a, b) => a.hizb - b.hizb);
  }, [assigned, sessions]);

  const focusSessions = useMemo(() => {
    if (focusHizb == null) return [];
    return sessions
      .filter((r) => r.hizbNumber === focusHizb)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  }, [sessions, focusHizb]);

  const wa = waNumber(student.parentPhone);
  const waText = fillTemplate(waTemplate, {
    name: student.name,
    memorized: student.memorized,
    hizbs: student.target,
    errors: student.errors,
    alerts: student.alerts,
    completion: student.completion
  });
  const waUrl = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(waText)}` : null;

  return (
    <div style={{ maxWidth: 1120, width: '100%', margin: '0 auto', padding: '12px', boxSizing: 'border-box' }} className="u-page">
      <TeacherReportStyles />

      <div className="u-top">
        <div>
          <div className="u-sub">تقرير الحلقة · حلقة {circleName}</div>
          <h1>{student.name}</h1>
        </div>
        <div className="u-actions" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <HizbsEditor
            token={token}
            studentId={student.id}
            initial={student.hizbsSet}
            mandatory={student.mandatoryHizbs}
            studentName={student.name}
            editingLocked={student.hizbsLocked}
            closed={closed}
            compact
            onSaved={onSaved}
          />
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="u-icon-btn u-icon-btn-whatsapp"
              title={`إرسال تقرير ${student.name} عبر واتساب`}
              aria-label={`إرسال تقرير ${student.name} عبر واتساب`}
              style={{ textDecoration: 'none' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M19.11 4.9A10.14 10.14 0 0 0 11.9 2a10.08 10.08 0 0 0-8.7 15.17L2 22l4.95-1.17A10.07 10.07 0 0 0 11.9 22a10.08 10.08 0 0 0 7.21-17.1zM11.9 20.14a8.37 8.37 0 0 1-4.27-1.17l-.3-.18-3.1.73.82-3.04-.2-.31a8.37 8.37 0 0 1 7.05-12.83 8.3 8.3 0 0 1 5.9 2.45 8.3 8.3 0 0 1-5.9 14.35zm4.57-6.26c-.25-.12-1.47-.72-1.7-.8-.22-.09-.39-.13-.56.13s-.65.8-.8.97c-.14.17-.3.19-.55.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.39-1.72-.14-.25-.02-.38.1-.5.1-.1.23-.3.34-.44.11-.14.14-.25.21-.42.07-.17.04-.31-.02-.44-.06-.13-.56-1.35-.76-1.85-.2-.48-.4-.42-.56-.42h-.47c-.17 0-.44.06-.67.31-.22.25-.87.85-.87 2.07 0 1.22.9 2.4 1.02 2.57.12.17 1.77 2.72 4.3 3.81.6.26 1.07.42 1.44.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.19.21-.58.21-1.08.14-1.19-.06-.1-.23-.16-.47-.28z"/></svg>
            </a>
          )}
          <button type="button" onClick={onBack} className="u-btn u-btn-g sm">← رجوع</button>
        </div>
      </div>

      <div className="u-card">
        <div className="u-card-h">
          <h3>سجل الأحزاب</h3>
          <span className="u-pill mute">اضغط على الحزب لتفاصيله</span>
        </div>

        {loading ? (
          <div className="u-empty">...جاري التحميل</div>
        ) : error ? (
          <div className="u-note bad">{error}</div>
        ) : hizbStats.length === 0 ? (
          <div className="u-empty">لا توجد أحزاب مسندة ولا جلسات مسجّلة لهذا الطالب</div>
        ) : (
          <>
            <div className="hz-grid">
              {hizbStats.map((h) => {
                const cls = h.passed ? 'passed' : (h.attempts > 0 ? 'attempted' : 'pending');
                const status = h.passed ? 'منجز' : (h.attempts > 0 ? 'لم يُجتز' : 'لم يُسمّع');
                return (
                  <div
                    key={h.hizb}
                    className={`hz-card ${cls} ${!h.isAssigned ? 'extra' : ''}`}
                    onClick={() => setFocusHizb(h.hizb)}
                  >
                    {h.attempts > 0 && <span className="hz-attempts">×{h.attempts}</span>}
                    {!h.isAssigned && <span className="hz-extra-tag">خارج المسند</span>}
                    <div className="hz-num">{h.hizb}</div>
                    <div className="hz-label">الحزب</div>
                    <span className="hz-status">{status}</span>
                    {h.bestScore != null && (
                      <div className="hz-score">الدرجة: {h.bestScore}</div>
                    )}
                    {h.lastReciter && (
                      <div className="hz-reciter" title={`آخر مسمع: ${h.lastReciter}`}>
                        {h.lastReciter}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="hz-legend">
              <span className="leg"><span className="dot ok" />منجز</span>
              <span className="leg"><span className="dot warn" />لم يُجتز بعد</span>
              <span className="leg"><span className="dot mute" />لم يُسمّع</span>
            </div>
          </>
        )}
      </div>

      {/* Hizb detail bottom sheet */}
      <div className={`u-sheet-bg ${focusHizb != null ? 'show' : ''}`} onClick={() => setFocusHizb(null)} />
      <div className={`u-sheet ${focusHizb != null ? 'show' : ''}`}>
        <div className="grab" />
        {focusHizb != null && (
          <>
            <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, marginBottom: 12 }}>
              الحزب {focusHizb} · {student.name}
            </div>
            {focusSessions.length === 0 ? (
              <div className="u-empty" style={{ margin: '20px 0' }}>لم يُسمَّع هذا الحزب بعد</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 12 }}>
                {focusSessions.map((r) => {
                  const cls = r.passed === true ? 'passed' : r.passed === false ? 'failed' : 'open';
                  return (
                    <div key={r.id} className={`sess-card ${cls}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                        <b style={{ fontSize: 13 }}>{formatResultDate(r.startedAt)}</b>
                        {r.score != null ? (
                          <span className={`u-pill ${r.passed ? 'ok' : 'bad'}`}>{r.score}</span>
                        ) : (
                          <span className="u-pill mute">مفتوحة</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 10, fontSize: 12, flexWrap: 'wrap', color: 'var(--ink2)' }}>
                        <span style={{ color: 'var(--bad)' }}>أخطاء: <b>{r.errors}</b></span>
                        <span style={{ color: 'var(--warn)' }}>تنبيهات: <b>{r.alerts}</b></span>
                        <span>مدة الجلسة: <b>{formatResultDuration(r.durationSeconds)}</b></span>
                        {r.recordingMode === 'mushaf' && <span className="u-pill brand">رصد بالمصحف</span>}
                      </div>
                      {Array.isArray(r.marks) && r.marks.length > 0 && (
                        <details className="session-mark-details">
                          <summary>تفاصيل الأخطاء والتنبيهات ({r.marks.length})</summary>
                          <div className="session-mark-list">
                            {r.marks.map((mark, index) => (
                              <span key={`${r.id}-${mark.surah}-${mark.ayah}-${mark.type}-${index}`} className={`session-mark ${mark.type}`}>
                                {mark.type === 'error' ? 'خطأ' : 'تنبيه'} · سورة {surahName(mark.surah)} · الآية {mark.ayah}
                              </span>
                            ))}
                          </div>
                        </details>
                      )}
                      <div>
                        <span className="sess-reciter">
                          <svg width="11" height="11" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 11V7a2 2 0 10-4 0v4M5 11h14l-1 10H6L5 11z"/>
                          </svg>
                          المسمع: {r.reciterName || 'بدون اسم'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <button className="u-btn u-btn-g w sm" onClick={() => setFocusHizb(null)} style={{ marginTop: 6 }}>
              إغلاق
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// Shared styles block used by the teacher report table + student detail view
function TeacherReportStyles() {
  return (
    <style dangerouslySetInnerHTML={{ __html: `
      .st-rpt-card { background: var(--card); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: var(--shadow); }
      .st-rpt-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
      .st-rpt-scroll::-webkit-scrollbar { height: 4px; }
      .st-rpt-scroll::-webkit-scrollbar-thumb { background: var(--line2); border-radius: 4px; }
      .st-rpt-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid var(--line); gap: 10px; background: linear-gradient(0deg, var(--card2), var(--card)); }
      .st-rpt-title { font-weight: 800; font-size: 15.5px; color: var(--ink); }
      .st-rpt-sub { color: var(--ink3); font-size: 11.5px; margin-top: 2px; }
      .st-rpt-count { background: var(--brand-soft); color: var(--brand-ink); padding: 4px 11px; border-radius: 99px; font-weight: 800; font-size: 12.5px; font-variant-numeric: tabular-nums; display: inline-flex; align-items: center; gap: 4px; }
      .st-rpt-table { width: 100%; border-collapse: collapse; }
      .st-rpt-table th { padding: 10px 12px; text-align: center; font-size: 12.5px; font-weight: 700; color: var(--ink3); border-bottom: 1px solid var(--line); background: var(--card2); white-space: nowrap; }
      .st-rpt-table th:first-child { text-align: start; padding-inline-start: 16px; }
      .st-rpt-table td { padding: 12px; text-align: center; font-size: 14px; border-bottom: 1px solid var(--line); color: var(--ink); font-variant-numeric: tabular-nums; }
      .st-rpt-table td:first-child { text-align: start; padding-inline-start: 16px; }
      .st-rpt-table td:last-child { padding-inline-end: 10px; }
      .st-rpt-table tr:last-child td { border-bottom: 0; }
      .st-rpt-table tr:hover td { background: var(--card2); }
      .st-rpt-link { color: var(--brand-ink); text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--brand-ink) 40%, transparent); text-underline-offset: 3px; font-weight: 700; background: none; border: 0; padding: 0; cursor: pointer; font-family: inherit; font-size: 14.5px; text-align: start; }
      .st-rpt-link:hover { text-decoration-color: var(--brand-ink); }
      .st-progress { width: min(230px, 100%); margin-inline:auto; text-align:start; }
      .st-progress-value { display:flex; align-items:baseline; gap:3px; font-size:12px; color:var(--ink2); }
      .st-progress-value b { color:var(--ink); font-size:15px; }
      .st-progress-track { height:5px; margin:5px 0 4px; overflow:hidden; border-radius:99px; background:var(--line); }
      .st-progress-track span { display:block; height:100%; border-radius:inherit; background:var(--brand); }
      .st-progress small { color:var(--ink3); font-size:10.5px; }
      .st-row-actions { display: inline-flex; gap: 6px; justify-content: center; align-items: center; flex-wrap: wrap; }

      /* === Mobile (≤ 640px): switch from a cramped table to per-student cards === */
      .st-desktop-view { display: block; }
      .st-mobile-view { display: none; }
      @media (max-width: 640px) {
        .st-desktop-view { display: none !important; }
        .st-mobile-view { display: block !important; }
        .st-mobile-view.st-cards-list { display: flex !important; }
        .st-rpt-head { padding: 12px 14px; }
      }

      .st-cards-list {
        flex-direction: column;
      }
      .st-stu-card {
        background: var(--card);
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 9px;
        border-bottom: 1px solid var(--line);
      }
      .st-stu-card:last-child { border-bottom: 0; }
      .st-stu-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .st-stu-name {
        background: none;
        border: 0;
        color: var(--brand-ink);
        font-weight: 800;
        font-size: 15px;
        text-align: start;
        padding: 0;
        text-decoration: underline;
        text-decoration-color: color-mix(in srgb, var(--brand-ink) 40%, transparent);
        text-underline-offset: 3px;
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: inherit;
        cursor: pointer;
      }
      .st-stu-pct {
        direction: ltr;
        font-weight: 800;
        font-size: 14.5px;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
        padding: 4px 11px;
        border-radius: 99px;
        background: color-mix(in srgb, currentColor 12%, transparent);
        border: 1px solid color-mix(in srgb, currentColor 30%, transparent);
      }
      .st-stu-meta {
        color: var(--ink2);
        font-size: 12.5px;
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
      }
      .st-stu-meta .sep { color: var(--ink3); opacity: .5; }
      .st-stu-meta b { color: var(--ink); font-weight: 700; margin-inline-start: 3px; }
      .st-stu-actions {
        display: flex;
        gap: 8px;
        align-items: stretch;
        padding-top: 2px;
      }
      .st-stu-actions .teacher-hizbs-btn,
      .st-stu-actions > button,
      .st-stu-actions > .u-btn { flex: 1; min-height: 40px; }
      .st-stu-actions .u-icon-btn { flex-shrink: 0; width: 40px !important; height: 40px !important; min-width: 40px !important; min-height: 40px !important; }

      .hz-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 10px; }
      .hz-card { background: var(--card); border: 1.5px solid var(--line); border-radius: 14px; padding: 10px 8px 9px; text-align: center; cursor: pointer; transition: transform .12s, box-shadow .12s, border-color .12s; position: relative; overflow: hidden; }
      .hz-card:hover { transform: translateY(-1px); box-shadow: var(--shadow); }
      .hz-card .hz-num { font-size: 22px; font-weight: 800; color: var(--ink); font-variant-numeric: tabular-nums; line-height: 1.1; }
      .hz-card .hz-label { font-size: 10.5px; color: var(--ink3); margin-top: 1px; }
      .hz-card .hz-status { display: inline-block; margin-top: 7px; font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 99px; }
      .hz-card.passed { background: linear-gradient(0deg, color-mix(in srgb, var(--ok) 11%, var(--card)), var(--card)); border-color: color-mix(in srgb, var(--ok) 45%, var(--line)); }
      .hz-card.passed .hz-num { color: var(--ok); }
      .hz-card.passed .hz-status { background: var(--ok-soft); color: var(--ok); }
      .hz-card.attempted { background: linear-gradient(0deg, color-mix(in srgb, var(--warn) 11%, var(--card)), var(--card)); border-color: color-mix(in srgb, var(--warn) 45%, var(--line)); }
      .hz-card.attempted .hz-num { color: var(--warn); }
      .hz-card.attempted .hz-status { background: var(--warn-soft); color: var(--warn); }
      .hz-card.pending .hz-num { color: var(--ink3); }
      .hz-card.pending .hz-status { background: var(--muted-bg); color: var(--ink3); }
      .hz-card.extra { border-style: dashed; border-color: color-mix(in srgb, var(--brand-ink) 35%, var(--line)); }
      .hz-score { font-size: 12px; font-weight: 700; margin-top: 4px; color: var(--ink2); }
      .hz-reciter { font-size: 10.5px; margin-top: 5px; color: var(--ink2); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: var(--muted-bg); padding: 2px 6px; border-radius: 6px; }
      .hz-attempts { position: absolute; top: 6px; inset-inline-end: 6px; font-size: 10px; color: var(--ink3); font-weight: 700; background: var(--muted-bg); padding: 1px 6px; border-radius: 99px; }
      .hz-extra-tag { position: absolute; top: 6px; inset-inline-start: 6px; font-size: 9.5px; color: var(--brand-ink); font-weight: 700; background: var(--brand-soft); padding: 1px 6px; border-radius: 99px; }
      .hz-legend { display: flex; gap: 12px; flex-wrap: wrap; font-size: 12px; margin-top: 12px; color: var(--ink2); }
      .hz-legend .leg { display: inline-flex; align-items: center; gap: 5px; }
      .hz-legend .dot { width: 10px; height: 10px; border-radius: 50%; }
      .hz-legend .dot.ok { background: var(--ok); }
      .hz-legend .dot.warn { background: var(--warn); }
      .hz-legend .dot.mute { background: var(--ink3); }

      .sess-card { border: 1px solid var(--line); border-radius: 11px; padding: 10px 12px; }
      .sess-card.passed { background: var(--ok-soft); border-color: color-mix(in srgb, var(--ok) 35%, var(--line)); }
      .sess-card.failed { background: var(--bad-soft); border-color: color-mix(in srgb, var(--bad) 35%, var(--line)); }
      .sess-card.open { background: var(--muted-bg); }
      .sess-reciter { display: inline-flex; align-items: center; gap: 4px; background: var(--card); border: 1px solid var(--line); padding: 3px 9px; border-radius: 99px; font-size: 11.5px; font-weight: 700; color: var(--brand-ink); margin-top: 6px; }
      .session-mark-details { margin-top: 8px; border-top: 1px solid var(--line); padding-top: 7px; }
      .session-mark-details summary { cursor: pointer; color: var(--brand-ink); font-size: 12px; font-weight: 700; }
      .session-mark-list { display: flex; flex-direction: column; gap: 5px; margin-top: 7px; }
      .session-mark { display: block; border-radius: 9px; padding: 6px 8px; font-size: 11.5px; font-weight: 700; }
      .session-mark.error { color: var(--bad); background: color-mix(in srgb, var(--bad) 9%, transparent); }
      .session-mark.alert { color: var(--warn); background: color-mix(in srgb, var(--warn) 10%, transparent); }
    ` }} />
  );
}

export default function HizbsEditor({
  token,
  studentId,
  initial,
  mandatory,
  studentName,
  editingLocked: lockedByAdmin = false,
  closed = false,
  compact = false,
  onSaved
}: {
  token: string;
  studentId: number;
  initial: number[];
  mandatory: number[];
  studentName: string;
  editingLocked?: boolean;
  closed?: boolean;
  compact?: boolean;
  onSaved?: (newHizbs: number[], newStatus?: string) => void;
}) {
  const router = useRouter();
  const editingLocked = lockedByAdmin || closed;
  const lockTitle = closed ? 'انتهى موعد تسجيل الأجزاء' : 'تعديل الأجزاء مقفل من الإدارة';
  const [open, setOpen] = useState(false);
  const [savedHizbs, setSavedHizbs] = useState<number[]>(initial);
  const [sel, setSel] = useState<Set<number>>(new Set(juzsForHizbs(initial)));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const selectionRef = useRef<Set<number>>(new Set(juzsForHizbs(initial)));
  const touchStartsRef = useRef(new Map<number, { x: number; y: number }>());
  const suppressedTouchClicksRef = useRef(new Map<number, number>());
  const savedJuzs = juzsForHizbs(savedHizbs);
  const mandatoryJuzs = juzsForHizbs(mandatory);

  function replaceSelection(next: Set<number>) {
    selectionRef.current = next;
    setSel(next);
  }

  useEffect(() => {
    setSavedHizbs(initial);
    replaceSelection(new Set(juzsForHizbs(initial)));
  }, [initial]);

  const [shown, setShown] = useState(false);

  function openModal() {
    replaceSelection(new Set(juzsForHizbs(savedHizbs)));
    setErr(null);
    setOpen(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
  }

  function closeModal() {
    setShown(false);
    setTimeout(() => setOpen(false), 280);
  }

  function toggle(n: number) {
    if (saving) return;
    if (mandatoryJuzs.includes(n)) return;
    // Keep an immediate source of truth in addition to React state. This makes
    // consecutive mobile taps (and an immediate Save tap) deterministic even
    // before React has painted the previous selection.
    const next = new Set(selectionRef.current);
    if (next.has(n)) next.delete(n); else next.add(n);
    replaceSelection(next);
  }

  function beginTouchTap(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== 'touch') return;
    touchStartsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function finishTouchTap(event: React.PointerEvent<HTMLButtonElement>, n: number) {
    if (event.pointerType !== 'touch') return;
    const start = touchStartsRef.current.get(event.pointerId);
    touchStartsRef.current.delete(event.pointerId);
    if (!start) return;
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (moved > 12) return;

    // Handle the touch immediately instead of waiting for the compatibility
    // click. Suppress that later click so one tap can never toggle twice.
    event.preventDefault();
    suppressedTouchClicksRef.current.set(n, Date.now() + 700);
    toggle(n);
  }

  function handleJuzClick(event: React.MouseEvent<HTMLButtonElement>, n: number) {
    const suppressUntil = suppressedTouchClicksRef.current.get(n) || 0;
    if (Date.now() < suppressUntil) {
      event.preventDefault();
      return;
    }
    suppressedTouchClicksRef.current.delete(n);
    toggle(n);
  }

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving]);

  function selectAll() {
    if (saving) return;
    replaceSelection(new Set(Array.from({ length: 30 }, (_, i) => i + 1)));
  }

  function clearAll() {
    if (saving) return;
    replaceSelection(new Set(mandatoryJuzs));
  }

  function togglePreset(juzs: readonly number[]) {
    if (saving) return;
    const current = selectionRef.current;
    const complete = juzs.every((n) => current.has(n));
    if (!complete) {
      replaceSelection(new Set([...current, ...juzs]));
      return;
    }
    const next = new Set(current);
    for (const n of juzs) {
      if (!mandatoryJuzs.includes(n)) next.delete(n);
    }
    replaceSelection(next);
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setErr(null);
    const chosenJuzs = Array.from(selectionRef.current).sort((a, b) => a - b);
    const chosenHizbs = chosenJuzs.flatMap(hizbsForJuz);
    try {
      const res = await fetch(`/api/teacher/${token}/students/${studentId}/hizbs`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ juzs: chosenJuzs })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(d.error || 'فشل الحفظ');
      }
      const nextHizbs: number[] = Array.isArray(d.hizbs) ? d.hizbs : chosenHizbs;
      setSavedHizbs(nextHizbs);
      replaceSelection(new Set(juzsForHizbs(nextHizbs)));
      onSaved?.(nextHizbs, d.status);
      closeModal();
      router.refresh();
    } catch (e: any) {
      setErr(e.message || 'فشل الحفظ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        disabled={editingLocked}
        className={`u-btn ${editingLocked ? 'u-btn-g' : 'u-btn-p'}${compact ? ' sm teacher-hizbs-btn' : ''}`}
        title={editingLocked ? lockTitle : `تحديد أجزاء ${studentName}`}
      >
        {editingLocked && <span aria-hidden="true" style={{ fontSize: 13 }}>🔒</span>}
        <span>{editingLocked ? `مقفلة (${savedJuzs.length})` : compact ? `الأجزاء (${savedJuzs.length})` : `تحديد الأجزاء (${savedJuzs.length})`}</span>
      </button>

      {open && (() => {
        const chosen = Array.from(sel).sort((a, b) => a - b);
        const n = chosen.length;
        const parts: string[] = [];
        for (let i = 0; i < chosen.length; i++) {
          const start = chosen[i];
          let end = start;
          while (i + 1 < chosen.length && chosen[i + 1] === end + 1) end = chosen[++i];
          parts.push(end > start ? `${start}–${end}` : String(start));
        }
        const countLabel = n === 0 ? 'لم تُحدَّد أجزاء' : n === 1 ? 'جزء واحد' : n === 2 ? 'جزءان' : n <= 10 ? `${n} أجزاء` : `${n} جزءًا`;
        const changed = n !== savedJuzs.length || chosen.some((j) => !savedJuzs.includes(j));
        return (
          <div
            className={`jz-ov${shown ? ' in' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={`أجزاء ${studentName}`}
            onClick={() => !saving && closeModal()}
          >
            <style>{`
              .jz-ov { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,20,35,.45); opacity: 0; transition: opacity .28s ease; }
              .jz-ov.in { opacity: 1; }
              .jz-sheet { width: 100%; max-width: 460px; max-height: 90vh; background: var(--card); border-radius: 22px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); display: flex; flex-direction: column; overflow: hidden; transform: translateY(24px) scale(.98); opacity: 0; transition: transform .34s cubic-bezier(.2,.8,.2,1), opacity .24s ease; }
              .jz-ov.in .jz-sheet { transform: none; opacity: 1; }
              .jz-grip { display: none; width: 38px; height: 4px; border-radius: 99px; background: var(--line2, var(--line)); margin: 8px auto 0; }
              .jz-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 16px 18px 10px; }
              .jz-head h3 { margin: 0; font-size: 17px; font-weight: 800; color: var(--ink); }
              .jz-sum { margin-top: 3px; font-size: 13px; font-weight: 700; color: var(--brand-ink); display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; min-height: 20px; }
              .jz-sum.zero { color: var(--ink3); font-weight: 600; }
              .jz-sum small { color: var(--ink3); font-weight: 600; font-size: 12px; font-variant-numeric: tabular-nums; }
              .jz-x { width: 38px; height: 38px; border-radius: 50%; border: 0; background: var(--card2); color: var(--ink2); display: grid; place-items: center; cursor: pointer; flex-shrink: 0; transition: background .2s; }
              .jz-x:hover { background: var(--line); }
              .jz-quick { display: flex; gap: 6px; overflow-x: auto; padding: 2px 18px 12px; scrollbar-width: none; }
              .jz-quick::-webkit-scrollbar { display: none; }
              .jz-quick button { flex-shrink: 0; height: 34px; padding: 0 13px; border-radius: 99px; border: 1px solid var(--line); background: var(--card); color: var(--ink2); font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; transition: background .2s, color .2s, border-color .2s; }
              .jz-quick button.on { background: var(--brand); border-color: var(--brand); color: #fff; }
              .jz-body { overflow-y: auto; padding: 4px 18px 14px; overscroll-behavior: contain; }
              .jz-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
              .jz-c { position: relative; aspect-ratio: 1; border: 0; border-radius: 14px; background: var(--card2); color: var(--ink); font-family: inherit; font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; user-select: none; transition: background .2s, color .2s, transform .15s, box-shadow .2s; }
              .jz-c:active:not(:disabled) { transform: scale(.92); }
              .jz-c.on { background: var(--brand); color: #fff; box-shadow: 0 6px 14px -8px var(--brand); animation: jzPop .26s cubic-bezier(.2,.8,.2,1); }
              @keyframes jzPop { 0% { transform: scale(.88); } 60% { transform: scale(1.06); } 100% { transform: none; } }
              .jz-c.locked { background: #B8912E; color: #fff; cursor: default; }
              .jz-c.locked i { position: absolute; top: 4px; inset-inline-end: 5px; font-size: 9px; font-style: normal; opacity: .85; }
              .jz-note { margin-top: 10px; font-size: 12px; color: #8A6B1E; }
              .jz-err { margin-top: 10px; font-size: 13px; font-weight: 700; color: color-mix(in srgb, var(--bad) 78%, #000); }
              .jz-foot { padding: 12px 18px; padding-bottom: max(12px, env(safe-area-inset-bottom)); border-top: 1px solid var(--line); }
              .jz-save { width: 100%; height: 48px; border: 0; border-radius: 14px; background: var(--brand); color: #fff; font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer; transition: opacity .2s, transform .15s; }
              .jz-save:active:not(:disabled) { transform: scale(.98); }
              .jz-save:disabled { opacity: .4; cursor: default; }
              @media (max-width: 640px) {
                .jz-ov { align-items: flex-end; padding: 0; }
                .jz-sheet { max-width: none; border-radius: 22px 22px 0 0; max-height: 92dvh; transform: translateY(100%); opacity: 1; }
                .jz-grip { display: block; }
                .jz-head { padding-top: 10px; }
              }
              @media (prefers-reduced-motion: reduce) {
                .jz-ov, .jz-sheet, .jz-c { transition: none; animation: none; }
              }
            `}</style>
            <div className="jz-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="jz-grip" aria-hidden="true" />
              <div className="jz-head">
                <div>
                  <h3>{studentName}</h3>
                  <div className={`jz-sum${n === 0 ? ' zero' : ''}`}>
                    {countLabel}
                    {n > 0 && <small dir="ltr">{parts.join('، ')}</small>}
                  </div>
                </div>
                <button type="button" className="jz-x" onClick={() => !saving && closeModal()} disabled={saving} aria-label="إغلاق">
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              <div className="jz-quick" aria-label="اختيار سريع">
                {JUZ_PRESETS.map((preset) => {
                  const complete = preset.juzs.every((j) => sel.has(j));
                  return (
                    <button key={preset.id} type="button" disabled={saving} className={complete ? 'on' : ''} onClick={() => togglePreset(preset.juzs)}>
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="jz-body">
                <div className="jz-grid">
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
                    const on = sel.has(j);
                    const isMandatory = mandatoryJuzs.includes(j);
                    return (
                      <button
                        key={j}
                        onPointerDown={beginTouchTap}
                        onPointerUp={(event) => finishTouchTap(event, j)}
                        onPointerCancel={(event) => touchStartsRef.current.delete(event.pointerId)}
                        onClick={(event) => handleJuzClick(event, j)}
                        disabled={saving || isMandatory}
                        className={`jz-c${isMandatory ? ' locked' : on ? ' on' : ''}`}
                        type="button"
                        aria-pressed={on}
                        aria-label={`الجزء ${j}`}
                        title={isMandatory ? 'مسجّل في الاختبار المركزي' : undefined}
                      >
                        {isMandatory && <i aria-hidden="true">🔒</i>}
                        {j}
                      </button>
                    );
                  })}
                </div>
                {mandatoryJuzs.length > 0 && <div className="jz-note">🔒 مسجّلة في الاختبار المركزي</div>}
                {err && <div className="jz-err">{err}</div>}
              </div>

              <div className="jz-foot">
                <button type="button" className="jz-save" onClick={save} disabled={saving || !changed}>
                  {saving ? 'جاري الحفظ…' : 'حفظ'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}

function AbsentButton({
  token,
  studentId,
  studentName,
  attendance,
  hasActiveProgram,
  onChanged,
  variant = 'full'
}: {
  token: string;
  studentId: number;
  studentName: string;
  attendance: TeacherAttendance;
  hasActiveProgram: boolean;
  onChanged: (status: TeacherAttendance) => void;
  variant?: 'full' | 'compact';
}) {
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isAbsent = attendance === 'absent';
  const isPresent = attendance === 'present';

  async function toggle() {
    if (saving || !hasActiveProgram) return;
    const next: TeacherAttendance = isAbsent ? 'unset' : 'absent';
    setSaving(true);
    setErr(null);
    const prev = attendance;
    onChanged(next);
    try {
      const res = await fetch(`/api/teacher/${token}/students/${studentId}/attendance`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ status: next })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        onChanged(prev);
        throw new Error(d.error || 'فشل الحفظ');
      }
    } catch (e: any) {
      setErr(e?.message || 'فشل الحفظ');
      setTimeout(() => setErr(null), 3000);
    } finally {
      setSaving(false);
    }
  }

  const title = !hasActiveProgram
    ? 'لا يوجد برنامج نشط حالياً'
    : isPresent
      ? `${studentName} مسجّل حاضراً — اضغط لتعليمه غياباً إن لم يحضر`
      : isAbsent
        ? `${studentName} معلَّم كغائب — اضغط للتراجع`
        : `تعليم ${studentName} غائباً في البرنامج الحالي`;

  const label = isAbsent ? 'تراجع عن الغياب' : 'لن يحضر';
  const classes = isAbsent
    ? 'u-btn u-btn-bad'
    : isPresent
      ? 'u-btn u-btn-g'
      : 'u-btn u-btn-s';

  const compactClass = variant === 'compact' ? ' sm teacher-absent-btn' : '';

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={saving || !hasActiveProgram}
      className={`${classes}${compactClass}`}
      title={err || title}
      aria-pressed={isAbsent}
    >
      {saving ? '...' : (
        <>
          <span aria-hidden="true" style={{ fontSize: 13 }}>{isAbsent ? '✓' : '✕'}</span>
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

// Registration state of one student: ajzaa assigned, «لن يحضر», or nothing yet.
function regState(r: TeacherStudentRow): { state: 'reg' | 'absent' | 'none'; label: string; ranges: string } {
  if (r.attendance === 'absent') return { state: 'absent', label: 'لن يحضر', ranges: '' };
  const juzs = Array.from(new Set(r.hizbsSet.map((h) => Math.ceil(h / 2)))).sort((a, b) => a - b);
  if (juzs.length === 0) return { state: 'none', label: 'لم يُسجَّل', ranges: '' };
  const parts: string[] = [];
  for (let i = 0; i < juzs.length; i++) {
    const start = juzs[i];
    let end = start;
    while (i + 1 < juzs.length && juzs[i + 1] === end + 1) end = juzs[++i];
    parts.push(end > start ? `${start}–${end}` : String(start));
  }
  const n = juzs.length;
  const label = n === 1 ? 'جزء' : n === 2 ? 'جزءان' : n <= 10 ? `${n} أجزاء` : `${n} جزءًا`;
  return { state: 'reg', label, ranges: parts.join('، ') };
}

function RegStatus({ row }: { row: TeacherStudentRow }) {
  const s = regState(row);
  return (
    <span className={`tp-st ${s.state}`}>
      <i aria-hidden="true" />
      {s.label}
      {s.ranges && <small dir="ltr">{s.ranges}</small>}
    </span>
  );
}

export function TeacherPortalClient({
  token,
  circleName,
  waTemplate,
  initialRows,
  hasActiveProgram,
  activeProgramName,
  registration
}: {
  token: string;
  circleName: string;
  waTemplate: string;
  initialRows: TeacherStudentRow[];
  hasActiveProgram: boolean;
  activeProgramName: string | null;
  registration: TeacherRegistration;
}) {
  const closed = !!registration?.closed;
  const [rows, setRows] = useState<TeacherStudentRow[]>(initialRows);

  useEffect(() => {
    setRows(initialRows);
  }, [initialRows]);

  function handleAttendanceChanged(studentId: number, status: TeacherAttendance) {
    setRows((prev) => prev.map((r) => (r.id === studentId ? { ...r, attendance: status } : r)));
  }

  function handleStudentSaved(studentId: number, newHizbs: number[], newStatus?: string) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== studentId) return r;
        const target = newHizbs.length;
        const completion = target > 0 ? Math.round((r.memorized / target) * 100) : 0;
        const status =
          newStatus ??
          (target === 0
            ? 'waiting_hizbs'
            : r.committeeId
              ? 'active'
              : r.status === 'active'
                ? 'active'
                : 'waiting_committee');
        return {
          ...r,
          hizbsSet: newHizbs,
          target,
          completion,
          status
        };
      })
    );
  }

  const [sel, setSel] = useState<number | null>(null);
  // Not-yet-registered students first, so the teacher sees what is left.
  const sortedRows = useMemo(() => {
    const rank = { none: 0, reg: 1, absent: 2 } as const;
    return [...rows].sort((a, b) =>
      rank[regState(a).state] - rank[regState(b).state] || (a.name || '').localeCompare(b.name || '', 'ar'));
  }, [rows]);
  const doneCount = rows.filter((r) => regState(r).state !== 'none').length;

  const selectedStudent = sel == null ? null : rows.find((row) => row.id === sel) || null;
  useEffect(() => {
    if (sel != null && !selectedStudent) setSel(null);
  }, [sel, selectedStudent]);

  if (selectedStudent) {
    return (
      <StudentDetail
        token={token}
        student={selectedStudent}
        circleName={circleName}
        waTemplate={waTemplate}
        closed={closed}
        onBack={() => setSel(null)}
        onSaved={(newHizbs, newStatus) => handleStudentSaved(selectedStudent.id, newHizbs, newStatus)}
      />
    );
  }

  return (
    <div style={{ maxWidth: 1120, width: '100%', margin: '0 auto', padding: '12px', boxSizing: 'border-box' }} className="u-page">
      <TeacherReportStyles />
      <style>{`
        .tp-head { position: relative; overflow: hidden; color: #fff; background: linear-gradient(135deg, #002B49 0%, #013856 45%, #0B5C8F 100%); border-radius: 18px; padding: 16px 18px; margin-bottom: 12px; display: grid; gap: 11px; box-shadow: 0 10px 28px -12px rgba(0,43,73,.55); animation: tpIn .4s cubic-bezier(.2,.8,.2,1) both; }
        .tp-head::before { content: ''; position: absolute; inset: 0; background: radial-gradient(120% 80% at 85% -20%, rgba(255,255,255,.22), transparent 55%), linear-gradient(180deg, rgba(255,255,255,.08), transparent 40%); pointer-events: none; }
        .tp-head > * { position: relative; }
        @keyframes tpIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .tp-total { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 15px; color: rgba(255,255,255,.75); font-weight: 600; }
        .tp-total b { font-size: 26px; color: #fff; font-weight: 800; font-variant-numeric: tabular-nums; }
        .tp-total em { font-style: normal; color: #8EE3B5; font-weight: 800; font-size: 13px; }
        .tp-bar { height: 8px; background: rgba(255,255,255,.16); border-radius: 99px; overflow: hidden; }
        .tp-bar span { display: block; height: 100%; background: linear-gradient(90deg, #6FD6A0, #A8EFC6); border-radius: inherit; transition: width .6s cubic-bezier(.2,.8,.2,1); }
        .tp-dl { font-size: 13px; color: rgba(255,255,255,.7); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .tp-dl b { color: #fff; }
        .tp-dl span { margin-inline-start: auto; font-weight: 800; font-size: 12.5px; color: #F5D78A; }
        .tp-dl.closed { color: #FFB4B4; font-weight: 700; }
        .st-stu-actions > button.teacher-absent-btn { flex: 0 0 auto; padding: 0 14px; }
        .tp-st { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; }
        .tp-st i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
        .tp-st small { font-size: 12px; color: var(--ink3); font-weight: 600; font-variant-numeric: tabular-nums; }
        .tp-st.reg { color: var(--ok); } .tp-st.reg i { background: var(--ok); }
        .tp-st.absent { color: var(--warn); } .tp-st.absent i { background: var(--warn); }
        .tp-st.none { color: color-mix(in srgb, var(--bad) 78%, #000); } .tp-st.none i { background: color-mix(in srgb, var(--bad) 78%, #000); }
        .tp-prog { font-size: 12px; color: var(--ink3); margin-top: 4px; }
        .tp-card { border-inline-start: 3px solid transparent; transition: border-color .3s; }
        .tp-card.reg { border-inline-start-color: var(--ok); }
        .tp-card.absent { border-inline-start-color: var(--warn); }
        .tp-card.none { border-inline-start-color: color-mix(in srgb, var(--bad) 78%, #000); }
      `}</style>

      {rows.length === 0 ? (
        <div className="u-empty">لا يوجد طلاب بعد</div>
      ) : (
        <>
        <section className="tp-head">
          <div className="tp-total">
            <span>سجّلت <b>{doneCount}</b> من <b>{rows.length}</b></span>
            {rows.length > 0 && doneCount >= rows.length && <em>اكتمل ✓</em>}
          </div>
          <div className="tp-bar" aria-hidden="true">
            <span style={{ width: `${rows.length ? (doneCount / rows.length) * 100 : 0}%` }} />
          </div>
          {registration && (
            <div className={`tp-dl${closed ? ' closed' : ''}`}>
              {closed
                ? <>🔒 انتهى الإدخال</>
                : <>نهاية الإدخال: <b>{registration.label}</b><span>{registration.left}</span></>}
            </div>
          )}
        </section>

        <div className="st-rpt-card">

          <div className="st-rpt-scroll st-desktop-view">
          <table className="st-rpt-table">
            <thead>
              <tr>
                <th>الطالب</th>
                <th>التسجيل</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((r) => {
                return (
                  <tr key={r.id}>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        <button type="button" onClick={() => setSel(r.id)} className="st-rpt-link">
                          {r.name}
                        </button>
                      </div>
                    </td>
                    <td>
                      <RegStatus row={r} />
                      {r.scoredCount > 0 && (
                        <div className="tp-prog">سمّع {r.memorized} من {r.target} حزب · متوسط <b style={{ color: pctColor(r.avgScore) }}>{r.avgScore}%</b></div>
                      )}
                    </td>
                    <td>
                      <div className="st-row-actions">
                        <HizbsEditor
                          token={token}
                          studentId={r.id}
                          initial={r.hizbsSet}
                          mandatory={r.mandatoryHizbs}
                          studentName={r.name}
                          editingLocked={r.hizbsLocked}
                          closed={closed}
                          compact
                          onSaved={(newHizbs, newStatus) => handleStudentSaved(r.id, newHizbs, newStatus)}
                        />
                        <AbsentButton
                          token={token}
                          studentId={r.id}
                          studentName={r.name}
                          attendance={r.attendance}
                          hasActiveProgram={hasActiveProgram}
                          onChanged={(status) => handleAttendanceChanged(r.id, status)}
                          variant="compact"
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          <div className="st-mobile-view st-cards-list">
            {sortedRows.map((r) => {
              return (
                <div key={r.id} className={`st-stu-card tp-card ${regState(r).state}`}>
                  <div className="st-stu-head">
                    <button type="button" onClick={() => setSel(r.id)} className="st-stu-name">
                      {r.name}
                    </button>
                  </div>
                  <div className="st-stu-meta">
                    <RegStatus row={r} />
                  </div>
                  {r.scoredCount > 0 && (
                    <div className="tp-prog">سمّع {r.memorized} من {r.target} حزب · متوسط <b style={{ color: pctColor(r.avgScore) }}>{r.avgScore}%</b></div>
                  )}
                  <div className="st-stu-actions">
                    <HizbsEditor
                      token={token}
                      studentId={r.id}
                      initial={r.hizbsSet}
                      mandatory={r.mandatoryHizbs}
                      studentName={r.name}
                      editingLocked={r.hizbsLocked}
                      closed={closed}
                      compact
                      onSaved={(newHizbs, newStatus) => handleStudentSaved(r.id, newHizbs, newStatus)}
                    />
                    <AbsentButton
                      token={token}
                      studentId={r.id}
                      studentName={r.name}
                      attendance={r.attendance}
                      hasActiveProgram={hasActiveProgram}
                      onChanged={(status) => handleAttendanceChanged(r.id, status)}
                      variant="compact"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </>
      )}
    </div>
  );
}
