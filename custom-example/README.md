# Priečinok `custom/`: vlastná (firemná) verzia programu

Toto je neutrálna vzorová téma pre program Via.Imagia PDF Editor od verzie 0.9.0. Firemná verzia je ten istý program, ku ktorému sa pridá priečinok `custom` s farbami, logom a údajmi do okna „O programe“. Zdrojový kód na to netreba, stačí tento návod.

Priečinok obsahuje **len dáta** (texty, farby, obrázky). Program z neho nič nespúšťa, CSS ani JavaScript sa použiť nedá.

## Súbory

| Súbor | Povinný | Obsah |
|---|---|---|
| `custom.json` | áno | všetky nastavenia (kódovanie UTF-8) |
| obrázky | nie | logá, na ktoré odkazuje `custom.json` |

Obrázky musia ležať priamo v priečinku `custom`, nie v podpriečinkoch. Povolené sú PNG, JPG a SVG, najviac 2 MB na súbor. SVG musí byť samostatné: písma a obrázky odkazované zvonka sa nenačítajú, preto text v logu preveďte na krivky.

## Kam priečinok nahrať

| Systém | Umiestnenie |
|---|---|
| Windows | `%APPDATA%\com.viaimagia.pdfproviewer\custom\custom.json` |
| macOS | `~/Library/Application Support/com.viaimagia.pdfproviewer/custom/custom.json` |

1. Nainštalujte program.
2. Priečinok skopírujte na uvedené miesto a pomenujte ho presne `custom`. Ak priečinok `com.viaimagia.pdfproviewer` neexistuje, vytvorte ho.
3. Spustite program znova. Zmeny sa načítajú vždy len pri štarte.

Nahráva sa každému používateľovi počítača zvlášť. Aktualizácia programu priečinok neprepíše ani nezmaže. Na Windows ho zmaže odinštalovanie, ak sa pri ňom zaškrtne vymazanie údajov aplikácie. Ak priečinok odstránite, program bude vyzerať ako pôvodná verzia.

## Položky `custom.json`

Všetko okrem samotného súboru je nepovinné. Čo chýba alebo je chybné, nahradí predvolená hodnota programu. Verzia programu sa tu nenastavuje, berie sa vždy z programu.

| Položka | Typ | Význam |
|---|---|---|
| `format` | číslo | verzia formátu, vždy `1` |
| `theme` | objekt | téma, pozri nižšie; ak chýba, vzhľad ostane pôvodný |
| `about` | objekt | okno „O programe“; ak chýba, ostane pôvodné |

### `theme`

| Položka | Typ | Význam |
|---|---|---|
| `name` | text, max. 40 znakov | názov témy v prepínači vzhľadu |
| `layout` | `"via"` alebo `"m365"` | rozloženie: `via` má nízku lištu nástrojov v jednom riadku, `m365` má pás nástrojov so skupinami ako Microsoft 365. Predvolené je `via`. |
| `light` | objekt | farby svetlého režimu |
| `dark` | objekt | farby tmavého režimu |
| `header` | objekt | logo a názov v hornej lište |

Téma je po nahratí predvolená. Používateľ si stále môže prepnúť na pôvodné vzhľady Via a Microsoft 365 a program si jeho voľbu zapamätá. Svetlý alebo tmavý režim sa riadi systémom, kým si ho používateľ neprepne, preto vyplňte obe palety.

### `theme.light` a `theme.dark`

Obe majú rovnaké položky. Farba je vždy `#RRGGBB` alebo `#RGB`, bez priehľadnosti a bez názvov farieb. Odporúčame vyplniť všetky, inak sa chýbajúce doplnia z farieb zvoleného rozloženia a nemusia ladiť.

| Položka | Kde sa použije |
|---|---|
| `background` | pozadie okna |
| `panel` | panely, dialógy, karty režimov, bežné tlačidlá |
| `toolbar` | lišta nástrojov a bočný panel |
| `workspace` | plocha za stranami dokumentu |
| `border` | deliace čiary |
| `inputBorder` | okraje polí a tlačidiel |
| `text` | hlavný text |
| `textMuted` | vedľajší text a neaktívne ikony |
| `accent` | hlavná farba: hlavné tlačidlá, vybraná karta, odkazy |
| `accentText` | text na farbe `accent`; ak chýba, zvolí sa biela alebo tmavá podľa kontrastu |
| `accentSoft` | jemné pozadie pri prejdení myšou a pri zapnutom nástroji |
| `accentLine` | okraj zapnutého nástroja |
| `accentStrong` | text zapnutého nástroja na `accentSoft` |
| `success` | hlásenia o úspechu |
| `danger` | chyby a mazanie |
| `header` | pozadie hornej lišty |
| `headerText` | text a ikony v hornej lište; ak chýba, zvolí sa podľa kontrastu |
| `headerTextMuted` | vedľajší text v hornej lište |

Odporúčaný kontrast je aspoň 4,5 : 1 pre dvojice `text`/`panel`, `text`/`background`, `textMuted`/`panel`, `accent`/`panel`, `accentText`/`accent`, `accentStrong`/`accentSoft`, `headerText`/`header` a `headerTextMuted`/`header`.

### `theme.header`

Platí len pri zapnutej vlastnej téme.

| Položka | Typ | Význam |
|---|---|---|
| `title` | text, max. 40 znakov | názov vedľa loga; `""` ho skryje (vhodné, ak je názov súčasťou loga) |
| `subtitle` | text, max. 60 znakov | malý text pod názvom; `""` ho skryje |
| `logo` | názov súboru | zobrazí sa s výškou 30 px a šírkou najviac 180 px, na pozadí farby `header` |
| `logoDark` | názov súboru | logo pre tmavý režim; ak chýba, použije sa `logo` |

Ak chýba `title`, `subtitle` alebo `logo`, ostane na jeho mieste pôvodný údaj programu.

### `about`

Platí vždy, aj keď si používateľ prepne vzhľad.

| Položka | Typ | Význam |
|---|---|---|
| `title` | text, max. 60 znakov | veľký názov hore; `""` ho skryje; ak chýba a je zadané `logo`, nezobrazí sa |
| `subtitle` | text, max. 80 znakov | text pod názvom; `""` ho skryje |
| `logo` | názov súboru | logo nad názvom, najviac 240 × 80 px, na pozadí farby `panel` |
| `logoDark` | názov súboru | logo pre tmavý režim; ak chýba, použije sa `logo` |
| `description` | text, max. 600 znakov | krátky opis |
| `credits` | zoznam, max. 10 riadkov | riadky s údajmi o autorovi; nahradia všetky pôvodné |
| `credits[].label` | text, max. 40 znakov | popis, napr. `Autor` (povinný) |
| `credits[].value` | text, max. 200 znakov | hodnota (povinná) |
| `credits[].url` | text, max. 300 znakov | nepovinný odkaz, len `https://` alebo `mailto:` |
| `copyright` | text, max. 120 znakov | text v päte okna a vpravo v stavovom riadku |
| `showSupport` | `true` / `false` | či sa má zobraziť pôvodný blok s QR kódom Buy Me a Coffee; predvolené je `true` |

Číslo verzie, aktualizácie a zmienka o licenciách knižníc sa zobrazujú vždy.

## Čo sa zmeniť nedá

Ikona programu, názov inštalátora, titulok okna a pomocník (F1) sú spoločné pre všetky verzie.

## Kontrola a chyby

Chybný priečinok program nezastaví. Výsledok posledného načítania je v súbore:

- Windows: `%LOCALAPPDATA%\com.viaimagia.pdfproviewer\logs\custom.log`
- macOS: `~/Library/Logs/com.viaimagia.pdfproviewer/custom.log`

Ak je všetko v poriadku, je v ňom „custom: načítané bez chýb“. Inak je tam zoznam položiek, ktoré sa nepoužili, a dôvod.

Pred odovzdaním skontrolujte:

- `custom.json` je platný JSON (bez komentárov a bez čiarky za poslednou položkou),
- názvy obrázkov sedia vrátane prípony,
- svetlý aj tmavý režim sú čitateľné,
- log neobsahuje žiadny problém.
