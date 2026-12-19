// Skopíruje dátové súbory pdf.js (fonty, CMap, ICC, wasm) do public/pdfjs,
// aby aplikácia fungovala úplne offline.
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
const src = 'node_modules/pdfjs-dist';
const dst = 'public/pdfjs';
if (existsSync(dst)) rmSync(dst, { recursive: true });
mkdirSync(dst, { recursive: true });
for (const d of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) cpSync(`${src}/${d}`, `${dst}/${d}`, { recursive: true });
console.log('pdf.js assets copied to', dst);
