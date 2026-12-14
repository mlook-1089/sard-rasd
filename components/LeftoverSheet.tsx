'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackClose } from '@/lib/useBackClose';

/** نافذة تطلع من تحت وتنزل بانسيابية (فتح وإغلاق). */
export default function LeftoverSheet({ open, onClose, label, tall, children }: { open: boolean; onClose: () => void; label: string; tall?: boolean; children: React.ReactNode }) {
  const [shown, setShown] = useState(open);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (open) { setShown(true); setOut(false); return; }
    if (!shown) return;
    setOut(true);
    const t = setTimeout(() => { setShown(false); setOut(false); }, 240);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useBackClose(open, onClose);
  useEffect(() => {
    if (!shown) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => { document.documentElement.style.overflow = prev; window.removeEventListener('keydown', k); };
  }, [shown, onClose]);
  if (!shown) return null;
  return createPortal(
    <div className={out ? 'ls out' : 'ls'} role="dialog" aria-modal="true" aria-label={label} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .ls { position: fixed; inset: 0; z-index: 200; background: rgba(8, 24, 38, .45); display: flex; align-items: flex-end; justify-content: center; animation: lsFade .22s ease both; }
        .ls-b { position: relative; width: 100%; max-width: 640px; max-height: 92dvh; overflow-y: auto; overscroll-behavior: contain; background: var(--bg); border-radius: 22px 22px 0 0; padding: 8px 12px calc(20px + env(safe-area-inset-bottom)); animation: lsUp .3s cubic-bezier(.2,.8,.2,1) both; }
        .ls-b.tall { height: 92dvh; }
        .ls-g { width: 42px; height: 5px; border-radius: 5px; background: var(--line); margin: 0 auto 10px; }
        .ls-x { position: absolute; top: 10px; inset-inline-start: 12px; width: 34px; height: 34px; border-radius: 50%; border: 0; background: var(--card2); color: var(--ink2); font-size: 18px; line-height: 1; cursor: pointer; }
        .ls.out { animation: lsFadeOut .24s ease both; }
        .ls.out .ls-b { animation: lsDown .24s ease both; }
        @keyframes lsFade { from { opacity: 0; } }
        @keyframes lsFadeOut { to { opacity: 0; } }
        @keyframes lsUp { from { transform: translateY(100%); } }
        @keyframes lsDown { to { transform: translateY(100%); } }
        @media (prefers-reduced-motion: reduce) { .ls, .ls-b, .ls.out, .ls.out .ls-b { animation-duration: .01s; } }
      ` }} />
      <div className={tall ? 'ls-b tall' : 'ls-b'}>
        <div className="ls-g" />
        <button type="button" className="ls-x" aria-label="إغلاق" onClick={onClose}>×</button>
        {children}
      </div>
    </div>,
    document.body
  );
}
