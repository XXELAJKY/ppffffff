"""Test v0.8.0: automatické aktualizácie (rozhranie s podstrčeným zdrojom vydaní, CSP ako v aplikácii).
Skutočné stiahnutie a inštalácia cez Tauri plugin sa dá overiť len v nainštalovanom programe."""
import os, json
from playwright.sync_api import sync_playwright
FIX = os.environ.get('FIX', '/tmp/t'); OUT = os.environ.get('OUT', '/tmp/t/out080'); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
CSP = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'src-tauri', 'tauri.conf.json')))['app']['security']['csp']
R = []
def check(n, c, x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x, flush=True)
# Podstrčený zdroj vydaní: window.__updMode = 'none' | 'new' | 'fail'
MOCK = """
window.__updMode = 'new'; window.__installed = 0; window.__checks = 0;
window.__VIA_UPDATER_TEST__ = { async check() {
  window.__checks++;
  await new Promise(r => setTimeout(r, 150));
  if (window.__updMode === 'fail') throw new Error('offline');
  if (window.__updMode === 'missing') throw 'Could not fetch a valid release JSON from the remote';
  if (window.__updMode === 'none') return null;
  return { version: '9.9.9', notes: 'test',
    async download(p) { for (const v of [10, 50, 100]) { p(v); await new Promise(r => setTimeout(r, 150)); } },
    async install() { window.__installed++; } };
} };
"""
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    ctx = b.new_context(viewport={'width': 1360, 'height': 900})
    def add_csp(route):
        r = route.fetch(); h = dict(r.headers); h['content-security-policy'] = CSP; route.fulfill(response=r, headers=h)
    ctx.route(lambda u: '4173' in u and ('index.html' in u or u.split('4173')[1].split('?')[0] in ('', '/')), add_csp)
    errs = []
    def page(mode, delay):
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script(MOCK.replace("'new'", repr(mode), 1))
        pg.goto(BASE + f'?updcheck={delay}')
        return pg
    def about(pg):
        pg.get_by_role('button', name='O programe').click(); pg.wait_for_timeout(200)

    # 1) Žiadna nová verzia: automatická kontrola nič neukáže, ručná povie „najnovšia“
    pg = page('none', 300); pg.wait_for_timeout(1000)
    check('automatická kontrola prebehla', pg.evaluate('window.__checks') == 1)
    check('bez novej verzie nič v stavovom riadku', pg.locator('.upd-pill, .upd-st').count() == 0)
    about(pg)
    check('O programe: text o automatickej kontrole', pg.get_by_text('Program kontroluje nové verzie automaticky.').is_visible())
    pg.get_by_role('button', name='Skontrolovať aktualizácie').click(); pg.wait_for_timeout(500)
    check('ručná kontrola: Máte najnovšiu verziu', pg.get_by_text('Máte najnovšiu verziu.').is_visible())
    pg.close()

    # 1b) Vydanie ešte nie je zverejnené (latest.json chýba): nie je to chyba pripojenia
    pg = page('missing', 60000); about(pg)
    pg.get_by_role('button', name='Skontrolovať aktualizácie').click(); pg.wait_for_timeout(500)
    check('chýbajúce vydanie: Máte najnovšiu verziu', pg.get_by_text('Máte najnovšiu verziu.').is_visible())
    pg.close()

    # 2) Chyba siete: automaticky ticho, ručne hláška; program nespadne
    pg = page('fail', 200); pg.wait_for_timeout(800)
    check('chyba automatickej kontroly sa neukáže', pg.locator('.upd-pill, .upd-st').count() == 0)
    about(pg); pg.get_by_role('button', name='Skontrolovať aktualizácie').click(); pg.wait_for_timeout(500)
    check('ručná kontrola: hláška o pripojení', pg.locator('.ab-upd.bad').is_visible() and 'internet' in pg.locator('.ab-upd').inner_text())
    pg.close()

    # 3) Nová verzia: stiahne sa, ponúkne Nainštalovať v stavovom riadku aj v O programe
    pg = page('new', 200)
    h = ''
    for _ in range(100):
        h = pg.evaluate("document.querySelector('.upd-st')?.textContent || ''")
        if h: break
        pg.wait_for_timeout(30)
    check('počas sťahovania sa ukazuje priebeh', 'Sťahuje sa verzia 9.9.9' in h, h)
    pg.wait_for_selector('.upd-pill', timeout=3000)
    check('stavový riadok: Nová verzia 9.9.9 je pripravená', 'Nová verzia 9.9.9 je pripravená' in pg.locator('.upd-pill').inner_text())
    pg.screenshot(path=f'{OUT}/stavovy-riadok.png')
    pg.locator('.sb').screenshot(path=f'{OUT}/stavovy-riadok-detail.png')
    about(pg)
    check('O programe: verzia pripravená + tlačidlo', pg.get_by_text('Verzia 9.9.9 je stiahnutá a pripravená.').is_visible()
          and pg.get_by_role('button', name='Nainštalovať a reštartovať').is_visible())
    pg.locator('.modal').first.screenshot(path=f'{OUT}/o-programe.png')
    pg.get_by_role('button', name='Zavrieť', exact=True).last.click(); pg.wait_for_timeout(200)

    # neuložené zmeny: najprv otázka, Zrušiť = nič sa nenainštaluje
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…', exact=False).first.click()
    fc.value.set_files(FIX + '/test.pdf'); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1000)
    pg.get_by_role('button', name='Strany', exact=True).click(); pg.locator('.tile').first.click()
    pg.get_by_role('button', name='Otočiť vpravo').click(); pg.wait_for_timeout(800)
    check('dokument má neuložené zmeny', pg.get_by_text('Neuložené zmeny').is_visible())
    pg.locator('.upd-pill').click(); pg.wait_for_timeout(300)
    check('pri neuložených zmenách sa opýta', pg.get_by_text('Dokument má neuložené zmeny', exact=False).is_visible())
    pg.screenshot(path=f'{OUT}/otazka.png')
    pg.get_by_role('button', name='Zrušiť').click(); pg.wait_for_timeout(200)
    check('Zrušiť: inštalácia sa nespustila', pg.evaluate('window.__installed') == 0 and pg.locator('.upd-pill').count() == 1)
    pg.locator('.upd-pill').click(); pg.wait_for_timeout(200)
    pg.get_by_role('button', name='Nainštalovať bez uloženia').click(); pg.wait_for_timeout(300)
    check('potvrdenie spustí inštaláciu', pg.evaluate('window.__installed') == 1)
    check('stav: inštaluje sa', 'Inštaluje sa verzia 9.9.9' in pg.locator('.sb').inner_text())
    pg.close()

    # 4) Tmavý režim: tlačidlo v stavovom riadku je čitateľné
    pg = page('new', 100); pg.evaluate("localStorage.setItem('via-theme','dark')"); pg.reload(); pg.wait_for_selector('.upd-pill', timeout=3000)
    pg.locator('.sb').screenshot(path=f'{OUT}/stavovy-riadok-tmavy.png')
    check('tmavý režim: tlačidlo viditeľné', pg.locator('.upd-pill').is_visible())
    pg.close()

    check('žiadne chyby na stránke', not errs, errs[:3])
    b.close()
print(f'{sum(R)}/{len(R)} OK'); raise SystemExit(0 if all(R) else 1)
