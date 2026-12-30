# Pravidlá pre prácu na tomto repozitári

Firemný dizajn sem nepatrí. Formát custom/ musí zostať spätne kompatibilný.

- Opis formátu je v `custom-example/README.md`. Položky sa môžu pridávať, existujúce sa nesmú premenovať, odstrániť ani zmeniť ich význam.
- Z `custom/` sa načítavajú len dáta, nikdy kód. Kontrola je v `src/custom.ts` a `src-tauri/src/custom.rs`.
- Číslo verzie sa berie vždy z programu, nie z `custom/`.
