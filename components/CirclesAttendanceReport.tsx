'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import PageLoading from '@/components/PageLoading';
import LateTimeSetting from '@/components/LateTimeSetting';
import { REPORT_CSS } from '@/components/circlesReportCss';
import type { AttendanceCount, AttendanceStudent, CircleAttendance } from '@/lib/attendanceReport';

type Data = { hasActiveProgram: boolean; lateTime: string | null; total: AttendanceCount; circles: CircleAttendance[]; students: AttendanceStudent[] };
type SortKey = 'name' | 'total' | 'onTime' | 'late' | 'absent' | 'pct';

const CHEV = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
);
const STATE = { present: 'حاضر', late: 'متأخر', absent: 'غائب', unset: 'لم يُسجَّل' } as const;
const ORDER = { present: 0, late: 1, unset: 2, absent: 3 } as const;
// 07:05 تنعرض 7:05
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}`; };

// مقارنة حضور الحلقات: ملخص فوق، ووقت التأخر، وجدول مرتب بالنسبة، والضغط على حلقة يطلع طلابها بحالتهم ووقت حضورهم، والوقت يتعدّل بالضغط عليه
export default function CirclesAttendanceReport() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('pct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [open, setOpen] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ s: AttendanceStudent; hm: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/reports/attendance?format=json', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      setD(await r.json()); setErr('');
    } catch { setErr('تعذّر تحميل التقرير. حدّث الصفحة.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // يتغيّر الوقت ويبقى يوم الحضور كما هو
  async function saveTime() {
    if (!edit?.s.at || !edit.hm || saving) return;
    const day = new Date(edit.s.at).toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
    setSaving(true); setSaveErr('');
    try {
      const r = await fetch('/api/attendance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ studentId: edit.s.id, at: new Date(`${day}T${edit.hm}:00+03:00`).toISOString() }) });
      if (!r.ok) { setSaveErr((await r.json().catch(() => ({}))).error || 'تعذّر حفظ الوقت'); return; }
      await load();
      setEdit(null);
    } catch { setSaveErr('خطأ في الاتصال بالخادم'); } finally { setSaving(false); }
  }

  // الترتيب بالنسبة ثابت مهما تغيّر فرز الجدول، والنسب المتساوية تاخذ نفس المركز
  const rank = useMemo(() => new Map((d?.circles || []).map((c) => [c.id, 1 + (d?.circles || []).filter((o) => o.pct > c.pct).length])), [d]);
  const list = useMemo(() => [...(d?.circles || [])].sort((a, b) => {
    const cmp = sortKey === 'name' ? a.name.localeCompare(b.name, 'ar') : a[sortKey] - b[sortKey];
    return (sortDir === 'asc' ? cmp : -cmp) || (rank.get(a.id)! - rank.get(b.id)!);
  }), [d, sortKey, sortDir, rank]);

  if (!d) return err ? <div className="u-page"><div className="u-note bad">{err}</div></div> : <PageLoading />;

  const hasLate = Boolean(d.lateTime);
  const cols = hasLate ? 7 : 6;
  const Th = ({ k, children }: { k: SortKey; children: string }) => (
    <th aria-sort={sortKey === k ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => {
      if (sortKey === k) setSortDir((x) => (x === 'asc' ? 'desc' : 'asc'));
      else { setSortKey(k); setSortDir(k === 'name' ? 'asc' : 'desc'); }
    }}>{children}<span className={`st-sort${sortKey === k ? ' on' : ''}`}>{sortKey === k && sortDir === 'asc' ? '▲' : '▼'}</span></th>
  );

  return (
    <div className="u-page pg-enter">
      <style dangerouslySetInnerHTML={{ __html: REPORT_CSS }} />

      <div className="at-top">
        <h1>حضور الحلقات</h1>
        <a className="sr-xl" href="/api/reports/attendance" download>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /><path d="M6 8h12M6 12h12M6 16h12M11 6v12" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /></svg>
          إكسل
        </a>
      </div>

      {!d.hasActiveProgram && <div className="u-note warn" style={{ marginBottom: 12 }}>لا يوجد برنامج فعّال الآن.</div>}

      <section className="sr-info">
        <div className="t"><span>كل الحلقات</span><small>{d.circles.length} حلقة · {d.total.total} طالب</small></div>
        <div className="ks">
          <div><b style={{ color: '#8EE3B5' }}>{d.total.onTime}</b><small>حاضر</small></div>
          {hasLate && <div><b style={{ color: '#F5D27A' }}>{d.total.late}</b><small>متأخر</small></div>}
          <div><b style={{ color: '#FFB4B4' }}>{d.total.absent}</b><small>غائب</small></div>
          {d.total.unset > 0 && <div><b>{d.total.unset}</b><small>لم يُسجَّل</small></div>}
          <div><b>{d.total.pct}%</b><small>النسبة</small></div>
        </div>
        <div className="pg"><i style={{ width: `${d.total.pct}%` }} /></div>
      </section>

      <LateTimeSetting onSaved={load} />

      {list.length === 0 ? (
        <div className="u-empty">لا توجد حلقات فيها طلاب معتمدون.</div>
      ) : (
        <div className="cr-card">
          <table className="cr-table">
            <thead>
              <tr>
                <Th k="name">الحلقة</Th>
                <Th k="total">الطلاب</Th>
                <Th k="onTime">حاضر</Th>
                {hasLate && <Th k="late">متأخر</Th>}
                <Th k="absent">غائب</Th>
                <Th k="pct">النسبة</Th>
                <th className="ch" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {list.map((c, i) => {
                // الأبكر أولًا، ثم من لم يُسجَّل، ثم الغائبون
                const mine = open === c.id ? d.students.filter((s) => s.circleId === c.id).sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.at || '').localeCompare(b.at || '')) : [];
                const r = rank.get(c.id)!;
                return (
                  <Fragment key={c.id}>
                    <tr className={`cr-row${i % 2 ? ' z' : ''}${open === c.id ? ' on' : ''}`} onClick={() => setOpen(open === c.id ? null : c.id)}>
                      <td><span className="at-n"><i className={r <= 3 ? 'top' : ''}>{r}</i><span><b>{c.name}</b>{c.teacherName && <small>{c.teacherName}</small>}</span></span></td>
                      <td style={{ color: 'var(--ink2)' }}>{c.total}</td>
                      <td>{c.onTime}</td>
                      {hasLate && <td className={c.late ? '' : 'zero'} style={c.late ? { color: 'var(--warn)' } : undefined}>{c.late || '—'}</td>}
                      <td className={c.absent ? '' : 'zero'} style={c.absent ? { color: 'var(--bad)' } : undefined}>{c.absent || '—'}</td>
                      <td style={{ fontWeight: 800, color: c.pct >= 90 ? 'var(--ok)' : c.pct >= 70 ? 'var(--warn)' : 'var(--bad)' }}>{c.pct}%</td>
                      <td className="ch">{CHEV}</td>
                    </tr>
                    {open === c.id && (
                      <tr className="at-more">
                        <td colSpan={cols}>
                          <ul className="at-list">
                            {mine.map((s) => (
                              <li key={s.id} className={s.state}>
                                <span className="n">{s.name}</span>
                                {s.at && <button type="button" className="tm" title="تعديل الوقت" onClick={() => { setSaveErr(''); setEdit({ s, hm: s.time }); }}>{clock(s.time)}</button>}
                                <span className="s">{STATE[s.state]}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <div className="at-ov" role="dialog" aria-modal="true" onClick={() => !saving && setEdit(null)}>
          <form className="at-box" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); saveTime(); }}>
            <p>وقت حضور<br /><b>{edit.s.name}</b></p>
            <input type="time" className="u-input" aria-label="وقت الحضور" value={edit.hm} onChange={(e) => setEdit({ ...edit, hm: e.target.value })} />
            {saveErr && <div className="u-note bad" style={{ marginBottom: 12 }}>{saveErr}</div>}
            <div className="at-acts">
              <button type="submit" className="u-btn u-btn-p" disabled={!edit.hm || saving}>{saving ? 'جاري…' : 'حفظ'}</button>
              <button type="button" className="u-btn u-btn-g" disabled={saving} onClick={() => setEdit(null)}>تراجع</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
