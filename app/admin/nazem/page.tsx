'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';

type Company = { id: number; name: string };
type NazemReader = { id: number; name: string };
type NazemStudent = { id: number; name: string; className?: string; rank?: string; unitsCount?: number };
type LocalStudent = { id: number; name: string; nationalId?: string | null };
type UploadRow = {
  juz: number;
  studentId: number;
  studentName: string | null;
  reciterName: string;
  sessionIds: number[];
  firstHizbSessionId: number | null;
  secondHizbSessionId: number | null;
  startedAt: string | null;
  status?: 'uploaded' | 'skipped' | 'failed';
  message?: string;
  skipReason?: 'unmapped' | 'exceeds-30' | 'mismatch' | 'partial' | 'no-reader';
};

export default function NazemPage() {
  // ===== Credentials & company =====
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [hasCreds, setHasCreds] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [defaultReaderId, setDefaultReaderId] = useState<number | null>(null);
  const [testing, setTesting] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // ===== Mapping =====
  const [loadingLists, setLoadingLists] = useState(false);
  const [nazemStudents, setNazemStudents] = useState<NazemStudent[]>([]);
  const [nazemReaders, setNazemReaders] = useState<NazemReader[]>([]);
  const [localStudents, setLocalStudents] = useState<LocalStudent[]>([]);
  const [distinctReciters, setDistinctReciters] = useState<string[]>([]);
  const [studentMap, setStudentMap] = useState<Record<string, number>>({});
  const [readerMap, setReaderMap] = useState<Record<string, number>>({});
  const [mapSearch, setMapSearch] = useState('');

  // ===== Upload =====
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(500);
  const [showPartial, setShowPartial] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState<UploadRow[]>([]);
  const [summary, setSummary] = useState<{ total: number; uploaded: number; skipped: number; failed: number } | null>(null);
  const [msg, setMsg] = useState<null | { ok: boolean; text: string }>(null);

  // ===== Sync state =====
  const [syncStateCount, setSyncStateCount] = useState(0);
  const [uploadLockActive, setUploadLockActive] = useState(false);

  // ===== Loaders =====
  const loadConfig = useCallback(async () => {
    const res = await fetch('/api/admin/nazem/config', { cache: 'no-store' });
    const d = await res.json();
    setEnabled(!!d.enabled);
    setCompanyId(d.companyId || null);
    setDefaultReaderId(d.defaultReaderId || null);
    setStudentMap(d.studentMap || {});
    setReaderMap(d.readerMap || {});
    setHasCreds(!!d.hasCredentials);
    setUsername(d.username || '');
    setSyncStateCount(d.syncStateCount || 0);
    setUploadLockActive(!!d.uploadLockActive);
    return d;
  }, []);
  useEffect(() => { loadConfig(); }, [loadConfig]);

  // ===== Actions =====
  async function doTest(save: boolean) {
    setTesting(true); setMsg(null);
    try {
      const res = await fetch('/api/admin/nazem/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password, save })
      });
      const d = await res.json();
      if (!d.ok) { setMsg({ ok: false, text: d.error || 'فشل الاتصال' }); return; }
      setCompanies(d.companies || []);
      const list: Company[] = d.companies || [];
      setMsg({ ok: true, text: save ? '✓ تم الحفظ والاتصال بنجاح' : `✓ تم الاتصال — ${list.length} لجنة` });
      if (save) {
        setPassword('');
        // لو لجنة واحدة فقط وربطها غير محفوظ — اختَرها تلقائياً وفعّل
        const patch: Record<string, any> = {};
        if (list.length === 1) patch.companyId = list[0].id;
        patch.enabled = true;
        if (Object.keys(patch).length > 0) {
          await fetch('/api/admin/nazem/config', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch)
          });
        }
        await loadConfig();
      }
    } finally { setTesting(false); }
  }

  async function saveConfig(patch: Record<string, any>) {
    setSavingConfig(true); setMsg(null);
    try {
      const res = await fetch('/api/admin/nazem/config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const d = await res.json();
      if (!d.ok) { setMsg({ ok: false, text: d.error || 'خطأ في الحفظ' }); return false; }
      setMsg({ ok: true, text: '✓ تم الحفظ' });
      await loadConfig();
      return true;
    } finally { setSavingConfig(false); }
  }

  async function loadLists() {
    setLoadingLists(true); setMsg(null);
    try {
      const res = await fetch('/api/admin/nazem/lists', { cache: 'no-store' });
      const d = await res.json();
      if (!d.ok) { setMsg({ ok: false, text: d.error || 'فشل جلب القوائم' }); return; }
      setNazemStudents(d.nazemStudents || []);
      setNazemReaders(d.nazemReaders || []);
      setLocalStudents(d.localStudents || []);
      setDistinctReciters(d.distinctReciterNames || []);
      // ادمج: المحفوظ له الأولوية، ثم الاقتراحات لما لم يُحفظ
      const sMap: Record<string, number> = { ...(d.suggestedStudentMap || {}), ...(d.currentStudentMap || {}) };
      const rMap: Record<string, number> = { ...(d.suggestedReaderMap || {}), ...(d.currentReaderMap || {}) };
      setStudentMap(sMap);
      setReaderMap(rMap);
      setMsg({ ok: true, text: `تم جلب ${d.nazemStudents.length} طالب و ${d.nazemReaders.length} مسمّع من ناظم` });
    } finally { setLoadingLists(false); }
  }

  async function saveMaps() {
    await saveConfig({ studentMap, readerMap });
  }

  async function runUpload(dryRun: boolean, force: boolean = false) {
    if (!enabled) { setMsg({ ok: false, text: 'فعّل التكامل من الأعلى أولاً' }); return; }
    setUploading(true); setMsg(null); setReport([]); setSummary(null);
    try {
      const res = await fetch('/api/admin/nazem/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ from: from || undefined, to: to || undefined, limit, dryRun, force })
      });
      const d = await res.json();
      if (!d.ok) { setMsg({ ok: false, text: d.error || 'فشل الرفع' }); return; }
      setReport(d.report || []);
      setSummary(d.summary || null);
      const tag = dryRun ? 'معاينة' : (force ? 'رفع قسري' : 'رفع');
      setMsg({ ok: true, text: `✓ ${tag}: ${d.summary.uploaded} ناجحة، ${d.summary.skipped} متخطّاة، ${d.summary.failed} فاشلة من ${d.summary.total}` });
    } finally { setUploading(false); }
  }

  /** «اعتبرها مرفوعة أصلاً» — تؤشّر جلسات (أو كل جلسات طالب) محلياً كمرفوعة بدون POST */
  async function acknowledge(args: { sessionIds?: number[]; studentIds?: number[]; reason: string; confirmText: string }) {
    if (!confirm(args.confirmText)) return;
    try {
      const res = await fetch('/api/admin/nazem/acknowledge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionIds: args.sessionIds || [],
          studentIds: args.studentIds || [],
          reason: args.reason
        })
      });
      const d = await res.json();
      if (!d.ok) { setMsg({ ok: false, text: d.error || 'فشل الإقرار' }); return; }
      setMsg({ ok: true, text: `✓ تم إقرار ${d.markedCount} جلسة كمرفوعة محلياً` });
      // أعد المعاينة لتحديث التقرير
      await runUpload(true);
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'فشل الإقرار' });
    }
  }

  // ===== Derived =====
  const filteredLocalStudents = useMemo(() => {
    const q = mapSearch.trim();
    if (!q) return localStudents;
    return localStudents.filter((s) => s.name.includes(q));
  }, [localStudents, mapSearch]);

  const unmapped = useMemo(() => {
    const noStudent = localStudents.filter((ls) => !studentMap[String(ls.id)]).length;
    const noReader = distinctReciters.filter((n) => !readerMap[n] && !defaultReaderId).length;
    return { noStudent, noReader };
  }, [localStudents, distinctReciters, studentMap, readerMap, defaultReaderId]);

  const readyToUpload = enabled && hasCreds && !!companyId;

  // الطلاب في التقرير الذين تجاوز عدّادهم 30 — يمكن إقرارهم دفعة واحدة
  const exceedsStudents = useMemo(() => {
    const ids = new Set<number>();
    for (const r of report) {
      if (r.skipReason === 'exceeds-30') ids.add(r.studentId);
    }
    return Array.from(ids);
  }, [report]);

  return (
    <div className="u-page">
      <div className="u-top">
        <h1 className="text-xl font-bold">رفع السرد إلى ناظم</h1>
      </div>

      {msg && (
        <div className={`u-pill ${msg.ok ? 'ok' : 'bad'}`} style={{ padding: '10px 14px', marginBottom: 12 }}>
          {msg.text}
        </div>
      )}

      {readyToUpload && (
        <section className="u-card" style={{ marginBottom: 16, background: 'var(--brand-soft)', border: '1px solid var(--brand)' }}>
          <h2 className="font-bold mb-2">🚀 الرفع السريع</h2>
          <p className="text-sm mb-3" style={{ color: 'var(--ink2)' }}>
            كل الأجزاء المكتملة (حزباها ناجحة) غير المرفوعة بعد ستُرفع إلى ناظم باستخدام الربط المحفوظ.
          </p>

          {/* شريط حماية ضد التكرار */}
          <div className="text-xs mb-3" style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--line)' }}>
            🛡 <strong>حماية ضد التكرار:</strong>
            {' '}قفل خادم يمنع التشغيل من متصفحين،
            تحقّق من عدّاد ناظم قبل كل طالب،
            تَخَطّي للطلاب الذين تغيّر عدّادهم في ناظم خارج هذه المنصّة.
            {syncStateCount > 0 && <> حالة مزامنة محفوظة لـ <strong>{syncStateCount}</strong> طالب.</>}
            {uploadLockActive && <> <span style={{ color: 'var(--bad)' }}>⚠ القفل نشط — عملية رفع أخرى جارية.</span></>}
          </div>

          <div className="flex gap-2 flex-wrap">
            <button className="u-btn u-btn-s" onClick={() => runUpload(true, false)} disabled={uploading}>
              {uploading ? '...' : 'معاينة'}
            </button>
            <button className="u-btn u-btn-ok lg" onClick={() => runUpload(false, false)} disabled={uploading} style={{ fontWeight: 700 }}>
              {uploading ? '...' : '🚀 ارفع الجاهز'}
            </button>
            <button
              className="u-btn lg"
              onClick={async () => {
                if (!confirm('الوضع القسري:\n\n• يتجاهل فحوص عدّاد ناظم\n• يرفع للطلاب الفائضين حتى 30 ثم يُقرّ الباقي محلياً\n• يستعمله بعد فهم الحالة فقط\n\nمتابعة؟')) return;
                await runUpload(false, true);
              }}
              disabled={uploading}
              style={{ background: 'var(--warn)', color: '#fff', fontWeight: 700 }}
            >
              {uploading ? '...' : '⚡ رفع قسري (ارفع كلها)'}
            </button>
            {syncStateCount > 0 && (
              <button
                className="u-btn sm"
                onClick={async () => {
                  if (!confirm(`إعادة ضبط حالة المزامنة لـ ${syncStateCount} طالب؟ بعدها سيُعتمد عدّاد ناظم الحالي خطَّ أساس جديد. هذا لا يحذف جلسات محفوظة.`)) return;
                  await saveConfig({ resetSyncState: true });
                }}
                style={{ color: 'var(--ink3)' }}
              >
                إعادة ضبط المزامنة
              </button>
            )}
          </div>
          <p className="text-xs mt-2" style={{ color: 'var(--ink3)' }}>
            <strong>الرفع القسري</strong>: استخدمه حين تثق أن أجزاء ناظم «الزائدة» رُفعت من قبل خارج هذه المنصّة.
            يرفع ما يمكن رفعه فعلياً إلى ناظم (حتى 30)، والباقي يُؤشَّر محلياً كمرفوع — لن يُرسل شيء زائد إلى ناظم.
          </p>
        </section>
      )}

      {/* ===== 1) الاعتماد ===== */}
      <section className="u-card" style={{ marginBottom: 16 }}>
        <h2 className="font-bold mb-3">① بيانات الاعتماد واللجنة</h2>
        <div className="u-grid2">
          <label className="u-field">
            <span>اسم المستخدم في ناظم</span>
            <input className="u-input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="رقم الهوية" />
          </label>
          <label className="u-field">
            <span>كلمة المرور {hasCreds && <em style={{ color: 'var(--ok)' }}>(محفوظة)</em>}</span>
            <input className="u-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={hasCreds ? 'اكتب لتغييرها' : '••••••'} />
          </label>
        </div>
        <div className="flex gap-2 flex-wrap mt-3">
          <button className="u-btn u-btn-s" disabled={testing || !username || !password} onClick={() => doTest(false)}>
            {testing ? '...' : 'اختبار الاتصال'}
          </button>
          <button className="u-btn u-btn-p" disabled={testing || !username || !password} onClick={() => doTest(true)}>
            {testing ? '...' : 'اختبار + حفظ'}
          </button>
          {hasCreds && (
            <button className="u-btn u-btn-bad" disabled={testing} onClick={() => saveConfig({ clearCredentials: true }).then(() => { setPassword(''); setUsername(''); })}>
              مسح الاعتماد
            </button>
          )}
        </div>

        {companies.length > 0 && (
          <div className="mt-4">
            <label className="u-field">
              <span>اللجنة في ناظم</span>
              <select className="u-input" value={companyId ?? ''} onChange={(e) => saveConfig({ companyId: Number(e.target.value) || null })}>
                <option value="">— اختر —</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name} (#{c.id})</option>)}
              </select>
            </label>
          </div>
        )}
        {!companies.length && companyId && <p className="text-xs mt-2" style={{ color: 'var(--ink3)' }}>اللجنة المحفوظة: #{companyId} — اضغط «اختبار الاتصال» لجلب القائمة.</p>}

        <div className="mt-4 flex items-center gap-2">
          <input id="nz-en" type="checkbox" checked={enabled} onChange={(e) => saveConfig({ enabled: e.target.checked })} disabled={savingConfig} />
          <label htmlFor="nz-en"><strong>تفعيل الرفع إلى ناظم</strong> — بدونه زر الرفع معطّل</label>
        </div>
      </section>

      {/* ===== 2) الربط ===== */}
      <section className="u-card" style={{ marginBottom: 16 }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold">② ربط الطلاب والمسمعين</h2>
          <div className="flex gap-2">
            <button className="u-btn u-btn-s sm" onClick={loadLists} disabled={!hasCreds || !companyId || loadingLists}>
              {loadingLists ? '...' : 'جلب قوائم ناظم + اقتراح الربط'}
            </button>
            {(nazemStudents.length > 0 || nazemReaders.length > 0) && (
              <button className="u-btn u-btn-p sm" onClick={saveMaps} disabled={savingConfig}>
                {savingConfig ? '...' : 'حفظ الربط'}
              </button>
            )}
          </div>
        </div>

        {nazemReaders.length > 0 && (
          <div className="mb-4">
            <label className="u-field">
              <span>المسمع الافتراضي (fallback عند عدم العثور على ربط)</span>
              <select className="u-input" value={defaultReaderId ?? ''} onChange={(e) => saveConfig({ defaultReaderId: Number(e.target.value) || null })}>
                <option value="">— بدون —</option>
                {nazemReaders.map((r) => <option key={r.id} value={r.id}>{r.name} (#{r.id})</option>)}
              </select>
            </label>
          </div>
        )}

        {distinctReciters.length > 0 && (
          <div className="mb-4">
            <h3 className="font-bold text-sm mb-2">ربط المسمعين ({distinctReciters.length})</h3>
            <div className="space-y-2">
              {distinctReciters.map((name) => (
                <div key={name} className="flex items-center gap-2">
                  <span className="flex-1 text-sm">{name}</span>
                  <select
                    className="u-input"
                    style={{ maxWidth: 320 }}
                    value={readerMap[name] ?? ''}
                    onChange={(e) => setReaderMap((m) => ({ ...m, [name]: Number(e.target.value) || 0 }))}
                  >
                    <option value="">— بلا ربط (يستخدم الافتراضي) —</option>
                    {nazemReaders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {localStudents.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-bold text-sm">ربط الطلاب ({localStudents.length}) — غير مربوط: {unmapped.noStudent}</h3>
              <input
                className="u-input"
                style={{ maxWidth: 240 }}
                placeholder="بحث..."
                value={mapSearch}
                onChange={(e) => setMapSearch(e.target.value)}
              />
            </div>
            <div style={{ maxHeight: 360, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}>
              {filteredLocalStudents.map((ls) => {
                const nz = nazemStudents.find((n) => n.id === studentMap[String(ls.id)]);
                return (
                  <div key={ls.id} className="flex items-center gap-2 p-2" style={{ borderBottom: '1px solid var(--line)' }}>
                    <span className="flex-1 text-sm">
                      {ls.name}
                      {nz?.rank && <em style={{ color: 'var(--ink3)', marginInlineStart: 8 }}>— {nz.rank}</em>}
                    </span>
                    <select
                      className="u-input"
                      style={{ maxWidth: 320 }}
                      value={studentMap[String(ls.id)] ?? ''}
                      onChange={(e) => setStudentMap((m) => ({ ...m, [String(ls.id)]: Number(e.target.value) || 0 }))}
                    >
                      <option value="">— غير مربوط (يُتخطّى) —</option>
                      {nazemStudents.map((n) => (
                        <option key={n.id} value={n.id}>{n.name}{n.className ? ` — ${n.className}` : ''}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ===== 3) الرفع — خيارات متقدمة ===== */}
      <section className="u-card" style={{ marginBottom: 16 }}>
        <h2 className="font-bold mb-3">③ خيارات الرفع (اختيارية)</h2>
        <p className="text-xs mb-3" style={{ color: 'var(--ink3)' }}>
          ناظم يحتسب <strong>الأجزاء</strong> (1-30) وليس الأحزاب. كل جزء = حزبان،
          ولا يُرفع جزء إلا إذا سُمِّع حزباه نجاحاً في منصة رصد.
        </p>
        <div className="u-grid3">
          <label className="u-field">
            <span>من تاريخ</span>
            <input className="u-input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="u-field">
            <span>إلى تاريخ</span>
            <input className="u-input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="u-field">
            <span>الحد الأقصى (أجزاء)</span>
            <input className="u-input" type="number" min={1} max={500} value={limit} onChange={(e) => setLimit(Math.max(1, Math.min(500, Number(e.target.value) || 100)))} />
          </label>
        </div>
        <div className="flex gap-2 mt-3 flex-wrap">
          <button className="u-btn u-btn-s" onClick={() => runUpload(true)} disabled={uploading || !enabled}>
            {uploading ? '...' : 'معاينة (بدون رفع)'}
          </button>
          <button className="u-btn u-btn-ok" onClick={() => runUpload(false)} disabled={uploading || !enabled}>
            {uploading ? '... جاري الرفع' : '🚀 رفع إلى ناظم'}
          </button>
        </div>

      </section>

      {/* ===== تقرير الرفع ===== */}
      {summary && (
        <section className="u-card" style={{ marginBottom: 16 }}>
          <h2 className="font-bold mb-3">تقرير الرفع</h2>
          <div className="flex gap-3 flex-wrap text-sm font-bold" style={{ padding: 12, borderRadius: 10, background: 'var(--card2)', border: '1px solid var(--line)' }}>
            <span>إجمالي: {summary.total} جزء</span>
            <span style={{ color: 'var(--ok)' }}>✓ رُفع: {summary.uploaded}</span>
            <span style={{ color: 'var(--warn)' }}>⚠ متخطّى: {summary.skipped}</span>
            <span style={{ color: 'var(--bad)' }}>✕ فشل: {summary.failed}</span>
          </div>

          {/* إقرار مجمّع للطلاب الفائضين (>30) */}
          {exceedsStudents.length > 0 && (
            <div className="mt-3" style={{ padding: 12, borderRadius: 10, background: 'var(--warn-soft, #fff7e6)', border: '1px solid var(--warn)' }}>
              <p className="text-sm mb-2">
                <strong>{exceedsStudents.length} طالب</strong> لديهم أجزاء في ناظم أصلاً تتجاوز مجموع 30 مع المحلي.
                غالباً رُفعت من قبل عبر طريق آخر (نظام قديم، إدخال يدوي، اختبار مركزي).
              </p>
              <button
                className="u-btn u-btn-s sm"
                onClick={() => acknowledge({
                  studentIds: exceedsStudents,
                  reason: 'تجاوز سقف 30 — رُفعت خارج المنصّة',
                  confirmText: `اعتبر كل الجلسات غير المرفوعة لـ ${exceedsStudents.length} طالب كمرفوعة محلياً؟ لن يُرسل شيء إلى ناظم.`
                })}
              >
                اعتبرها كلها مرفوعة أصلاً ({exceedsStudents.length} طالب)
              </button>
            </div>
          )}

          {report.length > 0 && (
            <>
              <div className="flex items-center gap-2 mt-3">
                <input id="nz-partial" type="checkbox" checked={showPartial} onChange={(e) => setShowPartial(e.target.checked)} />
                <label htmlFor="nz-partial" className="text-sm">إظهار الأجزاء الناقصة (نصف فقط)</label>
              </div>

              <div className="mt-2" style={{ maxHeight: 420, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}>
                <table className="u-table" style={{ width: '100%', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--card2)' }}>
                      <th style={{ padding: 8 }}>الجزء</th>
                      <th style={{ padding: 8, textAlign: 'start' }}>الطالب</th>
                      <th style={{ padding: 8, textAlign: 'start' }}>المسمع</th>
                      <th style={{ padding: 8 }}>الأحزاب</th>
                      <th style={{ padding: 8 }}>الحالة</th>
                      <th style={{ padding: 8, textAlign: 'start' }}>الرسالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report
                      .filter((r) => showPartial || r.skipReason !== 'partial')
                      .map((r, idx) => {
                        const hizbs: number[] = [];
                        if (r.firstHizbSessionId) hizbs.push(r.juz * 2 - 1);
                        if (r.secondHizbSessionId) hizbs.push(r.juz * 2);
                        const canAcknowledge = r.skipReason === 'exceeds-30' || r.skipReason === 'mismatch';
                        return (
                          <tr key={`${r.studentId}-${r.juz}-${idx}`} style={{ borderTop: '1px solid var(--line)' }}>
                            <td style={{ padding: 8, textAlign: 'center', fontWeight: 'bold' }}>{r.juz}</td>
                            <td style={{ padding: 8 }}>{r.studentName || '-'}</td>
                            <td style={{ padding: 8 }}>{r.reciterName}</td>
                            <td style={{ padding: 8, textAlign: 'center' }}>
                              {hizbs.length ? hizbs.join('، ') : '-'}
                            </td>
                            <td style={{ padding: 8, textAlign: 'center' }}>
                              {r.status === 'uploaded' && <span style={{ color: 'var(--ok)' }}>✓</span>}
                              {r.status === 'skipped' && <span style={{ color: 'var(--warn)' }}>⚠</span>}
                              {r.status === 'failed' && <span style={{ color: 'var(--bad)' }}>✕</span>}
                            </td>
                            <td style={{ padding: 8, fontSize: 12, color: 'var(--ink3)' }}>
                              {r.message}
                              {canAcknowledge && (
                                <button
                                  className="u-btn sm"
                                  style={{ marginInlineStart: 8, padding: '2px 8px', fontSize: 11 }}
                                  onClick={() => acknowledge({
                                    sessionIds: r.sessionIds,
                                    reason: `${r.skipReason === 'exceeds-30' ? 'تجاوز 30' : 'اختلاف عدّاد'} — رُفعت خارج المنصّة`,
                                    confirmText: `اعتبر جلسات الجزء ${r.juz} للطالب ${r.studentName} كمرفوعة محلياً؟ لن يُرسل شيء إلى ناظم.`
                                  })}
                                >
                                  اعتبرها مرفوعة أصلاً
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
