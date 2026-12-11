import fs from 'node:fs';
import path from 'node:path';

// Turns a mark's stored word position ("page:line:segment:index") into a short
// window of the ayah around that word — a few words before and after, with the
// target word tagged — so the student sees the mistake in context rather than
// a single word floating on its own. Uses the same mushaf page JSON the client
// draws from; files are cached in memory for the request.

type Seg = { surah?: number; ayah?: number; codes: string[]; endMarker?: boolean; endCode?: string };
type Line = { lineNumber: number; segments?: Seg[]; kind?: string };
type Page = { pageNumber: number; lines: Line[] };

const pageCache = new Map<number, Page | null>();

function readPage(pageNumber: number): Page | null {
  if (pageCache.has(pageNumber)) return pageCache.get(pageNumber) ?? null;
  try {
    const p = path.join(process.cwd(), 'public', 'data', 'mushaf', `page-${pageNumber}.json`);
    const raw = fs.readFileSync(p, 'utf8');
    const data = JSON.parse(raw) as Page;
    pageCache.set(pageNumber, data);
    return data;
  } catch {
    pageCache.set(pageNumber, null);
    return null;
  }
}

export type WordGlyph = {
  page: number;
  code: string;
  isMark: boolean;
  isEnd: boolean; // ayah end marker
};

export type MarkContext = {
  words: WordGlyph[];
  surah: number;
  ayah: number;
  truncatedBefore: boolean;
  truncatedAfter: boolean;
};

// Shows this many words before and after the marked one, so the context is
// enough to recognise the place without turning long ayahs into walls of text.
const WORDS_BEFORE = 4;
const WORDS_AFTER = 3;

export function resolveMarkContext(ref: string | null | undefined): MarkContext | null {
  if (!ref || typeof ref !== 'string') return null;
  const parts = ref.split(':').map((x) => Number(x));
  if (parts.length < 4 || parts.some((x) => !Number.isFinite(x))) return null;
  const [p, l, s, i] = parts;

  const page = readPage(p);
  if (!page) return null;
  const line = page.lines.find((x) => x.lineNumber === l);
  const targetSeg = line?.segments?.[s];
  if (!targetSeg || targetSeg.surah == null || targetSeg.ayah == null) return null;
  const surah = targetSeg.surah;
  const ayah = targetSeg.ayah;

  // Collect every word belonging to this (surah, ayah) on the page, in order.
  // Each word remembers whether it is the one that was marked.
  const all: WordGlyph[] = [];
  let targetIdx = -1;
  for (const ln of page.lines) {
    if (!ln.segments) continue;
    for (let si = 0; si < ln.segments.length; si++) {
      const seg = ln.segments[si];
      if (seg.surah !== surah || seg.ayah !== ayah) continue;
      for (let wi = 0; wi < seg.codes.length; wi++) {
        const isMark = ln.lineNumber === l && si === s && wi === i;
        if (isMark) targetIdx = all.length;
        all.push({ page: p, code: seg.codes[wi], isMark, isEnd: false });
      }
      if (seg.endMarker && seg.endCode) {
        all.push({ page: p, code: seg.endCode, isMark: false, isEnd: true });
      }
    }
  }

  if (all.length === 0 || targetIdx < 0) return null;

  // Window the ayah around the marked word; keep the ayah-end marker when it's near.
  const from = Math.max(0, targetIdx - WORDS_BEFORE);
  // Stop at the first word past the window's tail; if the end marker is next, let it in.
  let to = Math.min(all.length, targetIdx + WORDS_AFTER + 1);
  if (to < all.length && all[to].isEnd) to++;

  return {
    words: all.slice(from, to),
    surah,
    ayah,
    truncatedBefore: from > 0,
    truncatedAfter: to < all.length
  };
}
