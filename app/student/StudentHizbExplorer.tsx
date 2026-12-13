'use client';

import { useRef, useState } from 'react';
import MarkWordChip from '@/components/MarkWordChip';

type HizbStatus = 'passed' | 'failed' | 'remaining';
type AttemptStatus = 'passed' | 'failed' | 'pending';
type MarkWord = { page: number; code: string; isMark: boolean; isEnd: boolean };

export type StudentHizbMark = {
  type: 'error' | 'alert';
  surahName: string;
  ayah: number;
  resolved: {
    words: MarkWord[];
    truncatedBefore?: boolean;
    truncatedAfter?: boolean;
  } | null;
};

export type StudentHizbAttempt = {
  id: number;
  date: string;
  status: AttemptStatus;
  score: number | null;
  errors: number;
  alerts: number;
  duration: string;
  reciterName: string;
  recordingMode: string;
  marks: StudentHizbMark[];
};

export type StudentHizbItem = {
  number: number;
  status: HizbStatus;
  attempts: StudentHizbAttempt[];
};

const statusLabel: Record<HizbStatus, string> = {
  passed: 'مجتاز',
  failed: 'غير مجتاز',
  remaining: 'لم يُسمّع'
};

export default function StudentHizbExplorer({ items }: { items: StudentHizbItem[] }) {
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const selected = items.find((item) => item.number === selectedNumber) || null;
  const passedCount = items.filter((item) => item.status === 'passed').length;
  const failedCount = items.filter((item) => item.status === 'failed').length;
  const remainingCount = items.filter((item) => item.status === 'remaining').length;
  const lastOf = items.map((i) => i.attempts[0]).filter(Boolean) as StudentHizbAttempt[];
  const scored = lastOf.filter((a) => a.score != null);
  const avgScore = scored.length ? Math.round((scored.reduce((t, a) => t + (a.score as number), 0) / scored.length) * 10) / 10 : null;
  const totErrors = lastOf.reduce((t, a) => t + a.errors, 0);
  const totAlerts = lastOf.reduce((t, a) => t + a.alerts, 0);
  const totAttempts = items.reduce((t, i) => t + i.attempts.length, 0);
  const juzList: { juz: number; hizbs: StudentHizbItem[] }[] = [];
  for (const item of items) {
    const juz = Math.ceil(item.number / 2);
    const last = juzList[juzList.length - 1];
    if (last && last.juz === juz) last.hizbs.push(item);
    else juzList.push({ juz, hizbs: [item] });
  }

  function selectHizb(item: StudentHizbItem) {
    if (item.status === 'remaining') return;
    if (selectedNumber === item.number) {
      setSelectedNumber(null);
      return;
    }
    setSelectedNumber(item.number);
  }

  return (
    <section className="student-hizb-explorer">
      <style dangerouslySetInnerHTML={{ __html: `
        .jx-chips { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 12px 0 10px; }
        .jx-chips span { display: flex; align-items: center; justify-content: space-between; gap: 6px; height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid; font-size: 11.5px; font-weight: 700; }
        .jx-chips span b { font-size: 13px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .jx-chips .passed { background: #e6f4ea; border-color: #a7f3d0; color: #166534; } .jx-chips .passed b { color: #15803d; }
        .jx-chips .failed { background: #fdecec; border-color: #f5c2c7; color: #991b1b; } .jx-chips .failed b { color: #b91c1c; }
        .jx-chips .remaining { background: #FDFCF6; border: 1px dashed #ECE3C4; color: #8F8257; } .jx-chips .remaining b { color: #A39361; }
        .jx-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        .jx { border: 1.5px solid #cbd5e1; border-radius: 12px; overflow: hidden; background: #fff; }
        .jx-hd { background: var(--brand); color: #fff; font-size: 11.5px; font-weight: 800; text-align: center; padding: 3px 4px; }
        .jx-hs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; }
        .jx-hs.one { grid-template-columns: 1fr; }
        .jx-h { position: relative; min-width: 0; height: 62px; padding: 3px 2px; border-radius: 8px; border: 1.5px dashed #cbd5e1; background: #f8fafc; display: grid; grid-template-rows: 12px 19px 12px; align-content: start; justify-items: center; gap: 3px; padding-top: 5px; font-family: inherit; cursor: pointer; color: #334155; transition: transform .12s ease, box-shadow .15s; }
        .jx-h:not(:disabled):active { transform: scale(.95); }
        .jx-h:disabled { cursor: default; }
        .jx-h small { font-size: 10px; font-weight: 800; line-height: 12px; }
        .jx-h b { font-size: 16px; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; color: #94a3b8; }
        .jx-h em { font-style: normal; display: flex; gap: 5px; font-size: 9.5px; line-height: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .jx-h em .e { color: #b91c1c; } .jx-h em .a { color: #d97706; } .jx-h em .x { color: var(--ink3); }
        .jx-h.remaining { background: #FDFCF6; border-color: #ECE3C4; } .jx-h.remaining small { color: #8F8257; } .jx-h.remaining b { color: #D3C69C; }
        .jx-h.passed { background: #e6f4ea; border: 1.5px solid #a7f3d0; } .jx-h.passed b { color: #15803d; }
        .jx-h.failed { background: #fdecec; border: 1.5px solid #f5c2c7; } .jx-h.failed b { color: #b91c1c; }
        .jx-h.selected { box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--brand); }
        .jx-lg { display: flex; align-items: center; justify-content: flex-start; gap: 10px; flex-wrap: wrap; margin-top: 8px; padding-inline: 2px; padding: 0; background: none; font-size: 10.5px; font-weight: 700; color: var(--ink3); }
        .jx-lg span { display: inline-flex; align-items: center; gap: 4px; }
        .jx-lg em { font-style: normal; font-size: 11px; font-weight: 900; font-variant-numeric: tabular-nums; }
        .jx-lg .s { color: #15803d; } .jx-lg .e { color: #b91c1c; } .jx-lg .a { color: #d97706; } .jx-lg .x { color: var(--ink2); }
        .jx-lg .t { color: var(--ink2); font-weight: 800; }
        /* تفاصيل الحزب */
        .student-hizb-explorer .student-hizb-detail { margin-top: 12px; border-radius: 14px; background: var(--card); }
        .student-hizb-explorer .student-hizb-detail-head { min-height: 0; gap: 10px; padding: 10px 12px; background: #F6F8FA; }
        .student-hizb-explorer .jx-float.passed .student-hizb-detail-head { background: #F1F9F4; }
        .student-hizb-explorer .jx-float.failed .student-hizb-detail-head { background: #FDF3F3; }
        .student-hizb-explorer .student-hizb-detail-head > .student-result-badge { display: inline-flex !important; }
        .jx-bg { position: fixed; inset: 0; z-index: 60; background: rgba(15, 23, 42, .28); animation: jxFade .2s ease both; }
        .student-hizb-explorer .jx-float { position: fixed; z-index: 61; inset-inline: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); margin: 0 auto; max-width: 520px; max-height: 75vh; overflow-y: auto; box-shadow: 0 18px 48px rgba(15, 23, 42, .28); animation: jxUp .26s cubic-bezier(.2,.8,.2,1) both; }
        .jx-float .student-marks-details summary { min-height: 38px; padding: 6px 12px; font-size: 12px; }
        .jx-float .student-marks-details, .jx-float .student-marks-details summary, .jx-float .student-marks-details[open] summary { background: #F3EEDF !important; color: #5E4A1C !important; }
        .jx-float .student-marks-details summary:hover { background: #EDE6D2 !important; }
        .jx-float .student-marks-summary-label i { display: inline !important; background: none !important; width: auto !important; min-width: 0 !important; height: auto !important; padding: 0 !important; border-radius: 0 !important; color: #9A7D3A !important; font-style: normal; font-size: 12px; font-weight: 800; }
        .jx-float .student-marks-summary-label i::before { content: "("; } .jx-float .student-marks-summary-label i::after { content: ")"; }
        .jx-float .student-marks-inline { gap: 6px; padding: 6px 10px 10px; }
        .jx-float .student-mark-row { position: relative; gap: 7px; padding: 6px 12px 6px 8px; border-radius: 8px; font-size: 10.5px; background: #FDFAF2 !important; border: 1px solid var(--line); overflow: hidden; }
        .jx-float .student-mark-row::before { content: ""; position: absolute; inset-block: 0; inset-inline-start: 0; width: 3px; background: currentColor; }
        .jx-float .student-mark-row > span[dir="rtl"] { align-self: flex-start; font-size: 15px !important; line-height: 1.4 !important; padding: 0 !important; background: none !important; border: 0 !important; }
        .jx-float .student-mark-row > span[dir="rtl"] > span:not([style*="font-size"]) { padding-inline: 2px; }
        .jx-float .student-mark-row.error span[style*="inset"] { background: rgba(248, 113, 113, .16) !important; }
        .student-hizb-explorer .jx-float.passed { border: 1.5px solid #1E6B45; }
        .student-hizb-explorer .jx-float.failed { border: 1.5px solid #8E2A22; }
        .student-hizb-explorer .jx-float .student-hizb-detail-head { border-bottom-color: color-mix(in srgb, currentColor 0%, var(--line)); }
        .student-hizb-explorer .student-session-metrics b.jx-me { color: #C0261F; } .student-hizb-explorer .student-session-metrics b.jx-ma { color: #C28A00; }
        @keyframes jxUp { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
        @keyframes jxFade { from { opacity: 0; } to { opacity: 1; } }
        .student-hizb-explorer .student-hizb-detail-number { width: 44px; height: 44px; border-radius: 12px; }
        .student-hizb-explorer .student-hizb-detail-number b { font-size: 18px; }
        .student-hizb-explorer .student-hizb-detail-title span { color: var(--ink3); font-size: 11px; font-weight: 700; }
        .student-hizb-explorer .student-hizb-detail-title h3 { margin: 0; font-size: 15.5px; }
        .student-hizb-explorer .student-result-badge { font-size: 11px; padding: 4px 10px; }
        .student-hizb-explorer .student-attempts-list { grid-template-columns: 1fr; gap: 0; padding: 0; }
        .student-hizb-explorer .student-attempt-card { border: 0; border-radius: 0; background: none; }
        .student-hizb-explorer .student-attempt-card + .student-attempt-card { border-top: 1px solid var(--line); }
        .student-hizb-explorer .student-attempt-head { min-height: 0; padding: 8px 12px; }
        .student-hizb-explorer .student-attempt-head > div { flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
        .student-hizb-explorer .student-attempt-head b.dt { font-weight: 700; color: var(--ink2); }
        .student-hizb-explorer .student-attempt-head b { font-size: 12.5px; }
        .student-hizb-explorer .student-attempt-head div span { font-size: 11px; }
        .student-hizb-explorer .student-session-metrics { padding: 8px 4px; }
        .student-hizb-explorer .student-session-metrics span { font-size: 10.5px; }
        .student-hizb-explorer .student-session-metrics b { font-size: 14px; }
        .student-hizb-explorer .student-session-metrics > div:first-child b { font-size: 16px; }
        .student-hizb-explorer .student-marks-details { border-top: 1px solid var(--line); }
        .student-hizb-explorer .student-session-footer { padding: 8px 12px; }
        .student-hizb-explorer .student-session-footer > span { font-size: 11px; }
        
      ` }} />
      <div className="student-section-heading student-explorer-heading">
        <div><h2>أجزاؤك المقررة</h2></div>
        <span className="student-count-pill">{juzList.length} {juzList.length === 1 ? 'جزء' : juzList.length === 2 ? 'جزءان' : juzList.length <= 10 ? 'أجزاء' : 'جزءًا'} · {items.length} {items.length === 1 ? 'حزب' : items.length === 2 ? 'حزبان' : items.length <= 10 ? 'أحزاب' : 'حزبًا'}</span>
      </div>

      {items.length === 0 ? (
        <div className="student-empty-state small">لم تُحدد الأحزاب المقررة بعد.</div>
      ) : (
        <>
          <div className="jx-chips">
            <span className="passed">مجتاز <b>{passedCount}</b></span>
            <span className="failed">غير مجتاز <b>{failedCount}</b></span>
            <span className="remaining">متبقٍ <b>{remainingCount}</b></span>
          </div>

          <div className="jx-grid">
            {juzList.map(({ juz, hizbs }) => {
              const done = hizbs.every((h) => h.status === 'passed');
              return (
                <div className={`jx${done ? ' done' : ''}`} key={juz}>
                  <div className="jx-hd">الجزء {juz}</div>
                  <div className={`jx-hs${hizbs.length === 1 ? ' one' : ''}`}>
                    {hizbs.map((item) => {
                      const canOpen = item.status !== 'remaining';
                      const last = item.attempts[0];
                      return (
                        <button
                          type="button"
                          className={`jx-h ${item.status}${selectedNumber === item.number ? ' selected' : ''}`}
                          key={item.number}
                          title={`الحزب ${item.number} — ${statusLabel[item.status]}`}
                          aria-label={`الحزب ${item.number}، ${statusLabel[item.status]}${canOpen ? '، اضغط لعرض التفاصيل' : ''}`}
                          aria-expanded={canOpen ? selectedNumber === item.number : undefined}
                          disabled={!canOpen}
                          onClick={() => selectHizb(item)}
                        >
                          <small>حزب {item.number}</small>
                          <b>{last?.score ?? '—'}</b>
                          <em>
                            {last && last.errors > 0 && <span className="e">{last.errors}</span>}
                            {last && last.alerts > 0 && <span className="a">{last.alerts}</span>}
                            {item.attempts.length > 1 && <span className="x">×{item.attempts.length}</span>}
                          </em>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="jx-lg">
            <span className="t">المجموع:</span>
            <span><em className="s">{avgScore ?? '—'}</em>متوسط الدرجات</span>
            <span><em className="e">{totErrors}</em>أخطاء</span>
            <span><em className="a">{totAlerts}</em>تنبيهات</span>
            {items.some((i) => i.attempts.length > 1) && <span><em className="x">×{totAttempts}</em>محاولات</span>}
          </div>

          <div className="student-explorer-hint">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 11V7a2 2 0 1 1 4 0v4-1a2 2 0 1 1 4 0v1-1a2 2 0 1 1 4 0v4a7 7 0 0 1-7 7h-1a7 7 0 0 1-5-2l-4-4a2 2 0 0 1 3-3l2 2"/></svg>
              <div><b>اضغط على حزب مرصود</b><span>ستظهر الدرجة والمحاولات ومواضع الملاحظات هنا.</span></div>
          </div>
          {selected && (
            <>
            <div className="jx-bg" onClick={() => setSelectedNumber(null)} />
            <div className={`student-hizb-detail jx-float ${selected.status}`} ref={detailRef} role="dialog" aria-label={`تفاصيل الحزب ${selected.number}`}>
              <div className="student-hizb-detail-head">
                <div className={`student-hizb-detail-number ${selected.status}`}><b>{selected.number}</b></div>
                <div className="student-hizb-detail-title">
                  <h3>الحزب {selected.number}</h3>
                  <span>الجزء {Math.ceil(selected.number / 2)}{selected.attempts.length > 1 ? ` · ${selected.attempts.length} محاولات` : ''}</span>
                </div>
                <span className={`student-result-badge ${selected.status}`}>{statusLabel[selected.status]}</span>
                <button type="button" className="student-detail-close" onClick={() => setSelectedNumber(null)} aria-label="إغلاق تفاصيل الحزب">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m7 7 10 10M17 7 7 17"/></svg>
                </button>
              </div>

              <div className="student-attempts-list">
                {selected.attempts.map((attempt, index) => (
                  <article className="student-attempt-card" key={attempt.id}>
                    <div className="student-attempt-head">
                      <div>{selected.attempts.length > 1 && <b>{index === 0 ? 'أحدث محاولة' : `المحاولة ${selected.attempts.length - index}`}</b>}<b className="dt">{attempt.date}</b><span>المسمّع: {attempt.reciterName || '—'}</span></div>
                      {selected.attempts.length > 1 && (
                        <span className={`student-result-badge ${attempt.status}`}>
                          {attempt.status === 'passed' ? 'مجتاز' : attempt.status === 'failed' ? 'غير مجتاز' : 'قيد الرصد'}
                        </span>
                      )}
                    </div>
                    <div className="student-session-metrics">
                      <div><span>الدرجة</span><b className={attempt.status === 'passed' ? 'ok' : ''}>{attempt.score ?? '—'}</b></div>
                      <div><span>الأخطاء</span><b className={attempt.errors > 0 ? "jx-me" : undefined}>{attempt.errors}</b></div>
                      <div><span>التنبيهات</span><b className={attempt.alerts > 0 ? "jx-ma" : undefined}>{attempt.alerts}</b></div>
                      <div><span>المدة</span><b>{attempt.duration}</b></div>
                    </div>
                    {attempt.marks.length > 0 && (
                      <details className="student-marks-details">
                        <summary>
                          <span className="student-marks-summary-label">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 4h12v16H6z"/><path d="M9 8h6m-6 4h6m-6 4h3"/></svg>
                            مواضع الأخطاء والتنبيهات
                            <i>{attempt.marks.length}</i>
                          </span>
                          <span className="student-marks-toggle">عرض التفاصيل<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m8 10 4 4 4-4"/></svg></span>
                        </summary>
                        <div className="student-marks-inline">
                          {attempt.marks.map((mark, markIndex) => (
                            <div className={`student-mark-row ${mark.type}`} key={`${attempt.id}-${mark.surahName}-${mark.ayah}-${mark.type}-${markIndex}`}>
                              <span>{mark.type === 'error' ? 'خطأ' : 'تنبيه'} · سورة {mark.surahName} · الآية {mark.ayah}</span>
                              {mark.resolved && <MarkWordChip words={mark.resolved.words} kind={mark.type} truncatedBefore={mark.resolved.truncatedBefore} truncatedAfter={mark.resolved.truncatedAfter} />}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </article>
                ))}
              </div>
            </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
