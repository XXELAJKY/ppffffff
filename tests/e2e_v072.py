"""Test v0.7.2: druhá téma v štýle Microsoft 365 (pás nástrojov), prepínanie a zapamätanie."""
import os
FIX = os.environ.get('FIX', '/tmp/t')
from playwright.sync_api import sync_playwright
R = []
def check(n, c, x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 860})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(os.environ.get('BASE_URL', 'http://localhost:4173/')); pg.wait_for_timeout(600)
    ui = lambda: pg.evaluate('document.documentElement.dataset.ui')
    check('predvolený vzhľad je Via', ui() == 'via')
    pg.get_by_role('button', name='Vzhľad Microsoft 365').click(); pg.wait_for_timeout(200)
    check('prepnuté na Microsoft 365', ui() == 'm365')
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…').click()
    fc.value.set_files(FIX + '/test.pdf'); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1000)
    check('logo Via.Imagia vľavo hore', 'Via.Imagia' in pg.locator('.tb .logo').inner_text())
    check('režim Čítať má pás nástrojov', pg.locator('.ctx').count() == 1 and pg.locator('.ctx .gl').first.is_visible())
    pg.get_by_role('button', name='Komentáre', exact=True).click(); pg.wait_for_timeout(500)
    labels = [t.strip() for t in pg.locator('.ctx .gl').all_inner_texts()]
    check('skupiny pásu s popismi', 'Označiť text' in labels and 'Vložiť' in labels and 'Farba' in labels, str(labels))
    h = pg.locator('.ctx').bounding_box()['height']
    check('pás nástrojov má výšku ako ribbon', h >= 95, str(h))
    pg.get_by_role('button', name='Podčiarknuť', exact=True).click()
    check('nástroj v páse sa dá zvoliť', pg.get_by_role('button', name='Podčiarknuť', exact=True).get_attribute('aria-pressed') == 'true')
    pg.reload(); pg.wait_for_timeout(600)
    check('vzhľad sa zapamätá po reštarte', ui() == 'm365')
    pg.get_by_role('button', name='Vzhľad Via').click(); pg.wait_for_timeout(200)
    check('späť na vzhľad Via', ui() == 'via' and pg.locator('.ctx').count() == 0)
    check('žiadne chyby na stránke', not errs, str(errs))
print(sum(R), '/', len(R))
