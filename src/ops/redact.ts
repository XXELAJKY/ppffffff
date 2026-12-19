import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef } from 'pdf-lib';
import { qpdf, optimize, PdfOpError } from './qpdf';

export interface Mark {
  /** strana od 1 */
  page: number;
  /** obdĺžnik v súradniciach PDF: x1,y1,x2,y2 */
  rect: [number, number, number, number];
  label?: string;
  /** údaje o pôvodnom texte (pre nahradenie): začiatok základnej čiary, veľkosť písma a šírka v bodoch */
  x?: number;
  y?: number;
  size?: number;
  width?: number;
  angled?: boolean;
  /** farba zakrytia, predvolene čierna */
  fill?: string;
}

/** Nájde text vo všetkých stranách a vráti obdĺžniky na zakrytie (vždy po celých slovách, s malou rezervou). */
export async function findMarks(doc: PDFDocumentProxy, query: string, caseSensitive: boolean, onProgress?: (n: number) => void): Promise<Mark[]> {
  const q = caseSensitive ? query : query.toLocaleLowerCase();
  const res: Mark[] = [];
  if (!q.trim()) return res;
  const mc = document.createElement('canvas').getContext('2d')!;
  type Item = { str: string; transform: number[]; width: number; height: number; fontName: string };
  for (let n = 1; n <= doc.numPages; n++) {
    onProgress?.(n);
    const page = await doc.getPage(n);
    let tc = await page.getTextContent();
    const hit = (tc.items as Item[]).some((it) => it.str && (caseSensitive ? it.str : it.str.toLocaleLowerCase()).includes(q));
    if (!hit) continue;
    // Vykreslenie v malom mierke načíta písma strany, aby sa šírky znakov dali presne zmerať.
    try {
      const vp = page.getViewport({ scale: 0.1 });
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.ceil(vp.width));
      cv.height = Math.max(1, Math.ceil(vp.height));
      await page.render({ canvas: cv, canvasContext: cv.getContext('2d')!, viewport: vp }).promise;
      tc = await page.getTextContent();
    } catch {
      /* použijú sa náhradné písma */
    }
    for (const it of tc.items as Item[]) {
      if (!it.str) continue;
      const s = caseSensitive ? it.str : it.str.toLocaleLowerCase();
      const fam = (tc.styles as Record<string, { fontFamily: string }>)[it.fontName]?.fontFamily ?? 'sans-serif';
      mc.font = `100px ${fam}`;
      const full = mc.measureText(it.str).width || 1;
      let from = 0;
      for (;;) {
        const i = s.indexOf(q, from);
        if (i < 0) break;
        from = i + Math.max(1, q.length);
        let a = i;
        let b = i + q.length;
        while (a > 0 && !/\s/.test(it.str[a - 1])) a--;
        while (b < it.str.length && !/\s/.test(it.str[b])) b++;
        const t1 = mc.measureText(it.str.slice(0, a)).width / full;
        const t2 = mc.measureText(it.str.slice(0, b)).width / full;
        const [ta, tb, tc2, td, te, tf] = it.transform;
        const ln = Math.hypot(ta, tb) || 1;
        const ux = ta / ln;
        const uy = tb / ln;
        const W = it.width;
        const m = Math.hypot(tc2, td) * 0.12; // rezerva
        const along = (t: number, k: number) => [te + ux * (W * t + k * m), tf + uy * (W * t + k * m)];
        const [p1x, p1y] = along(t1, -1);
        const [p2x, p2y] = along(t2, 1);
        const xs = [p1x, p2x, p1x + tc2 * 1.05, p2x + tc2 * 1.05, p1x - tc2 * 0.3, p2x - tc2 * 0.3];
        const ys = [p1y, p2y, p1y + td * 1.05, p2y + td * 1.05, p1y - td * 0.3, p2y - td * 0.3];
        res.push({
          page: n,
          rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
          label: it.str.slice(a, b),
          x: p1x - ux * m,
          y: p1y - uy * m,
          size: Math.hypot(tc2, td),
          width: Math.hypot(p2x - p1x, p2y - p1y) - 2 * m,
          angled: Math.abs(uy) > 0.01 || Math.abs(tc2) > 0.01,
        });
      }
    }
  }
  return res;
}

/**
 * Trvalá redakcia: strany s označením sa vykreslia ako obrázok, označené miesta sa zamažú
 * a pôvodný obsah (text, vektory, obrázky, anotácie, polia) sa zo strany odstráni.
 * Neoznačené strany ostávajú nedotknuté. Na konci sa dokument prepíše tak, aby v ňom
 * nezostali nijaké nepoužité objekty (pôvodné prúdy obsahu).
 */
export async function redact(
  doc: PDFDocumentProxy,
  bytes: Uint8Array,
  marks: Mark[],
  opts: { dpi: number; stripMetadata: boolean },
  onProgress: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const pages = [...new Set(marks.map((m) => m.page))].sort((a, b) => a - b);
  const out = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = out.context;
  const dropped = new Set<PDFRef>();
  for (let i = 0; i < pages.length; i++) {
    onProgress(i, pages.length);
    const n = pages[i];
    const pg = await doc.getPage(n);
    const vp = pg.getViewport({ scale: opts.dpi / 72, rotation: 0 });
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(vp.width);
    cv.height = Math.ceil(vp.height);
    const g = cv.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvas: cv, canvasContext: g, viewport: vp }).promise;
    for (const m of marks.filter((x) => x.page === n)) {
      g.fillStyle = m.fill ?? '#000';
      const [x1, y1, x2, y2] = m.rect;
      const [ax, ay] = vp.convertToViewportPoint(x1, y1);
      const [bx, by] = vp.convertToViewportPoint(x2, y2);
      g.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    }
    const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new PdfOpError('Obrázok strany sa nepodarilo vytvoriť.'))), 'image/jpeg', 0.9));
    cv.width = cv.height = 0;
    const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const page = out.getPage(n - 1);
    const box = page.getCropBox();
    const an = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (an) for (let k = 0; k < an.size(); k++) { const r = an.get(k); if (r instanceof PDFRef) dropped.add(r); }
    page.node.delete(PDFName.of('Annots'));
    page.node.delete(PDFName.of('AA'));
    page.node.delete(PDFName.of('Thumb'));
    page.node.delete(PDFName.of('StructParents'));
    page.node.set(PDFName.of('Resources'), ctx.obj({ XObject: { Im0: img.ref } }));
    page.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(`q ${box.width} 0 0 ${box.height} ${box.x} ${box.y} cm /Im0 Do Q`)));
  }
  onProgress(pages.length, pages.length);
  // polia formulára zo zakrytých strán (aj ich hodnoty) sa z dokumentu odstránia
  const acro = out.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const fields = acro?.lookupMaybe(PDFName.of('Fields'), PDFArray);
  if (acro && fields && dropped.size) {
    const droppedTags = new Set([...dropped].map((r) => r.tag));
    const uses = (f: PDFDict | undefined): boolean => {
      if (!f) return false;
      const kids = f.lookupMaybe(PDFName.of('Kids'), PDFArray);
      if (!kids) return false;
      for (let k = 0; k < kids.size(); k++) {
        const r = kids.get(k);
        if (r instanceof PDFRef && (droppedTags.has(r.tag) || uses(ctx.lookupMaybe(r, PDFDict)))) return true;
      }
      return false;
    };
    const keep = ctx.obj([]) as PDFArray;
    for (let k = 0; k < fields.size(); k++) {
      const r = fields.get(k);
      if (r instanceof PDFRef && !droppedTags.has(r.tag) && !uses(ctx.lookupMaybe(r, PDFDict))) keep.push(r);
    }
    acro.set(PDFName.of('Fields'), keep);
  }
  // záložky a pomenované ciele môžu prezrádzať text, preto sa odstránia aj ich názvy
  if (opts.stripMetadata) {
    out.setTitle('');
    out.setAuthor('');
    out.setSubject('');
    out.setKeywords([]);
    out.setProducer('Via.Imagia PDF ProViewer');
    out.setCreator('');
    out.catalog.delete(PDFName.of('Metadata'));
  }
  out.catalog.delete(PDFName.of('PieceInfo'));
  const saved = await out.save({ useObjectStreams: false, updateFieldAppearances: false });
  // prepis cez qpdf zahodí nedosiahnuteľné objekty (pôvodný obsah strán)
  const r = await qpdf(['--object-streams=generate', '/in.pdf', '/out.pdf'], { 'in.pdf': saved }, ['out.pdf']);
  return r.files['out.pdf'] ?? (await optimize(saved));
}
