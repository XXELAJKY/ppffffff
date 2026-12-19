import { PDFDocument, PDFName, PDFBool } from 'pdf-lib';
import { embedUnicodeFont } from './fonts';

export type FieldKind = 'text' | 'check';

/** Pridá do strany nové vyplniteľné pole (textové alebo zaškrtávacie). */
export async function addField(
  bytes: Uint8Array,
  o: { kind: FieldKind; page: number; rect: [number, number, number, number] },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = doc.getForm();
  const page = doc.getPage(o.page);
  const existing = new Set(form.getFields().map((f) => f.getName()));
  let i = 1;
  const base = o.kind === 'text' ? 'Text' : 'Zaskrtavacie';
  while (existing.has(`${base}${i}`)) i++;
  const name = `${base}${i}`;
  const [x1, y1, x2, y2] = o.rect;
  if (o.kind === 'text') {
    const f = form.createTextField(name);
    const font = await embedUnicodeFont(doc);
    f.addToPage(page, { x: x1, y: y1, width: x2 - x1, height: y2 - y1, font, borderWidth: 1 });
    f.setFontSize(0);
    f.updateAppearances(font);
  } else {
    const f = form.createCheckBox(name);
    const s = Math.min(x2 - x1, y2 - y1);
    f.addToPage(page, { x: x1, y: y1, width: s, height: s, borderWidth: 1 });
  }
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}

/** Zploští formulár: hodnoty polí sa stanú pevným obsahom strán. */
export async function flattenForm(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = doc.getForm();
  const font = await embedUnicodeFont(doc);
  try {
    form.updateFieldAppearances(font);
  } catch {
    /* niektoré polia nemusia podporovať aktualizáciu vzhľadu */
  }
  form.flatten();
  return doc.save({ updateFieldAppearances: false });
}

/** Vymaže hodnoty všetkých polí formulára. */
export async function clearForm(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = doc.getForm();
  const { PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup } = await import('pdf-lib');
  for (const f of form.getFields()) {
    try {
      if (f instanceof PDFTextField) f.setText('');
      else if (f instanceof PDFCheckBox) f.uncheck();
      else if (f instanceof PDFDropdown || f instanceof PDFOptionList) f.clear();
      else if (f instanceof PDFRadioGroup) f.clear();
    } catch {
      /* pole sa preskočí */
    }
  }
  doc.catalog.lookup(PDFName.of('AcroForm') as never);
  void PDFBool;
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}
