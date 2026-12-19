import type { PDFDocumentProxy } from 'pdfjs-dist';
import { nativePrint } from '../platform';

const DPI = 150;
let urls: string[] = [];

export function clearPrintRoot() {
  const root = document.getElementById('print-root');
  if (root) root.innerHTML = '';
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  document.getElementById('print-page-style')?.remove();
}

/**
 * Vykreslí strany do obrázkov v skrytom koreni, ktorý sa zobrazí iba pri tlači,
 * a potom otvorí tlačový dialóg. Obrázky (JPEG) šetria pamäť pri veľkých dokumentoch.
 */
export async function printDocument(
  doc: PDFDocumentProxy,
  onProgress: (done: number, total: number) => void,
  cancelled: () => boolean,
): Promise<boolean> {
  clearPrintRoot();
  const root = document.getElementById('print-root')!;
  const first = await doc.getPage(1);
  const v1 = first.getViewport({ scale: 1 });
  const style = document.createElement('style');
  style.id = 'print-page-style';
  style.textContent = `@page { size: ${v1.width}pt ${v1.height}pt; margin: 0 }`;
  document.head.appendChild(style);

  for (let n = 1; n <= doc.numPages; n++) {
    if (cancelled()) {
      clearPrintRoot();
      return false;
    }
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: DPI / 72 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    await page.render({ canvas, viewport: vp }).promise;
    const blob: Blob = await new Promise((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('Vykreslenie strany zlyhalo'))), 'image/jpeg', 0.9),
    );
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const img = new Image();
    img.src = url;
    const pt = page.getViewport({ scale: 1 });
    img.style.width = `${pt.width}pt`;
    img.style.height = `${pt.height}pt`;
    root.appendChild(img);
    canvas.width = canvas.height = 0;
    page.cleanup();
    onProgress(n, doc.numPages);
  }
  await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  window.addEventListener('afterprint', clearPrintRoot, { once: true });
  await nativePrint();
  return true;
}
