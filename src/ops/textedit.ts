import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PDFDocument, PDFArray, PDFName, PDFRawStream, PDFRef, decodePDFRawStream, rgb } from 'pdf-lib';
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
  if (!permanent) {
    const byPage = new Map<number, ReplaceItem[]>();
    for (const it of items) byPage.set(it.page, [...(byPage.get(it.page) ?? []), it]);
    for (const [n, list] of byPage) dropOcrLines(out, n, list);
  }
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

/**
 * Neviditeľný text po OCR je v samostatnom prúde obsahu (písmo /OcrF), jeden riadok = jeden príkaz Tj.
 * Pri úprave sa pôvodný riadok z tejto vrstvy odstráni, aby hľadanie, kopírovanie a export do Wordu
 * obsahovali len nový text (obraz skenu sa prekryje ako pri bežnom PDF).
 */
function dropOcrLines(out: PDFDocument, n: number, items: ReplaceItem[]) {
  const page = out.getPage(n - 1);
  const ctx = out.context;
  const contents = page.node.lookup(PDFName.of('Contents'));
  const refs: PDFRef[] = [];
  if (contents instanceof PDFArray) for (let i = 0; i < contents.size(); i++) { const r = contents.get(i); if (r instanceof PDFRef) refs.push(r); }
  else { const r = page.node.get(PDFName.of('Contents')); if (r instanceof PDFRef) refs.push(r); }
  for (const ref of refs) {
    const st = ctx.lookup(ref);
    if (!(st instanceof PDFRawStream)) continue;
    let text: string;
    try {
      text = new TextDecoder('latin1').decode(decodePDFRawStream(st).decode());
    } catch {
      continue;
    }
    if (!text.includes('/OcrF')) continue;
    const lines = text.split('\n');
    const keep = lines.filter((l) => {
      const m = / (-?[\d.]+) (-?[\d.]+) Tm \/OcrF /.exec(l);
      if (!m) return true;
      const x = parseFloat(m[1]);
      const y = parseFloat(m[2]);
      return !items.some((it) => Math.abs(it.x! - x) < 0.5 && Math.abs(it.y! - y) < 0.5);
    });
    if (keep.length !== lines.length) ctx.assign(ref, ctx.flateStream(keep.join('\n')));
  }
}

const itemCache = new WeakMap<PDFDocumentProxy, Map<number, ReplaceItem[]>>();

/** Textové položky strany (celé riadky/úseky) ako obdĺžniky pre úpravu klikom. Otočený text sa preskočí. */
export async function textItems(doc: PDFDocumentProxy, n: number): Promise<ReplaceItem[]> {
  let m = itemCache.get(doc);
  if (!m) itemCache.set(doc, (m = new Map()));
  const hit = m.get(n);
  if (hit) return hit;
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  const out: ReplaceItem[] = [];
  for (const it of tc.items as { str: string; transform: number[]; width: number }[]) {
    if (!it.str || !it.str.trim()) continue;
    const [a, b, c, d, e, f] = it.transform;
    if (Math.abs(b) > a * 0.02 || Math.abs(c) > Math.abs(d) * 0.02 || a <= 0) continue;
    const size = Math.hypot(c, d) || 10;
    const W = it.width;
    out.push({
      page: n,
      rect: [e - size * 0.05, f - size * 0.3, e + W + size * 0.05, f + size * 1.05],
      label: it.str,
      newText: it.str,
      x: e,
      y: f,
      size,
      width: W,
    });
  }
  m.set(n, out);
  return out;
}

/** Textová položka pod bodom (súradnice PDF), najmenšia ak sa prekrývajú. */
export async function textItemAt(doc: PDFDocumentProxy, n: number, px: number, py: number): Promise<ReplaceItem | null> {
  let best: ReplaceItem | null = null;
  let bestA = Infinity;
  for (const it of await textItems(doc, n)) {
    const [x1, y1, x2, y2] = it.rect;
    if (px < x1 || px > x2 || py < y1 || py > y2) continue;
    const area = (x2 - x1) * (y2 - y1);
    if (area < bestA) { best = it; bestA = area; }
  }
  return best;
}
