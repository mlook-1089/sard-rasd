'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HIZB_PRESETS, juzForHizb } from '@/lib/hizbPresets';
import { committeeNumber } from '@/lib/committeeLabel';

type Row = {
  id: number;
  name: string;
  nationalId: string | null;
  parentPhone: string | null;
  level: string | null;
  status: string;
  hizbsLocked?: boolean;
  circleId: number | null;
  committeeId: number | null;
  circleName: string | null;
  committeeName: string | null;
  hizbs?: number[];
  mandatoryHizbs?: number[];
  hizbsCount?: number;
  completedHizbs?: number[];
  memorizedCount?: number;
  memorized?: number;
  errors?: number;
  alerts?: number;
  completion?: number;
};

type SortKey = 'name' | 'level' | 'circleName' | 'committeeName' | 'hizbs' | 'status';

type ConfirmAction =
  | { kind: 'delete'; student: Row }
  | { kind: 'bulk-delete'; studentIds: number[]; count: number }
  | { kind: 'bulk-password'; mode: 'numeric' | 'strong'; studentIds: number[]; count: number }
  | { kind: 'bulk-hizbs-lock'; locked: boolean; studentIds: number[]; count: number };

const STATUS_PILL: Record<string, { label: string; variant: string }> = {
  waiting_hizbs: { label: 'بانتظار الأحزاب', variant: 'warn' },
  waiting_committee: { label: 'بانتظار اللجنة', variant: 'info' },
  active: { label: 'نشط', variant: 'ok' }
};

const DEFAULT_WA_TEMPLATE =
  'السلام عليكم ورحمة الله\nتقرير الطالب {name}\nالمنجز: {memorized} / {hizbs}\nالأخطاء: {errors} | التنبيهات: {alerts}\nنسبة الإنجاز: {completion}%';

function formatSaudiPhone(raw: string): string {
  const ascii = (raw || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  let digits = ascii.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('9660') && digits.length === 13) {
    digits = '966' + digits.slice(4);
  } else if (digits.startsWith('05') && digits.length === 10) {
    digits = '966' + digits.slice(1);
  } else if (digits.startsWith('5') && digits.length === 9) {
    digits = '966' + digits;
  } else if (digits.startsWith('0') && digits.length > 9) {
    digits = '966' + digits.slice(1);
  }
  return digits;
}

function buildWhatsAppUrl(student: Row, template: string): string {
  const phone = formatSaudiPhone(student.parentPhone || '');
  const hizbsCount = Array.isArray(student.hizbs) ? student.hizbs.length : (student.hizbsCount ?? 0);
  const memorizedCount = student.memorizedCount ?? student.memorized ?? 0;
  const errors = student.errors ?? 0;
  const alerts = student.alerts ?? 0;
  const completion =
    student.completion ?? (hizbsCount > 0 ? Math.min(100, Math.round((memorizedCount / hizbsCount) * 100)) : 0);
  const text = (template || DEFAULT_WA_TEMPLATE)
    .replace(/\{name\}/g, student.name || '')
    .replace(/\{memorized\}/g, String(memorizedCount))
    .replace(/\{hizbs\}/g, String(hizbsCount))
    .replace(/\{errors\}/g, String(errors))
    .replace(/\{alerts\}/g, String(alerts))
    .replace(/\{completion\}/g, String(completion));
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export default function StudentsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [circles, setCircles] = useState<any[]>([]);
  const [committees, setCommittees] = useState<any[]>([]);
  const [whatsappTemplate, setWhatsappTemplate] = useState<string>(DEFAULT_WA_TEMPLATE);

  const [q, setQ] = useState('');
  const [circleFilter, setCircleFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // الافتراضي: الأكثر أحزابًا فوق
  const [sortKey, setSortKey] = useState<SortKey | null>('hizbs');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [editing, setEditing] = useState<Row | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [pwOutput, setPwOutput] = useState<null | { id: number; name: string; password: string }[]>(null);
  const [loading, setLoading] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  async function load() {
    setLoading(true);
    try {
      const [r1, r2, r3, r4] = await Promise.all([
        fetch('/api/students', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/circles', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/committees', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/settings', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}))
      ]);
      const nextRows: Row[] = r1.rows || [];
      setRows(nextRows);
      const validIds = new Set(nextRows.map((row) => row.id));
      setSelectedIds((current) => new Set([...current].filter((id) => validIds.has(id))));
      setCircles(r2.rows || []);
      setCommittees(r3.rows || []);
      const tpl = r4?.settings?.whatsappTemplate || r4?.whatsappTemplate;
      if (tpl) setWhatsappTemplate(tpl);
      // جاي من تقرير الطلاب بزر «تعديل الطالب»: نفتح نافذة تعديله على طول
      const editId = Number(new URLSearchParams(window.location.search).get('edit'));
      if (editId) {
        const target = nextRows.find((row) => row.id === editId);
        if (target) setEditing(target);
        window.history.replaceState(null, '', window.location.pathname);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const distinctLevels = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      if (r.level && r.level.trim()) s.add(r.level.trim());
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [rows]);

  function clearFilters() {
    setQ('');
    setCircleFilter('');
    setCommitteeFilter('');
    setStatusFilter('');
    setLevelFilter('');
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'hizbs' ? 'desc' : 'asc');
    }
  }

  const filteredAndSorted = useMemo(() => {
    const search = q.trim();
    const list = rows.filter(
      (r) =>
        (!search ||
          r.name.includes(search) ||
          (r.nationalId || '').includes(search) ||
          (r.parentPhone || '').includes(search)) &&
        (!circleFilter || String(r.circleId) === circleFilter) &&
        (!committeeFilter || String(r.committeeId) === committeeFilter) &&
        (!statusFilter || r.status === statusFilter) &&
        (!levelFilter || (r.level || '').trim() === levelFilter)
    );

    if (!sortKey) return list;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'hizbs') {
        const aCount = Array.isArray(a.hizbs) ? a.hizbs.length : (a.hizbsCount ?? 0);
        const bCount = Array.isArray(b.hizbs) ? b.hizbs.length : (b.hizbsCount ?? 0);
        return (aCount - bCount) * dir;
      }
      if (sortKey === 'status') {
        const aLabel = STATUS_PILL[a.status]?.label || a.status || '';
        const bLabel = STATUS_PILL[b.status]?.label || b.status || '';
        return aLabel.localeCompare(bLabel, 'ar') * dir;
      }
      const aVal = (a[sortKey] || '').toString();
      const bVal = (b[sortKey] || '').toString();
      return aVal.localeCompare(bVal, 'ar') * dir;
    });
  }, [rows, q, circleFilter, committeeFilter, statusFilter, levelFilter, sortKey, sortDir]);

  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.has(row.id)),
    [rows, selectedIds]
  );
  const visibleIds = useMemo(
    () => filteredAndSorted.map((row) => row.id),
    [filteredAndSorted]
  );
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const selectedAllLocked = selectedRows.length > 0 && selectedRows.every((row) => row.hizbsLocked);

  function toggleStudent(studentId: number) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleIds.forEach((id) => next.delete(id));
      else visibleIds.forEach((id) => next.add(id));
      return next;
    });
  }

  async function executeConfirmedAction() {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.kind === 'delete') {
        await fetch(`/api/students/${confirmAction.student.id}`, { method: 'DELETE' });
        setConfirmAction(null);
        await load();
      } else if (confirmAction.kind === 'bulk-delete') {
        const res = await fetch('/api/students/bulk-delete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ studentIds: confirmAction.studentIds })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'تعذر حذف الطلاب المحددين');
        setConfirmAction(null);
        setSelectedIds(new Set());
        await load();
      } else if (confirmAction.kind === 'bulk-password') {
        const res = await fetch('/api/students/bulk-password', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ mode: confirmAction.mode, studentIds: confirmAction.studentIds })
        });
        const data = await res.json().catch(() => ({}));
        setConfirmAction(null);
        if (!res.ok) throw new Error(data.error || 'تعذر توليد كلمات المرور');
        setPwOutput(data.updated || []);
      } else if (confirmAction.kind === 'bulk-hizbs-lock') {
        const res = await fetch('/api/students/bulk-hizbs-lock', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ locked: confirmAction.locked, studentIds: confirmAction.studentIds })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'تعذر تحديث القفل');
        setConfirmAction(null);
        await load();
      }
    } finally {
      setConfirmBusy(false);
    }
  }

  function renderSortArrow(key: SortKey) {
    if (sortKey !== key) return <span className="u-muted" style={{ fontSize: 11, marginRight: 4 }}>⇅</span>;
    return <span style={{ fontSize: 11, marginRight: 4 }}>{sortDir === 'asc' ? '▲' : '▼'}</span>;
  }

  return (
    <div className="u-page">
      <style dangerouslySetInnerHTML={{ __html: `
        .sx-bar { display: flex; gap: 8px; align-items: center; margin-bottom: 10px; }
        .sx-bar .u-search { flex: 1 1 auto; min-width: 0; margin: 0; }
        .sx-f { position: relative; width: 42px; height: 42px; flex-shrink: 0; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--ink2); display: grid; place-items: center; cursor: pointer; transition: background .2s, color .2s; }
        .sx-f.on { background: var(--brand); color: #fff; border-color: var(--brand); }
        .sx-f i { position: absolute; top: 6px; inset-inline-end: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
        .sx-panel { animation: sxIn .22s ease both; }
        @keyframes sxIn { from { opacity: 0; transform: translateY(-4px); } }
        .sx-sel { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; font-weight: 700; color: var(--ink3); margin: 0 2px 10px; }
        .sx-sel label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
        .sx-c { padding: 11px 12px; border-bottom: 1px solid var(--line); display: grid; grid-template-columns: auto 1fr auto; gap: 2px 10px; align-items: center; }
        .sx-c:last-child { border-bottom: 0; }
        .sx-c .n { font-size: 14.5px; font-weight: 800; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sx-c .st { font-size: 11.5px; font-weight: 800; }
        .sx-c .m { grid-column: 2 / -1; font-size: 12px; color: var(--ink3); font-weight: 600; }
        .sx-c .a { grid-column: 2 / -1; display: flex; gap: 4px; margin-top: 4px; }
        .sx-c .a .u-icon-btn { width: 32px !important; height: 32px !important; min-width: 32px !important; min-height: 32px !important; }
      ` }} />

      <div className="sx-bar">
        <div className="u-search">
          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الهوية" />
        </div>
        <button type="button" className={`sx-f${showFilters ? ' on' : ''}`} onClick={() => setShowFilters((v) => !v)} aria-label="الفلاتر">
          <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 5h16l-6 8v5l-4 2v-7L4 5z" /></svg>
          {(circleFilter || committeeFilter || statusFilter || levelFilter) && !showFilters && <i />}
        </button>
        <a className="sx-f" href="/api/reports/students?sort=hizbs" aria-label="تصدير القائمة Excel" title="تصدير القائمة Excel">
          <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" /></svg>
        </a>
      </div>

      {showFilters && (
      <div className="u-card sx-panel">
        <div className="u-row" style={{ flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <div className="u-field" style={{ margin: 0, flex: '1 1 150px' }}>
            <label>الحلقة</label>
            <select value={circleFilter} onChange={(e) => setCircleFilter(e.target.value)} className="u-input">
              <option value="">الكل</option>
              {circles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="u-field" style={{ margin: 0, flex: '1 1 150px' }}>
            <label>اللجنة</label>
            <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} className="u-input">
              <option value="">الكل</option>
              {committees.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="u-field" style={{ margin: 0, flex: '1 1 140px' }}>
            <label>الحالة</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="u-input">
              <option value="">الكل</option>
              <option value="active">نشط</option>
              <option value="waiting_committee">بانتظار اللجنة</option>
              <option value="waiting_hizbs">بانتظار الأحزاب</option>
            </select>
          </div>
          <div className="u-field" style={{ margin: 0, flex: '1 1 130px' }}>
            <label>المستوى</label>
            <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="u-input">
              <option value="">الكل</option>
              {distinctLevels.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              type="button"
              onClick={clearFilters}
              className="u-btn u-btn-g sm"
              style={{ height: 38 }}
            >
              ✕ مسح الفلتر
            </button>
          </div>
        </div>
      </div>
      )}

      {!loading && rows.length > 0 && (
        <div className={selectedRows.length > 0 ? 'u-card' : ''} style={{ padding: selectedRows.length > 0 ? 12 : 0 }}>
          <div className="sx-sel">
            <span>{visibleIds.length} طالب</span>
            <label>
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleAllVisible}
                disabled={visibleIds.length === 0}
              />
              تحديد الكل
            </label>
            {selectedRows.length > 0 && <span style={{ color: 'var(--brand-ink)' }}>المحدد {selectedRows.length}</span>}
            {selectedRows.length > 0 && (
              <>
                <button
                  type="button"
                  className={`u-btn ${selectedAllLocked ? 'u-btn-g' : 'u-btn-s'} sm`}
                  onClick={() => setConfirmAction({
                    kind: 'bulk-hizbs-lock',
                    locked: !selectedAllLocked,
                    studentIds: selectedRows.map((row) => row.id),
                    count: selectedRows.length
                  })}
                >
                  {selectedAllLocked ? '🔓 فتح قفل المحددين' : '🔒 قفل أحزاب المحددين'}
                </button>
                <button
                  type="button"
                  className="u-btn u-btn-g sm"
                  onClick={() => setConfirmAction({
                    kind: 'bulk-password', mode: 'numeric',
                    studentIds: selectedRows.map((row) => row.id), count: selectedRows.length
                  })}
                >
                  كلمات مرور قصيرة
                </button>
                <button
                  type="button"
                  className="u-btn u-btn-g sm"
                  onClick={() => setConfirmAction({
                    kind: 'bulk-password', mode: 'strong',
                    studentIds: selectedRows.map((row) => row.id), count: selectedRows.length
                  })}
                >
                  كلمات مرور قوية
                </button>
                <button
                  type="button"
                  className="u-btn u-btn-bad sm"
                  onClick={() => setConfirmAction({
                    kind: 'bulk-delete',
                    studentIds: selectedRows.map((row) => row.id),
                    count: selectedRows.length
                  })}
                >
                  حذف المحددين
                </button>
                <button type="button" className="u-btn u-btn-g sm" onClick={() => setSelectedIds(new Set())}>
                  إلغاء التحديد
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="u-empty">...جاري التحميل</div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="u-empty">لا توجد نتائج</div>
      ) : isMobile ? (
        <div className="st-rows">
          <style dangerouslySetInnerHTML={{ __html: `
            .st-rows { background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
            .st-row { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-top: 1px solid var(--line); cursor: pointer; -webkit-tap-highlight-color: transparent; }
            .st-row:first-of-type { border-top: 0; }
            .st-head { display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: var(--brand); color: #fff; font-size: 12.5px; font-weight: 800; }
            .st-head button { background: none; border: 0; color: inherit; font: inherit; padding: 0; cursor: pointer; display: inline-flex; align-items: center; gap: 3px; }
            .st-head button.on { color: #F3D98B; }
            .st-head .h-n { flex: 1; min-width: 0; text-align: start; }
            .st-head .h-c { width: 52px; flex-shrink: 0; justify-content: center; }
            .st-head .h-sp { width: 17px; flex-shrink: 0; }
            .st-head .h-end { width: 67px; flex-shrink: 0; }
            .st-row:active { background: color-mix(in srgb, var(--brand) 6%, var(--card)); }
            .st-row.sel { background: color-mix(in srgb, var(--brand) 8%, var(--card)); }
            .st-row input { flex-shrink: 0; width: 17px; height: 17px; }
            .st-row .tx { flex: 1; min-width: 0; }
            .st-row .nm { font-size: 14px; font-weight: 700; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .st-row .mt { margin-top: 1px; font-size: 11.5px; color: var(--ink3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .st-row .ct { width: 52px; flex-shrink: 0; text-align: center; line-height: 1.1; }
            .st-row .wa-sp { width: 32px; flex-shrink: 0; }
            .st-row .ct b { display: block; font-size: 15px; font-weight: 800; color: var(--brand-ink); font-variant-numeric: tabular-nums; }
            .st-row .ct b.z { color: var(--ink3); }
            .st-row .ct small { font-size: 9px; color: var(--ink3); font-weight: 600; }
            .st-row .wa { flex-shrink: 0; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; color: #1FA855; }
            .st-row .wa:active { background: rgba(31,168,85,.12); }
            .st-row .go { flex-shrink: 0; color: var(--line2, #CBD5E1); }
          ` }} />
          {/* صف العناوين: اضغط العنوان للترتيب به، ومرة ثانية يعكس */}
          <div className="st-head">
            <span className="h-sp" />
            <span className="h-n">
              <button type="button" className={sortKey === 'name' ? 'on' : ''} onClick={() => toggleSort('name')}>الاسم{sortKey === 'name' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
              <span style={{ opacity: .5, margin: '0 6px' }}>·</span>
              <button type="button" className={sortKey === 'circleName' ? 'on' : ''} onClick={() => toggleSort('circleName')}>الحلقة{sortKey === 'circleName' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
              <span style={{ opacity: .5, margin: '0 6px' }}>·</span>
              <button type="button" className={sortKey === 'committeeName' ? 'on' : ''} onClick={() => toggleSort('committeeName')}>اللجنة{sortKey === 'committeeName' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
            </span>
            <button type="button" className={`h-c${sortKey === 'hizbs' ? ' on' : ''}`} onClick={() => toggleSort('hizbs')}>الأحزاب{sortKey === 'hizbs' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
            <span className="h-end" />
          </div>
          {filteredAndSorted.map((r) => {
            const pill = STATUS_PILL[r.status] || { label: r.status, variant: 'mute' };
            const hizbCount = Array.isArray(r.hizbs) ? r.hizbs.length : (r.hizbsCount ?? 0);
            const hasPhone = Boolean(r.parentPhone && formatSaudiPhone(r.parentPhone));
            const stColor = pill.variant === 'warn' ? 'var(--warn)' : pill.variant === 'info' ? 'var(--brand-ink)' : 'var(--ink3)';
            // [رقم اللجنة] الحلقة، مثل التقارير
            const cn = r.committeeName ? committeeNumber(r.committeeName) : null;
            const meta = [r.committeeName ? (cn != null ? `[${cn}]` : r.committeeName) : '', r.circleName].filter(Boolean).join(' ') || '—';
            return (
              <div key={r.id} className={`st-row${selectedIds.has(r.id) ? ' sel' : ''}`} onClick={() => setEditing(r)} role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') setEditing(r); }}>
                <input type="checkbox" checked={selectedIds.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleStudent(r.id)} aria-label={`تحديد ${r.name}`} />
                <div className="tx">
                  <div className="nm">{r.name}</div>
                  <div className="mt">
                    {meta}
                    {pill.variant !== 'ok' && <span style={{ color: stColor, fontWeight: 700 }}> · {pill.label}</span>}
                  </div>
                </div>
                <div className="ct">
                  <b className={hizbCount ? '' : 'z'}>{hizbCount}{r.hizbsLocked ? '🔒' : ''}</b>
                  <small>حزب</small>
                </div>
                {hasPhone && (
                  <a href={buildWhatsAppUrl(r, whatsappTemplate)} target="_blank" rel="noopener noreferrer" className="wa" onClick={(e) => e.stopPropagation()} title={`واتساب — ${r.parentPhone}`} aria-label="إرسال واتساب">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M19.11 4.9A10.14 10.14 0 0 0 11.9 2a10.08 10.08 0 0 0-8.7 15.17L2 22l4.95-1.17A10.07 10.07 0 0 0 11.9 22a10.08 10.08 0 0 0 7.21-17.1zM11.9 20.14a8.37 8.37 0 0 1-4.27-1.17l-.3-.18-3.1.73.82-3.04-.2-.31a8.37 8.37 0 0 1 7.05-12.83 8.3 8.3 0 0 1 5.9 2.45 8.3 8.3 0 0 1-5.9 14.35zm4.57-6.26c-.25-.12-1.47-.72-1.7-.8-.22-.09-.39-.13-.56.13s-.65.8-.8.97c-.14.17-.3.19-.55.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.39-1.72-.14-.25-.02-.38.1-.5.1-.1.23-.3.34-.44.11-.14.14-.25.21-.42.07-.17.04-.31-.02-.44-.06-.13-.56-1.35-.76-1.85-.2-.48-.4-.42-.56-.42h-.47c-.17 0-.44.06-.67.31-.22.25-.87.85-.87 2.07 0 1.22.9 2.4 1.02 2.57.12.17 1.77 2.72 4.3 3.81.6.26 1.07.42 1.44.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.19.21-.58.21-1.08.14-1.19-.06-.1-.23-.16-.47-.28z"/></svg>
                  </a>
                )}
                {!hasPhone && <span className="wa-sp" />}
                <svg className="go" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="u-card" style={{ overflowX: 'auto' }}>
          <table className="w-full text-sm">
            <thead style={{ background: 'var(--brand)', color: '#fff' }}>
              <tr className="text-right">
                <th className="py-2 px-2" style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    aria-label="تحديد كل الطلاب الظاهرين"
                  />
                </th>
                <th
                  className="py-2 px-2"
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => toggleSort('name')}
                >
                  الاسم {renderSortArrow('name')}
                </th>
                <th className="py-2 px-2">الهوية</th>
                <th className="py-2 px-2">ولي الأمر</th>
                <th
                  className="py-2 px-2"
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => toggleSort('level')}
                >
                  المستوى {renderSortArrow('level')}
                </th>
                <th
                  className="py-2 px-2"
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => toggleSort('circleName')}
                >
                  الحلقة {renderSortArrow('circleName')}
                </th>
                <th
                  className="py-2 px-2"
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => toggleSort('committeeName')}
                >
                  اللجنة {renderSortArrow('committeeName')}
                </th>
                <th
                  className="py-2 px-2"
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => toggleSort('hizbs')}
                >
                  الأحزاب {renderSortArrow('hizbs')}
                </th>
                <th
                  className="py-2 px-2"
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => toggleSort('status')}
                >
                  الحالة {renderSortArrow('status')}
                </th>
                <th className="py-2 px-2">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.map((r) => {
                const pill = STATUS_PILL[r.status] || { label: r.status, variant: 'mute' };
                const hizbCount = Array.isArray(r.hizbs) ? r.hizbs.length : (r.hizbsCount ?? 0);
                const hasPhone = Boolean(r.parentPhone && formatSaudiPhone(r.parentPhone));
                return (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="py-2 px-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.id)}
                        onChange={() => toggleStudent(r.id)}
                        aria-label={`تحديد ${r.name}`}
                      />
                    </td>
                    <td className="py-2 px-2 font-semibold">{r.name}</td>
                    <td className="py-2 px-2"><span className="u-muted">{r.nationalId || '—'}</span></td>
                    <td className="py-2 px-2"><span className="u-muted" dir="ltr">{r.parentPhone || '—'}</span></td>
                    <td className="py-2 px-2">{r.level || '—'}</td>
                    <td className="py-2 px-2">{r.circleName || '—'}</td>
                    <td className="py-2 px-2">{r.committeeName || '—'}</td>
                    <td className="py-2 px-2 font-semibold">{hizbCount}/60 {r.hizbsLocked && <span title="تعديل المعلم مقفل" aria-label="تعديل المعلم مقفل">🔒</span>}</td>
                    <td className="py-2 px-2"><span className={`u-pill ${pill.variant}`}>{pill.label}</span></td>
                    <td className="py-2 px-2">
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'center', alignItems: 'center' }}>
                        <button type="button" onClick={() => setEditing(r)} className="u-icon-btn u-icon-btn-info" title="تعديل" aria-label="تعديل">
                          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536M4 20h4L19 9a2.5 2.5 0 00-3.536-3.536L4 16v4z"/></svg>
                        </button>
                        <button type="button" onClick={() => setConfirmAction({ kind: 'delete', student: r })} className="u-icon-btn u-icon-btn-bad" title="حذف" aria-label="حذف">
                          <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3"/></svg>
                        </button>
                        {hasPhone && (
                          <a href={buildWhatsAppUrl(r, whatsappTemplate)} target="_blank" rel="noopener noreferrer"
                            className="u-icon-btn u-icon-btn-whatsapp" title={`واتساب — ${r.parentPhone}`} aria-label="إرسال واتساب">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19.11 4.9A10.14 10.14 0 0 0 11.9 2a10.08 10.08 0 0 0-8.7 15.17L2 22l4.95-1.17A10.07 10.07 0 0 0 11.9 22a10.08 10.08 0 0 0 7.21-17.1zM11.9 20.14a8.37 8.37 0 0 1-4.27-1.17l-.3-.18-3.1.73.82-3.04-.2-.31a8.37 8.37 0 0 1 7.05-12.83 8.3 8.3 0 0 1 5.9 2.45 8.3 8.3 0 0 1-5.9 14.35zm4.57-6.26c-.25-.12-1.47-.72-1.7-.8-.22-.09-.39-.13-.56.13s-.65.8-.8.97c-.14.17-.3.19-.55.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.39-1.72-.14-.25-.02-.38.1-.5.1-.1.23-.3.34-.44.11-.14.14-.25.21-.42.07-.17.04-.31-.02-.44-.06-.13-.56-1.35-.76-1.85-.2-.48-.4-.42-.56-.42h-.47c-.17 0-.44.06-.67.31-.22.25-.87.85-.87 2.07 0 1.22.9 2.4 1.02 2.57.12.17 1.77 2.72 4.3 3.81.6.26 1.07.42 1.44.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.19.21-.58.21-1.08.14-1.19-.06-.1-.23-.16-.47-.28z"/></svg>
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <EditModal
          row={editing}
          circles={circles}
          committees={committees}
          onClose={() => setEditing(null)}
          onDelete={() => { const st = editing; setEditing(null); setConfirmAction({ kind: 'delete', student: st }); }}
          onSaved={async () => {
            await load();
            setEditing(null);
          }}
        />
      )}
      {confirmAction && (
        <ConfirmModal
          action={confirmAction}
          busy={confirmBusy}
          onCancel={() => !confirmBusy && setConfirmAction(null)}
          onConfirm={executeConfirmedAction}
        />
      )}
      {pwOutput && (
        <PasswordListModal list={pwOutput} onClose={() => setPwOutput(null)} />
      )}
    </div>
  );
}

function ConfirmModal({
  action,
  busy,
  onCancel,
  onConfirm
}: {
  action: ConfirmAction;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  const isDelete = action.kind === 'delete';
  const isBulkDelete = action.kind === 'bulk-delete';
  const isBulkLock = action.kind === 'bulk-hizbs-lock';
  const title = isDelete
    ? 'تأكيد حذف الطالب'
    : isBulkDelete
      ? 'تأكيد حذف الطلاب المحددين'
      : isBulkLock
        ? (action.locked ? 'قفل أحزاب الطلاب المحددين' : 'فتح قفل الطلاب المحددين')
        : 'تأكيد توليد كلمات المرور';
  const desc = isDelete
    ? `هل أنت متأكد من حذف الطالب "${action.student.name}"؟`
    : isBulkDelete
      ? `سيتم حذف ${action.count} طالب محدد وجميع بياناتهم المرتبطة نهائياً. لا يمكن التراجع عن هذا الإجراء.`
    : isBulkLock
      ? action.locked
        ? `سيُمنع المعلمون من تعديل أحزاب ${action.count} طالب محدد. يمكن فتح القفل لاحقاً.`
        : `سيُسمح للمعلمين بإضافة أحزاب جديدة لـ ${action.count} طالب محدد.`
      : `سيُعاد توليد كلمات مرور ${action.count} طالب محدد (${action.mode === 'numeric' ? 'قصيرة' : 'قوية'}). هل تريد المتابعة؟`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 grid place-items-center p-4 z-50"
      style={{ background: 'var(--overlay)' }}
      onClick={(e) => e.target === e.currentTarget && !busy && onCancel()}
    >
      <div
        className="w-full max-w-md flex flex-col"
        style={{ background: 'var(--card)', borderRadius: 18, border: '1px solid var(--line)' }}
      >
        <div className="shrink-0 flex justify-between items-center" style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
          <h3 className="font-bold">{title}</h3>
          <button type="button" onClick={onCancel} disabled={busy} aria-label="إغلاق" className="u-icon-btn">✕</button>
        </div>
        <div className="p-4">
          <p>{desc}</p>
        </div>
        <div className="shrink-0 flex justify-end gap-2" style={{ padding: 12, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onCancel} disabled={busy} className="u-btn u-btn-g">إلغاء</button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`u-btn ${isDelete || isBulkDelete ? 'u-btn-bad' : isBulkLock && action.locked ? 'u-btn-s' : 'u-btn-p'}`}
          >
            {busy ? 'جاري الحفظ...' : 'تأكيد'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditModal({
  row,
  circles,
  committees,
  onClose,
  onSaved,
  onDelete
}: {
  row: Row;
  circles: any[];
  committees: any[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(row.name);
  const [nationalId, setNationalId] = useState(row.nationalId || '');
  const [parentPhone, setParentPhone] = useState(row.parentPhone || '');
  const [level, setLevel] = useState(row.level || '');
  const [circleId, setCircleId] = useState(row.circleId ? String(row.circleId) : '');
  const [committeeId, setCommitteeId] = useState(row.committeeId ? String(row.committeeId) : '');
  const [password, setPassword] = useState('');
  const [hizbsLocked, setHizbsLocked] = useState(Boolean(row.hizbsLocked));
  const [hizbs, setHizbs] = useState<number[]>(() => (Array.isArray(row.hizbs) ? [...row.hizbs] : []));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const userTouchedHizbsRef = useRef(false);

  useEffect(() => {
    firstInputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saving, onClose]);

  useEffect(() => {
    let active = true;
    fetch(`/api/students/${row.id}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (active) {
          if (!userTouchedHizbsRef.current && Array.isArray(d?.hizbs)) setHizbs(d.hizbs);
          if (typeof d?.student?.hizbsLocked === 'boolean') setHizbsLocked(d.student.hizbsLocked);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [row.id]);

  async function save() {
    if (saving) return;
    setSaving(true);
    setErr(null);
    try {
      const hizbsRes = await fetch(`/api/students/${row.id}/hizbs`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ hizbs })
      });
      if (!hizbsRes.ok) {
        const hData = await hizbsRes.json().catch(() => ({}));
        setErr(hData.error || 'فشل حفظ الأحزاب');
        return;
      }

      const res = await fetch(`/api/students/${row.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          nationalId,
          parentPhone,
          level,
          circleId: circleId ? Number(circleId) : null,
          committeeId: committeeId ? Number(committeeId) : null,
          hizbsLocked,
          password: password || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || 'خطأ في الحفظ');
        return;
      }

      await onSaved();
    } catch (e: any) {
      setErr(e?.message || 'فشل الاتصال بالخادم');
    } finally {
      setSaving(false);
    }
  }

  function toggleHizb(n: number) {
    userTouchedHizbsRef.current = true;
    setHizbs((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n].sort((a, b) => a - b)));
  }

  function selectAllHizbs() {
    userTouchedHizbsRef.current = true;
    setHizbs(Array.from({ length: 60 }, (_, i) => i + 1));
  }

  function clearAllHizbs() {
    userTouchedHizbsRef.current = true;
    setHizbs([]);
  }

  function toggleHizbPreset(presetHizbs: readonly number[]) {
    userTouchedHizbsRef.current = true;
    setHizbs((current) => {
      const complete = presetHizbs.every((n) => current.includes(n));
      return complete
        ? current.filter((n) => !presetHizbs.includes(n))
        : Array.from(new Set([...current, ...presetHizbs])).sort((a, b) => a - b);
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 grid place-items-center p-4 z-50"
      style={{ background: 'var(--overlay)' }}
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col" style={{ background: 'var(--card)', borderRadius: 18, border: '1px solid var(--line)' }}>
        <div className="shrink-0 flex justify-between items-center" style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
          <h3 className="font-bold">تعديل طالب</h3>
          <button type="button" onClick={onClose} disabled={saving} aria-label="إغلاق" className="u-icon-btn">✕</button>
        </div>
        <div className="p-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="u-field" style={{ marginBottom: 0 }}>
              <label>الاسم</label>
              <input ref={firstInputRef} value={name} onChange={(e) => setName(e.target.value)} className="u-input" />
            </div>
            <div className="u-field" style={{ marginBottom: 0 }}>
              <label>رقم الهوية (هو كلمة مرور الطالب)</label>
              <input dir="ltr" value={nationalId} onChange={(e) => setNationalId(e.target.value)} className="u-input" placeholder="10XXXXXXXX" />
            </div>
            <div className="u-field" style={{ marginBottom: 0 }}>
              <label>رقم ولي الأمر</label>
              <input dir="ltr" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} className="u-input" />
            </div>
            <div className="u-field" style={{ marginBottom: 0 }}>
              <label>المستوى</label>
              <input value={level} onChange={(e) => setLevel(e.target.value)} className="u-input" />
            </div>
            <div className="u-field" style={{ marginBottom: 0 }}>
              <label>الحلقة</label>
              <select value={circleId} onChange={(e) => setCircleId(e.target.value)} className="u-input">
                <option value="">—</option>
                {circles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="u-field" style={{ marginBottom: 0 }}>
              <label>اللجنة</label>
              <select value={committeeId} onChange={(e) => setCommitteeId(e.target.value)} className="u-input">
                <option value="">—</option>
                {committees.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="u-muted" style={{ marginTop: 10 }}>
            يدخل الطالب إلى حسابه مباشرةً باستخدام <b>رقم هويته</b> ككلمة مرور.
          </div>

          <label className={`admin-hizbs-lock${hizbsLocked ? ' on' : ''}`} style={{ marginTop: 12 }}>
            <input type="checkbox" checked={hizbsLocked} onChange={(e) => setHizbsLocked(e.target.checked)} />
            <span className="admin-hizbs-lock-icon" aria-hidden="true">{hizbsLocked ? '🔒' : '🔓'}</span>
            <span><b>قفل تعديل الأحزاب على المعلم</b><small>{hizbsLocked ? 'المعلم يرى العدد فقط ولا يستطيع فتح شبكة الأحزاب.' : 'المعلم يستطيع تعديل الأحزاب غير المسجلة في الاختبار المركزي.'}</small></span>
            <i aria-hidden="true" />
          </label>

          <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
              <label className="block text-sm font-semibold">الأحزاب المطلوبة ({hizbs.length}/60)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={selectAllHizbs} className="u-btn u-btn-s sm">تحديد الكل</button>
                <button type="button" onClick={clearAllHizbs} className="u-btn u-btn-g sm">إلغاء الكل</button>
              </div>
            </div>
            <div className="hizb-presets" style={{ marginBottom: 10 }}>
              <div className="hizb-presets-title"><div><b>اختيارات سريعة</b><span>إضافة مجموعة أحزاب بضغطة واحدة</span></div></div>
              <div className="hizb-presets-grid">
                {HIZB_PRESETS.map((preset) => {
                  const complete = preset.hizbs.every((n) => hizbs.includes(n));
                  return (
                    <button key={preset.id} type="button" className={`hizb-preset${complete ? ' complete' : ''}`} onClick={() => toggleHizbPreset(preset.hizbs)}>
                      <span>{complete ? '✓' : '+'}</span><b>{preset.label}</b><small>الأحزاب {preset.detail}</small>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="th-hizb-grid">
              {Array.from({ length: 60 }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" onClick={() => toggleHizb(n)} className={`th-h ${hizbs.includes(n) ? 'on' : ''}`}>
                  <span className="th-h-num">{n}</span>
                  <span className="th-h-sub">جزء {juzForHizb(n)}</span>
                </button>
              ))}
            </div>
          </div>

          {err && <div role="alert" className="u-note bad" style={{ marginTop: 12 }}>{err}</div>}
        </div>
        <div className="shrink-0 flex justify-end gap-2" style={{ padding: 12, borderTop: '1px solid var(--line)', background: 'var(--card)', borderRadius: '0 0 18px 18px' }}>
          {onDelete && (
            <button type="button" onClick={onDelete} disabled={saving} className="u-btn u-btn-g" style={{ color: 'var(--bad)', marginInlineEnd: 'auto' }}>حذف الطالب</button>
          )}
          <button type="button" onClick={onClose} disabled={saving} className="u-btn u-btn-g">إلغاء</button>
          <button type="button" onClick={save} disabled={saving} className="u-btn u-btn-p">
            {saving ? 'جاري الحفظ...' : 'حفظ'}
          </button>
        </div>
      </div>
    </div>
  );
}

function PasswordListModal({ list, onClose }: { list: { id: number; name: string; password: string }[]; onClose: () => void }) {
  const firstBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function download() {
    const XLSX = await import('xlsx');
    const rows: any[][] = [['الاسم', 'كلمة المرور'], ...list.map((r) => [r.name, r.password])];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    (ws as any)['!views'] = [{ RTL: true }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'كلمات المرور');
    const buf: ArrayBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'كلمات-المرور.xlsx'; a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 grid place-items-center p-4 z-50"
      style={{ background: 'var(--overlay)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md max-h-[90vh] flex flex-col" style={{ background: 'var(--card)', borderRadius: 18, border: '1px solid var(--line)' }}>
        <div className="shrink-0 flex justify-between items-center" style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
          <h3 className="font-bold">كلمات المرور الجديدة</h3>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="u-icon-btn">✕</button>
        </div>
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          <button ref={firstBtnRef} type="button" onClick={download} className="u-btn u-btn-p w">📥 تنزيل كـ Excel</button>
          <div className="u-card" style={{ padding: 0, margin: 0 }}>
            <table className="w-full text-sm">
              <thead><tr><th className="p-2 text-right">الاسم</th><th className="p-2">كلمة المرور</th></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="p-2 text-right">{r.name}</td>
                    <td className="p-2 font-mono text-center">{r.password}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
