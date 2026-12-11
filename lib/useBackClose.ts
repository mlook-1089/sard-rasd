'use client';
import { useEffect, useRef } from 'react';

// Gives a window or view that opens over the page (a report, a student's detail) its own step
// in the browser history, so the phone's back button closes just that one and returns to what
// was under it. Nested ones stack: each keeps its id in history.state.__bk, and on popstate
// only the ones whose id is gone close. Closing it from the page removes its step again.
// Next's own keys in history.state are kept, or its router would reload on back.
export function useBackClose(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const id = Math.random().toString(36).slice(2);
    const st = window.history.state || {};
    const stack: string[] = Array.isArray(st.__bk) ? st.__bk : [];
    try { window.history.pushState({ ...st, __bk: [...stack, id] }, ''); } catch { return; }
    const has = () => { const s = window.history.state?.__bk; return Array.isArray(s) && s.includes(id); };
    const onPop = () => { if (!has()) closeRef.current(); };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      const s = window.history.state?.__bk;
      if (Array.isArray(s) && s[s.length - 1] === id) window.history.back();
    };
  }, [open]);
}
