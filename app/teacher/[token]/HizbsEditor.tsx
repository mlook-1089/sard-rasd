'use client';
import { SDX_CSS } from '@/components/studentDetailCss';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { hizbsForJuz, juzsForHizbs } from '@/lib/hizbPresets';
import { surahName } from '@/lib/quranSurahs';
import MarkWordChip from '@/components/MarkWordChip';
import { committeeNumber } from '@/lib/committeeLabel';

export type TeacherAttendance = 'present' | 'absent' | 'unset';

// Teacher-registration deadline of the active program (null = no deadline set).
export type TeacherRegistration = { closed: boolean; label: string; weekday: string; md: string; left: string; days: number } | null;
export type TeacherExam = { date: string; left: string } | null;

// Small bottom toast, same as the central exams site.
function showToast(message: string) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('tp-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'tp-toast';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;bottom:calc(24px + env(safe-area-inset-bottom));left:50%;transform:translate(-50%,10px);background:#013856;color:#fff;padding:9px 16px;border-radius:10px;font-weight:600;font-size:14px;opacity:0;transition:opacity .25s,transform .25s;pointer-events:none;z-index:80;max-width:90vw;text-align:center;box-shadow:0 10px 24px -10px rgba(0,30,50,.5)';
    document.body.appendChild(el);
  }
  const t = el;
  t.textContent = message;
  requestAnimationFrame(() => { t.style.opacity = '1'; t.style.transform = 'translate(-50%,0)'; });
  clearTimeout((showToast as any).t);
  (showToast as any).t = setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translate(-50%,10px)'; }, 2400);
}

export type TeacherStudentRow = {
  id: number;
  name: string;
  nationalId: string | null;
  parentPhone: string | null;
  committeeId?: number | null;
  committeeName?: string | null;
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
  groupSum: number;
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
  marks: { surah: number; ayah: number; type: 'error' | 'alert'; resolved?: { words: { page: number; code: string; isMark: boolean; isEnd: boolean }[]; truncatedBefore?: boolean; truncatedAfter?: boolean } | null }[];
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

function LockIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, verticalAlign: '-2px' }}>
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function formatResultDate(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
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
  lastScore: number | null;
  lastErrors: number;
  lastAlerts: number;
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
  const [focusOut, setFocusOut] = useState(false);
  const closeFocus = () => { setFocusOut(true); setTimeout(() => { setFocusHizb(null); setFocusOut(false); }, 220); };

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
      byHizb.set(h, { hizb: h, attempts: 0, passed: false, bestScore: null, lastDate: null, lastReciter: null, isAssigned: true, lastScore: null, lastErrors: 0, lastAlerts: 0 });
    }
    const sorted = [...sessions].sort((a, b) =>
      new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
    );
    for (const r of sorted) {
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
      stat.lastScore = r.score;
      stat.lastErrors = r.errors || 0;
      stat.lastAlerts = r.alerts || 0;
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
    completion: student.scoredCount > 0 ? student.avgScore : 0
  });
  const waUrl = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(waText)}` : null;

  const assignedStats = hizbStats.filter((h) => h.isAssigned);
  const stOf = (h: HizbStat): 'passed' | 'failed' | 'remaining' => (h.passed ? 'passed' : h.attempts > 0 ? 'failed' : 'remaining');
  const nPass = assignedStats.filter((h) => h.passed).length;
  const nFail = assignedStats.filter((h) => !h.passed && h.attempts > 0).length;
  const nRem = assignedStats.filter((h) => h.attempts === 0).length;
  const juzs = Array.from(new Set(hizbStats.map((h) => Math.ceil(h.hizb / 2))));
  const target = student.target || assignedStats.length;
  const recorded = student.memorized;
  const withScore = hizbStats.filter((h) => h.lastScore != null);
  const avg = withScore.length ? Math.round((withScore.reduce((t, h) => t + (h.lastScore as number), 0) / withScore.length) * 10) / 10 : null;
  const totE = hizbStats.reduce((t, h) => t + h.lastErrors, 0);
  const totA = hizbStats.reduce((t, h) => t + h.lastAlerts, 0);
  const anyMulti = hizbStats.some((h) => h.attempts > 1);
  const focusStat = focusHizb != null ? hizbStats.find((x) => x.hizb === focusHizb) : undefined;
  const focusSt = focusStat ? stOf(focusStat) : 'remaining';
  const fmtD = (sec: number | null) => (sec == null ? '—' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} د`);
  const committee = student.committeeName ? (student.committeeName.replace(/^\s*ال?لجنة\s+/, '') || student.committeeName) : null;

  return (
    <div style={{ maxWidth: 720, width: '100%', margin: '0 auto', padding: '12px', boxSizing: 'border-box' }} className="u-page tp-wrap">
      <TeacherReportStyles />
      <style dangerouslySetInnerHTML={{ __html: SDX_CSS }} />

      <div className="sdx-acts">
        <button type="button" onClick={onBack} className="u-btn u-btn-g sm">← رجوع</button>
        <span style={{ flex: 1 }} />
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
      </div>

      <section className="sdx-h">
        <div className="sdx-top">
          <div className="sdx-id">
            <h2>{student.name}</h2>
            <div className="sdx-tags">
              <span><b>الحلقة</b>{circleName}</span>
              {committee && <span><b>اللجنة</b>{committee}</span>}
            </div>
          </div>
          <div className="sdx-pct"><strong dir="ltr">{student.avgScore || 0}%</strong><span>النسبة</span></div>
        </div>
        <div className="sdx-ks">
          <div><strong>{target}</strong><span>الهدف</span></div>
          <div><strong style={{ color: '#8EE3B5' }}>{recorded}</strong><span>المرصود</span></div>
          <div><strong style={{ color: '#FFB4B4' }}>{Math.max(0, target - recorded)}</strong><span>المتبقي</span></div>
        </div>
      </section>

      <section className="sdx-c">
        {loading ? (
          <div className="u-empty">...جاري التحميل</div>
        ) : error ? (
          <div className="u-note bad">{error}</div>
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
              {anyMulti && <span><em className="x">×{sessions.length}</em>محاولات</span>}
            </div>
          </>
        )}
      </section>

      {focusHizb != null && (
        <>
          <div className={`jx-bg${focusOut ? ' out' : ''}`} onClick={closeFocus} />
          <div className={`jx-float ${focusSt}${focusOut ? ' out' : ''}`} role="dialog" aria-label={`تفاصيل الحزب ${focusHizb}`}>
            <div className="jf-h">
              <div className="jf-n"><b>{focusHizb}</b></div>
              <div className="jf-t">
                <h3>الحزب {focusHizb}</h3>
                <span>الجزء {Math.ceil(focusHizb / 2)}{focusSessions.length > 1 ? ` · ${focusSessions.length} محاولات` : ''}{focusStat && !focusStat.isAssigned ? ' · خارج الأحزاب المحددة' : ''}</span>
              </div>
              {focusSt !== 'remaining' && <span className={`jf-st ${focusSt}`}>{focusSt === 'passed' ? 'مجتاز' : 'غير مجتاز'}</span>}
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
                      <b className="dt">{formatResultDate(r.startedAt)}</b>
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
                            <div key={`${r.id}-${mark.surah}-${mark.ayah}-${mark.type}-${index}`} className={mark.type}>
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
      )}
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
  onSaved,
  trigger,
  absent = false,
  absentSlot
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
  // البطاقة نفسها تفتح الشبكة بدل الزر
  trigger?: (toggle: () => void, isOpen: boolean) => React.ReactNode;
  // «لن يحضر» داخل الشبكة، وإذا فُعّل تتجمّد الأجزاء
  absent?: boolean;
  absentSlot?: React.ReactNode;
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

  // Select the last central exam ajzaa, or clear them if all are selected.
  function toggleExam() {
    if (saving) return;
    const current = selectionRef.current;
    const next = new Set(current);
    if (mandatoryJuzs.every((n) => current.has(n))) mandatoryJuzs.forEach((n) => next.delete(n));
    else mandatoryJuzs.forEach((n) => next.add(n));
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
      // Let the sheet slide away first, then update the list and confirm.
      closeModal();
      const savedJ = juzsForHizbs(nextHizbs);
      const first = (studentName || '').split(' ')[0];
      const cnt = savedJ.length;
      const cntLabel = cnt === 1 ? 'جزء واحد' : cnt === 2 ? 'جزءان' : cnt <= 10 ? `${cnt} أجزاء` : `${cnt} جزءًا`;
      setTimeout(() => {
        onSaved?.(nextHizbs, d.status);
        showToast(cnt ? `سُجّل ${first} · ${cntLabel}` : `أُلغي تسجيل ${first}`);
        router.refresh();
      }, 300);
    } catch (e: any) {
      setErr(e.message || 'فشل الحفظ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {trigger ? trigger(() => (open ? closeModal() : openModal()), open) : (
      <button
        type="button"
        onClick={openModal}
        disabled={editingLocked}
        className={`u-btn ${editingLocked ? 'u-btn-g' : 'u-btn-p'}${compact ? ' sm teacher-hizbs-btn' : ''}`}
        title={editingLocked ? lockTitle : `تحديد أجزاء ${studentName}`}
      >
        {editingLocked && <LockIcon size={14} />}
        <span>{editingLocked ? `مقفلة (${savedJuzs.length})` : compact ? `الأجزاء (${savedJuzs.length})` : `تحديد الأجزاء (${savedJuzs.length})`}</span>
      </button>
      )}

      {open && typeof document !== 'undefined' && ((node: React.ReactNode) => (trigger ? node : createPortal(node, document.body)))((() => {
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
        const frozen = editingLocked || absent;
        return (
          <div
            className={`jz-ov${shown ? ' in' : ''}${trigger ? ' inline' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={`أجزاء ${studentName}`}
            onClick={() => !saving && closeModal()}
          >
            <style dangerouslySetInnerHTML={{ __html: `
              .jz-ov { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,20,35,.45); opacity: 0; transition: opacity .28s ease; }
              .jz-ov.in { opacity: 1; }
              .jz-sheet { width: 100%; max-width: 460px; max-height: 90vh; background: var(--card); border-radius: 22px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); display: flex; flex-direction: column; overflow: hidden; transform: translateY(24px) scale(.98); opacity: 0; transition: transform .34s cubic-bezier(.2,.8,.2,1), opacity .24s ease; }
              .jz-ov.in .jz-sheet { transform: none; opacity: 1; }
              .jz-grip { display: none; width: 38px; height: 4px; border-radius: 99px; background: var(--line2, var(--line)); margin: 8px auto 0; }
              .jz-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 16px 18px 10px; }
              .jz-head h3 { margin: 0; font-size: 17px; font-weight: 800; color: var(--ink); }
              .jz-sum { margin-top: 3px; font-size: 13px; font-weight: 700; color: #0E6470; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; min-height: 20px; }
              .jz-sum.zero { color: var(--ink3); font-weight: 600; }
              .jz-sum small { color: var(--ink3); font-weight: 600; font-size: 12px; font-variant-numeric: tabular-nums; }
              .jz-x { width: 38px; height: 38px; border-radius: 50%; border: 0; background: var(--card2); color: var(--ink2); display: grid; place-items: center; cursor: pointer; flex-shrink: 0; transition: background .2s; }
              .jz-x:hover { background: var(--line); }
              .jz-body { overflow-y: auto; padding: 4px 18px 14px; overscroll-behavior: contain; }
              .jz-grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 5px; }
              .jz-c { position: relative; aspect-ratio: 1; min-width: 0; border: 0; border-radius: 9px; background: var(--card2); color: var(--ink); font-family: inherit; font-size: 13.5px; font-weight: 700; font-variant-numeric: tabular-nums; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; user-select: none; transition: background .2s, color .2s, transform .15s, box-shadow .2s; }
              .jz-c:active:not(:disabled) { transform: scale(.9); }
              .jz-c.exam { background: rgba(184,145,46,.2); color: #6E5214; }
              .jz-c.on { background: #0E6470; color: #fff; box-shadow: 0 5px 12px -7px #0E6470; animation: jzPop .26s cubic-bezier(.2,.8,.2,1); }
              .jz-c.exam.on { box-shadow: inset 0 -3px 0 #D9B45A, 0 5px 12px -7px var(--brand); }
              @keyframes jzPop { 0% { transform: scale(.86); } 60% { transform: scale(1.07); } 100% { transform: none; } }
              .jz-exam { margin-top: 12px; width: 100%; height: 40px; border-radius: 12px; border: 1.5px solid rgba(184,145,46,.55); background: transparent; color: #8A6B1E; font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; transition: background .2s, color .2s, border-color .2s, transform .15s; }
              .jz-exam i { width: 12px; height: 12px; border-radius: 4px; background: rgba(184,145,46,.35); }
              .jz-exam.on { background: #B8912E; border-color: #B8912E; color: #fff; }
              .jz-exam.on i { background: rgba(255,255,255,.55); }
              .jz-exam:active:not(:disabled) { transform: scale(.98); }
              .jz-ov.inline { position: static; inset: auto; z-index: auto; display: block; padding: 0; background: none; margin-top: -9px; }
              .jz-ov.inline .jz-sheet { max-width: none; max-height: none; transform: none !important; opacity: 1; border: 1px solid var(--line); border-top: 0; border-radius: 0 0 14px 14px; box-shadow: none; overflow: hidden; }
              .jz-ov.inline .jz-sheet > * { transition: opacity .25s ease; opacity: 0; } .jz-ov.inline.in .jz-sheet > * { opacity: 1; }
              .jz-ov.inline .jz-grip, .jz-ov.inline .jz-head h3, .jz-ov.inline .jz-x { display: none; }
              .jz-ov.inline .jz-head { padding: 12px 14px 6px; } .jz-ov.inline .jz-body { padding: 4px 14px 12px; } .jz-ov.inline .jz-foot { padding: 0 14px 14px; border-top: 0; }
              .jz-grid.locked { opacity: .55; pointer-events: none; }
              .jz-grid.frozen { opacity: .35; filter: grayscale(1); pointer-events: none; }
              .jz-c:disabled { cursor: default; }
              .jz-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; }
              .jz-lock { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; color: var(--ink3); }
              .jz-abs .u-btn { height: 34px; min-height: 34px; border-radius: 10px; font-size: 12.5px; padding: 0 12px; }
              .jz-err { margin-top: 10px; font-size: 13px; font-weight: 700; color: color-mix(in srgb, var(--bad) 78%, #000); }
              .jz-foot { padding: 12px 18px; padding-bottom: max(12px, env(safe-area-inset-bottom)); border-top: 1px solid var(--line); }
              .jz-save { width: 100%; height: 48px; border: 0; border-radius: 14px; background: linear-gradient(135deg, #0A4F5A, #0D6672); color: #fff; font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer; transition: opacity .2s, transform .15s; }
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
            ` }} />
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

              <div className="jz-body">
                <div className={`jz-grid${absent ? ' frozen' : editingLocked ? ' locked' : ''}`}>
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
                        disabled={saving || frozen}
                        className={`jz-c${isMandatory ? ' exam' : ''}${on ? ' on' : ''}`}
                        type="button"
                        aria-pressed={on}
                        aria-label={`الجزء ${j}`}
                        title={isMandatory ? 'من الاختبار المركزي السابق' : undefined}
                      >
                        {j}
                      </button>
                    );
                  })}
                </div>
                {mandatoryJuzs.length > 0 && !frozen && (
                  <button
                    type="button"
                    className={`jz-exam${mandatoryJuzs.every((j) => sel.has(j)) ? ' on' : ''}`}
                    onClick={toggleExam}
                    disabled={saving}
                  >
                    <i aria-hidden="true" />
                    تحديد أجزاء الاختبار المركزي
                  </button>
                )}
                {(absentSlot || (editingLocked && !absent)) && (
                  <div className="jz-row">
                    {editingLocked && !absent ? <span className="jz-lock"><LockIcon size={12} /> {closed ? 'انتهى الموعد' : 'مقفلة من الإدارة'}</span> : <span />}
                    {absentSlot && <div className="jz-abs">{absentSlot}</div>}
                  </div>
                )}
                {err && <div className="jz-err">{err}</div>}
              </div>

              <div className="jz-foot">
                <button type="button" className="jz-save" onClick={frozen ? closeModal : save} disabled={saving || (!frozen && !changed)}>
                  {saving ? 'جاري الحفظ…' : frozen ? 'إغلاق' : 'حفظ'}
                </button>
              </div>
            </div>
          </div>
        );
      })())}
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
  const [ask, setAsk] = useState(false);
  const [askShown, setAskShown] = useState(false);

  function openAsk() {
    setAsk(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setAskShown(true)));
  }
  function closeAsk() {
    setAskShown(false);
    setTimeout(() => setAsk(false), 260);
  }
  useEffect(() => {
    if (!ask) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeAsk(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ask]);

  async function toggle() {
    if (saving || !hasActiveProgram) return;
    if (!isAbsent && !ask) { openAsk(); return; }
    if (ask) closeAsk();
    const first = (studentName || '').split(' ')[0];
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
      showToast(next === 'absent' ? `${first} لن يحضر` : `أُلغي غياب ${first}`);
    } catch (e: any) {
      setErr(e?.message || 'فشل الحفظ');
      showToast(e?.message || 'فشل الحفظ');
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
    <>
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
    {ask && typeof document !== 'undefined' && createPortal(
      <div className={`ab-ov${askShown ? ' in' : ''}`} role="dialog" aria-modal="true" aria-label="تأكيد" onClick={closeAsk}>
        <style dangerouslySetInnerHTML={{ __html: `
          .ab-ov { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 20px; background: rgba(0,20,35,.45); opacity: 0; transition: opacity .24s ease; }
          .ab-ov.in { opacity: 1; }
          .ab-box { width: 100%; max-width: 320px; background: var(--card); border-radius: 18px; padding: 18px; box-shadow: 0 24px 60px -20px rgba(0,30,50,.45); text-align: center; transform: translateY(14px) scale(.97); opacity: 0; transition: transform .3s cubic-bezier(.2,.8,.2,1), opacity .22s ease; }
          .ab-ov.in .ab-box { transform: none; opacity: 1; }
          .ab-box p { margin: 4px 0 16px; font-size: 15.5px; font-weight: 700; color: var(--ink); line-height: 1.6; }
          .ab-box p b { color: var(--warn); }
          .ab-acts { display: flex; gap: 8px; }
          .ab-acts button { flex: 1; height: 44px; border-radius: 12px; border: 0; font-family: inherit; font-size: 14.5px; font-weight: 800; cursor: pointer; transition: transform .15s; }
          .ab-acts button:active { transform: scale(.97); }
          .ab-yes { background: var(--warn); color: #fff; }
          .ab-no { background: transparent; color: var(--ink2); box-shadow: inset 0 0 0 1.5px var(--line); }
        ` }} />
        <div className="ab-box" onClick={(e) => e.stopPropagation()}>
          <p>{studentName}<br /><b>لن يحضر؟</b></p>
          <div className="ab-acts">
            <button type="button" className="ab-yes" onClick={toggle}>تأكيد</button>
            <button type="button" className="ab-no" onClick={closeAsk}>إلغاء</button>
          </div>
        </div>
      </div>,
      document.body
    )}
    </>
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
  registration,
  exam
}: {
  token: string;
  circleName: string;
  waTemplate: string;
  initialRows: TeacherStudentRow[];
  hasActiveProgram: boolean;
  activeProgramName: string | null;
  registration: TeacherRegistration;
  exam?: TeacherExam;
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
  // Order is fixed when the page loads; students only move after a reload.
  const [order] = useState<number[]>(() => {
    const rank = { none: 0, reg: 1, absent: 2 } as const;
    return [...initialRows].sort((a, b) =>
      rank[regState(a).state] - rank[regState(b).state] || (a.name || '').localeCompare(b.name || '', 'ar')).map((r) => r.id);
  });
  const sortedRows = useMemo(() => {
    const pos = new Map(order.map((id, i) => [id, i]));
    return [...rows].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
  }, [rows, order]);
  const doneCount = rows.filter((r) => regState(r).state !== 'none').length;
  const regCount = rows.filter((r) => regState(r).state === 'reg').length;
  const absentCount = rows.filter((r) => regState(r).state === 'absent').length;
  const tTarget = rows.reduce((a, r) => a + (r.target || 0), 0);
  const tDone = rows.reduce((a, r) => a + Math.min(r.memorized || 0, r.target || 0), 0);
  const tPct = tTarget > 0 ? Math.round((tDone / tTarget) * 100) : 0;
  // درجة الحلقة = متوسط درجات الأحزاب، نفس لوحة الشرف
  const tScore = tDone > 0 ? `${Math.round((rows.reduce((a, r) => a + (r.groupSum || 0), 0) / tTarget) * 10) / 10}%` : '—';
  const [fil, setFil] = useState<'' | 'no' | 'in'>('');
  const [sharing, setSharing] = useState(false);
  // مشاركة التسجيل كصورة (واتساب وغيره)، وعمود اللجنة إذا تحددت اللجان
  async function shareImage() {
    if (sharing) return;
    setSharing(true);
    try {
      const list = [...rows].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
      const withCom = list.some((r) => r.committeeName);
      const S = 2, W = 720, rowH = 44, headH = 116, colH = 38, pad = 20;
      const H = headH + colH + list.length * rowH + 44;
      const cv = document.createElement('canvas');
      cv.width = W * S; cv.height = H * S;
      const c = cv.getContext('2d')!;
      c.scale(S, S);
      try { await (document as any).fonts?.ready; } catch {}
      const F = (w: number, px: number) => `${w} ${px}px "IBM Plex Sans Arabic", Tahoma, sans-serif`;
      c.direction = 'rtl';
      c.fillStyle = '#F4F7F8'; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(W, 0, 0, headH);
      g.addColorStop(0, '#0A4F5A'); g.addColorStop(1, '#0D6672');
      c.fillStyle = g; c.fillRect(0, 0, W, headH);
      c.fillStyle = '#fff'; c.textAlign = 'right';
      c.font = F(800, 26); c.fillText(`تسجيل الأجزاء · حلقة ${circleName}`, W - pad, 46);
      c.font = F(600, 15); c.globalAlpha = .8;
      c.fillText(`${activeProgramName || 'برنامج السرد'}  ·  سجّل ${regCount}  ·  لن يحضر ${absentCount}  ·  لم يُسجَّل ${rows.length - doneCount}`, W - pad, 80);
      c.globalAlpha = 1;
      // أعمدة: الطالب | الأجزاء | الحالة | اللجنة
      const cols = withCom
        ? [{ k: 'n', x: W - pad, a: 'right' }, { k: 'j', x: 300, a: 'center' }, { k: 's', x: 170, a: 'center' }, { k: 'c', x: 60, a: 'center' }]
        : [{ k: 'n', x: W - pad, a: 'right' }, { k: 'j', x: 250, a: 'center' }, { k: 's', x: 90, a: 'center' }];
      const head: Record<string, string> = { n: 'الطالب', j: 'الأجزاء', s: 'الحالة', c: 'اللجنة' };
      let y = headH;
      c.fillStyle = '#E3EFF1'; c.fillRect(0, y, W, colH);
      c.fillStyle = '#0A4F5A'; c.font = F(800, 14);
      for (const col of cols) { c.textAlign = col.a as CanvasTextAlign; c.fillText(head[col.k], col.x, y + 25); }
      y += colH;
      list.forEach((r, i) => {
        const st = regState(r);
        c.fillStyle = i % 2 ? '#FFFFFF' : '#FAFCFC'; c.fillRect(0, y, W, rowH);
        c.fillStyle = st.state === 'reg' ? '#1F8A4C' : st.state === 'absent' ? '#C27C0E' : '#9B2C22';
        c.fillRect(W - 5, y + 9, 5, rowH - 18);
        c.fillStyle = '#E6ECEE'; c.fillRect(0, y + rowH - 1, W, 1);
        for (const col of cols) {
          c.textAlign = col.a as CanvasTextAlign;
          let t = '';
          if (col.k === 'n') { c.font = F(700, 16); c.fillStyle = '#16232B'; t = r.name; }
          if (col.k === 'j') { c.font = F(800, 15); c.fillStyle = '#0A4F5A'; t = st.ranges || '—'; }
          if (col.k === 's') { c.font = F(700, 14); c.fillStyle = st.state === 'reg' ? '#1F8A4C' : st.state === 'absent' ? '#C27C0E' : '#8A99A3'; t = st.label; }
          if (col.k === 'c') { c.font = F(800, 15); c.fillStyle = '#16232B'; const n = r.committeeName ? committeeNumber(r.committeeName) : null; t = r.committeeName ? (n != null ? String(n) : r.committeeName) : '—'; }
          if (col.k === 'j') { c.save(); c.direction = 'ltr'; c.fillText(t, col.x, y + 28); c.restore(); } else c.fillText(t, col.x, y + 28);
        }
        y += rowH;
      });
      c.textAlign = 'center'; c.fillStyle = '#8A99A3'; c.font = F(600, 12);
      c.fillText(new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()), W / 2, y + 28);
      const blob: Blob | null = await new Promise((res) => cv.toBlob(res, 'image/png'));
      if (!blob) throw new Error('تعذّر إنشاء الصورة');
      const file = new File([blob], `تسجيل-${circleName}.png`, { type: 'image/png' });
      const nav: any = navigator;
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: `تسجيل حلقة ${circleName}` }).catch(() => {});
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } catch (e: any) {
      showToast(e?.message || 'تعذّرت المشاركة');
    } finally {
      setSharing(false);
    }
  }
  // تبويبان: قبل السرد (التسجيل) وبعده (التقرير). بعد انتهاء الإدخال يفتح التقرير
  const [tab, setTab] = useState<'reg' | 'rep'>(closed ? 'rep' : 'reg');
  const [rq, setRq] = useState('');
  const repRows = useMemo(() => rows.filter((r) => r.target > 0 && (!rq.trim() || (r.name || '').includes(rq.trim()))).sort((a, b) => (b.avgScore - a.avgScore) || (a.name || '').localeCompare(b.name || '', 'ar')), [rows, rq]);
  const visibleRows = fil === '' ? sortedRows : sortedRows.filter((r) => (regState(r).state === 'none') === (fil === 'no'));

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
      <style dangerouslySetInnerHTML={{ __html: `
        .tp-info { display: grid; gap: 8px; padding: 12px 14px; margin-bottom: 12px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #0C4A4D, #146B6C); animation: tpIn .4s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes tpIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .tp-info .t { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .tp-info .t b { font-size: 16px; font-weight: 800; }
        .tp-info .t small, .tp-info .rg { font-size: 11.5px; opacity: .78; font-weight: 600; }
        .tp-info .ks { display: grid; grid-template-columns: repeat(4, 1fr); }
        .tp-info .ks > div { text-align: center; padding: 0 4px; }
        .tp-info .ks > div + div { border-inline-start: 1px solid rgba(255,255,255,.16); }
        .tp-info .ks strong { display: block; font-size: 18px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .tp-info .ks span { display: block; font-size: 11px; font-weight: 700; opacity: .72; margin-top: 2px; }
        .tp-info .pg { height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .tp-info .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; transition: width .5s ease; }
        .tp-info .fr { font-weight: 800; direction: rtl; unicode-bidi: isolate; } .tp-info .fr i { font-style: normal; opacity: .7; }
        .tp-reg { display: flex; flex-wrap: wrap; align-items: center; gap: 9px 12px; padding: 11px 14px 12px; margin-bottom: 12px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, #0A4F5A, #0D6672); animation: tpIn .4s cubic-bezier(.2,.8,.2,1) both; }
        .tp-reg .d { flex: 1; min-width: 0; }
        .tp-reg .d small { display: block; font-size: 11px; opacity: .75; }
        .tp-reg .d b { display: block; font-size: 17px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tp-reg .k { align-self: flex-end; margin-bottom: -2px; text-align: center; padding-inline-start: 12px; border-inline-start: 1px solid rgba(255,255,255,.18); }
        .tp-reg .k b { display: inline-flex; direction: rtl; gap: 1px; font-size: 21px; line-height: 1.2; white-space: nowrap; font-weight: 700; font-variant-numeric: tabular-nums; }
        .tp-reg .k b i { font-style: normal; } .tp-reg .k b span { opacity: .55; }
        .tp-reg .pg { flex-basis: 100%; margin-top: -3px; height: 5px; border-radius: 5px; background: rgba(255,255,255,.16); overflow: hidden; }
        .tp-reg .pg i { display: block; height: 100%; border-radius: 5px; background: #4BE08A; transition: width .5s ease; }
        .tr-card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
        .tr-t { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
        .tr-t thead tr { background: #0C4A4D; }
        .tr-t th { position: sticky; top: 0; background: #0C4A4D; color: #fff; font-size: 11.5px; font-weight: 700; padding: 10px 4px; text-align: center; white-space: nowrap; }
        .tr-t th:first-child, .tr-t td.nm { text-align: start; padding-inline-start: 14px; }
        .tr-t td { padding: 11px 4px; border-top: 1px solid var(--line); text-align: center; font-size: 14px; font-weight: 800; color: var(--ink); }
        .tr-t td.nm { font-size: 13.5px; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tr-t td.ch { color: var(--ink3); opacity: .55; width: 22px; padding-inline-end: 8px; }
        .tr-t tbody tr { cursor: pointer; } .tr-t tbody tr:nth-child(even) td { background: color-mix(in srgb, #146B6C 4%, var(--card)); }
        .tr-t tbody tr:active td { background: color-mix(in srgb, #146B6C 10%, var(--card)); }
        .tr-empty { color: var(--ink3) !important; font-weight: 600 !important; padding: 24px !important; }
        .tp-tabs { position: fixed; inset-inline: 0; bottom: 0; z-index: 40; display: grid; grid-template-columns: 1fr 1fr; background: var(--card); border-top: 1px solid var(--line); padding: 6px 12px calc(6px + env(safe-area-inset-bottom)); box-shadow: 0 -4px 16px rgba(0,0,0,.05); }
        .tp-tabs button { display: flex; flex-direction: column; align-items: center; gap: 3px; border: 0; background: none; font: inherit; font-size: 12px; font-weight: 800; color: var(--ink3); padding: 6px 0; border-radius: 12px; cursor: pointer; }
        .tp-tabs button[aria-pressed="true"] { color: #0C4A4D; background: color-mix(in srgb, #146B6C 10%, var(--card)); }
        .tp-tabs button.r[aria-pressed="true"] { color: #0E6470; background: #DDF1F3; }
        .tp-wrap { padding-bottom: 84px !important; }
        .tq-list { gap: 8px; }
        @media (max-width: 640px) { .st-mobile-view.tq-list { display: grid !important; } .st-rpt-card:has(.tq-list) { background: transparent !important; border: 0 !important; box-shadow: none !important; padding: 0 !important; overflow: visible !important; } }
        .tq { width: 100%; display: flex; align-items: center; gap: 11px; padding: 10px 12px; font: inherit; text-align: start; cursor: pointer; -webkit-tap-highlight-color: transparent; background: var(--card); border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 1px 2px rgba(0,0,0,.03); }
        .tq:active { background: var(--card2); }
        .tq { position: relative; overflow: hidden; padding-inline-start: 16px; }
        .tq::before { content: ""; position: absolute; inset-block: 5px; inset-inline-start: 0; width: 5px; border-start-end-radius: 5px; border-end-end-radius: 5px; background: var(--line); }
        .tq.reg::before { background: var(--ok); } .tq.absent::before { background: var(--warn); } .tq.none::before { background: color-mix(in srgb, var(--bad) 78%, #000); }
        .tq-ch { flex-shrink: 0; color: var(--ink3); display: grid; transition: transform .25s; }
        .tq.open .tq-ch { transform: rotate(180deg); }
        .tq.open { border-bottom-left-radius: 0; border-bottom-right-radius: 0; background: #E7F2F3; border-color: color-mix(in srgb, #0D6672 22%, var(--line)); }
        .tq.open .tq-nm { color: #0A4F5A; }
        .tq-nm { display: block; max-width: 100%; border: 0; background: none; padding: 0; font: inherit; font-size: 15px; font-weight: 800; color: var(--ink); text-align: start; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tq-id { flex: 1; min-width: 0; }
        .tq-id b { display: block; font-size: 15px; font-weight: 800; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tq-id small { display: block; margin-top: 3px; font-size: 12px; color: var(--ink3); font-weight: 600; }
        .tq-id small bdi { font-weight: 800; color: var(--ink2); } .tq-id small i { font-style: normal; }
        .tq-n { flex-shrink: 0; width: 46px; height: 46px; border-radius: 13px; display: grid; place-content: center; text-align: center; line-height: 1.05; background: var(--card2); }
        .tq-n b { display: block; font-size: 18px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .tq-n small { font-size: 11px; font-weight: 700; color: var(--ink3); }
        .tq.reg .tq-n { background: #DDF1F3; } .tq.reg .tq-n b { color: #0E6470; } .tq.reg .tq-n small { color: #3E8C96; font-size: 10px; }
        .tq.absent .tq-n { background: color-mix(in srgb, var(--warn) 14%, var(--card)); } .tq.absent .tq-n b { color: var(--warn); font-size: 12px; }
        .tq.none .tq-n { background: transparent; border: 1.5px dashed var(--line); } .tq.none .tq-n b { color: var(--ink3); }
        .tq.none .tq-id small { color: var(--ink3); font-weight: 600; }
        .tp-shr { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: -4px 0 12px; }
        .tp-shr .tp-dlx { margin: 0 4px; min-width: 0; }
        .tp-shr button { flex: none; }
        .tp-shr button { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 10px; border: 1.5px solid color-mix(in srgb, #0D6672 35%, var(--line)); background: var(--card); color: #0A4F5A; font: inherit; font-size: 12.5px; font-weight: 800; cursor: pointer; }
        .tp-shr button:disabled { opacity: .6; }
        .tp-dlx { display: flex; align-items: center; gap: 6px; margin: -4px 4px 12px; font-size: 12px; color: var(--ink3); }
        .tp-dlx svg { width: 14px; height: 14px; flex: none; fill: none; stroke: #8B2A20; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        .tp-dlx b { font-weight: 700; }
        .tp-dlx.near { color: var(--warn); } .tp-dlx.end { color: var(--bad); }
        .tp-flt { display: flex; gap: 6px; margin-bottom: 10px; background: var(--card2); border-radius: 10px; padding: 3px; }
        .tp-flt button { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border: 0; background: none; border-radius: 7px; padding: 7px 4px; font-family: inherit; font-size: 13px; font-weight: 600; color: var(--ink2); cursor: pointer; transition: background .2s, color .2s, box-shadow .2s; }
        .tp-flt button b { font-size: 12px; color: var(--ink3); font-weight: 600; }
        .tp-flt button b.bad { color: color-mix(in srgb, var(--bad) 72%, #000); font-weight: 800; }
        .tp-flt button[aria-pressed="true"] { background: var(--card); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
        .tp-flt.sub { border-bottom-left-radius: 0; }
        .tp-isub { display: flex; justify-content: flex-end; margin: -10px 0 12px; }
        .tp-isub > div { display: flex; gap: 1px; border-radius: 0 0 6px 6px; overflow: hidden; line-height: 1; }
        .tp-isub span { display: flex; align-items: stretch; white-space: nowrap; color: #fff; }
        .tp-isub span b { display: flex; align-items: center; padding: 3px 5px 4px; font-size: 11px; background: rgba(0,0,0,.22); font-weight: 800; }
        .tp-isub span em { display: flex; align-items: center; padding: 3px 5px 4px; font-size: 9.5px; font-style: normal; font-weight: 700; }
        .tp-isub .g { background: var(--ok); } .tp-isub .w { background: var(--warn); }
        .st-stu-card.tp-card { padding: 13px 14px; gap: 11px; }
        .tp-card .st-stu-head .tp-st { flex-shrink: 0; max-width: 55%; }
        .tp-card .st-stu-head .tp-st small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
      ` }} />

      {rows.length === 0 ? (
        <div className="u-empty">لا يوجد طلاب بعد</div>
      ) : (
        <>
        {tab === 'rep' ? (
        <section className="tp-info">
          <div className="t">
            <b>حلقة {circleName}</b>
            <small>{exam ? <>يوم السرد <bdi dir="ltr">{exam.date}</bdi> · {exam.left}</> : (activeProgramName || 'برنامج السرد')}</small>
          </div>
          <div className="ks">
            <div><strong>{tTarget}</strong><span>الهدف</span></div>
            <div><strong style={{ color: '#8EE3B5' }}>{tDone}</strong><span>المرصود</span></div>
            <div><strong style={{ color: '#FFB4B4' }}>{Math.max(0, tTarget - tDone)}</strong><span>المتبقي</span></div>
            <div><strong>{tScore}</strong><span>الدرجة</span></div>
          </div>
          <div className="pg" aria-hidden="true"><i style={{ width: `${tPct}%` }} /></div>
        </section>
        ) : (
        <section className="tp-reg">
          <div className="d">
            {exam ? (<><small>موعد يوم السرد · {exam.left}</small><b><bdi dir="ltr">{exam.date}</bdi> هـ</b></>) : (<><small>تسجيل الأجزاء</small><b>{activeProgramName || 'برنامج السرد'}</b></>)}
          </div>
          <div className="k"><b><i>{doneCount}</i><span>/</span><span>{rows.length}</span></b></div>
          <div className="pg" aria-hidden="true"><i style={{ width: `${rows.length ? Math.round((doneCount / rows.length) * 100) : 0}%` }} /></div>
        </section>
        )}

        {tab === 'rep' && (
          <>
            <div className="u-search" style={{ margin: '0 0 10px' }}>
              <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
              <input value={rq} onChange={(e) => setRq(e.target.value)} placeholder="بحث باسم الطالب..." />
            </div>
            <div className="tr-card">
              <table className="tr-t">
                <thead><tr><th>الطالب</th><th>الأحزاب</th><th>المرصود</th><th>المتبقي</th><th>النسبة</th><th aria-hidden="true" /></tr></thead>
                <tbody>
                  {repRows.length === 0 ? (
                    <tr><td colSpan={6} className="tr-empty">لا يوجد طلاب سُجّلت أحزابهم</td></tr>
                  ) : repRows.map((r) => {
                    const left = Math.max(0, r.target - r.memorized);
                    return (
                      <tr key={r.id} onClick={() => setSel(r.id)}>
                        <td className="nm">{r.name}</td>
                        <td>{r.target}</td>
                        <td>{r.memorized}</td>
                        <td style={{ color: left > 0 ? 'var(--bad)' : undefined }}>{left > 0 ? left : '—'}</td>
                        <td style={{ color: r.scoredCount > 0 ? pctColor(r.avgScore) : 'var(--ink3)' }}>{r.scoredCount > 0 ? `${r.avgScore}%` : '—'}</td>
                        <td className="ch"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'reg' && (<>
        <div className="tp-shr">
          {registration ? (
            <div className={`tp-dlx${closed ? ' end' : registration.days <= 2 ? ' near' : ''}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
              <span>{closed ? 'انتهى وقت الإدخال' : <>نهاية الإدخال <b>{registration.weekday} <bdi dir="ltr">{registration.md}</bdi></b> · {registration.left}</>}</span>
            </div>
          ) : <span />}
          <button type="button" onClick={shareImage} disabled={sharing}>
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.2} aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path strokeLinecap="round" d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
            {sharing ? 'جاري التجهيز…' : 'مشاركة كصورة'}
          </button>
        </div>
        <div className={`tp-flt${regCount || absentCount ? ' sub' : ''}`}>
          {([['', 'الكل', rows.length], ['no', 'لم يُدخل', rows.length - doneCount], ['in', 'أُدخل', doneCount]] as const).map(([v, l, n]) => (
            <button key={v} type="button" aria-pressed={fil === v} onClick={() => setFil(v)}>
              <span>{l} <b className={v === 'no' && n > 0 ? 'bad' : undefined}>{n}</b></span>
            </button>
          ))}
        </div>
        {(regCount > 0 || absentCount > 0) && (
          <div className="tp-isub">
            <div>
              {regCount > 0 && <span className="g"><b>{regCount}</b><em>سجّل</em></span>}
              {absentCount > 0 && <span className="w"><b>{absentCount}</b><em>لن يحضر</em></span>}
            </div>
          </div>
        )}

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
              {visibleRows.map((r) => {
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
                        <div className="tp-prog">المرصود {r.memorized} من {r.target} · متوسط <b style={{ color: pctColor(r.avgScore) }}>{r.avgScore}%</b></div>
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

          <div className="st-mobile-view tq-list">
            {visibleRows.map((r) => {
              const rs = regState(r);
              const nJuz = new Set(r.hizbsSet.map((h) => Math.ceil(h / 2))).size;
              return (
                <HizbsEditor
                  key={r.id}
                  token={token}
                  studentId={r.id}
                  initial={r.hizbsSet}
                  mandatory={r.mandatoryHizbs}
                  studentName={r.name}
                  editingLocked={r.hizbsLocked}
                  closed={closed}
                  absent={r.attendance === 'absent'}
                  onSaved={(newHizbs, newStatus) => handleStudentSaved(r.id, newHizbs, newStatus)}
                  absentSlot={
                    <AbsentButton
                      token={token}
                      studentId={r.id}
                      studentName={r.name}
                      attendance={r.attendance}
                      hasActiveProgram={hasActiveProgram}
                      onChanged={(status) => handleAttendanceChanged(r.id, status)}
                    />
                  }
                  trigger={(toggle, isOpen) => (
                    <div className={`tq ${rs.state}${isOpen ? ' open' : ''}`} role="button" tabIndex={0} onClick={toggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }} aria-expanded={isOpen}>
                      <span className="tq-id">
                        <b className="tq-nm">{r.name}</b>
                        <small>{rs.state === 'reg' ? <>الأجزاء <bdi dir="ltr">{rs.ranges}</bdi></> : rs.state === 'absent' ? 'لن يحضر يوم السرد' : 'لم تُسجَّل أجزاؤه'}</small>
                      </span>
                      <span className="tq-n">
                        {rs.state === 'reg' ? <><b>{nJuz}</b><small>{nJuz === 1 ? 'جزء' : nJuz === 2 ? 'جزءان' : nJuz <= 10 ? 'أجزاء' : 'جزءًا'}</small></> : rs.state === 'absent' ? <b className="x">غائب</b> : <b className="x">—</b>}
                      </span>
                      <span className="tq-ch" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg></span>
                    </div>
                  )}
                />
              );
            })}
          </div>
        </div>
        </>)}

        <nav className="tp-tabs" aria-label="أقسام البوابة">
          <button type="button" className="r" aria-pressed={tab === 'reg'} onClick={() => { setTab('reg'); window.scrollTo(0, 0); }}>
            <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
            التسجيل
          </button>
          <button type="button" aria-pressed={tab === 'rep'} onClick={() => { setTab('rep'); window.scrollTo(0, 0); }}>
            <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
            التقرير
          </button>
        </nav>
        </>
      )}
    </div>
  );
}
