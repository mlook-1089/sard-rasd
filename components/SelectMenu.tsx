'use client';
import { useEffect, useRef, useState } from 'react';

// A small dropdown that matches the site (replaces the browser's native <select>).
export default function SelectMenu({
  value,
  options,
  onChange,
  placeholder = 'اختر…',
  disabled = false
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Fixed position so the menu is never clipped by a scrolling/overflow parent.
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxH: number } | null>(null);
  function toggle() {
    if (!open && ref.current) {
      const b = ref.current.getBoundingClientRect();
      // ما تطلع تحت الشاشة: أقصى ارتفاع = المساحة الباقية تحت الزر
      setPos({ top: b.bottom + 6, left: b.left, width: b.width, maxH: Math.max(160, Math.min(320, window.innerHeight - b.bottom - 16)) });
    }
    setOpen((v) => !v);
  }
  const ref = useRef<HTMLDivElement | null>(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | TouchEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('touchstart', away);
    window.addEventListener('keydown', key);
    // تمرير الصفحة يقفل القائمة، أما تمرير القائمة نفسها (لجان كثيرة) فلا
    const close = (e: Event) => {
      if (e.type === 'scroll' && e.target instanceof Node && ref.current?.contains(e.target)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); window.removeEventListener('keydown', key); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);

  return (
    <div className="sm" ref={ref}>
      <style dangerouslySetInnerHTML={{ __html: `
        .sm { position: relative; }
        .sm-b { width: 100%; height: 42px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 12px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); color: var(--ink); font-family: inherit; font-size: 14.5px; font-weight: 600; cursor: pointer; text-align: start; transition: border-color .2s, box-shadow .2s; }
        .sm-b.ph { color: var(--ink3); font-weight: 500; }
        .sm-b:disabled { opacity: .6; cursor: default; }
        .sm-b.open { border-color: var(--brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand) 12%, transparent); }
        .sm-b svg { flex-shrink: 0; color: var(--ink3); transition: transform .25s cubic-bezier(.2,.8,.2,1); }
        .sm-b.open svg { transform: rotate(180deg); }
        .sm-m { position: fixed; z-index: 80; max-height: 320px; overflow: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; background: var(--card); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 16px 34px -14px rgba(4,32,50,.35); padding: 4px; animation: smIn .2s cubic-bezier(.2,.8,.2,1); }
        @keyframes smIn { from { opacity: 0; transform: translateY(-6px) scale(.98); } to { opacity: 1; transform: none; } }
        .sm-o { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; border: 0; background: none; border-radius: 8px; padding: 10px 10px; font-family: inherit; font-size: 14.5px; color: var(--ink); text-align: start; cursor: pointer; transition: background .15s; }
        .sm-o:hover { background: var(--card2); }
        .sm-o.on { color: var(--brand-ink); font-weight: 800; background: color-mix(in srgb, var(--brand) 7%, transparent); }
        .sm-o.on::after { content: '✓'; font-size: 12px; }
        @media (prefers-reduced-motion: reduce) { .sm-m { animation: none; } }
      ` }} />
      <button type="button" disabled={disabled} className={`sm-b${current ? '' : ' ph'}${open ? ' open' : ''}`} onClick={toggle} aria-haspopup="listbox" aria-expanded={open}>
        <span>{current ? current.label : placeholder}</span>
        <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="sm-m" role="listbox" style={pos ? { top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxH } : undefined}>
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} className={`sm-o${o.value === value ? ' on' : ''}`} onClick={() => { onChange(o.value); setOpen(false); }}>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
