'use client';
import { useEffect, useState } from 'react';

// Shows a short window of the ayah around a mistake, in the page's QCF mushaf
// font, with the exact word highlighted — so the student reads the mistake in
// its context instead of a single floating word.

type Word = { page: number; code: string; isMark: boolean; isEnd: boolean };

const loaded = new Set<number>();

function qcfFamily(p: number): string {
  return `QCF4_P${String(p).padStart(3, '0')}`;
}

function loadFont(p: number): Promise<void> {
  const fam = qcfFamily(p);
  if (typeof document === 'undefined') return Promise.resolve();
  if (!document.querySelector(`style[data-qcf-page="${p}"]`)) {
    const url = `https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4/woff2/p${p}.woff2`;
    const st = document.createElement('style');
    st.setAttribute('data-qcf-page', String(p));
    st.textContent = `@font-face{font-family:"${fam}";src:url("${url}") format("woff2");font-display:swap;}`;
    document.head.appendChild(st);
  }
  if (loaded.has(p)) return Promise.resolve();
  const d: any = (document as any).fonts;
  if (!d?.load) return Promise.resolve();
  return d.load(`28px "${fam}"`).then(() => { loaded.add(p); }, () => { loaded.add(p); });
}

export default function MarkWordChip({
  words,
  kind,
  truncatedBefore,
  truncatedAfter
}: {
  words: Word[];
  kind: 'error' | 'alert';
  truncatedBefore?: boolean;
  truncatedAfter?: boolean;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const pages = Array.from(new Set(words.map((w) => w.page)));
    Promise.all(pages.map(loadFont)).then(() => setReady(true));
  }, [words]);

  const markBg = kind === 'error' ? 'rgba(248, 113, 113, .28)' : 'rgba(250, 204, 21, .32)';
  const markRing = kind === 'error' ? '#B91C1C' : '#A16207';

  return (
    <span
      dir="rtl"
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '0.18em',
        padding: '6px 10px',
        borderRadius: 10,
        background: '#FBF6E9',
        border: '1px solid #E8DDBF',
        color: '#1f1a10',
        fontSize: 26,
        lineHeight: 1.55,
        opacity: ready ? 1 : 0.65,
        transition: 'opacity .2s ease'
      }}
    >
      {truncatedBefore && <span style={{ fontSize: 16, color: '#8c7a4a', fontWeight: 700 }}>…</span>}
      {words.map((w, i) => (
        <span
          key={i}
          style={{
            fontFamily: `"${qcfFamily(w.page)}"`,
            background: w.isMark ? markBg : 'transparent',
            color: w.isMark ? markRing : undefined,
            borderRadius: w.isMark ? 6 : 0,
            padding: w.isMark ? '0 4px' : 0,
            boxShadow: w.isMark ? `inset 0 -2px 0 ${markRing}` : undefined,
            fontWeight: w.isMark ? 700 : 400
          }}
        >
          {w.code}
        </span>
      ))}
      {truncatedAfter && <span style={{ fontSize: 16, color: '#8c7a4a', fontWeight: 700 }}>…</span>}
    </span>
  );
}
