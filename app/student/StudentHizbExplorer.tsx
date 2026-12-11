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

  function selectHizb(item: StudentHizbItem) {
    if (item.status === 'remaining') return;
    if (selectedNumber === item.number) {
      setSelectedNumber(null);
      return;
    }
    setSelectedNumber(item.number);
    window.setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
  }

  return (
    <section className="student-hizb-explorer">
      <div className="student-section-heading student-explorer-heading">
        <div><span>مسار الإنجاز</span><h2>أحزابك المقررة</h2></div>
        <span className="student-count-pill">{items.length} حزباً</span>
      </div>

      {items.length === 0 ? (
        <div className="student-empty-state small">لم تُحدد الأحزاب المقررة بعد.</div>
      ) : (
        <>
          <div className="student-explorer-toolbar">
            <div className="student-hizb-legend" aria-label="دليل حالات الأحزاب">
              <span className="passed"><i />مجتاز</span>
              <span className="failed"><i />غير مجتاز</span>
              <span className="remaining"><i />متبقي</span>
            </div>
            <div className="student-journey-summary">
              <div className="passed"><span>مجتاز</span><b>{passedCount}</b></div>
              <div className="failed"><span>غير مجتاز</span><b>{failedCount}</b></div>
              <div className="remaining"><span>متبقي</span><b>{remainingCount}</b></div>
            </div>
          </div>

          <div className="student-hizb-grid student-hizb-grid-wide">
            {items.map((item) => {
              const selectedClass = selectedNumber === item.number ? 'selected' : '';
              const canOpen = item.status !== 'remaining';
              return (
                <button
                  type="button"
                  className={`student-hizb ${item.status} ${selectedClass}`}
                  key={item.number}
                  title={`الحزب ${item.number} — ${statusLabel[item.status]}`}
                  aria-label={`الحزب ${item.number}، ${statusLabel[item.status]}${canOpen ? '، اضغط لعرض التفاصيل' : ''}`}
                  aria-expanded={canOpen ? selectedNumber === item.number : undefined}
                  disabled={!canOpen}
                  onClick={() => selectHizb(item)}
                >
                  <span>{item.number}</span>
                  {item.status === 'passed' && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m6 12 4 4 8-9"/></svg>}
                  {item.status === 'failed' && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m8 8 8 8m0-8-8 8"/></svg>}
                </button>
              );
            })}
          </div>

          {!selected ? (
            <div className="student-explorer-hint">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 11V7a2 2 0 1 1 4 0v4-1a2 2 0 1 1 4 0v1-1a2 2 0 1 1 4 0v4a7 7 0 0 1-7 7h-1a7 7 0 0 1-5-2l-4-4a2 2 0 0 1 3-3l2 2"/></svg>
              <div><b>اضغط على حزب مقروء</b><span>ستظهر الدرجة والمحاولات ومواضع الملاحظات هنا.</span></div>
            </div>
          ) : (
            <div className="student-hizb-detail" ref={detailRef}>
              <div className="student-hizb-detail-head">
                <div className={`student-hizb-detail-number ${selected.status}`}><span>الحزب</span><b>{selected.number}</b></div>
                <div className="student-hizb-detail-title">
                  <span>تفاصيل الأداء</span>
                  <h3>{selected.attempts.length > 1 ? `${selected.attempts.length} محاولات مسجلة` : 'محاولة واحدة مسجلة'}</h3>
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
                      <div><b>{index === 0 ? 'أحدث محاولة' : `المحاولة ${selected.attempts.length - index}`}</b><span>{attempt.date}</span></div>
                      <span className={`student-result-badge ${attempt.status}`}>
                        {attempt.status === 'passed' ? 'مجتاز' : attempt.status === 'failed' ? 'غير مجتاز' : 'قيد الرصد'}
                      </span>
                    </div>
                    <div className="student-session-metrics">
                      <div><span>الدرجة</span><b className={attempt.status === 'passed' ? 'ok' : ''}>{attempt.score ?? '—'}</b></div>
                      <div><span>الأخطاء</span><b>{attempt.errors}</b></div>
                      <div><span>التنبيهات</span><b>{attempt.alerts}</b></div>
                      <div><span>المدة</span><b>{attempt.duration}</b></div>
                    </div>
                    <div className="student-session-footer">
                      <span>المسمّع: <b>{attempt.reciterName || '—'}</b></span>
                      <span className="student-marks-hint">{attempt.marks.length > 0 ? `${attempt.marks.length} ملاحظات مسجلة` : 'لا توجد ملاحظات مفصلة'}</span>
                    </div>
                    {attempt.marks.length > 0 && (
                      <details className="student-marks-details">
                        <summary>
                          <span className="student-marks-summary-label">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 4h12v16H6z"/><path d="M9 8h6m-6 4h6m-6 4h3"/></svg>
                            {attempt.recordingMode === 'mushaf' ? 'تفاصيل الرصد' : 'مواضع الملاحظات'}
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
          )}
        </>
      )}
    </section>
  );
}
