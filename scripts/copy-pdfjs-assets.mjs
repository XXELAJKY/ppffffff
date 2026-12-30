// Skopíruje dátové súbory (pdf.js, QPDF, OCR, písma) do public/, aby aplikácia fungovala úplne offline.
import { cpSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';

const nm = 'node_modules';
const reset = (d) => { if (existsSync(d)) rmSync(d, { recursive: true }); mkdirSync(d, { recursive: true }); };

// pdf.js
reset('public/pdfjs');
for (const d of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) cpSync(`${nm}/pdfjs-dist/${d}`, `public/pdfjs/${d}`, { recursive: true });

// QPDF (šifrovanie, optimalizácia)
reset('public/qpdf');
cpSync(`${nm}/@neslinesli93/qpdf-wasm/dist/qpdf.wasm`, 'public/qpdf/qpdf.wasm');

// OCR (Tesseract): worker, jadro a jazykové modely (slovenčina, čeština, angličtina)
reset('public/ocr/core'); reset('public/ocr/lang');
cpSync(`${nm}/tesseract.js/dist/worker.min.js`, 'public/ocr/worker.min.js');
for (const f of readdirSync(`${nm}/tesseract.js-core`).filter((f) => f.endsWith('lstm.wasm.js') && !f.includes('relaxed') || f.includes('relaxedsimd-lstm.wasm.js'))) {
  cpSync(`${nm}/tesseract.js-core/${f}`, `public/ocr/core/${f}`);
}
for (const l of ['eng', 'slk', 'ces']) cpSync(`${nm}/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `public/ocr/lang/${l}.traineddata.gz`);

// Písmo s plnou podporou slovenčiny pre text vkladaný do PDF
reset('public/fonts');
cpSync(`${nm}/dejavu-fonts-ttf/ttf/DejaVuSans.ttf`, 'public/fonts/DejaVuSans.ttf');
cpSync(`${nm}/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf`, 'public/fonts/DejaVuSans-Bold.ttf');
// Pomocník (offline príručka): vygenerovaná stránka + snímky obrazovky
reset('public/help');
cpSync('docs/prirucka/pomocnik', 'public/help', { recursive: true });
cpSync('docs/prirucka/obrazky', 'public/help/obrazky', { recursive: true });
console.log('assets copied to public/');
