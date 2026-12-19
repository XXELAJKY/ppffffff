import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PDFDocument, rgb } from 'pdf-lib';
import { embedUnicodeFont } from './fonts';
import { findMarks, redact, type Mark } from './redact';

export interface ReplaceItem extends Mark {
  newText: string;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Pripraví nahradenia: každé slovo obsahujúce hľadaný text sa nahradí slovom s upraveným textom. */
export async function planReplace(
  doc: PDFDocumentProxy,
  find: string,
  repl: string,
  caseSensitive: boolean,
  onlyPage: number | null,
  onProgress?: (n: number) => void,
): Promise<{ items: ReplaceItem[]; skipped: number }> {
  const marks = await findMarks(doc, find, caseSensitive, onProgress);
  const re = new RegExp(escapeRe(find), caseSensitive ? 'g' : 'gi');
  const items: ReplaceItem[] = [];
  let skipped = 0;
  for (const m of marks) {
    if (onlyPage && m.page !== onlyPage) continue;
    if (m.angled || m.x === undefined || m.size === undefined) {
      skipped++;
      continue;
    }
    items.push({ ...m, newText: (m.label ?? '').replace(re, () => repl) });
  }
  return { items, skipped };
}

/**
 * Nahradí text. V režime „iba prekryť“ sa pôvodný text prekryje bielym obdĺžnikom (zostáva v súbore).
 * V režime „natrvalo“ sa strana premení na obrázok bez pôvodného textu a nový text sa pridá nad ňu.
 */
export async function applyReplace(
  doc: PDFDocumentProxy,
  bytes: Uint8Array,
  items: ReplaceItem[],
  permanent: boolean,
  dpi: number,
  onProgress: (done: number, total: number) => void,
): Promise<{ bytes: Uint8Array; overflow: number }> {
  let src = bytes;
  if (permanent) src = await redact(doc, bytes, items.map((i) => ({ ...i, fill: '#fff' })), { dpi, stripMetadata: false }, onProgress);
  const out = await PDFDocument.load(src, { updateMetadata: false });
  const font = await embedUnicodeFont(out);
  let overflow = 0;
  for (const it of items) {
    const page = out.getPage(it.page - 1);
    const [x1, y1, x2, y2] = it.rect;
    if (!permanent) page.drawRectangle({ x: x1, y: y1, width: x2 - x1, height: y2 - y1, color: rgb(1, 1, 1), borderWidth: 0 });
    let size = Math.max(4, (it.size ?? 10) * 0.98);
    const natural = font.widthOfTextAtSize(it.newText, size);
    const room = it.width ?? natural;
    if (natural > room) {
      const k = Math.max(0.65, room / natural);
      size *= k;
      if (font.widthOfTextAtSize(it.newText, size) > room * 1.02) overflow++;
    }
    page.drawText(it.newText, { x: it.x!, y: it.y!, size, font, color: rgb(0, 0, 0) });
  }
  return { bytes: await out.save({ useObjectStreams: false, updateFieldAppearances: false }), overflow };
}
