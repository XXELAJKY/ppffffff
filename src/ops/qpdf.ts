import createModule from '@neslinesli93/qpdf-wasm';

const wasmUrl = import.meta.env.BASE_URL + 'qpdf/qpdf.wasm';

export interface QpdfResult {
  code: number;
  out: string;
  err: string;
  files: Record<string, Uint8Array>;
}

/** Spustí QPDF (WebAssembly). Vstupy a výstupy sú súbory vo virtuálnom disku, napr. „/in.pdf“. */
export async function qpdf(
  args: string[],
  inputs: Record<string, Uint8Array>,
  outputs: string[] = [],
): Promise<QpdfResult> {
  const out: string[] = [];
  const err: string[] = [];
  const q = (await createModule({
    locateFile: () => wasmUrl,
    noInitialRun: true,
    print: (s: string) => out.push(s),
    printErr: (s: string) => err.push(s),
  } as never)) as unknown as {
    callMain(a: string[]): number;
    FS: { writeFile(p: string, d: Uint8Array): void; readFile(p: string): Uint8Array };
  };
  for (const [n, d] of Object.entries(inputs)) q.FS.writeFile('/' + n, d);
  let code: number;
  try {
    code = q.callMain(args);
  } catch (e) {
    code = typeof (e as { status?: number })?.status === 'number' ? (e as { status: number }).status : 99;
    err.push(String(e));
  }
  const files: Record<string, Uint8Array> = {};
  if (code === 0 || code === 3) {
    for (const o of outputs) {
      try {
        files[o] = q.FS.readFile('/' + o);
      } catch {
        /* výstup nevznikol */
      }
    }
  }
  return { code, out: out.join('\n'), err: err.join('\n'), files };
}

export class PdfOpError extends Error {}

function fail(r: QpdfResult, what: string): never {
  const detail = r.err.split('\n').find((l) => l.trim()) ?? '';
  if (/invalid password/i.test(r.err)) throw new PdfOpError('Nesprávne heslo.');
  throw new PdfOpError(`${what} zlyhalo. ${detail}`.trim());
}

/**
 * Zistí, či je dokument šifrovaný, aj keď sa otvorí bez hesla (len heslo vlastníka a obmedzenia úprav).
 * Rozhoduje slovník /Encrypt v trailri súboru. (Predtým sa používalo `qpdf --show-encryption`, ktoré
 * pri súbore s obmedzeniami bez hesla na otvorenie skončí úspešne, takže sa takýto súbor nedešifroval.)
 */
export async function isEncrypted(bytes: Uint8Array): Promise<boolean> {
  const { PDFDocument } = await import('pdf-lib');
  try {
    return (await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true })).isEncrypted;
  } catch {
    // súbor, ktorý pdf-lib nevie načítať: rozhodne QPDF (2 = nedá sa otvoriť bez hesla)
    const r = await qpdf(['--show-encryption', '/in.pdf'], { 'in.pdf': bytes });
    return r.code === 2;
  }
}

export async function decrypt(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const r = await qpdf([`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf'], { 'in.pdf': bytes }, ['out.pdf']);
  if (!r.files['out.pdf']) fail(r, 'Dešifrovanie');
  return r.files['out.pdf'];
}

export interface Restrictions {
  print: boolean;
  copy: boolean;
  modify: boolean;
}

export async function encrypt(
  bytes: Uint8Array,
  userPassword: string,
  ownerPassword: string,
  res: Restrictions = { print: true, copy: true, modify: true },
): Promise<Uint8Array> {
  const args = [
    '--encrypt',
    `--user-password=${userPassword}`,
    `--owner-password=${ownerPassword || userPassword}`,
    '--bits=256',
    `--print=${res.print ? 'full' : 'none'}`,
    `--extract=${res.copy ? 'y' : 'n'}`,
    `--modify=${res.modify ? 'all' : 'none'}`,
    '--',
    '/in.pdf',
    '/out.pdf',
  ];
  const r = await qpdf(args, { 'in.pdf': bytes }, ['out.pdf']);
  if (!r.files['out.pdf']) fail(r, 'Šifrovanie');
  return r.files['out.pdf'];
}

export async function optimize(bytes: Uint8Array): Promise<Uint8Array> {
  const r = await qpdf(
    ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '/in.pdf', '/out.pdf'],
    { 'in.pdf': bytes },
    ['out.pdf'],
  );
  if (!r.files['out.pdf']) fail(r, 'Optimalizácia');
  return r.files['out.pdf'];
}

export async function pageCount(bytes: Uint8Array, password?: string): Promise<number> {
  let src = bytes;
  if (password !== undefined) {
    const r = await qpdf([`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf'], { 'in.pdf': bytes }, ['out.pdf']);
    if (!r.files['out.pdf']) fail(r, 'Zistenie počtu strán');
    src = r.files['out.pdf'];
  }
  const { PDFDocument } = await import('pdf-lib');
  try {
    return (await PDFDocument.load(src, { updateMetadata: false, ignoreEncryption: true })).getPageCount();
  } catch {
    throw new PdfOpError('Zistenie počtu strán zlyhalo.');
  }
}
