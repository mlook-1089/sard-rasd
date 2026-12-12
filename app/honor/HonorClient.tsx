'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import BrandLogo from '@/components/BrandLogo';

type Stat = { label: string; value: number };
type Row = { id: number; name: string; memorized: number; target: number; scorePct?: number; recorded?: number; remaining?: number };
type Column = { level: string; rows: Row[] };

export type HonorData = {
  stats: {
    hizbs: Stat; pages: Stat; sessions: Stat;
    students: Stat; circles: Stat; completion: Stat;
  };
  columns: Column[];
  settings?: { logoUrl?: string | null; title?: string | null } | null;
};

function useCountUp(target: number, durationMs = 900) {
  const [val, setVal] = useState(target);
  const startedAt = useRef<number | null>(null);
  const prevTarget = useRef<number>(target);
  useEffect(() => {
    if (target === prevTarget.current) {
      if (val !== target) setVal(target);
      return;
    }
    const from = prevTarget.current;
    const to = target;
    prevTarget.current = target;
    startedAt.current = null;
    let raf = 0;
    const tick = (now: number) => {
      if (startedAt.current == null) startedAt.current = now;
      const t = Math.min(1, (now - startedAt.current) / durationMs);
      const eased = 1 - Math.pow(1 - t, 4);
      setVal(Math.round(from + (to - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return val;
}

// ترتيب المستويات على اللوحة (يمين → يسار في RTL):
// المبتدئين، النجباء، الفرسان، الحفاظ والخريجين. البحث بالبداية ليطابق
// التسميات القريبة («المبتدئين» أو «المبتدئين والتأهيل»، و«الحفاظ» أو «الحفاظ والخريجين»).
const LEVEL_ORDER_PREFIXES = ['المبتدئ', 'التأهيل', 'النجب', 'الفرس', 'الحفاظ'];
function orderColumns(cols: Column[]): Column[] {
  const used = new Set<Column>();
  const known: Column[] = [];
  for (const prefix of LEVEL_ORDER_PREFIXES) {
    const c = cols.find((x) => !used.has(x) && x.level.trim().startsWith(prefix));
    if (c) { known.push(c); used.add(c); }
  }
  const other = cols.filter((c) => !used.has(c));
  return [...known, ...other];
}

const Icons = {
  book: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v15H6.5A2.5 2.5 0 0 0 4 19.5v-15Z" strokeLinejoin="round"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" strokeLinejoin="round"/><path d="M8 7h8M8 11h6" strokeLinecap="round"/></svg>,
  pages: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 5s-3-2-7-2v15c4 0 7 2 7 2M12 5s3-2 7-2v15c-4 0-7 2-7 2M12 5v17" strokeLinejoin="round"/></svg>,
  circles: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5M14 20c0-2 2-3.5 4-3.5s4 1.5 4 3.5" strokeLinecap="round"/></svg>,
  students: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 3 2 8l10 5 10-5-10-5Z" strokeLinejoin="round"/><path d="M6 10v5c0 2 3 3 6 3s6-1 6-3v-5" strokeLinejoin="round"/><path d="M22 8v6" strokeLinecap="round"/></svg>,
  chart: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 2v10l8.66-5A10 10 0 0 0 12 2Z" strokeLinejoin="round"/></svg>,
  sessions: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 3a4 4 0 0 1 4 4v3a4 4 0 0 1-8 0V7a4 4 0 0 1 4-4Z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round"/></svg>
};

export default function HonorClient({ initialData = null }: { initialData?: HonorData | null }) {
  const [data, setData] = useState<HonorData | null>(initialData);
  const [updTime, setUpdTime] = useState<string>('');
  // الوضع النهاري يتذكره الجهاز
  const [light, setLight] = useState(false);
  useEffect(() => { try { setLight(localStorage.getItem('sard_honor_light') === '1'); } catch {} }, []);
  const toggleLight = () => setLight((v) => { try { localStorage.setItem('sard_honor_light', v ? '0' : '1'); } catch {} return !v; });
  const boardRef = useRef<HTMLDivElement | null>(null);
  const hDirRef = useRef<number>(1);
  const vDirRef = useRef<number>(1);
  const pausedUntilRef = useRef<number>(0);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch('/api/public/honor?_t=' + Date.now(), {
          cache: 'no-store',
          headers: { 'cache-control': 'no-cache' }
        });
        if (!res.ok) return;
        const d = await res.json();
        if (alive && d && d.stats) {
          setData(d);
          const now = new Date();
          setUpdTime(
            ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2)
          );
        }
      } catch {}
    }
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  // Auto-scroll: vertical inside each .honor-list, horizontal across the board
  useEffect(() => {
    if (!data) return;
    const board = boardRef.current;
    if (!board) return;

    let vTimer: ReturnType<typeof setInterval> | null = null;
    let hTimer: ReturnType<typeof setInterval> | null = null;

    const isPaused = () => performance.now() < pausedUntilRef.current;

    vTimer = setInterval(() => {
      if (isPaused()) return;
      const lists = Array.from(board.querySelectorAll<HTMLElement>('.honor-list'));
      let any = false;
      for (const l of lists) {
        const max = l.scrollHeight - l.clientHeight;
        if (max <= 0) continue;
        if (vDirRef.current > 0) {
          if (l.scrollTop < max) { l.scrollTop += 0.8; any = true; }
        } else {
          if (l.scrollTop > 0) { l.scrollTop -= 0.8; any = true; }
        }
      }
      if (!any) vDirRef.current = -vDirRef.current;
    }, 70);

    hTimer = setInterval(() => {
      if (isPaused()) return;
      const max = board.scrollWidth - board.clientWidth;
      if (max <= 0) return;
      // In RTL, scrollLeft is negative. We flip the direction to feel natural.
      if (hDirRef.current > 0) {
        board.scrollLeft -= 0.6;
        if (Math.abs(board.scrollLeft) >= max - 2) hDirRef.current = -1;
      } else {
        board.scrollLeft += 0.6;
        if (board.scrollLeft >= -2) hDirRef.current = 1;
      }
    }, 80);

    const onPause = () => { pausedUntilRef.current = performance.now() + 5000; };
    board.addEventListener('mousedown', onPause);
    board.addEventListener('touchstart', onPause, { passive: true });

    return () => {
      if (vTimer) clearInterval(vTimer);
      if (hTimer) clearInterval(hTimer);
      board.removeEventListener('mousedown', onPause);
      board.removeEventListener('touchstart', onPause);
    };
  }, [data]);

  const orderedColumns = useMemo(() => (data ? orderColumns(data.columns) : []), [data]);

  const titleText = (data?.settings?.title || '').trim() || 'لوحة الشرف';

  if (!data) {
    return (
      <>
        <HonorStyles />
        <main className="hn">
          <div className="hn-loading"><div className="hn-spin" /><p>جاري تحميل لوحة الشرف…</p></div>
        </main>
      </>
    );
  }

  const s = data.stats;
  return (
    <>
      <HonorStyles />
      <main className={light ? 'hn light' : 'hn'}>
        <a href="/admin" className="hn-back" title="رجوع" aria-label="رجوع">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </a>

        <header className="hn-top">
          <div className="hn-logo"><BrandLogo src={data.settings?.logoUrl || null} /></div>
          <h1>{titleText}</h1>
          <span className="hn-upd"><i />{updTime ? `آخر تحديث ${updTime}` : 'تحديث مباشر'}</span>
          <button type="button" className="hn-mode" onClick={toggleLight} aria-label={light ? 'الوضع الليلي' : 'الوضع النهاري'} title={light ? 'الوضع الليلي' : 'الوضع النهاري'}>
            {light
              ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>
              : <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>}
          </button>
        </header>

        <section className="hn-hero">
          <div className="hn-pct">
            <small><span className="hn-ic">{Icons.chart}</span>{s.completion.label}</small>
            <Big value={s.completion.value} suffix="%" />
            <div className="hn-bar"><i style={{ width: `${Math.min(100, s.completion.value)}%` }} /></div>
          </div>
          <div className="hn-nums">
            <Num label={s.hizbs.label} value={s.hizbs.value} icon={Icons.book} gold />
            <Num label={s.pages.label} value={s.pages.value} icon={Icons.pages} />
            <Num label={s.sessions.label} value={s.sessions.value} icon={Icons.sessions} />
            <Num label={s.students.label} value={s.students.value} icon={Icons.students} />
            <Num label={s.circles.label} value={s.circles.value} icon={Icons.circles} />
          </div>
        </section>

        <div className="hn-board" ref={boardRef}>
          {orderedColumns.length === 0 ? (
            <div className="hn-none">لا توجد مستويات مسجلة</div>
          ) : orderedColumns.map((col) => {
            const isCircles = col.level === 'ترتيب الحلقات';
            // لوحة الشرف لمن أنجز فقط: لا نعرض أصحاب الصفر
            const rows = col.rows.filter((r) => r.memorized > 0);
            return (
              <section key={col.level} className={`hn-col${isCircles ? ' cir' : ''}`}>
                <h2>{col.level}<small>{rows.length ? `${rows.length} ${isCircles ? 'حلقة' : 'طالب'}` : ''}</small></h2>
                <div className="hn-list honor-list">
                  {rows.length === 0 ? (
                    <div className="hn-empty">لم يُسمِّع أحد بعد</div>
                  ) : rows.map((r, i) => {
                    const pct = r.scorePct ?? (r.target > 0 ? Math.round((r.memorized / r.target) * 100) : 0);
                    const barWidth = Math.min(100, Math.round(pct));
                    const pctLabel = pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1);
                    return (
                      <div key={r.id} className={`hn-row${i < 3 ? ` t${i + 1}` : ''}`}>
                        <span className="hn-rk">{i + 1}</span>
                        <div className="hn-nm">
                          <b title={r.name}>{r.name}</b>
                          <div className="hn-pg"><i style={{ width: `${barWidth}%` }} /></div>
                        </div>
                        <div className="hn-sc">
                          <b>{pctLabel}%</b>
                          <small>
                            {/* المرصود (مُسمّعة اجتياز أو رسوب) / المتبقي من الهدف */}
                            <bdi dir="rtl">{r.recorded ?? r.memorized}{'\u200F'}/{r.remaining ?? Math.max(0, r.target - (r.recorded ?? r.memorized))}</bdi> حزب
                          </small>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <footer className="hn-foot">منصة رصد — برنامج السرد</footer>
      </main>
    </>
  );
}

function Big({ value, suffix = '' }: { value: number; suffix?: string }) {
  const v = useCountUp(value);
  return <b className="hn-big"><bdi dir="ltr">{v}{suffix}</bdi></b>;
}

function Num({ label, value, gold, icon }: { label: string; value: number; gold?: boolean; icon?: React.ReactNode }) {
  const v = useCountUp(value);
  return (
    <div className="hn-num">
      {icon && <span className="hn-ic">{icon}</span>}
      <b style={gold ? { color: 'var(--hn-gold)' } : undefined}>{v.toLocaleString('en-US')}</b>
      <span>{label}</span>
    </div>
  );
}

function HonorStyles() {
  return (
    <style dangerouslySetInnerHTML={{ __html: `
      .hn {
        --hn-bg: #0A2236; --hn-card: #0F2E47; --hn-card2: #133652; --hn-line: rgba(255,255,255,.08);
        --hn-ink: #F4EFE3; --hn-mute: rgba(244,239,227,.58); --hn-gold: #E2B84A; --hn-gold2: #A8841F;
        font-family: 'IBM Plex Sans Arabic', sans-serif; background: var(--hn-bg); color: var(--hn-ink);
        min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column; font-variant-numeric: tabular-nums;
      }
      .hn-ic { display: inline-grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; background: rgba(226,184,74,.12); color: var(--hn-gold); margin-bottom: 4px; }
      .hn-ic svg { width: 17px; height: 17px; }
      .hn-pct small { display: flex !important; align-items: center; gap: 8px; }
      .hn-pct small .hn-ic { margin: 0; }
      .hn-mode { width: 34px; height: 34px; flex-shrink: 0; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--hn-line); background: rgba(255,255,255,.05); color: var(--hn-ink); cursor: pointer; }
      .hn.light { --hn-bg: #F6F2E8; --hn-card: #FFFFFF; --hn-card2: #FFFDF7; --hn-line: rgba(11,59,92,.10); --hn-ink: #0B2A42; --hn-mute: rgba(11,42,66,.55); --hn-gold: #9A7514; --hn-gold2: #C29A2E; }
      .hn.light .hn-col, .hn.light .hn-nums, .hn.light .hn-pct { box-shadow: 0 1px 3px rgba(11,42,66,.06); }
      .hn.light .hn-bar, .hn.light .hn-pg { background: rgba(11,42,66,.08); }
      .hn.light .hn-rk { background: rgba(11,42,66,.06); }
      .hn.light .hn-row.t1 { background: rgba(194,154,46,.09); }
      .hn.light .hn-back, .hn.light .hn-mode { background: rgba(11,42,66,.05); }
      .hn.light .hn-col.cir h2 { border-bottom-color: #2F6E9E; }
      .hn.light .hn-col.cir .hn-pg i { background: #2F6E9E; }
      .hn-back { position: fixed; top: 12px; inset-inline-end: 12px; z-index: 40; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; color: var(--hn-ink); background: rgba(255,255,255,.06); opacity: .4; transition: opacity .2s; }
      .hn-back:hover { opacity: 1; }
      .hn-top { display: flex; align-items: center; gap: 10px; padding: 14px 18px 6px 58px; }
      .hn-logo { width: 40px; height: 40px; flex-shrink: 0; display: grid; place-items: center; }
      .hn-logo img, .hn-logo svg { max-width: 40px; max-height: 40px; }
      .hn-top h1 { margin: 0; flex: 1; white-space: nowrap; font-size: 22px; font-weight: 800; color: var(--hn-gold); letter-spacing: .2px; }
      .hn-upd { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--hn-mute); white-space: nowrap; }
      .hn-upd i { width: 7px; height: 7px; border-radius: 50%; background: #4BD08A; animation: hnBlink 2s ease-in-out infinite; }
      @keyframes hnBlink { 50% { opacity: .3; } }

      .hn-hero { margin: 8px 14px 12px; display: grid; gap: 12px; }
      .hn-pct { background: linear-gradient(135deg, var(--hn-card2), var(--hn-card)); border: 1px solid var(--hn-line); border-radius: 18px; padding: 14px 16px; }
      .hn-pct small { display: block; font-size: 13px; color: var(--hn-mute); font-weight: 600; }
      .hn-big { display: block; font-size: 46px; line-height: 1.1; font-weight: 800; color: var(--hn-gold); }
      .hn-bar { height: 7px; border-radius: 7px; background: rgba(255,255,255,.08); overflow: hidden; margin-top: 8px; }
      .hn-bar i { display: block; height: 100%; border-radius: 7px; background: linear-gradient(90deg, var(--hn-gold2), var(--hn-gold)); transition: width 1s ease; }
      .hn-nums { display: grid; grid-template-columns: repeat(6, 1fr); background: var(--hn-card); border: 1px solid var(--hn-line); border-radius: 18px; overflow: hidden; }
      .hn-num { grid-column: span 2; padding: 10px 6px; text-align: center; border-inline-start: 1px solid var(--hn-line); border-top: 1px solid var(--hn-line); }
      .hn-num:nth-child(-n+3) { border-top: 0; }
      .hn-num:nth-child(3n+1) { border-inline-start: 0; }
      .hn-num:nth-child(n+4) { grid-column: span 3; }
      .hn-num b { display: block; font-size: 21px; font-weight: 800; line-height: 1.25; }
      .hn-num span { font-size: 11px; color: var(--hn-mute); font-weight: 600; }

      .hn-board { display: grid; gap: 12px; padding: 0 14px 14px; }
      .hn-col { background: var(--hn-card); border: 1px solid var(--hn-line); border-radius: 18px; overflow: hidden; display: flex; flex-direction: column; min-height: 0; }
      .hn-col h2 { margin: 0; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 12px 14px 10px; font-size: 16px; font-weight: 800; color: var(--hn-ink); border-bottom: 2px solid var(--hn-gold2); }
      .hn-col h2 small { font-size: 11.5px; font-weight: 600; color: var(--hn-mute); }
      .hn-col.cir h2 { border-bottom-color: #4B8BBE; }
      .hn-list { padding: 4px 0; }
      .hn-empty, .hn-none { padding: 22px 14px; text-align: center; font-size: 13px; color: var(--hn-mute); }
      .hn-row { display: flex; align-items: center; gap: 10px; padding: 9px 14px; }
      .hn-row + .hn-row { border-top: 1px solid var(--hn-line); }
      .hn-rk { width: 26px; height: 26px; flex-shrink: 0; display: grid; place-items: center; border-radius: 50%; font-size: 12px; font-weight: 800; color: var(--hn-mute); background: rgba(255,255,255,.05); }
      .hn-row.t1 .hn-rk { background: #E2B84A; color: #3A2A00; }
      .hn-row.t2 .hn-rk { background: #C9D1DA; color: #24303C; }
      .hn-row.t3 .hn-rk { background: #C98B55; color: #3A1F06; }
      .hn-row.t1 { background: rgba(226,184,74,.07); }
      .hn-nm { flex: 1; min-width: 0; }
      .hn-nm b { display: block; font-size: 14.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .hn-pg { height: 4px; border-radius: 4px; background: rgba(255,255,255,.07); margin-top: 5px; overflow: hidden; }
      .hn-pg i { display: block; height: 100%; border-radius: 4px; background: var(--hn-gold2); }
      .hn-row.t1 .hn-pg i { background: var(--hn-gold); }
      .hn-col.cir .hn-pg i { background: #4B8BBE; }
      .hn-sc { text-align: end; flex-shrink: 0; }
      .hn-sc b { display: block; font-size: 15px; font-weight: 800; }
      .hn-sc small { font-size: 10.5px; color: var(--hn-mute); white-space: nowrap; }
      .hn-foot { margin-top: auto; padding: 8px 16px 14px; text-align: center; font-size: 11px; color: var(--hn-mute); }
      .hn-loading { flex: 1; display: grid; place-content: center; justify-items: center; gap: 12px; color: var(--hn-mute); }
      .hn-spin { width: 34px; height: 34px; border-radius: 50%; border: 3px solid rgba(255,255,255,.1); border-top-color: var(--hn-gold); animation: hnSpin .8s linear infinite; }
      @keyframes hnSpin { to { transform: rotate(360deg); } }

      /* الشاشة الكبيرة (تلفزيون): كل شيء بشاشة وحدة، والقوائم تتمرّر لحالها */
      @media (min-width: 900px) {
        .hn { height: 100vh; overflow: hidden; }
        .hn-top { padding: 18px 28px 8px 64px; }
        .hn-top h1 { font-size: 30px; }
        .hn-logo { width: 52px; height: 52px; } .hn-logo img, .hn-logo svg { max-width: 52px; max-height: 52px; }
        .hn-hero { grid-template-columns: minmax(260px, 1fr) 3fr; margin: 8px 24px 16px; }
        .hn-big { font-size: 60px; }
        .hn-nums { grid-template-columns: repeat(5, 1fr); align-items: center; }
        .hn-num { grid-column: auto !important; border-top: 0 !important; border-inline-start: 1px solid var(--hn-line) !important; padding: 18px 8px; }
        .hn-num:first-child { border-inline-start: 0 !important; }
        .hn-num b { font-size: 32px; }
        .hn-num span { font-size: 13px; }
        .hn-board { flex: 1; min-height: 0; grid-auto-flow: column; grid-auto-columns: minmax(280px, 1fr); overflow-x: auto; padding: 0 24px 10px; scrollbar-width: none; }
        .hn-board::-webkit-scrollbar { display: none; }
        .hn-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; }
        .hn-list::-webkit-scrollbar { display: none; }
        .hn-col h2 { font-size: 19px; padding: 14px 16px 12px; }
        .hn-row { padding: 11px 16px; }
        .hn-nm b { font-size: 16px; }
        .hn-sc b { font-size: 17px; }
      }
    ` }} />
  );
}
