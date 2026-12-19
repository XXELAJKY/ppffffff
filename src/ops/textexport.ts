import type { PDFDocumentProxy } from 'pdfjs-dist';
import { zipSync, strToU8 } from 'fflate';

interface Line { text: string; size: number; y: number; x: number }
export interface Para { text: string; size: number }

/** Riadky strany zostavené z textovej vrstvy (aj z vrstvy po OCR). Otočený text sa preskočí. */
async function pageLines(doc: PDFDocumentProxy, n: number): Promise<Line[]> {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  const items: { s: string; x: number; y: number; w: number; size: number }[] = [];
  for (const it of tc.items as { str?: string; transform: number[]; width: number }[]) {
    if (!it.str || !it.str.trim()) continue;
    const [a, b, c, d, e, f] = it.transform;
    if (Math.abs(b) > Math.abs(a) || Math.abs(c) > Math.abs(d)) continue;
    items.push({ s: it.str, x: e, y: f, w: it.width, size: Math.hypot(c, d) || 10 });
  }
  items.sort((p, q) => q.y - p.y || p.x - q.x);
  const rows: (typeof items)[] = [];
  for (const it of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - it.y) < Math.min(row[0].size, it.size) * 0.5) row.push(it);
    else rows.push([it]);
  }
  return rows.map((row) => {
    row.sort((p, q) => p.x - q.x);
    let text = '';
    let end = -Infinity;
    for (const it of row) {
      if (text && !/\s$/.test(text) && !/^\s/.test(it.s) && it.x - end > it.size * 0.15) text += ' ';
      text += it.s;
      end = it.x + it.w;
    }
    const size = row.reduce((m, it) => Math.max(m, it.size), 0);
    return { text: text.replace(/\s+/g, ' ').trim(), size, y: row[0].y, x: row[0].x };
  });
}

/** Odseky strany: riadky blízko seba s rovnakou veľkosťou písma sa spoja. */
export async function pageParagraphs(doc: PDFDocumentProxy, n: number): Promise<Para[]> {
  const lines = await pageLines(doc, n);
  const out: Para[] = [];
  let prev: Line | null = null;
  for (const l of lines) {
    const last = out[out.length - 1];
    const close = prev && prev.y - l.y < Math.max(prev.size, l.size) * 1.75;
    const same = prev && Math.abs(prev.size - l.size) <= Math.max(prev.size, l.size) * 0.15;
    if (last && close && same) {
      // rozdelené slovo na konci riadka: „zmlu-“ + „va“ → „zmluva“
      if (/[\p{L}]-$/u.test(last.text) && /^\p{Ll}/u.test(l.text)) last.text = last.text.slice(0, -1) + l.text;
      else last.text += ' ' + l.text;
    } else out.push({ text: l.text, size: l.size });
    prev = l;
  }
  return out;
}

async function allParagraphs(doc: PDFDocumentProxy, onProgress?: (n: number, total: number) => void) {
  const pages: Para[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onProgress?.(n, doc.numPages);
    pages.push(await pageParagraphs(doc, n));
  }
  if (!pages.some((p) => p.length)) throw new Error('Dokument neobsahuje text. Ak ide o sken, najprv spustite OCR (záložka OCR).');
  return pages;
}

/** Text dokumentu ako obyčajný text (UTF-8). Strany oddelí prázdnym riadkom a značkou strany. */
export async function exportTxt(doc: PDFDocumentProxy, onProgress?: (n: number, total: number) => void): Promise<Uint8Array> {
  const pages = await allParagraphs(doc, onProgress);
  const parts = pages.map((p, i) => (pages.length > 1 ? `--- Strana ${i + 1} ---\n\n` : '') + p.map((x) => x.text).join('\n\n'));
  // BOM, aby Poznámkový blok vo Windows správne zobrazil diakritiku
  return strToU8('\uFEFF' + parts.join('\n\n\n').replace(/\n/g, '\r\n') + '\r\n');
}

function xml(s: string) {
  return s
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Text dokumentu ako dokument Word (.docx), ktorý sa dá ďalej voľne upravovať. Obrázky a rozloženie sa neprenášajú. */
export async function exportDocx(doc: PDFDocumentProxy, title: string, onProgress?: (n: number, total: number) => void): Promise<Uint8Array> {
  const pages = await allParagraphs(doc, onProgress);
  const sizes = pages.flat().map((p) => p.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 11;
  const k = 11 / body; // bežný text dostane 11 bodov, nadpisy pomerne väčšie
  const paras: string[] = [];
  pages.forEach((p, i) => {
    if (i > 0) paras.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    for (const x of p) {
      const pt = Math.max(8, Math.min(28, Math.round(x.size * k * 2) / 2));
      const head = x.size > body * 1.25;
      const rpr = `<w:rPr>${head ? '<w:b/>' : ''}<w:sz w:val="${pt * 2}"/><w:szCs w:val="${pt * 2}"/></w:rPr>`;
      paras.push(`<w:p><w:pPr><w:spacing w:after="${head ? 160 : 120}"/></w:pPr><w:r>${rpr}<w:t xml:space="preserve">${xml(x.text)}</w:t></w:r></w:p>`);
    }
  });
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${ns}><w:body>${paras.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="sk-SK"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(title)}</dc:title><dc:creator>Via.Imagia PDF ProViewer</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(styles),
    'docProps/core.xml': strToU8(core),
  };
  return zipSync(files, { level: 6 });
}
