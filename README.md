# Via.Imagia PDF ProViewer

Ľahká desktopová náhrada Adobe Acrobat Pro pre Windows a macOS. Všetko beží lokálne, žiadne dáta neopúšťajú počítač.

**Stav: etapa 0 (základ).** Ďalšie etapy sú v dokumente „Návrh riešenia“.

## Čo etapa 0 obsahuje

- otvorenie PDF: tlačidlo, Ctrl/⌘+O, pretiahnutie do okna, dvojklik na súbor (po nastavení asociácie)
- zobrazenie s výberom textu a odkazmi vo vnútri dokumentu
- priblíženie (tlačidlá, výber, Ctrl/⌘ + koliesko, Ctrl/⌘ +/−/0), „Na šírku“, „Celá strana“, otočenie zobrazenia
- vyhľadávanie so zvýraznením a počtom výskytov (Ctrl/⌘+F, Enter = ďalší, Shift+Enter = predchádzajúci)
- miniatúry strán a záložky dokumentu
- dokumenty chránené heslom
- vlastnosti dokumentu (názov, autor, formát strany, dátumy)
- tlač (Ctrl/⌘+P)
- svetlé a tmavé rozhranie, voliteľne aj tmavé strany

## Rozhodnutie o vykresľovaní (odchýlka od návrhu)

Návrh počítal s PDFium. Pre etapu 0 (iba prehliadanie) som použil **pdf.js** (Apache-2.0):
beží vo WebView, funguje rovnako na Windows aj macOS a nepotrebuje natívne knižnice pre každú platformu.
Kód je rozdelený tak, že vykresľovanie je v `src/engine/controller.ts`. PDFium príde v etape 1,
keď sa začnú anotácie a úpravy strán (tie pdf.js nevie ukladať do súboru).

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
Nahraj projekt do (aj súkromného) repozitára na GitHube a spusti workflow
`Zostavenie inštalátorov` (záložka Actions). Výsledok si stiahneš ako artefakt.

### Len rozhranie v prehliadači (vývoj, testy)
```
npm install
npm run dev     # http://localhost:1420
```

## Podpisovanie inštalátora

Nepodpísaný inštalátor funguje, ale Windows SmartScreen a macOS Gatekeeper pri prvom spustení zobrazia varovanie.
Pre firemné nasadenie treba code-signing certifikát (Windows) a Apple Developer ID s notarizáciou (macOS).

## Čo je overené a čo nie

Overené automatickými testami v prehliadači (29 kontrol): otvorenie, vykreslenie, miniatúry, hľadanie, zoom, navigácia,
záložky, otočenie, vlastnosti, príprava tlače, tmavý režim, chybný súbor, heslo (správne, nesprávne, zrušené).
Rust časť sa úspešne skompilovala pre Windows (kontrola kódu).

**Neoverené, treba vyskúšať na reálnych počítačoch:**
- spustenie a inštalácia na Windows a macOS (natívny balík som tu zostaviť nemohol)
- macOS: otvorenie súboru cez Finder (`RunEvent::Opened`) a natívna tlač
- natívny tlačový dialóg v Tauri (`print_window`)
- veľké dokumenty (stovky strán, veľké skeny): rýchlosť a pamäť pri tlači

## Štruktúra

```
src/engine/controller.ts   obal nad pdf.js (otvorenie, zoom, hľadanie)
src/engine/print.ts        príprava a tlač
src/components/            miniatúry, záložky, dialógy
src/App.tsx                hlavné okno
src/platform.ts            rozdiely medzi aplikáciou a prehliadačom
src-tauri/                 natívna časť (Rust): čítanie súboru, tlač, asociácia .pdf
```

## Testy

```
npm run build && npx vite preview --port 4173 &
pip install playwright reportlab pypdf && playwright install chromium
python3 tests/make_fixtures.py /tmp/t
FIX=/tmp/t python3 tests/e2e.py
```

## Verzie

Každá verzia je označená značkou (`v0.1.0` = etapa 0) a zodpovedá jednému commitu na vetve `main`.


## Verzia 0.2.0 – etapa 1: strany a anotácie

- **Strany:** otočiť, zmazať, vložiť prázdnu, zmeniť poradie ťahaním, extrahovať, rozdeliť (po N stranách, podľa rozsahov, podľa záložiek), zlúčiť (s výberom strán z každého súboru).
- **Anotácie:** zvýraznenie, podčiarknutie, prečiarknutie, kreslenie, poznámka, textové pole (s diakritikou). Zoznam v paneli Komentáre, úprava a mazanie.
- **Späť / Znova** (Ctrl+Z, Ctrl+Y), **Uložiť / Uložiť ako** (Ctrl+S), ochrana pred stratou neuložených zmien, zachovanie hesla pri uložení.
- Testy: `python3 tests/e2e_v02.py` (potrebuje `vite preview` na porte 4173, playwright, pypdf, poppler).

## Verzia 0.3.0 – etapa 2: formuláre, podpisy, ochrana, export

- **Formuláre:** vyplnenie textových polí, zaškrtávacích políčok a zoznamov; pridanie vlastných textových a zaškrtávacích polí; vymazanie údajov; zploštenie formulára. Zvýraznenie polí.
- **Vizuálny podpis:** nakreslený myšou/perom alebo obrázok (PNG/JPG), umiestnenie na stranu.
- **Digitálny podpis certifikátom** (.p12 / .pfx, PKCS#7 detached, SHA-256, `adbe.pkcs7.detached`), viditeľný aj neviditeľný, dôvod, miesto a kontakt. Overenie podpisov (neporušenosť dokumentu a platnosť podpisu).
  - Neimplementované: podpis z úložiska certifikátov systému, z čipovej karty a občianskeho preukazu (PKCS#11), časová pečiatka (TSA), kontrola dôveryhodnosti reťazca a zrušenia certifikátu.
  - Dokument sa pri podpise prepisuje celý (nie inkrementálne). Ďalší podpis alebo akákoľvek úprava po podpise predchádzajúci podpis zneplatní.
- **Ochrana heslom:** AES-256, heslo na otvorenie, heslo vlastníka a obmedzenia (tlač, kopírovanie, úpravy), odstránenie ochrany. Dokument s digitálnym podpisom sa nedá chrániť heslom.
- **Export strán ako obrázky** (PNG/JPG, 72–600 DPI) do ZIP.
- Testy: `python3 tests/e2e_v03.py` (okrem pytest knižníc potrebuje pyhanko, poppler a skúšobný certifikát `cert.p12` s heslom `heslo` a `cert.pem`).

## Verzia 0.4.0 – etapa 3: OCR, redakcia, porovnanie, optimalizácia

- **OCR** (Tesseract, úplne offline, jazyky slovenčina, čeština, angličtina): do skenovaných strán sa pridá neviditeľná textová vrstva. Dá sa v nich hľadať a kopírovať text.
- **Redakcia (trvalé zakrytie):** oblasť sa označí myšou alebo sa nájde text. Označené miesta sa zobrazia na kontrolu. Po použití sa strana s označením premení na obrázok so zamaznými miestami, pôvodný obsah (text, vektory, anotácie, polia) sa z dokumentu odstráni a súbor sa prepíše bez nepoužitých objektov. Voliteľne sa odstránia metadáta a po zakrytí sa obnoví text cez OCR.
  - Upozornenie: strany s redakciou sa stanú obrázkami (väčší súbor, text je len vďaka OCR). Záložky, názvy príloh a obsah iných strán sa neupravujú, skontrolujte ich ručne.
- **Porovnanie dvoch PDF:** rozdiely v texte (pridané a odstránené slová) a vzhľade po stranách, so zvýraznením.
- **Zmenšenie veľkosti** (bezstratné prepísanie štruktúry a kompresie) a **odstránenie metadát**.
- Testy: `python3 tests/e2e_v04.py`.
