import { PDFDocument } from 'pdf-lib';
import { compact } from './ranges';
import { PdfOpError, qpdf } from './qpdf';

async function run(args: string[], inputs: Record<string, Uint8Array>, what: string): Promise<Uint8Array> {
  const r = await qpdf(args, inputs, ['out.pdf']);
  const f = r.files['out.pdf'];
  if (!f) {
    const detail = r.err.split('\n').find((l) => l.trim()) ?? '';
    throw new PdfOpError(`${what} zlyhalo. ${detail}`.trim());
  }
  return f;
}

/** Ponechá iba uvedené strany v uvedenom poradí (zmazanie, preusporiadanie, extrakcia). */
export function keepPages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  if (!pages.length) throw new PdfOpError('Dokument musí mať aspoň jednu stranu.');
  return run(['/in.pdf', '--pages', '.', compact(pages), '--', '/out.pdf'], { 'in.pdf': bytes }, 'Úprava strán');
}

export function rotatePages(bytes: Uint8Array, pages: number[], delta: 90 | 180 | 270): Promise<Uint8Array> {
  const sign = delta === 270 ? '-90' : `+${delta}`;
  return run([`--rotate=${sign}:${compact([...pages].sort((a, b) => a - b))}`, '/in.pdf', '/out.pdf'], { 'in.pdf': bytes }, 'Otočenie');
}

export async function insertBlank(bytes: Uint8Array, after: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const refIdx = Math.min(Math.max(after, 1), doc.getPageCount()) - 1;
  const { width, height } = doc.getPage(refIdx).getSize();
  doc.insertPage(after, [width, height]);
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}

export interface MergeItem {
  name: string;
  bytes: Uint8Array;
  /** Strany (1-based) v požadovanom poradí; prázdne = všetky. */
  pages?: number[];
  password?: string;
}

export async function mergeFiles(items: MergeItem[]): Promise<Uint8Array> {
  if (items.length < 2) throw new PdfOpError('Na zlúčenie treba aspoň dva súbory.');
  const inputs: Record<string, Uint8Array> = {};
  const args: string[] = ['--empty', '--pages'];
  items.forEach((it, i) => {
    inputs[`f${i}.pdf`] = it.bytes;
    args.push(`/f${i}.pdf`);
    if (it.password) args.push(`--password=${it.password}`);
    args.push(it.pages && it.pages.length ? compact(it.pages) : '1-z');
  });
  args.push('--', '/out.pdf');
  return run(args, inputs, 'Zlúčenie');
}

export interface SplitPart {
  name: string;
  bytes: Uint8Array;
}

export async function splitByRanges(bytes: Uint8Array, base: string, groups: number[][]): Promise<SplitPart[]> {
  const out: SplitPart[] = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const label = g.length === 1 ? `strana-${g[0]}` : `strany-${g[0]}-${g[g.length - 1]}`;
    out.push({ name: `${base}_${String(i + 1).padStart(2, '0')}_${label}.pdf`, bytes: await keepPages(bytes, g) });
  }
  return out;
}

export function groupsOfN(total: number, n: number): number[][] {
  const g: number[][] = [];
  for (let s = 1; s <= total; s += n) g.push(Array.from({ length: Math.min(n, total - s + 1) }, (_, i) => s + i));
  return g;
}
