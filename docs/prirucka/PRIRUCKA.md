# Via.Imagia PDF Editor – používateľská príručka

Verzia programu 0.7 · december 2026

Via.Imagia PDF Editor je prehliadač a editor PDF pre Windows a macOS. Všetko sa spracúva priamo na vašom počítači: dokumenty nikam neodchádzajú, program nepotrebuje internet ani účet.

## Obsah

1. [Inštalácia a prvé spustenie](#1-inštalácia-a-prvé-spustenie)
2. [Prehľad okna](#2-prehľad-okna)
3. [Otvorenie a čítanie dokumentu](#3-otvorenie-a-čítanie-dokumentu)
4. [Komentáre](#4-komentáre)
5. [Úprava textu](#5-úprava-textu)
6. [Formuláre](#6-formuláre)
7. [Podpis](#7-podpis)
8. [Strany](#8-strany)
9. [OCR: text zo skenov](#9-ocr-text-zo-skenov)
10. [Ochrana heslom](#10-ochrana-heslom)
11. [Redakcia: trvalé zakrytie](#11-redakcia-trvalé-zakrytie)
12. [Nástroje](#12-nástroje)
13. [Uloženie, Späť a Znova](#13-uloženie-späť-a-znova)
14. [Vzhľad, vlastnosti, pomocník a O programe](#14-vzhľad-vlastnosti-pomocník-a-o-programe)
15. [Klávesové skratky](#15-klávesové-skratky)
16. [Obmedzenia a časté otázky](#16-obmedzenia-a-časté-otázky)

---

## 1. Inštalácia a prvé spustenie

1. Stiahnite inštalátor pre svoj systém z [posledného vydania](https://github.com/XXELAJKY/ppffffff/releases/latest) (Windows: `…_x64-setup.exe`, macOS: `….dmg`).
2. Spustite ho a postupujte podľa sprievodcu.
3. Inštalátor zatiaľ nie je digitálne podpísaný, preto systém pri prvom spustení zobrazí varovanie:
   - **Windows (SmartScreen):** kliknite na **Ďalšie informácie** a potom **Spustiť aj tak**.
   - **macOS (Gatekeeper):** v Finderi kliknite na aplikáciu pravým tlačidlom, zvoľte **Otvoriť** a potvrďte. Prípadne v **Nastavenia systému → Súkromie a bezpečnosť** kliknite na **Aj tak otvoriť**.

Po spustení uvidíte úvodnú obrazovku. Dokument otvoríte tlačidlom **Otvoriť súbor…**, skratkou **Ctrl+O** (na Macu **⌘O**), pretiahnutím súboru do okna alebo dvojklikom na PDF, ak je program nastavený ako predvolený.

![Úvodná obrazovka](obrazky/01-uvod.png)

## 2. Prehľad okna

![Okno s otvoreným dokumentom](obrazky/02-citanie.png)

| Časť | Čo obsahuje |
|---|---|
| **Hlavička** (tmavomodrý pruh hore) | logo, názov otvoreného súboru (bodka pred ním = neuložené zmeny), **Otvoriť…**, **Uložiť** so šípkou pre **Uložiť ako…**, **Späť** a **Znova**, vyhľadávanie, a vpravo **Tlačiť**, **Vlastnosti**, prepínač **svetlé/tmavé rozhranie**, prepínač **vzhľadu** (Via alebo Microsoft 365), **Pomocník** (?) a **O programe** |
| **Lišta režimov** | Čítať, Komentáre, Upraviť text, Formuláre, Podpis, Strany, OCR, Ochrana, Redakcia, Nástroje |
| **Lišta nástrojov** | tlačidlá zvoleného režimu (v režime Čítať sa nezobrazuje) |
| **Ľavý okraj** | ikony **Miniatúry** a **Záložky**, ktoré otvoria bočný panel |
| **Pravý panel** | rady a zoznamy k zvolenému režimu. Skryjete ho krížikom, späť ho otvoríte ikonou na pravom okraji |
| **Plávajúca navigácia** (dole v strede) | predchádzajúca/nasledujúca strana, číslo strany, oddialiť/priblížiť, výber priblíženia (Na šírku, Celá strana, 50 až 200 %), otočenie zobrazenia, tmavé strany |
| **Stavový riadok** | číslo strany, priblíženie, upozornenie na neuložené zmeny, verzia programu |

## 3. Otvorenie a čítanie dokumentu

**Pohyb v dokumente.** Posúvajte kolieskom myši alebo použite šípky a pole s číslom strany v plávajúcej navigácii. Priblíženie meníte tlačidlami **−** a **+**, výberom v zozname alebo skratkami **Ctrl+** a **Ctrl−**. **Ctrl+0** nastaví šírku strany.

**Miniatúry a záložky.** Ikona **Miniatúry** na ľavom okraji zobrazí náhľady všetkých strán, kliknutím na náhľad prejdete na stranu. Ikona **Záložky** ukáže obsah dokumentu (ak ho PDF má).

![Záložky dokumentu](obrazky/04-zalozky.png)

**Hľadanie.** Kliknite do poľa **Hľadať v dokumente** (alebo stlačte **Ctrl+F**), napíšte slovo a stlačte **Enter**. Program zvýrazní výskyty a ukáže ich počet (napr. 1 / 14). Ďalší výskyt nájdete klávesom **Enter** alebo šípkou, predchádzajúci **Shift+Enter**. **Esc** hľadanie vymaže.

![Hľadanie v dokumente](obrazky/03-hladanie.png)

**Ďalšie možnosti zobrazenia:**

- **Otočiť zobrazenie** otočí strany len na obrazovke, súbor sa nemení. Trvalé otočenie je v režime Strany.
- **Tmavé strany** invertujú farby strán na čítanie v tme.
- **Tlačiť** (Ctrl+P) otvorí systémové okno tlače.
- **Dokument s heslom:** program sa pri otvorení opýta na heslo.

## 4. Komentáre

Prepnite sa do režimu **Komentáre**. V lište sú tieto nástroje:

| Nástroj | Ako sa používa |
|---|---|
| **Výber** | bežný kurzor, nič nevytvára |
| **Zvýrazniť**, **Podčiarknuť**, **Prečiarknuť** | označte text myšou ťahaním. Ak zapnete voľbu **Pridať komentár k označeniu**, program sa hneď opýta aj na text komentára |
| **Kresliť** | voľné kreslenie myšou, hrúbku čiary vyberiete v lište (1 až 6 pt) |
| **Poznámka (komentár)** | kliknite na miesto na strane a napíšte text poznámky |
| **Textové pole** | ťahajte obdĺžnik a napíšte text, ktorý sa zobrazí priamo na strane |
| **Farby** | šesť farebných krúžkov určuje farbu ďalšieho komentára |

![Pridanie poznámky](obrazky/05a-komentar-dialog.png)

V pravom paneli je pole **Autor komentárov** (vaše meno sa zapíše ku každému komentáru) a zoznam všetkých komentárov v dokumente. Pri každom môžete zvoliť **Prejsť** (skok na miesto), **Pridať komentár** alebo **Upraviť komentár** a **Zmazať**.

![Režim Komentáre so zvýraznením, podčiarknutím a poznámkou](obrazky/05-komentare.png)

## 5. Úprava textu

V režime **Upraviť text** kliknite na riadok textu v dokumente. Otvorí sa malé pole s textom riadka: prepíšte ho, **Enter** zmenu potvrdí a **Esc** ju zruší.

![Úprava riadka textu](obrazky/06-uprava-textu.png)

Tlačidlo **Nájsť a nahradiť všade…** nahradí slovo alebo frázu naraz na aktuálnej strane alebo v celom dokumente. Môžete zapnúť rozlišovanie veľkých a malých písmen.

![Nájsť a nahradiť](obrazky/07-nahradit.png)

**Dôležité:** úprava je obmedzená. Pôvodný text sa prekryje bielym obdĺžnikom a nový sa napíše písmom DejaVu Sans. Pôvodné písmo, farba ani zalamovanie sa nezachovajú. Pri predvolenom nastavení zostane pôvodný text v súbore pod prekrytím (dá sa skopírovať). Voľba **Pôvodný text natrvalo odstrániť** ho odstráni, ale upravené strany sa zmenia na obrázok.

Ak potrebujete text voľne prepisovať, použite **Uložiť ako Word** (pozri kapitolu 13).

## 6. Formuláre

V režime **Formuláre** stačí kliknúť do polí a vyplniť ich: textové polia, zaškrtávacie políčka aj rozbaľovacie zoznamy. Vyplnené hodnoty sa zapíšu do dokumentu pri uložení.

![Vyplnenie formulára](obrazky/08-formulare.png)

| Tlačidlo | Čo robí |
|---|---|
| **Zvýrazniť polia** | podfarbí všetky vyplniteľné polia, aby ste žiadne neprehliadli |
| **Pridať textové pole** | ťahaním obdĺžnika na strane vytvoríte nové pole |
| **Pridať zaškrtávacie pole** | kliknutím na stranu vytvoríte políčko |
| **Vymazať údaje** | vyprázdni všetky polia |
| **Zploštiť formulár** | hodnoty sa natrvalo stanú súčasťou strany a polia zaniknú (už sa nedajú meniť) |

## 7. Podpis

Režim **Podpis** ponúka dva druhy podpisu.

**Vizuálny podpis** je obrázok na strane. Ukazuje podpis, ale nemá právnu váhu elektronického podpisu.

1. Kliknite na **Nakresliť podpis…** a podpíšte sa myšou, trackpadom, perom alebo prstom. Vyberte farbu (čierna alebo modré pero) a hrúbku. Voľba **Uložiť na budúce** si podpis zapamätá, takže nabudúce ho len vyberiete.
2. Kliknite na **Použiť podpis**. Podpis sa objaví na strane ako objekt, rovnako ako v Náhľade na macOS.
3. Myšou ho potiahnite na správne miesto, aj na inú stranu. Veľkosť zmeníte ťahaním za rohy, pomer strán ostane zachovaný.
4. Podpis ostáva objektom, kým dokument neuložíte. Kliknutím ho kedykoľvek znova vyberiete, posuniete alebo zväčšíte. Vybraný podpis odstránite klávesom **Delete** alebo tlačidlom **×**. Do PDF sa zapíše pri **Uložiť** (aj pri tlači alebo inej úprave dokumentu). Tlačidlom Späť ho potom vrátite.
5. Uložené podpisy sú priamo v lište ako náhľady (**Moje podpisy**). Kliknutím na náhľad podpis hneď vložíte ako objekt, bez otvárania okna. Takto môžete vložiť aj viac podpisov.
6. Namiesto kreslenia môžete zvoliť **Vložiť obrázok podpisu…** a vybrať naskenovaný podpis (PNG alebo JPG). Aj ten sa vloží ako objekt.

![Kreslenie podpisu](obrazky/09-podpis-kreslenie.png)

**Podpis certifikátom** vloží do dokumentu kryptografický podpis, ktorý odhalí akúkoľvek neskoršiu zmenu.

1. Kliknite na **Podpísať certifikátom…**.
2. Zvoľte **Vybrať certifikát…** (súbor `.p12` alebo `.pfx`) a zadajte jeho heslo.
3. Voliteľne vyplňte dôvod, miesto a kontakt. Ak necháte zapnutý **Viditeľný podpis**, umiestnite na strane obdĺžnik s podpisom.
4. Kliknite na **Podpísať** a uložte dokument.

![Podpis certifikátom](obrazky/10-podpis-certifikat.png)

Tlačidlo **Overiť podpisy** ukáže podpisy v dokumente a či dokument od podpisu nikto nezmenil.

**Pozor:** podpis certifikátom robte ako úplne posledný krok. Každá ďalšia úprava podpis zneplatní a podpísaný dokument sa nedá chrániť heslom.

## 8. Strany

V režime **Strany** vidíte všetky strany ako dlaždice.

- **Výber strán:** kliknite na stranu, s klávesom **Ctrl** (⌘) pridáte ďalšie, so **Shift** vyberiete rozsah.
- **Poradie:** stranu presuňte ťahaním myšou na nové miesto.
- **Otočiť vľavo / vpravo, Zmazať, Vložiť prázdnu** pracujú s vybranými stranami.

![Správa strán](obrazky/11-strany.png)

**Zlúčiť PDF…** pridá k otvorenému dokumentu ďalšie súbory. Poradie súborov meníte šípkami, pri každom môžete zadať, ktoré strany sa majú použiť (napr. `1-3,5`). Prázdne pole znamená všetky strany.

![Zlúčenie PDF](obrazky/13-zlucit.png)

**Rozdeliť…** rozdelí dokument po zadanom počte strán, podľa rozsahov alebo podľa záložiek najvyššej úrovne. V aplikácii vyberiete priečinok, kam sa časti uložia.

![Rozdelenie dokumentu](obrazky/12-rozdelit.png)

**Extrahovať…** uloží vybrané strany ako nový PDF. **Exportovať obrázky…** uloží strany ako PNG alebo JPG.

Zlúčenie mení otvorený dokument (dá sa vrátiť tlačidlom Späť). Rozdelenie, extrakcia a export ukladajú nové súbory a otvorený dokument nemenia.

## 9. OCR: text zo skenov

Naskenovaný dokument je len obrázok: nedá sa v ňom hľadať ani kopírovať text. OCR text rozpozná.

1. Otvorte sken a prepnite sa do režimu **OCR**.
2. Kliknite na **Rozpoznať text…**.
3. Zvoľte jazyk (slovenčina, čeština, angličtina alebo ich kombinácie), kvalitu (odporúča sa aspoň 200 DPI) a strany: všetky, aktuálnu alebo rozsah.
4. Kliknite na **Rozpoznať**. Spracovanie trvá niekoľko sekúnd na stranu a prebieha na vašom počítači.

![Nastavenie OCR](obrazky/21-ocr-dialog.png)

Po rozpoznaní pravý panel ukáže počet slov a ďalšie možnosti. V dokumente už môžete hľadať a kopírovať text, riadky prepisovať v režime **Upraviť text**, uložiť text ako **Word** alebo **.txt**, prípadne uložiť PDF s textovou vrstvou tlačidlom **Uložiť**.

![Výsledok OCR](obrazky/22-ocr-hotovo.png)

Presnosť závisí od kvality skenu. Rovné, ostré strany s rozlíšením aspoň 200 DPI dávajú najlepšie výsledky.

## 10. Ochrana heslom

V režime **Ochrana** kliknite na **Nastaviť heslo…**.

- **Heslo na otvorenie:** bez neho dokument nikto neotvorí (šifrovanie AES-256). Heslo si zapíšte, bez neho sa dokument nedá obnoviť.
- **Heslo vlastníka** (nepovinné): chráni obmedzenia pred zmenou.
- **Povoliť tlač, kopírovanie textu, úpravy:** obmedzenia pre ostatných.

![Ochrana heslom](obrazky/14-ochrana.png)

Ochrana sa použije pri uložení dokumentu. Ochranu zmeníte alebo zrušíte tým istým tlačidlom (**Zmeniť ochranu…**). **Odstrániť metadáta** vymaže autora, názov a ďalšie skryté údaje.

Obmedzenia tlače a kopírovania dodržiavajú len programy, ktoré ich rešpektujú. Skutočnou ochranou je iba heslo na otvorenie.

## 11. Redakcia: trvalé zakrytie

Redakcia natrvalo odstráni citlivé údaje (rodné čísla, sumy, mená), nielen ich prekryje.

1. V režime **Redakcia** zvoľte **Označiť oblasť** a ťahajte obdĺžnik cez obsah, alebo kliknite na **Nájsť a označiť text…** a zadajte hľadaný text.
2. Skontrolujte označenia v pravom paneli. Nechcené zmažete, tlačidlo **Prejsť** ukáže miesto.
3. Kliknite na **Zakryť natrvalo** a potvrďte.

![Redakcia nájdeného textu](obrazky/15-redakcia.png)

Strany s redakciou sa zmenia na obrázky (súbor bude väčší a text sa dá obnoviť len cez OCR). Záložky a neoznačené strany sa nemenia. Po redakcii výsledok vždy skontrolujte.

## 12. Nástroje

![Režim Nástroje](obrazky/16-nastroje.png)

| Nástroj | Čo robí |
|---|---|
| **Porovnať s iným PDF…** | vyberiete druhý súbor a program ukáže rozdiely v texte po stranách |
| **Zmenšiť veľkosť súboru** | prepíše dokument úspornejšie, bez straty kvality |
| **Odstrániť metadáta** | vymaže autora, názov, program a ďalšie skryté údaje |
| **Exportovať obrázky…** | uloží strany ako PNG alebo JPG |
| **Uložiť ako Word… / Uložiť ako text…** | uloží text dokumentu ako `.docx` alebo `.txt` |

## 13. Uloženie, Späť a Znova

- **Uložiť** (Ctrl+S) zapíše zmeny do otvoreného súboru.
- Šípka vedľa **Uložiť** otvorí **Uložiť ako…** (Ctrl+Shift+S): vyberiete formát **PDF** (celý dokument so všetkými úpravami), **Word (.docx)** alebo **Text (.txt)**. Word a text obsahujú len text po odsekoch, bez obrázkov, tabuliek a pôvodného rozloženia. Pri skene treba najprv spustiť OCR.
- **Späť** (Ctrl+Z) a **Znova** (Ctrl+Y) vracajú posledné kroky (až 20 krokov). Tooltip tlačidla Späť ukáže, čo sa vráti.
- Ak zatvárate program alebo otvárate iný súbor s neuloženými zmenami, program sa najprv opýta, či ich chcete zahodiť.

![Uložiť ako](obrazky/17-ulozit-ako.png)

## 14. Vzhľad, vlastnosti, pomocník a O programe

Ikona mesiaca v hlavičke prepne **tmavé rozhranie**, ikona slnka vráti svetlé. Ak chcete tmavé aj samotné strany dokumentu, použite **Tmavé strany** v plávajúcej navigácii.

![Tmavé rozhranie](obrazky/18-tmavy-rezim.png)

Ikona **vzhľadu** vedľa nej prepína medzi vzhľadom **Via** (predvolený) a vzhľadom **v štýle Microsoft 365** s pásom nástrojov, ktorý poznáte z Wordu a Excelu. Funkcie sú v oboch rovnaké, mení sa len usporiadanie a farby.

![Vzhľad v štýle Microsoft 365](obrazky/24-vzhlad-m365.png)

**Vlastnosti** ukážu údaje o súbore: veľkosť, počet strán, formát, autora, program, verziu PDF a dátumy.

![Vlastnosti dokumentu](obrazky/19-vlastnosti.png)

**O programe** ukáže verziu, autora (VIAIMAGIA.COM) a QR kód, ktorým môžete podporiť ďalší vývoj.

![O programe](obrazky/20-o-programe.png)

**Aktualizácie** si program hľadá sám: minútu po spustení a potom každé štyri hodiny sa pozrie, či je na GitHube novšia verzia. Ak je, stiahne ju na pozadí a v stavovom riadku dole sa objaví **Nová verzia … je pripravená · Nainštalovať**. Po kliknutí sa program zavrie, nová verzia sa nainštaluje bez ďalších otázok a program sa znova spustí. Ak máte neuložené zmeny, program sa najprv opýta. Nastavenia, uložené podpisy a vzhľad ostávajú. Ručne skontrolujete novú verziu tlačidlom **Skontrolovať aktualizácie** v okne **O programe**. Program pritom o vás nič neposiela, len stiahne verejný súbor s číslom verzie.

**Pomocník** otvoríte klávesom **F1** alebo ikonou **?** v hlavičke. Zobrazí sa na pravej strane okna vedľa dokumentu, rovno na kapitole k režimu, v ktorom práve pracujete. Má obsah, hľadanie a funguje bez internetu. Tlačidlom so šípkami ho roztiahnete na celú šírku, krížikom alebo klávesom **Esc** ho zavriete.

![Pomocník vedľa dokumentu](obrazky/23-pomocnik.png)

## 15. Klávesové skratky

Na Macu namiesto **Ctrl** používajte **⌘**.

| Skratka | Akcia |
|---|---|
| F1 | pomocník k aktuálnemu režimu |
| Ctrl+O | otvoriť súbor |
| Ctrl+S | uložiť |
| Ctrl+Shift+S | uložiť ako (PDF, Word, text) |
| Ctrl+Z | späť |
| Ctrl+Y alebo Ctrl+Shift+Z | znova |
| Ctrl+F | hľadať v dokumente |
| Enter / Shift+Enter | ďalší / predchádzajúci výskyt pri hľadaní |
| Ctrl+P | tlačiť |
| Ctrl++ / Ctrl+− | priblížiť / oddialiť |
| Ctrl+0 | priblíženie na šírku strany |
| Enter / Esc | potvrdiť / zrušiť úpravu textu |

## 16. Obmedzenia a časté otázky

**Prečo systém pri inštalácii varuje?** Inštalátor nie je podpísaný certifikátom výrobcu. Program je bezpečný, postup je v kapitole 1.

**Môžem podpisovať občianskym preukazom s čipom?** Zatiaľ nie. Podpisuje sa len súborom certifikátu `.p12` / `.pfx`. Časová pečiatka sa nepripája a overenie nekontroluje dôveryhodnosť certifikačnej autority.

**Prečo upravený text vyzerá inak ako pôvodný?** Úprava textu používa vlastné písmo, pôvodné sa nezachová (kapitola 5).

**Program sa neaktualizuje sám.** Novú verziu treba stiahnuť a nainštalovať ručne.

**Čo program nerobí:** tagovanie pre prístupnosť a validáciu PDF/A.

**Veľké dokumenty:** spracúvajú sa v pamäti počítača. Pri veľmi veľkých súboroch môže byť program pomalší.

**Moje dáta:** program nič neposiela na internet. Všetko, vrátane OCR, beží na vašom počítači.
