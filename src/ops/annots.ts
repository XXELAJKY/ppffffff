import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  PDFRef,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { embedUnicodeFont } from './fonts';

export type RGB = [number, number, number];

export type NewAnnot =
  | { type: 'highlight' | 'underline' | 'strike'; page: number; quads: number[][]; color: RGB; author: string; text?: string }
  | { type: 'ink'; page: number; strokes: number[][]; color: RGB; width: number; author: string; text?: string }
  | { type: 'note'; page: number; x: number; y: number; text: string; color: RGB; author: string }
  | { type: 'freetext'; page: number; rect: [number, number, number, number]; text: string; size: number; color: RGB; author: string };

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();
const rgb = (c: RGB) => c.map(n).join(' ');

function pdfDate(d = new Date()): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const w of para.split(' ')) {
      const t = cur ? cur + ' ' + w : w;
      if (cur && font.widthOfTextAtSize(t, size) > width) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    lines.push(cur);
  }
  return lines;
}

function bbox(pts: number[], pad = 0): [number, number, number, number] {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x1 = Math.min(x1, pts[i]); x2 = Math.max(x2, pts[i]);
    y1 = Math.min(y1, pts[i + 1]); y2 = Math.max(y2, pts[i + 1]);
  }
  return [x1 - pad, y1 - pad, x2 + pad, y2 + pad];
}

function form(doc: PDFDocument, box: number[], content: string, resources?: Record<string, unknown>): PDFRef {
  const stream = doc.context.stream(content, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: box,
    ...(resources ? { Resources: resources } : {}),
  } as never);
  return doc.context.register(stream);
}

function base(doc: PDFDocument, a: NewAnnot, subtype: string, rect: number[], ap: PDFRef, extra: Record<string, unknown> = {}): PDFDict {
  return doc.context.obj({
    Type: 'Annot',
    Subtype: subtype,
    Rect: rect,
    F: 4,
    C: a.color,
    T: PDFHexString.fromText(a.author || 'Používateľ'),
    M: PDFHexString.fromText(pdfDate()),
    CreationDate: PDFHexString.fromText(pdfDate()),
    AP: { N: ap },
    ...('text' in a && a.text && a.type !== 'note' && a.type !== 'freetext' ? { Contents: PDFHexString.fromText(a.text) } : {}),
    ...extra,
  } as never) as unknown as PDFDict;
}

/** Pridá do dokumentu nové anotácie (s vlastným vzhľadom, takže ich zobrazí aj Acrobat či Náhľad). */
export async function addAnnotations(bytes: Uint8Array, list: NewAnnot[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  let font: PDFFont | null = null;
  const gs = doc.context.register(doc.context.obj({ Type: 'ExtGState', BM: 'Multiply', ca: 1, CA: 1 } as never));
  const pages = doc.getPages();

  for (const a of list) {
    const page: PDFPage = pages[a.page];
    if (!page) continue;
    let dict: PDFDict;

    if (a.type === 'ink') {
      const all = a.strokes.flat();
      const box = bbox(all, a.width + 1);
      let c = `${rgb(a.color)} RG ${n(a.width)} w 1 J 1 j\n`;
      for (const s of a.strokes) {
        c += `${n(s[0])} ${n(s[1])} m\n`;
        if (s.length === 2) c += `${n(s[0])} ${n(s[1])} l\n`;
        for (let i = 2; i < s.length; i += 2) c += `${n(s[i])} ${n(s[i + 1])} l\n`;
        c += 'S\n';
      }
      const ap = form(doc, box, c);
      dict = base(doc, a, 'Ink', box, ap, { InkList: a.strokes, BS: { W: a.width }, CA: 1 });
    } else if (a.type === 'note') {
      const rect = [a.x, a.y - 20, a.x + 20, a.y];
      const c = `1 0.88 0.2 rg 0 0 20 20 re f 0.45 0.33 0 RG 0.8 w 0.4 0.4 19.2 19.2 re S 4 14 m 16 14 l S 4 10 m 16 10 l S 4 6 m 12 6 l S`;
      const ap = form(doc, [0, 0, 20, 20], c);
      dict = base(doc, a, 'Text', rect, ap, {
        Contents: PDFHexString.fromText(a.text),
        Name: 'Comment',
        F: 28,
        Open: false,
      });
      dict.set(PDFName.of('C'), doc.context.obj([1, 0.88, 0.2]));
    } else if (a.type === 'freetext') {
      font ??= await embedUnicodeFont(doc);
      const [x1, y1, x2, y2] = a.rect;
      const w = x2 - x1;
      const h = y2 - y1;
      const pad = 3;
      const lines = wrap(a.text, font, a.size, w - 2 * pad);
      let c = `${rgb([1, 1, 0.85])} rg 0 0 ${n(w)} ${n(h)} re f ${rgb(a.color)} RG 0.6 w 0.3 0.3 ${n(w - 0.6)} ${n(h - 0.6)} re S\nBT ${rgb(a.color)} rg\n`;
      let y = h - pad - a.size * 0.92;
      for (const line of lines) {
        c += `1 0 0 1 ${n(pad)} ${n(y)} Tm /F0 ${n(a.size)} Tf ${font.encodeText(line)} Tj\n`;
        y -= a.size * 1.2;
      }
      c += 'ET';
      const ap = form(doc, [0, 0, w, h], c, { Font: { F0: font.ref } });
      dict = base(doc, a, 'FreeText', [x1, y1, x2, y2], ap, {
        Contents: PDFHexString.fromText(a.text),
      });
      dict.set(PDFName.of('DA'), PDFString.of(`/Helv ${n(a.size)} Tf ${rgb(a.color)} rg`));
    } else {
      const all = a.quads.flat();
      const box = bbox(all, 1);
      let c = '';
      for (const q of a.quads) {
        // q = [x1,y1 (vľavo hore), x2,y2 (vpravo hore), x3,y3 (vľavo dole), x4,y4 (vpravo dole)]
        const [x1, y1, x2, , x3, y3] = q;
        if (a.type === 'highlight') c += `${rgb(a.color)} rg ${n(x3)} ${n(y3)} ${n(x2 - x1)} ${n(y1 - y3)} re f\n`;
        else {
          const yy = a.type === 'underline' ? y3 + (y1 - y3) * 0.08 : y3 + (y1 - y3) * 0.38;
          c += `${rgb(a.color)} RG ${n(Math.max(0.6, (y1 - y3) * 0.07))} w ${n(x1)} ${n(yy)} m ${n(x2)} ${n(yy)} l S\n`;
        }
      }
      const content = a.type === 'highlight' ? `/GS0 gs\n${c}` : c;
      const ap = form(doc, box, content, a.type === 'highlight' ? { ExtGState: { GS0: gs } } : undefined);
      const subtype = a.type === 'highlight' ? 'Highlight' : a.type === 'underline' ? 'Underline' : 'StrikeOut';
      dict = base(doc, a, subtype, box, ap, { QuadPoints: all, CA: 1 });
    }
    const ref = doc.context.register(dict);
    page.node.addAnnot(ref);
  }
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}

function annotsOf(_doc: PDFDocument, page: PDFPage): PDFArray | undefined {
  const a = page.node.Annots();
  return a ?? undefined;
}

/** Odstráni anotáciu podľa čísla objektu. */
export async function removeAnnotation(bytes: Uint8Array, objectNumber: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  for (const page of doc.getPages()) {
    const arr = annotsOf(doc, page);
    if (!arr) continue;
    for (let i = arr.size() - 1; i >= 0; i--) {
      const r = arr.get(i);
      if (r instanceof PDFRef && r.objectNumber === objectNumber) {
        arr.remove(i);
        doc.context.delete(r);
      }
    }
  }
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}

/** Zmení text poznámky (anotácia typu Text). */
export async function setAnnotationText(bytes: Uint8Array, objectNumber: number, text: string): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const d = doc.context.lookup(PDFRef.of(objectNumber, 0));
  if (d instanceof PDFDict) {
    d.set(PDFName.of('Contents'), PDFHexString.fromText(text));
    d.set(PDFName.of('M'), PDFHexString.fromText(pdfDate()));
  }
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}

