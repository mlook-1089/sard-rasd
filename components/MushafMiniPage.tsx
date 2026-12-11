'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { surahInfo } from '@/lib/surahInfo';

// A read-only copy of a mushaf page (same QCF page font as the mushaf screen), sized to its box.
// Used as the preview of the mushaf on the recording screen.

type Seg = { codes: string[]; endMarker: boolean; endCode: string };
type Line = { lineNumber: number; kind?: 'title' | 'bism'; surah?: number; name?: string; center?: boolean; segments?: Seg[] };
type Page = { pageNumber: number; lines: Line[] };

const qcfFamily = (p: number) => `QCF4_P${String(p).padStart(3, '0')}`;
const qcfUrl = (p: number) => `https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4/woff2/p${p}.woff2`;
const BISM = ['ﱁ', 'ﱂ', 'ﱃ', 'ﱄ'];
const pages = new Map<number, Page>();

function loadFont(p: number): Promise<void> {
  const fam = qcfFamily(p);
  if (!document.querySelector(`style[data-qcf-page="${p}"]`)) {
    const st = document.createElement('style');
    st.setAttribute('data-qcf-page', String(p));
    st.textContent = `@font-face{font-family:"${fam}";src:url("${qcfUrl(p)}") format("woff2");font-display:block;}`;
    document.head.appendChild(st);
  }
  return document.fonts.load(`40px "${fam}"`).then(() => {});
}

async function loadPage(p: number): Promise<Page> {
  const hit = pages.get(p);
  if (hit) return hit;
  const r = await fetch(`/data/mushaf/page-${p}.json`);
  if (!r.ok) throw new Error('page');
  const d: Page = await r.json();
  pages.set(p, d);
  return d;
}

// Font size already worked out per page and box width, so coming back to the screen shows the page at once.
const sizes = new Map<string, number>();

export default function MushafMiniPage({ pageNumber, className, onReady }: { pageNumber: number; className?: string; onReady?: () => void }) {
  const [page, setPage] = useState<Page | null>(() => pages.get(pageNumber) ?? null);
  const [fs, setFs] = useState<number | null>(null);
  const [fontsIn, setFontsIn] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    let alive = true;
    Promise.all([loadPage(pageNumber), loadFont(pageNumber), loadFont(1)])
      .then(([p]) => { if (alive) { setPage((cur) => (cur?.pageNumber === p.pageNumber ? cur : p)); setFontsIn(true); } })
      .catch(() => { readyRef.current?.(); });
    return () => { alive = false; };
  }, [pageNumber]);

  // First pass renders each line at its natural width; then the font is sized so the widest line fills the box.
  useLayoutEffect(() => {
    if (!page || fs !== null) return;
    const box = boxRef.current;
    if (!box || !fontsIn) return;
    const key = `${page.pageNumber}:${box.clientWidth}`;
    let size = sizes.get(key);
    if (size === undefined) {
      const lines = Array.from(box.querySelectorAll<HTMLElement>('.mm-l'));
      const widest = Math.max(1, ...lines.map((l) => l.scrollWidth));
      size = Math.floor((20 * (box.clientWidth - 2) / widest) * 100) / 100;
      sizes.set(key, size);
    }
    setFs(size);
  }, [page, fs, fontsIn]);

  useEffect(() => { if (fs !== null) readyRef.current?.(); }, [fs]);

  const measuring = fs === null;
  const size = fs ?? 20;
  return (
    <div ref={boxRef} className={`mm${className ? ` ${className}` : ''}`} dir="rtl" style={{ fontSize: size, lineHeight: `${size * 1.72}px` }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .mm { color: #1f1a10; }
        .mm-l { display: flex; justify-content: space-between; white-space: nowrap; }
        .mm-l > span { font-family: inherit !important; }
        .mm-l.c { justify-content: center; gap: .25em; }
        .mm.measuring .mm-l { justify-content: flex-start; width: max-content; }
        .mm-t { --c: .55em; margin: .15em 1px; height: 1.6em; padding: 1.5px; box-sizing: border-box; background: #A6832B;
          clip-path: polygon(var(--c) 0, calc(100% - var(--c)) 0, 100% var(--c), 100% calc(100% - var(--c)), calc(100% - var(--c)) 100%, var(--c) 100%, 0 calc(100% - var(--c)), 0 var(--c)); }
        .mm-t > div { height: 100%; box-sizing: border-box; padding: 2px 0; background: #FBF6E9;
          clip-path: polygon(calc(var(--c) - 1px) 0, calc(100% - var(--c) + 1px) 0, 100% calc(var(--c) - 1px), 100% calc(100% - var(--c) + 1px), calc(100% - var(--c) + 1px) 100%, calc(var(--c) - 1px) 100%, 0 calc(100% - var(--c) + 1px), 0 calc(var(--c) - 1px)); }
        .mm-t > div > div { height: 100%; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; padding: 0 .8em;
          border-top: 1px dashed rgba(166,131,43,.7); border-bottom: 1px dashed rgba(166,131,43,.7); line-height: 1; }
        .mm-t b { font-family: 'Amiri', 'IBM Plex Sans Arabic', serif; font-size: .78em; font-weight: 800; color: #3d2f0d; }
        .mm-t span { width: 4.6em; font-family: 'IBM Plex Sans Arabic', sans-serif; font-size: .5em; font-weight: 600; color: #7A6431; }
        .mm-t span:last-child { text-align: left; }
      ` }} />
      {!page ? null : (
        <div className={measuring ? 'mm measuring' : undefined} style={{ opacity: measuring ? 0 : 1, transition: 'opacity .25s ease' }}>
          {page.lines.map((line) => {
            if (line.kind === 'title') {
              const info = surahInfo(line.surah);
              return (
                <div key={line.lineNumber} className="mm-t"><div><div>
                  <span>{info?.ayahs}</span><b>سورة {line.name}</b><span>{info?.place}</span>
                </div></div></div>
              );
            }
            if (line.kind === 'bism') {
              return <div key={line.lineNumber} className="mm-l c" style={{ fontFamily: `"${qcfFamily(1)}"` }}>{BISM.map((g) => <span key={g}>{g}</span>)}</div>;
            }
            const words = (line.segments || []).flatMap((s) => (s.endMarker && s.endCode ? [...s.codes, s.endCode] : s.codes));
            return (
              <div key={line.lineNumber} className={`mm-l${line.center ? ' c' : ''}`} style={{ fontFamily: `"${qcfFamily(page.pageNumber)}"` }}>
                {words.map((w, i) => <span key={i}>{w}</span>)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
