import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';

const cache = new Map<string, Promise<Uint8Array>>();

function load(name: string): Promise<Uint8Array> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(import.meta.env.BASE_URL + 'fonts/' + name).then(async (r) => {
      if (!r.ok) throw new Error('Písmo sa nepodarilo načítať: ' + name);
      return new Uint8Array(await r.arrayBuffer());
    });
    cache.set(name, p);
  }
  return p;
}

/** Vloží do dokumentu písmo DejaVu Sans (úplná podpora slovenčiny a češtiny). */
export async function embedUnicodeFont(doc: PDFDocument, bold = false): Promise<PDFFont> {
  doc.registerFontkit(fontkit);
  return doc.embedFont(await load(bold ? 'DejaVuSans-Bold.ttf' : 'DejaVuSans.ttf'), { subset: true });
}
