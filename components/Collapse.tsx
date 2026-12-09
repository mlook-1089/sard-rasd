'use client';
import { useEffect, useState } from 'react';

/** قسم ينطوي وينفتح بانسيابية، مطوي افتراضيًا، والجهاز يتذكر آخر حالة. */
export default function Collapse({ id, title, children }: { id: string; title: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(`sard_open_${id}`) === '1'); } catch {} }, [id]);
  const toggle = () => setOpen((v) => { try { localStorage.setItem(`sard_open_${id}`, v ? '0' : '1'); } catch {} return !v; });
  return (
    <div className={open ? 'cl open' : 'cl'}>
      <style dangerouslySetInnerHTML={{ __html: `
        .cl-h { width: 100%; display: flex; align-items: center; gap: 8px; border: 0; background: none; padding: 11px 14px; font-family: inherit; font-size: 14.5px; font-weight: 800; color: var(--ink); cursor: pointer; text-align: start; }
        .cl-h > span { flex: 1; min-width: 0; }
        .cl-h svg { flex-shrink: 0; color: var(--ink3); transition: transform .3s ease; }
        .cl.open .cl-h svg { transform: rotate(180deg); }
        .cl-b { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .32s ease; }
        .cl.open .cl-b { grid-template-rows: 1fr; }
        .cl-b > div { overflow: hidden; min-height: 0; }
      ` }} />
      <button type="button" className="cl-h" onClick={toggle} aria-expanded={open}>
        <span>{title}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div className="cl-b"><div>{children}</div></div>
    </div>
  );
}
