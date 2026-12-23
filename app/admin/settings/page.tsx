'use client';
import { useEffect, useState } from 'react';
import BrandLogo, { announceBrandLogoChange } from '@/components/BrandLogo';
import type { LevelGroup } from '@/lib/levelGroups';

// إعدادات الدرجات مجموعة حسب السؤال اللي تجاوب عليه، بدل قائمة وحدة طويلة
const GRADE_GROUPS: { title: string; hint: string; fields: [string, string][] }[] = [
  { title: 'درجة الحزب', hint: 'تبدأ كاملة، وينقص منها كل خطأ وتنبيه', fields: [['totalScore', 'الدرجة الكاملة'], ['errorDeduction', 'خصم الخطأ'], ['alertDeduction', 'خصم التنبيه']] },
  { title: 'النجاح والرسوب', hint: 'اللي ينزل عن درجة النجاح تنحفظ له درجة الراسب', fields: [['passThreshold', 'أقل درجة للنجاح'], ['failScore', 'درجة الراسب']] },
  { title: 'اللي ما سمّع', hint: 'درجة الغائب عليه هو بس، وحلقته تحسبه مثل الحزب اللي ما رُصد', fields: [['unreadScore', 'حزب ما رُصد'], ['absentScore', 'الغائب']] },
  { title: 'لون الجلسة المباشرة', hint: 'يتغيّر إذا طوّل الطالب، بالدقائق', fields: [['slowSessionMinutes', 'أصفر بعد'], ['stuckSessionMinutes', 'أحمر بعد']] }
];

export default function SettingsPage() {
  const [s, setS] = useState<any | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [reciterPassword, setReciterPassword] = useState('');
  const [savingAdminPw, setSavingAdminPw] = useState(false);
  const [savingReciterPw, setSavingReciterPw] = useState(false);
  const [savingField, setSavingField] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [msg, setMsg] = useState<null | { ok: boolean; text: string }>(null);
  const [levelGroups, setLevelGroups] = useState<LevelGroup[]>([]);
  const [studentLevels, setStudentLevels] = useState<string[]>([]);

  async function load() {
    const [d, studentsData] = await Promise.all([
      fetch('/api/settings').then((r) => r.json()),
      fetch('/api/students').then((r) => r.json()).catch(() => ({ rows: [] }))
    ]);
    setS(d.settings);
    setLevelGroups(Array.isArray(d.settings?.levelGroups) ? d.settings.levelGroups : []);
    const savedGroupLevels = (Array.isArray(d.settings?.levelGroups) ? d.settings.levelGroups : [])
      .flatMap((group: LevelGroup) => group.levels || []);
    const levels = Array.from(new Set<string>([
      ...(studentsData.rows || []).map((row: any) => String(row.level || '').trim()).filter(Boolean),
      ...savedGroupLevels
    ])).sort((a, b) => a.localeCompare(b, 'ar'));
    setStudentLevels(levels);
  }
  useEffect(() => { load(); }, []);

  async function save(patch: any): Promise<boolean> {
    setMsg(null);
    setSavingField(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ ok: false, text: data.error || 'خطأ في الحفظ' });
        return false;
      }
      setMsg({ ok: true, text: '✓ تم الحفظ' });
      await load();
      setTimeout(() => setMsg(null), 2200);
      return true;
    } finally {
      setSavingField(false);
    }
  }

  function handleNumericBlur(field: string, e: React.FocusEvent<HTMLInputElement>) {
    // درجة الغائب تقبل الفراغ: يعني مثل درجة الحزب اللي ما رُصد
    if (field === 'absentScore' && !e.target.value.trim()) {
      if (s && s[field] != null) save({ [field]: null });
      return;
    }
    const clean = Math.max(0, Math.floor(Number(e.target.value) || 0));
    e.target.value = String(clean);
    if (s && clean === s[field]) return;
    save({ [field]: clean });
  }

  async function updateAdminPassword() {
    if (!adminPassword.trim() || savingAdminPw) return;
    setSavingAdminPw(true);
    try {
      const ok = await save({ adminPassword });
      if (ok) setAdminPassword('');
    } finally {
      setSavingAdminPw(false);
    }
  }

  async function updateReciterPassword() {
    if (!reciterPassword.trim() || savingReciterPw) return;
    setSavingReciterPw(true);
    try {
      const ok = await save({ reciterPassword });
      if (ok) setReciterPassword('');
    } finally {
      setSavingReciterPw(false);
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!file || uploadingLogo) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setMsg({ ok: false, text: 'صيغة الشعار يجب أن تكون PNG أو JPG أو WebP' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMsg({ ok: false, text: 'حجم الشعار يجب ألا يتجاوز 2 ميجابايت' });
      return;
    }

    setUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const saved = await save({ logoUrl: dataUrl });
      if (saved) announceBrandLogoChange(dataUrl);
    } catch {
      setMsg({ ok: false, text: 'تعذر قراءة ملف الشعار' });
    } finally {
      setUploadingLogo(false);
    }
  }

  function updateLevelGroup(index: number, patch: Partial<LevelGroup>) {
    setLevelGroups((current) => current.map((group, i) => i === index ? { ...group, ...patch } : group));
  }

  function toggleGroupLevel(groupIndex: number, level: string) {
    setLevelGroups((current) => current.map((group, index) => {
      const withoutLevel = group.levels.filter((item) => item !== level);
      if (index !== groupIndex) return { ...group, levels: withoutLevel };
      return {
        ...group,
        levels: group.levels.includes(level) ? withoutLevel : [...withoutLevel, level]
      };
    }));
  }

  if (!s) return <div className="u-page"><div className="u-empty">...جاري التحميل</div></div>;

  return (
    <div className="u-page" style={{ maxWidth: 820, marginInline: 'auto' }}>
      <div className="u-top">
        <div>
          <h1>الإعدادات</h1>
          <div className="u-sub">التعديلات تُحفظ تلقائياً عند الخروج من الحقل. ستظهر رسالة تأكيد في الأعلى.</div>
        </div>
        {savingField && <span className="u-pill brand">جاري الحفظ...</span>}
      </div>

      {msg && (
        <div style={{ position: 'sticky', top: 8, zIndex: 30, marginBottom: 12 }}>
          <div className={`u-note ${msg.ok ? 'ok' : 'bad'}`} role="alert" style={{ marginBottom: 0, boxShadow: 'var(--shadow-lg)' }}>{msg.text}</div>
        </div>
      )}

      <Section title="الهوية والشعار" hint="اسم الجهة، الشعار، صورة الدخول وخلفية الشهادة">
        <div className="u-field"><label>اسم المؤسسة</label>
          <input defaultValue={s.institutionName} onBlur={(e) => e.target.value !== s.institutionName && save({ institutionName: e.target.value })} className="u-input" />
        </div>

        <div className="st-sub">الشعار</div>
        <div className="st-logo-row">
          <div className="st-logo">
            {s.logoUrl ? <BrandLogo src={s.logoUrl} /> : <span>لا يوجد شعار</span>}
          </div>
          <div className="st-logo-act">
            <label className="u-btn u-btn-p sm" style={{ cursor: uploadingLogo ? 'wait' : 'pointer' }}>
              {uploadingLogo ? 'جاري الرفع…' : s.logoUrl ? 'تغيير الشعار' : 'رفع شعار'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploadingLogo}
                onChange={(event) => {
                  uploadLogo(event.target.files?.[0]);
                  event.target.value = '';
                }}
                style={{ display: 'none' }}
              />
            </label>
            {s.logoUrl && (
              <button
                type="button"
                className="u-btn u-btn-g sm"
                style={{ color: 'var(--bad)' }}
                onClick={async () => {
                  const saved = await save({ logoUrl: null });
                  if (saved) announceBrandLogoChange(null);
                }}
              >
                حذف
              </button>
            )}
            <small>PNG أو JPG أو WebP · حتى 2 ميجا</small>
          </div>
        </div>

        <div className="st-sub">الصور <small className="st-opt">اختياري، الصق رابط الصورة</small></div>
        <div className="st-img">
          <div className="st-thumb">{s.loginImageUrl ? <img src={s.loginImageUrl} alt="" /> : null}</div>
          <div className="u-field"><label>صورة شاشة الدخول</label>
            <input dir="ltr" placeholder="https://..." defaultValue={s.loginImageUrl || ''} onBlur={(e) => (e.target.value || null) !== (s.loginImageUrl || null) && save({ loginImageUrl: e.target.value || null })} className="u-input" />
          </div>
        </div>
        <div className="st-img">
          <div className="st-thumb">{s.certificateBgUrl ? <img src={s.certificateBgUrl} alt="" /> : null}</div>
          <div className="u-field"><label>خلفية الشهادة</label>
            <input dir="ltr" placeholder="https://..." defaultValue={s.certificateBgUrl || ''} onBlur={(e) => (e.target.value || null) !== (s.certificateBgUrl || null) && save({ certificateBgUrl: e.target.value || null })} className="u-input" />
          </div>
        </div>
      </Section>

      <Section title="الدرجات والخصومات" hint="كيف تنحسب درجة التسميع ومتى يُعتبر راسب">
        {GRADE_GROUPS.map((g) => (
          <div key={g.title} className="st-g" role="group" aria-label={g.title}>
            <b>{g.title}</b>
            <small>{g.hint}</small>
            <div className="st-g-f">
              {g.fields.map(([k, label]) => (
                <label key={k} htmlFor={`set-${k}`}>
                  <span>{label}</span>
                  <input id={`set-${k}`} type="number" inputMode="numeric" min={0} step={1} defaultValue={s[k] ?? ''} placeholder={k === 'absentScore' ? String(s.unreadScore ?? '') : undefined} onBlur={(e) => handleNumericBlur(k, e)} className="u-input" />
                </label>
              ))}
            </div>
          </div>
        ))}
      </Section>

      <Section title="تجميع مستويات الطلاب" hint="دمج المستويات المتشابهة في فئة وحدة">
        <div className="u-note brand" style={{ marginBottom: 12 }}>
          اجمع المستويات التفصيلية تحت فئة واحدة للترتيب ولوحة الشرف. مثال: «نجيب 1، نجيب 2، نجيب 3» ← «النجباء». المستوى الأصلي للطالب لن يتغير.
        </div>

        {studentLevels.length === 0 ? (
          <div className="u-empty" style={{ margin: 0 }}>لا توجد مستويات مسجلة لدى الطلاب بعد</div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {levelGroups.map((group, groupIndex) => (
              <div key={groupIndex} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12, background: 'var(--card2)' }}>
                <div className="u-row" style={{ gap: 8, alignItems: 'flex-end', marginBottom: 10 }}>
                  <div className="u-field" style={{ flex: 1, margin: 0 }}>
                    <label htmlFor={`level-group-${groupIndex}`}>اسم الفئة المجمّعة</label>
                    <input
                      id={`level-group-${groupIndex}`}
                      value={group.name}
                      onChange={(event) => updateLevelGroup(groupIndex, { name: event.target.value })}
                      placeholder="مثال: النجباء"
                      className="u-input"
                    />
                  </div>
                  <button
                    type="button"
                    className="u-btn u-btn-bad sm"
                    onClick={() => setLevelGroups((current) => current.filter((_, index) => index !== groupIndex))}
                  >
                    حذف
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                  {studentLevels.map((level) => {
                    const checked = group.levels.includes(level);
                    const owner = levelGroups.findIndex((item) => item.levels.includes(level));
                    return (
                      <label
                        key={level}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer',
                          padding: '6px 9px', borderRadius: 9,
                          border: `1px solid ${checked ? 'var(--brand)' : 'var(--line)'}`,
                          background: checked ? 'var(--brand-soft)' : 'var(--card)', fontSize: 12.5
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleGroupLevel(groupIndex, level)}
                          disabled={!checked && owner >= 0 && owner !== groupIndex}
                        />
                        {level}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="u-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="u-btn u-btn-g"
                onClick={() => setLevelGroups((current) => [...current, { name: '', levels: [] }])}
              >
                + إضافة فئة
              </button>
              <button
                type="button"
                className="u-btn u-btn-p"
                disabled={savingField}
                onClick={() => save({ levelGroups })}
              >
                حفظ التجميع
              </button>
            </div>
          </div>
        )}
      </Section>

      <Section title="لوحة الشرف" hint="أسماء الأرقام اللي تطلع على الشاشة">
        {([
          ['hizbs', 'الأحزاب المنجزة'],
          ['pages', 'الأوجه المقروءة'],
          ['circles', 'عدد الحلقات'],
          ['students', 'عدد الطلاب'],
          ['completion', 'متوسط النسبة'],
          ['sessions', 'محاولات التسميع']
        ] as const).map(([k, defaultLabel]) => (
          <div key={k} className="u-field st-half">
            <label>{defaultLabel}</label>
            <input
              defaultValue={s.honorLabels?.[k] || defaultLabel}
              onBlur={(e) => save({ honorLabels: { ...s.honorLabels, [k]: e.target.value } })}
              className="u-input"
            />
          </div>
        ))}
      </Section>

      <Section title="قالب الواتساب" hint="الرسالة اللي تنرسل لولي الأمر">
        <div className="st-vars">
          {([['{name}', 'الاسم'], ['{memorized}', 'المرصود'], ['{hizbs}', 'الأحزاب'], ['{errors}', 'الأخطاء'], ['{alerts}', 'التنبيهات'], ['{completion}', 'النسبة']] as const).map(([v, l]) => (
            <span key={v}><code>{v}</code>{l}</span>
          ))}
        </div>
        <textarea
          defaultValue={s.whatsappTemplate}
          onBlur={(e) => e.target.value !== s.whatsappTemplate && save({ whatsappTemplate: e.target.value })}
          rows={6}
          className="u-input"
          style={{ height: 'auto', minHeight: 150, padding: 12, lineHeight: 1.7 }}
        />
        <div className="st-prev-l">معاينة</div>
        <div className="st-bubble">
          {(s.whatsappTemplate || '')
            .replace(/\{name\}/g, 'أحمد')
            .replace(/\{memorized\}/g, '18')
            .replace(/\{hizbs\}/g, '30')
            .replace(/\{errors\}/g, '4')
            .replace(/\{alerts\}/g, '2')
            .replace(/\{completion\}/g, '60')}
        </div>
      </Section>

      <Section title="الأمان" hint="كلمة مرور المدير والمسمّعين">
        <div className="u-field">
          <label htmlFor="set-admin-pw">كلمة مرور المدير الجديدة</label>
          <div className="u-row" style={{ gap: 6 }}>
            <input
              id="set-admin-pw"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="كلمة مرور جديدة للمدير"
              className="u-input"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              disabled={!adminPassword.trim() || savingAdminPw}
              onClick={updateAdminPassword}
              className="u-btn u-btn-p"
            >
              {savingAdminPw ? 'جاري الحفظ...' : 'تحديث'}
            </button>
          </div>
        </div>
        <div className="u-field">
          <label htmlFor="set-reciter-pw">كلمة مرور المسمع المشتركة الجديدة</label>
          <div className="u-row" style={{ gap: 6 }}>
            <input
              id="set-reciter-pw"
              value={reciterPassword}
              onChange={(e) => setReciterPassword(e.target.value)}
              placeholder="كلمة مرور جديدة للمسمعين"
              className="u-input"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              disabled={!reciterPassword.trim() || savingReciterPw}
              onClick={updateReciterPassword}
              className="u-btn u-btn-p"
            >
              {savingReciterPw ? 'جاري الحفظ...' : 'تحديث'}
            </button>
          </div>
        </div>
      </Section>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  // كل قسم مطوي: تشوف العناوين بس، وتفتح اللي تبيه بانسيابية
  const [open, setOpen] = useState(false);
  return (
    <div className={`u-card st-sec${open ? ' on' : ''}`} style={{ padding: 0, overflow: 'hidden' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .st-sec > .st-h { list-style: none; display: flex; align-items: center; gap: 8px; cursor: pointer; padding: 13px 14px; background: #E9EEF4; width: 100%; border: 0; font-family: inherit; text-align: start; color: inherit; }
        .st-b { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .34s cubic-bezier(.2,.8,.2,1); }
        .st-sec.on .st-b { grid-template-rows: 1fr; }
        .st-bi { min-height: 0; overflow: hidden; }
        .st-bi > div { padding: 14px; opacity: 0; transition: opacity .25s ease; }
        .st-sec.on .st-bi > div { opacity: 1; transition-delay: .06s; }
        div.st-sec.u-card { padding: 0 !important; }
        @media (prefers-reduced-motion: reduce) { .st-b, .st-bi > div { transition: none; } }
        .st-sec textarea.u-input { min-height: 150px !important; height: auto !important; }
        .st-sec > .st-h::-webkit-details-marker { display: none; }
        .st-sec > .st-h > span { flex: 1; min-width: 0; }
        .st-sec > .st-h h3 { margin: 0; font-size: 15px; font-weight: 800; color: var(--ink); }
        .st-sec > .st-h small { display: block; font-size: 12px; color: var(--ink3); font-weight: 600; margin-top: 2px; }
        .st-sec > .st-h svg { color: var(--ink3); transition: transform .2s; flex-shrink: 0; }
        .st-sec > .st-h { border-bottom: 1px solid transparent; transition: border-color .3s; } .st-sec.on > .st-h { border-bottom-color: var(--line); } .st-sec.on > .st-h svg { transform: rotate(180deg); }
        .st-sec > .st-h svg { transition: transform .3s cubic-bezier(.2,.8,.2,1); }
        .st-sec .u-field:last-child { margin-bottom: 0; }
        .st-g { padding: 10px 0; border-top: 1px solid var(--line); }
        .st-g:first-child { border-top: 0; padding-top: 0; } .st-g:last-child { padding-bottom: 0; }
        .st-g > b { display: block; font-size: 13.5px; font-weight: 800; color: var(--ink); }
        .st-g > small { display: block; font-size: 11.5px; line-height: 1.5; color: var(--ink3); font-weight: 600; }
        .st-g-f { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 6px; }
        .st-g-f span { display: block; font-size: 12px; font-weight: 700; color: var(--ink2); margin-bottom: 3px; white-space: nowrap; }
        .st-g-f input.u-input { width: 100%; text-align: center; font-weight: 800; font-size: 16px; height: 36px; min-height: 0; padding-block: 0; border-radius: 10px; }
        .st-sec .st-half { display: inline-block; width: calc(50% - 5px); vertical-align: top; }
        .st-sec .st-half:nth-of-type(odd) { margin-inline-end: 10px; }
        .st-sub { margin: 16px 0 8px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13px; font-weight: 800; color: var(--ink2); }
        .st-logo-row { display: flex; gap: 12px; align-items: center; }
        .st-logo { width: 120px; height: 76px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; padding: 8px; border-radius: 12px; border: 1.5px dashed var(--line); background: var(--card2); overflow: hidden; }
        .st-logo span { font-size: 11.5px; color: var(--ink3); font-weight: 700; }
        .st-logo-act { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .st-logo-act small { flex-basis: 100%; font-size: 11px; color: var(--ink3); font-weight: 600; }
        .st-img { display: flex; gap: 10px; align-items: flex-end; margin-bottom: 10px; }
        .st-img .u-field { flex: 1; min-width: 0; margin: 0; }
        .st-thumb { width: 46px; height: 46px; flex-shrink: 0; border-radius: 10px; border: 1px solid var(--line); background: var(--card2); overflow: hidden; }
        .st-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .st-opt { font-size: 11px; color: var(--ink3); font-weight: 600; margin-inline-start: 4px; }
        .st-vars { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
        .st-vars span { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border-radius: 8px; background: var(--card2); border: 1px solid var(--line); font-size: 12px; font-weight: 700; color: var(--ink2); }
        .st-vars code { direction: ltr; font-size: 11px; color: var(--brand-ink); }
        .st-prev-l { margin: 12px 0 6px; font-size: 12px; font-weight: 800; color: var(--ink3); }
        .st-bubble { white-space: pre-wrap; line-height: 1.7; font-size: 13.5px; padding: 10px 12px; border-radius: 14px 14px 4px 14px; background: #DCF8C6; color: #1f2d1f; max-width: 92%; box-shadow: 0 1px 1px rgba(0,0,0,.08); }
      ` }} />
      <div className="st-h" role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen((v) => !v)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen((v) => !v); } }}>
        <span><h3>{title}</h3>{hint && <small>{hint}</small>}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </div>
      <div className="st-b"><div className="st-bi"><div>{children}</div></div></div>
    </div>
  );
}
