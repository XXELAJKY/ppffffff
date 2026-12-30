# Via.Imagia PDF Editor

Ľahká desktopová náhrada Adobe Acrobat Pro pre Windows a macOS. Všetko beží lokálne, žiadne dáta neopúšťajú počítač a program nepotrebuje internet ani účet.

Verzia **0.9.1**. Mimo rozsahu zostáva len tagovanie pre prístupnosť a validácia PDF/A.

**Používateľská príručka so snímkami obrazovky:** [docs/prirucka/PRIRUCKA.md](docs/prirucka/PRIRUCKA.md)

## Čo program vie

| Oblasť | Funkcie |
|---|---|
| Prehliadanie | otvorenie (tlačidlo, Ctrl/⌘+O, pretiahnutie, dvojklik), priblíženie, hľadanie, miniatúry, záložky, otočenie zobrazenia, tlač, vlastnosti, tmavý režim, dokumenty s heslom |
| Strany | otočiť, zmazať, vložiť prázdnu, zmeniť poradie ťahaním, extrahovať, rozdeliť (po N stranách, rozsahy, záložky), zlúčiť s výberom strán |
| Komentáre | zvýraznenie, podčiarknutie, prečiarknutie (voliteľne s komentárom), kreslenie, poznámka, textové pole; zoznam, pridanie/úprava komentárov a mazanie |
| Formuláre | vyplnenie textových polí, zaškrtávacích políčok a zoznamov, pridanie vlastných polí, vymazanie, zploštenie |
| Podpis | nakreslený podpis (čierny alebo modré pero, uložené podpisy ako v Náhľade na macOS) alebo obrázkový podpis, digitálny podpis certifikátom `.p12` / `.pfx` (viditeľný aj neviditeľný), overenie podpisov |
| Ochrana | heslo na otvorenie (AES-256), heslo vlastníka, obmedzenia tlače, kopírovania a úprav, odstránenie ochrany |
| Upraviť text | klik na text a prepísanie, aj po OCR; nájsť a nahradiť všade (obmedzená úprava, pozri nižšie) |
| Redakcia | trvalé zakrytie označených oblastí alebo nájdeného textu |
| OCR | rozpoznanie textu v skenoch (slovenčina, čeština, angličtina), offline; text sa zapíše po riadkoch a dá sa ďalej upravovať |
| Uložiť ako Word / text | text dokumentu (aj po OCR) ako `.docx` alebo `.txt` na voľnú úpravu, bez obrázkov a pôvodného rozloženia |
| Pomocník | príručka priamo v aplikácii: F1 alebo ikona ? otvorí kapitolu k aktuálnemu režimu vedľa dokumentu, s obsahom a hľadaním, offline |
| O programe | autor VIAIMAGIA.COM, vývoj s pomocou Claude AI (Anthropic), QR kód Buy Me a Coffee |
| Nástroje | porovnanie dvoch PDF, zmenšenie veľkosti, odstránenie metadát, export strán do PNG/JPG |
| Vzhľad | dizajn Via.Imagia: navy hlavička s logom, ikony, lišta nástrojov v jednom riadku, plávajúca navigácia strán a priblíženia, skrývateľný pravý panel, svetlé a tmavé rozhranie; druhá téma v štýle Microsoft 365 s pásom nástrojov (prepínač v hlavičke) |
| Firemná verzia | voliteľný priečinok `custom/` s témou, logom a údajmi do okna O programe; návod a vzor sú v [custom-example/](custom-example/README.md) |
| Všeobecne | späť/znova (Ctrl/⌘+Z, Ctrl/⌘+Y), uložiť (Ctrl/⌘+S), uložiť ako, ochrana pred stratou neuložených zmien |

## Technológia

Tauri 2 (Rust) + React 19 + TypeScript + Vite. Spracovanie PDF prebieha vo WebView na bajtoch dokumentu, bez natívnych knižníc pre každú platformu:

- **pdf.js**: vykresľovanie, text, formuláre (odchýlka od pôvodného návrhu, ktorý počítal s PDFium)
- **qpdf (WebAssembly)**: zlúčenie, rozdelenie, poradie strán, šifrovanie, optimalizácia
- **pdf-lib**: anotácie, polia formulára, obrázky, podpisové polia, text s diakritikou (písmo DejaVu Sans)
- **node-forge**: digitálny podpis PKCS#7 (SHA-256, `adbe.pkcs7.detached`)
- **tesseract.js**: OCR so všetkými dátami priamo v aplikácii

Rust časť má len niekoľko príkazov na čítanie a zápis súborov (povolené sú len prípony pdf, p12, pfx, png, jpg, zip) a tlač.

## Zostavenie

### Možnosť A: na vlastnom počítači
Potrebuješ Node.js 20+ a Rust (https://rustup.rs). Navyše:

- **Windows:** Microsoft C++ Build Tools a WebView2 (je súčasťou Windows 11).
- **macOS:** `xcode-select --install`.

```
npm install
npm run tauri dev       # vývojový režim
npm run tauri build     # inštalátor (msi/exe alebo dmg)
```
Inštalátor nájdeš v `src-tauri/target/release/bundle/`.

### Možnosť B: bez lokálneho Rustu
Na GitHube spusti workflow `Zostavenie inštalátorov` (záložka Actions, Run workflow). Inštalátory pre Windows a macOS si stiahneš ako artefakty. Pri každom nahratí do `main` beží aj rýchla kontrola kompilácie.

### Len rozhranie v prehliadači (vývoj, testy)
```
npm install
npm run dev     # http://localhost:1420
```
Pri `npm install` a `npm run build` sa potrebné súbory (písma, OCR jazyky, qpdf, pdf.js) skopírujú z `node_modules` do `public/`. Súbory v `public/` nie sú v repozitári.

## Testy

Automatické testy bežia v prehliadači (Playwright) nad zostavenou aplikáciou a výstupy overujú nezávislými nástrojmi (pypdf, poppler, qpdf, pyhanko):

```
python3 tests/make_fixtures.py /tmp/t
npm run build && npx vite preview --port 4173 &
python3 tests/e2e.py          # etapa 0: prehliadanie
python3 tests/e2e_v02.py      # strany a anotácie
python3 tests/e2e_v03.py      # formuláre, podpisy, heslo, export (potrebuje /tmp/t/cert.p12 s heslom "heslo" a cert.pem)
python3 tests/e2e_v04.py      # OCR, redakcia, porovnanie, optimalizácia
python3 tests/e2e_v06.py      # OCR po riadkoch, úprava po OCR, uloženie ako Word/TXT
python3 tests/e2e_v062.py     # úprava PDF chráneného len heslom vlastníka
python3 tests/e2e_v05.py      # nahradenie textu
python3 tests/e2e_v07_pomocnik.py  # pomocník (F1, ikona ?, hľadanie)
python3 tests/e2e_v080.py     # automatické aktualizácie
python3 tests/e2e_v090.py     # priečinok custom/ (firemná verzia)
python3 tests/e2e_v091.py     # webové odkazy v dokumente
```
Potrebné: `playwright`, `pypdf`, `reportlab`, `pillow`, `pyhanko`, `poppler-utils`, `qpdf`.

## Obmedzenia, o ktorých treba vedieť

**Čo nie je a nie je overené**

- Natívne zostavenie Windows a macOS nebolo v tomto prostredí možné spustiť ani vyskúšať. Rust časť je skontrolovaná kompilátorom pre Windows. Kód špecifický pre macOS (otvorenie dvojklikom z Findera, natívna tlač) overený nie je.
- Inštalátor nie je podpísaný. Windows SmartScreen a macOS Gatekeeper preto pri prvom spustení zobrazia varovanie. Pre firemné nasadenie treba code-signing certifikát a notarizáciu pre macOS.

**Digitálny podpis**

- Podpisuje sa iba súborom certifikátu (`.p12` / `.pfx`). Podpis certifikátom z úložiska systému, z čipovej karty alebo z občianskeho preukazu (PKCS#11, eID) nie je podporovaný. Časová pečiatka (TSA) sa nepripája.
- Overenie kontroluje neporušenosť dokumentu a matematickú platnosť podpisu. Nekontroluje dôveryhodnosť certifikačnej autority ani zrušenie certifikátu.
- Dokument sa pri podpise prepisuje celý. Ďalší podpis alebo akákoľvek úprava po podpise predchádzajúci podpis zneplatní. Podpisovať treba ako posledný krok. Dokument s digitálnym podpisom sa nedá chrániť heslom.
- Certifikáty `.p12` so šifrovaním PBES2/AES (novšie OpenSSL) môžu vyžadovať export so starším algoritmom (3DES). Pri nepodporovanom formáte program zobrazí chybu.

**Úprava textu**

- Je len obmedzená. Slovo sa prekryje a napíše sa nové písmom DejaVu Sans. Pôvodné písmo, farba ani zalamovanie sa nezachovávajú, dlhší text sa zúži alebo môže zasiahnuť do okolia. Pri predvolenom režime ostáva pôvodný text v súbore pod prekrytím. Voľba „natrvalo“ ho odstráni, ale premení strany na obrázok.

**Redakcia**

- Strany s redakciou sa stanú obrázkami (súbor je väčší, text je len vďaka voliteľnému OCR). Záložky, názvy príloh a neoznačené strany sa neupravujú. Po redakcii dokument skontrolujte, najmä text hľadaný automaticky (označenia si treba pozrieť pred použitím).

**Ostatné**

- Obmedzenia pri hesle (tlač, kopírovanie, úpravy) dodržiavajú len programy, ktoré ich rešpektujú. Táto aplikácia ich pri vlastných úpravách nevynucuje.
- Pri otvorení dokumentu chráneného heslom sa zachová heslo na otvorenie, pôvodné heslo vlastníka a obmedzenia sa nezachovajú.
- Zlúčenie a úpravy cez pdf-lib nemusia zachovať všetky špeciálne štruktúry (napr. značky prístupnosti, vrstvy, prílohy v zložitých dokumentoch). Pri dôležitých dokumentoch si výsledok skontrolujte.
- Veľké dokumenty sa spracúvajú v pamäti. História Späť je obmedzená na 20 krokov a 400 MB.

## Licencie

Pozri `THIRD-PARTY-NOTICES.md`. Všetky použité knižnice majú povolnú licenciu, bez AGPL a GPL.
