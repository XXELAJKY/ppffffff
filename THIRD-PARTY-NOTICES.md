# Použité komponenty a ich licencie

Aplikácia Via.Imagia PDF ProViewer je postavená na týchto komponentoch. Všetky majú povolnú licenciu, ktorá dovoľuje použitie a šírenie bez zverejnenia zdrojového kódu aplikácie. Žiadny komponent nemá licenciu AGPL ani GPL (knižnica node-forge je duálna a používa sa podľa licencie BSD-3-Clause).

| Komponent | Na čo slúži | Licencia |
|---|---|---|
| pdf.js (Mozilla) | vykresľovanie strán, text, formuláre | Apache-2.0 |
| pdf-lib a @pdf-lib/fontkit | anotácie, polia formulára, vkladanie obrázkov, podpisové polia, text | MIT |
| qpdf (cez @neslinesli93/qpdf-wasm) | zlúčenie, rozdelenie, šifrovanie AES-256, optimalizácia | Apache-2.0 (qpdf), ISC (obal) |
| node-forge | digitálny podpis PKCS#7, čítanie certifikátov PKCS#12 | BSD-3-Clause |
| tesseract.js, tesseract.js-core, tessdata (eng, slk, ces) | OCR | Apache-2.0 |
| fflate | balenie súborov ZIP | MIT |
| DejaVu Sans | písmo s úplnou diakritikou pre vkladaný text | Bitstream Vera / DejaVu (voľná licencia) |
| React, React DOM | používateľské rozhranie | MIT |
| Tauri a jeho pluginy | desktopový obal pre Windows a macOS | MIT alebo Apache-2.0 |
| Vite, TypeScript | zostavenie | MIT, Apache-2.0 |

Plné znenia licencií sú súčasťou balíkov v `node_modules` (po `npm ci`) a pri Rust knižniciach v ich repozitároch.
