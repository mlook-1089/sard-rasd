'use client';
import { useEffect, useState } from 'react';

// Shows the exact Qur’an word a mistake landed on, in that page’s mushaf font.
// `code` is the single-word glyph from the page JSON, `page` is its page number;
// the QCF font for that page is loaded once per client and reused across marks.

const loaded = new Set<number>();

function qcfFamily(p: number): string {
  return `QCF4_P${String(p).padStart(3, '0')}`;
}

function loadFont(p: number) {
  if (loaded.has(p)) return;
  loaded.add(p);
  const fam = qcfFamily(p);
  if (typeof document === 'undefined') return;
  if (document.querySelector(`style[data-qcf-page="${p}"]`)) return;
  const url = `https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4/woff2/p${p}.woff2`;
  const st = document.createElement('style');
  st.setAttribute('data-qcf-page', String(p));
  st.textContent = `@font-face{font-family:"${fam}";src:url("${url}") format("woff2");font-display:swap;}`;
  document.head.appendChild(st);
}

export default function MarkWordChip({ page, code }: { page: number; code: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadFont(page);
    if (typeof document !== 'undefined' && (document as any).fonts?.load) {
      (document as any).fonts.load(`28px "${qcfFamily(page)}"`).then(() => setReady(true)).catch(() => setReady(true));
    } else {
      setReady(true);
    }
  }, [page]);
  return (
    <span
      style={{
        display: 'inline-block',
        minWidth: 56,
        padding: '2px 12px 4px',
        borderRadius: 10,
        background: '#FBF6E9',
        border: '1px solid #E8DDBF',
        color: '#1f1a10',
        fontFamily: `"${qcfFamily(page)}"`,
        fontSize: 28,
        lineHeight: 1.4,
        textAlign: 'center',
        verticalAlign: 'middle',
        opacity: ready ? 1 : 0.6,
        transition: 'opacity .2s ease'
      }}
    >
      {code}
    </span>
  );
}
