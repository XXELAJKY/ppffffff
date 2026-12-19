import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PDFDocument, PDFName, PDFString, PDFArray, PDFDict, degrees } from 'pdf-lib';
import { embedUnicodeFont } from './fonts';

const base = () => import.meta.env.BASE_URL + 'ocr/';

export const OCR_LANGS: [string, string][] = [
  ['slk+eng', 'Slovenčina + angličtina'],
  ['ces+eng', 'Čeština + angličtina'],
  ['slk+ces+eng', 'Slovenčina + čeština + angličtina'],
  ['eng', 'Angličtina'],
  ['slk', 'Slovenčina'],
  ['ces', 'Čeština'],
];

interface Word {
  text: string;
  /** základná čiara: začiatok a koniec v súradniciach PDF */
  x1: number; y1: number; x2: number; y2: number;
  /** výška riadku v bodoch PDF */
  h: number;
}

function abs(u: string) {
  return new URL(u, window.location.href).href;
}

/** Rozpoznanie textu na vybraných stranách. Vráti PDF s neviditeľnou textovou vrstvou. */
export async function ocrPdf(
  doc: PDFDocumentProxy,
  bytes: Uint8Array,
  pages: number[],
  lang: string,
  dpi: number,
  onProgress: (done: number, total: number, info: string) => void,
  cancelled: () => boolean,
): Promise<{ bytes: Uint8Array; words: number; skipped: number }> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang.split('+'), 1, {
    workerPath: abs(base() + 'worker.min.js'),
    corePath: abs(base() + 'core'),
    langPath: abs(base() + 'lang'),
    gzip: true,
    workerBlobURL: false,
  });
  const found = new Map<number, Word[]>();
  try {
    for (let i = 0; i < pages.length; i++) {
      if (cancelled()) throw new Error('Rozpoznávanie bolo zrušené.');
      const n = pages[i];
      onProgress(i, pages.length, `Strana ${n}: príprava obrazu…`);
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: dpi / 72 });
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(vp.width);
      cv.height = Math.ceil(vp.height);
      const g = cv.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvas: cv, canvasContext: g, viewport: vp }).promise;
      onProgress(i, pages.length, `Strana ${n}: rozpoznávanie…`);
      const res = await worker.recognize(cv, {}, { blocks: true });
      const words: Word[] = [];
      // Text sa zapisuje po riadkoch (nie po slovách), aby sa dal ďalej upravovať a exportovať ako súvislý text.
      // Veľká medzera (stĺpce, tabuľky) riadok rozdelí na samostatné úseky.
      for (const b of res.data.blocks ?? [])
        for (const p of b.paragraphs)
          for (const l of p.lines) {
            const ws = l.words.filter((w) => w.text.trim() && w.confidence >= 20);
            if (!ws.length) continue;
            const hs = ws.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, c) => a - c);
            const hpx = hs[Math.floor(hs.length / 2)];
            const bl = l.baseline as { x0: number; y0: number; x1: number; y1: number; has_baseline?: boolean } | undefined;
            const useBl = !!bl && bl.has_baseline !== false && bl.x1 > bl.x0;
            const baseAt = (x: number, fallback: number) => (useBl && bl ? bl.y0 + ((bl.y1 - bl.y0) * (x - bl.x0)) / (bl.x1 - bl.x0) : fallback);
            let seg: typeof ws = [];
            const flush = () => {
              if (!seg.length) return;
              const f = seg[0].bbox;
              const e = seg[seg.length - 1].bbox;
              const [ax, ay] = vp.convertToPdfPoint(f.x0, baseAt(f.x0, f.y1));
              const [bx, by] = vp.convertToPdfPoint(e.x1, baseAt(e.x1, e.y1));
              words.push({ text: seg.map((w) => w.text.trim()).join(' '), x1: ax, y1: ay, x2: bx, y2: by, h: (hpx * 72) / dpi });
              seg = [];
            };
            for (const w of ws) {
              const prev = seg[seg.length - 1];
              if (prev && w.bbox.x0 - prev.bbox.x1 > hpx * 3) flush();
              seg.push(w);
            }
            flush();
          }
      found.set(n, words);
      cv.width = cv.height = 0;
      onProgress(i + 1, pages.length, `Strana ${n}: hotovo (${words.length} riadkov)`);
    }
  } finally {
    await worker.terminate();
  }

  const out = await PDFDocument.load(bytes, { updateMetadata: false });
  const font = await embedUnicodeFont(out);
  let total = 0;
  let skipped = 0;
  for (const [n, words] of found) {
    const page = out.getPage(n - 1);
    const lines: string[] = ['q', 'BT', '3 Tr'];
    for (const w of words) {
      const size = Math.max(4, Math.min(w.h * 1.15, 200));
      let glyphs: string;
      let natural: number;
      try {
        natural = font.widthOfTextAtSize(w.text, size);
        glyphs = font.encodeText(w.text).toString();
      } catch {
        skipped++;
        continue;
      }
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const len = Math.hypot(dx, dy);
      if (!len || !natural) continue;
      let ang = Math.atan2(dy, dx);
      if (Math.abs(ang) < 0.01) ang = 0; // takmer vodorovný riadok zarovnáme, aby sa dal upravovať klikom
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const tz = Math.max(10, Math.min(1000, (len / natural) * 100));
      lines.push(`${tz.toFixed(1)} Tz ${c.toFixed(5)} ${s.toFixed(5)} ${(-s).toFixed(5)} ${c.toFixed(5)} ${w.x1.toFixed(2)} ${w.y1.toFixed(2)} Tm /OcrF ${size.toFixed(2)} Tf ${glyphs} Tj`);
      total += w.text.split(" ").length;
    }
    lines.push('ET', 'Q');
    const ctx = out.context;
    const stream = ctx.register(ctx.flateStream(lines.join('\n')));
    let res = page.node.Resources();
    if (!res) {
      res = ctx.obj({}) as PDFDict;
      page.node.set(PDFName.of('Resources'), res);
    }
    let fonts = res.lookupMaybe(PDFName.of('Font'), PDFDict);
    if (!fonts) {
      fonts = ctx.obj({}) as PDFDict;
      res.set(PDFName.of('Font'), fonts);
    }
    fonts.set(PDFName.of('OcrF'), font.ref);
    // nový prúd pridáme ako posledný obsah strany
    const cur = page.node.get(PDFName.of('Contents'));
    const arr = ctx.obj([]) as PDFArray;
    arr.push(ctx.register(ctx.flateStream('q')));
    const resolved = page.node.lookup(PDFName.of('Contents'));
    if (resolved instanceof PDFArray) for (let i = 0; i < resolved.size(); i++) arr.push(resolved.get(i));
    else if (cur) arr.push(cur);
    // pôvodný obsah je obalený q/Q, aby sa nezdedil jeho stav grafiky
    arr.push(ctx.register(ctx.flateStream('Q')));
    arr.push(stream);
    page.node.set(PDFName.of('Contents'), arr);
    void PDFString;
    void degrees;
  }
  return { bytes: await out.save({ useObjectStreams: false, updateFieldAppearances: false }), words: total, skipped };
}
