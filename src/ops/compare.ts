import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface PageDiff {
  page: number;
  /** strana existuje v oboch dokumentoch */
  inBoth: boolean;
  added: string[];
  removed: string[];
  /** podiel odlišných pixelov (0 až 1) */
  visual: number;
}

async function words(doc: PDFDocumentProxy, n: number): Promise<string[]> {
  if (n > doc.numPages) return [];
  const tc = await (await doc.getPage(n)).getTextContent();
  return (tc.items as { str: string }[]).map((i) => i.str).join(' ').split(/\s+/).filter(Boolean);
}

/** Rozdiel slov (najdlhšia spoločná podposloupnosť). */
export function diffWords(a: string[], b: string[]): { added: string[]; removed: string[] } {
  const n = a.length;
  const m = b.length;
  if (n * m > 4_000_000) {
    const sa = new Set(a);
    const sb = new Set(b);
    return { removed: a.filter((x) => !sb.has(x)), added: b.filter((x) => !sa.has(x)) };
  }
  const w = m + 1;
  const dp = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
  const removed: string[] = [];
  const added: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) removed.push(a[i++]);
    else added.push(b[j++]);
  }
  while (i < n) removed.push(a[i++]);
  while (j < m) added.push(b[j++]);
  return { added, removed };
}

async function raster(doc: PDFDocumentProxy, n: number, w: number, h: number): Promise<ImageData | null> {
  if (n > doc.numPages) return null;
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const k = Math.min(w / base.width, h / base.height);
  const vp = page.getViewport({ scale: k });
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.translate((w - vp.width) / 2, (h - vp.height) / 2);
  await page.render({ canvas: cv, canvasContext: g, viewport: vp }).promise;
  const d = g.getImageData(0, 0, w, h);
  cv.width = cv.height = 0;
  return d;
}

const SIZE: [number, number] = [595, 842];
const SIZE_L: [number, number] = [842, 595];

async function dims(doc: PDFDocumentProxy, n: number): Promise<[number, number]> {
  const v = (await doc.getPage(Math.min(n, doc.numPages))).getViewport({ scale: 1 });
  return v.width > v.height ? SIZE_L : SIZE;
}

export async function comparePage(a: PDFDocumentProxy, b: PDFDocumentProxy, n: number): Promise<PageDiff & { image?: ImageData }> {
  const inBoth = n <= a.numPages && n <= b.numPages;
  const [wa, wb] = await Promise.all([words(a, n), words(b, n)]);
  const d = diffWords(wa, wb);
  const [w, h] = await dims(n <= a.numPages ? a : b, n);
  const [ia, ib] = await Promise.all([raster(a, n, w, h), raster(b, n, w, h)]);
  let diff = 0;
  let image: ImageData | undefined;
  if (ia && ib) {
    image = new ImageData(w, h);
    for (let p = 0; p < w * h; p++) {
      const o = p * 4;
      const la = (ia.data[o] + ia.data[o + 1] + ia.data[o + 2]) / 3;
      const lb = (ib.data[o] + ib.data[o + 1] + ib.data[o + 2]) / 3;
      if (Math.abs(la - lb) > 40) {
        diff++;
        // červená: je len v prvom dokumente, modrá: len v druhom
        const only1 = la < lb;
        image.data[o] = only1 ? 220 : 30;
        image.data[o + 1] = 40;
        image.data[o + 2] = only1 ? 40 : 220;
        image.data[o + 3] = 255;
      } else {
        const v = 255 - (255 - Math.min(la, lb)) * 0.35;
        image.data[o] = image.data[o + 1] = image.data[o + 2] = v;
        image.data[o + 3] = 255;
      }
    }
  } else diff = 1 * w * h;
  return { page: n, inBoth, added: d.added, removed: d.removed, visual: diff / (w * h), image };
}
