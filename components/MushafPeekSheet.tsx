'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import MushafView, { type MushafEmbed } from '@/components/MushafView';

// «طرف المصحف من تحت»: the session's real mushaf (the same full-screen page as before) sits
// under the recording screen with its top showing. Tapping it slides it up and it simply is the
// mushaf: nothing is swapped or reloaded, so there is nothing to flash. Its ✕ slides it back down.

type Props = {
  /** Room left under the recording screen's buttons, in px. */
  free: number;
  open: boolean;
  /** Fades it out while the session is being saved from inside the mushaf. */
  hide?: boolean;
  onOpenChange: (open: boolean) => void;
  onFinish: MushafEmbed['onFinish'];
  onMarks: MushafEmbed['onMarks'];
  syncKey: string;
};

const MIN = 120;

export default function MushafPeekSheet({ free, open, hide = false, onOpenChange, onFinish, onMarks, syncKey }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [peek, setPeek] = useState(Math.max(MIN, free));
  const [animate, setAnimate] = useState(false);

  const onReady = useCallback(() => setReady(true), []);
  // One render late, so the recording screen has stored the session on the device before the mushaf reads it.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const onClose = useCallback(() => onOpenChange(false), [onOpenChange]);

  // The top shows down to the middle of a line, so it reads as a page that goes on below.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || !ready) { setPeek(Math.max(MIN, free)); return; }
    const top = sheet.getBoundingClientRect().top;
    const rows = Array.from(sheet.querySelectorAll<HTMLElement>('.mus-text:not(.mus-ghost) > *'));
    let best = 0;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      const mid = b.top - top + b.height * 0.5;
      if (mid <= Math.max(MIN, free) && mid > best) best = mid;
    }
    setPeek(Math.round(best > MIN * 0.6 ? best : Math.max(MIN, free)));
  }, [free, ready]);

  // Moves are animated only once it is on screen; the first showing is a plain fade.
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => setAnimate(true), 300);
    return () => window.clearTimeout(t);
  }, [ready]);

  // Back button on the phone closes the mushaf instead of leaving the recording screen.
  useEffect(() => {
    if (!open) return;
    history.pushState({ pk: 1 }, '');
    const onPop = () => onOpenChange(false);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (history.state?.pk) history.back();
    };
  }, [open, onOpenChange]);

  // سحب الإصبع لفوق على طرف المصحف يفتحه، مثل الضغط
  const startY = useRef<number | null>(null);
  const swipeUp = {
    onTouchStart: (e: React.TouchEvent) => { startY.current = e.touches[0].clientY; },
    onTouchMove: (e: React.TouchEvent) => {
      if (startY.current != null && startY.current - e.touches[0].clientY > 18) { startY.current = null; onOpenChange(true); }
    },
    onTouchEnd: () => { startY.current = null; }
  };
  // والمصحف مفتوح: سحب الإصبع لتحت يرجّعه لشاشة الرصد
  const down = useRef<{ x: number; y: number } | null>(null);
  const swipeDown = open ? {
    onTouchStart: (e: React.TouchEvent) => { down.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = down.current; down.current = null;
      if (!s || document.querySelector('.mk-pop:not(.out), .preview-sheet')) return;
      const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
      if (dy > 70 && Math.abs(dx) < dy * 0.5) onOpenChange(false);
    }
  } : {};

  return (
    <>
    <div
      ref={sheetRef}
      className={`pk${open ? ' pk-open' : ''}${ready ? ' pk-in' : ''}${animate ? ' pk-anim' : ''}`}
      style={{ ['--pk' as string]: `${peek}px`, ...(hide ? { opacity: 0, transition: 'opacity .18s ease', pointerEvents: 'none' } : {}) }}
      {...swipeDown}
    >
      <style dangerouslySetInnerHTML={{ __html: `
        /* 100vh أولًا: المتصفحات القديمة (بعض التابلت) ما تفهم dvh، وبدونه تطلع الصفحة بطول صفر وما يبان المصحف */
        .pk { position: fixed; left: 0; right: 0; bottom: 0; z-index: 45; height: 100vh; height: 100dvh; overflow: hidden; background: #FBF6E9;
          border-radius: 18px 18px 0 0; box-shadow: 0 -8px 24px -14px rgba(0,30,50,.4);
          transform: translateY(calc(100% - var(--pk))); opacity: 0; will-change: transform; backface-visibility: hidden; }
        html.dark .pk { background: #10201B; }
        .pk-in { opacity: 1; transition: opacity .25s ease; }
        .pk-anim { transition: transform .42s cubic-bezier(.32,.72,0,1), border-radius .42s ease, opacity .25s ease; }
        /* حد علوي رفيع بلون اللسان، وأسفل اللسان راكب على هالحد نفسه فيطلع منه بدون فواصل */
        .pk { border-top: 3px solid #4A2E16; }
        .pk-open { transform: translateY(0); border-radius: 0; z-index: 60; border-top-color: transparent; }
        /* مقفول: الضغط في أي مكان يفتحه (والكلمات ما تنضغط) */
        .pk-tap { position: absolute; inset: 0; z-index: 5; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .pk-open .pk-tap { display: none; }
        /* لسان «فتح المصحف» على حافة الصفحة: ضغطة أو سحب لفوق يفتحه، والسهم يتحرك كل شوي */
        /* لسان بني يطلع من رأس الصفحة: أطرافه تنزل منحنية على الحافة، وتمر عليه لمعة هادية كل شوي */
        .pk-cue { position: fixed; z-index: 46; bottom: var(--pkt); left: 50%; translate: -50% calc(100% + 1px); clip-path: inset(0 -14px 100% -14px); height: 33px; padding: 0 14px 3px 10px; border: 0; border-radius: 14px 14px 0 0;
          background: #4A2E16; color: #F6EAD3; font-family: inherit; font-size: 13px; font-weight: 800; display: inline-flex; align-items: center; gap: 6px;
          cursor: pointer; touch-action: none;
          opacity: 0; pointer-events: none; transition: opacity .2s ease, translate .24s ease-in, clip-path .24s ease-in; -webkit-tap-highlight-color: transparent; }
        .pk-cue::before, .pk-cue::after { content: ''; position: absolute; bottom: 0; width: 12px; height: 12px; pointer-events: none; }
        .pk-cue::before { left: -11px; background: radial-gradient(circle at 0 0, transparent 11.5px, #4A2E16 12px); }
        .pk-cue::after { right: -11px; background: radial-gradient(circle at 100% 0, transparent 11.5px, #4A2E16 12px); }
        .pk-cue b { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; }
        .pk-cue b::after { content: ''; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 38%, rgba(255,236,200,.16) 50%, transparent 62%); transform: translateX(-130%); animation: pkShine 6s cubic-bezier(.45,0,.55,1) 1.5s infinite; }
        @keyframes pkShine { 0% { transform: translateX(-130%); } 40%, 100% { transform: translateX(130%); } }
        /* وقت ما يقفل المصحف: يصبر لين تنزل الصفحة، ثم يطلع من خلف حافتها لفوق على مهل.
           وقت ما ينفتح: ينزل فيها ويختفي. (القص من تحت عند الحافة هو اللي يخليه كأنه طالع من ورا الصفحة) */
        .pk-cue.on { opacity: 1; pointer-events: auto; translate: -50% 1px; clip-path: inset(0 -14px 0 -14px);
          transition: opacity .1s ease .22s, translate .55s cubic-bezier(.25,.8,.35,1) .22s, clip-path .55s cubic-bezier(.25,.8,.35,1) .22s; }
        .pk-cue i { display: grid; place-items: center; }
        .pk-cue svg { width: 15px; height: 15px; animation: pkCue 4s ease-in-out 1.2s infinite; }
        @keyframes pkCue { 0%, 16%, 100% { transform: none; } 5% { transform: translateY(-3px); } 11% { transform: translateY(1px); } }
        .pk-tap { touch-action: none; }
        @media (min-width: 768px) { .pk { left: auto; right: 24px; width: 440px; } .pk-open { right: 0; width: auto; left: 0; } .pk-cue { left: auto; right: 244px; translate: 50% calc(100% + 1px); }
          .pk-cue.on { translate: 50% 1px; } }
        @media (prefers-reduced-motion: reduce) { .pk-anim { transition: opacity .2s ease; } .pk-cue svg, .pk-cue b::after { animation: none; } }
      ` }} />
      {mounted && <MushafView embed={{ onClose, onFinish, onMarks, syncKey, onReady }} />}
      <div className="pk-tap" onClick={() => onOpenChange(true)} {...swipeUp} aria-hidden="true" />
    </div>
    <button type="button" className={`pk-cue${ready && !open && !hide ? ' on' : ''}`} style={{ ['--pkt' as string]: `${peek}px` }} onClick={() => onOpenChange(true)} {...swipeUp}>
      <b aria-hidden="true" />
      فتح المصحف
      <i aria-hidden="true"><svg fill="none" stroke="currentColor" strokeWidth="2.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M7 14.5l5-5 5 5" /></svg></i>
    </button>
    </>
  );
}
