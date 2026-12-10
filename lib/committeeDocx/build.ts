import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { SPACER, TITLE, TABLE_OPEN, HEAD_ROW, ROW, AFTER_TABLE, BODY_SECT } from './fragments';

export type CommitteeSheet = {
  name: string;
  supervisor: string;
  rows: Array<{ name: string; circle: string; hizbs: number }>;
};

const TEMPLATE = path.join(process.cwd(), 'templates', 'committee-sheets.docx');

const xmlEsc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));

const fill = (tpl: string, vals: Record<string, string | number>) =>
  tpl.replace(/\{\{([A-Z]+)\}\}/g, (_, k) => (k in vals ? String(vals[k]) : `{{${k}}}`));

// Height (twips) the data rows may use on one page. Measured in Word: the table starts
// at 157.5pt, the body ends at 737pt (Letter, 55pt bottom margin for the supervisor
// footer), the header row takes 32.5pt → (737 − 157.5 − 32.5) × 20 ≈ 10940; keep some slack.
const TABLE_ROOM = 10700;

/** Pick the largest text size / cell padding at which the whole committee fits one page. */
function sizing(n: number) {
  const sizes = [10, 9.5, 9, 8.5, 8];
  const pads = [100, 80, 60, 40, 25, 15];
  for (const pt of sizes) {
    for (const m of pads) {
      const line = Math.round(pt * 1.5 * 20);
      const rowH = line + 2 * m + 20; // + borders
      if (n * rowH <= TABLE_ROOM) return { sz: Math.round(pt * 2), m, line };
    }
  }
  // Too many names for one page even at the smallest size: keep it readable and let
  // Word flow onto more pages (header row repeats, supervisor footer on every page).
  return { sz: 20, m: 100, line: 300 };
}

function amount(hizbs: number) {
  const j = hizbs / 2;
  return Number.isInteger(j) ? String(j) : j.toFixed(1);
}

function footerXml(rootOpen: string, supervisor: string) {
  const rPr = (color?: string) =>
    `<w:rPr><w:rFonts w:ascii="Cairo" w:eastAsia="Cairo" w:hAnsi="Cairo" w:cs="Cairo" /><w:b /><w:bCs />${color ? `<w:color w:val="${color}" />` : ''}<w:sz w:val="26" /><w:szCs w:val="26" /><w:rtl /></w:rPr>`;
  const name = supervisor.trim()
    ? `<w:r>${rPr()}<w:t xml:space="preserve">${xmlEsc(supervisor.trim())}</w:t></w:r>`
    : `<w:r>${rPr()}<w:t>..................................</w:t></w:r>`;
  return `${rootOpen}<w:p><w:pPr><w:bidi /><w:jc w:val="center" />${rPr()}</w:pPr><w:r>${rPr('17365D')}<w:t xml:space="preserve">مشرف اللجنة: </w:t></w:r>${name}</w:p></w:ftr>`;
}

export async function buildCommitteeDocx(sheets: CommitteeSheet[]): Promise<Buffer> {
  const zip = await JSZip.loadAsync(fs.readFileSync(TEMPLATE));
  const docTpl = await zip.file('word/document.xml')!.async('string');
  const ftrTpl = await zip.file('word/footer1.xml')!.async('string');
  const ftrOpen = ftrTpl.slice(0, ftrTpl.indexOf('>', ftrTpl.indexOf('<w:ftr')) + 1);
  let rels = await zip.file('word/_rels/document.xml.rels')!.async('string');
  let types = await zip.file('[Content_Types].xml')!.async('string');

  // Continuation pages (a committee too long for one page) get an empty header: the
  // template's logos are floating images and would sit on top of the table there.
  const hdrTpl = await zip.file('word/header1.xml')!.async('string');
  const hdrOpen = hdrTpl.slice(0, hdrTpl.indexOf('>', hdrTpl.indexOf('<w:hdr')) + 1);
  zip.file('word/header_blank.xml', `${hdrOpen}<w:p><w:pPr><w:bidi /></w:pPr></w:p></w:hdr>`);
  rels = rels.replace('</Relationships>',
    '<Relationship Id="rIdBlankHdr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header_blank.xml" /></Relationships>');
  types = types.replace('</Types>',
    '<Override PartName="/word/header_blank.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml" /></Types>');

  const list = sheets.length ? sheets : [{ name: '', supervisor: '', rows: [] }];
  const parts: string[] = [];

  list.forEach((c, i) => {
    const num = i + 1;
    const juz = c.rows.reduce((s, r) => s + r.hizbs, 0) / 2;
    const { sz, m, line } = sizing(c.rows.length);

    const rowsXml = c.rows
      .map((r) => fill(ROW, { AMT: amount(r.hizbs), CIRCLE: xmlEsc(r.circle || ''), NAME: xmlEsc(r.name), SZ: sz, M: m, LINE: line }))
      .join('');

    // one footer per committee so each page carries its own supervisor's name
    const fid = `rIdSupFtr${num}`;
    zip.file(`word/footer_c${num}.xml`, footerXml(ftrOpen, c.supervisor));
    rels = rels.replace('</Relationships>',
      `<Relationship Id="${fid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer_c${num}.xml" /></Relationships>`);
    types = types.replace('</Types>',
      `<Override PartName="/word/footer_c${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml" /></Types>`);

    const sect = BODY_SECT
      .replace(/<w:footerReference[^>]*\/>/g, '')
      .replace(/<w:headerReference w:type="default" r:id="[^"]*" \/>/, '<w:headerReference w:type="default" r:id="rIdBlankHdr" />')
      .replace(/(<w:headerReference w:type="first"[^>]*\/>)/, `$1<w:footerReference w:type="default" r:id="${fid}" /><w:footerReference w:type="first" r:id="${fid}" />`)
      .replace(/w:bottom="\d+"/, 'w:bottom="1100"')
      .replace(/w:footer="\d+"/, 'w:footer="420"')
      .replace('<w:pgSz', '<w:type w:val="nextPage" /><w:pgSz');

    parts.push(
      SPACER +
      fill(TITLE, { N: num, TITLE: `اللجنة رقم (${num})`, META: ` | الطلاب: ${c.rows.length} | مجموع الأجزاء: ${amount(juz * 2)}`, DOCPR: 9000 + num }) +
      TABLE_OPEN + HEAD_ROW + rowsXml + '</w:tbl>' +
      (i < list.length - 1 ? AFTER_TABLE.replace('</w:pPr>', `${sect}</w:pPr>`) : AFTER_TABLE + sect)
    );
  });

  zip.file('word/document.xml', docTpl.replace('{{BODY}}', parts.join('')));
  zip.file('word/_rels/document.xml.rels', rels);
  zip.file('[Content_Types].xml', types);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
