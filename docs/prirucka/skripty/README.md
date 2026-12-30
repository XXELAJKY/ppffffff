# Obnovenie snímok a HTML verzie príručky

1. `python3 docs/prirucka/skripty/sample.py /tmp/ukazka` vytvorí ukážkovú zmluvu (potom z nej sken: pozri `sken.pdf` v skripte shots.js, vytvára sa cez `pdftoppm`).
2. `npm run build && npx vite preview --port 4173`
3. `node docs/prirucka/skripty/shots.js` uloží snímky (Playwright, 1440×880, mierka 1,5).
4. `python3 docs/prirucka/skripty/tohtml.py docs/prirucka/PRIRUCKA.md prirucka.html` vytvorí HTML verziu (potrebuje balík `markdown`).

Cesty v skriptoch (`/home/user/...`, `/tmp/ukazka`) si uprav podľa svojho počítača.
