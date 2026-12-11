import fs from 'node:fs';
import path from 'node:path';

// Turns a mark's stored word position ("page:line:segment:index") into the
// actual QCF glyph for that word, by reading the mushaf page JSON that the
// client already uses to draw the page. Page JSON is small and cached in
// memory so repeated resolutions in one request stay cheap.

type Seg = { codes: string[]; endMarker?: boolean; endCode?: string };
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

export type ResolvedWord = { page: number; code: string } | null;

export function resolveWord(ref: string | null | undefined): ResolvedWord {
  if (!ref || typeof ref !== 'string') return null;
  const parts = ref.split(':').map((x) => Number(x));
  if (parts.length < 4 || parts.some((x) => !Number.isFinite(x))) return null;
  const [p, l, s, i] = parts;
  const page = readPage(p);
  if (!page) return null;
  const line = page.lines.find((x) => x.lineNumber === l);
  const seg = line?.segments?.[s];
  if (!seg) return null;
  // The end marker (ayah number) is stored at codes.length; a mark on it is
  // really a whole-ayah mark, so we treat it the same as no word.
  const code = i < seg.codes.length ? seg.codes[i] : null;
  if (!code) return null;
  return { page: p, code };
}
