"""Test v0.9.1: webový odkaz v PDF nenahradí okno programu a neuložené zmeny ostanú (CSP ako v aplikácii)."""
import os, json
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
FIX = os.environ.get('FIX', '/tmp/t'); OUT = os.environ.get('OUT', '/tmp/t/out091'); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
CSP = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src-tauri', 'tauri.conf.json')))['app']['security']['csp']
PDF = OUT + '/odkazy.pdf'
c = canvas.Canvas(PDF); c.setFont('Helvetica', 18)
for y, t, u in [(700, 'WEB', 'https://example.com/cesta?x=1'), (640, 'MAIL', 'mailto:test@example.com'), (580, 'FTP', 'ftp://example.com/x')]:
    c.drawString(100, y, t); c.linkURL(u, (90, y - 10, 300, y + 25))
c.drawString(100, 520, 'DNU'); c.linkRect('', 'ciel', (90, 510, 300, 545)); c.showPage(); c.bookmarkPage('ciel'); c.drawString(100, 700, 'Strana 2'); c.showPage(); c.save()
R = []
def check(n, c, x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x if not c else '', flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    ctx = b.new_context(viewport={'width': 1360, 'height': 860}); errs = []; ext = []
    def route(r):
        u = r.request.url
        if '4173' not in u and u.startswith('http'): ext.append(u); return r.abort()
        if u.split('4173')[-1].split('?')[0] in ('', '/', '/index.html'):
            q = r.fetch(); h = dict(q.headers); h['content-security-policy'] = CSP; return r.fulfill(response=q, headers=h)
        r.continue_()
    ctx.route('**/*', route)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script('window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; };')
    pg.goto(BASE)
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…').first.click()
    fc.value.set_files(PDF); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_selector('.annotationLayer a'); pg.wait_for_timeout(500)
    # neuložená zmena
    pg.get_by_role('button', name='Strany', exact=True).click(); pg.locator('.tile').nth(1).click(); pg.get_by_role('button', name='Otočiť vpravo').click(); pg.wait_for_timeout(800)
    pg.get_by_role('button', name='Čítať', exact=True).click(); pg.wait_for_selector('.annotationLayer a'); pg.wait_for_timeout(500)
    link = lambda s: pg.locator(f'.annotationLayer a[href^="{s}"]').first
    opened = lambda: pg.evaluate('window.__opened')
    alive = lambda: pg.url.startswith(BASE) and pg.get_by_text('Neuložené zmeny').is_visible()
    web = 'https://example.com/cesta?x=1'
    link('https').click(); pg.wait_for_timeout(300)
    check('klik na odkaz: program sa opýta a ukáže celú adresu', web in pg.locator('.modal').inner_text())
    pg.screenshot(path=f'{OUT}/odkaz.png')
    check('dokument s neuloženými zmenami ostal otvorený', alive())
    pg.get_by_role('button', name='Zrušiť').click(); pg.wait_for_timeout(200)
    check('Zrušiť: nič sa neotvorí', opened() == [] and alive())
    link('https').click(); pg.get_by_role('button', name='Otvoriť', exact=True).last.click(); pg.wait_for_timeout(300)
    check('Otvoriť: odkaz ide do prehliadača, dokument ostáva', opened() == [web] and alive(), opened())
    for what, kw in [('stredné tlačidlo', {'button': 'middle'}), ('Ctrl + klik', {'modifiers': ['Control']}), ('Shift + klik', {'modifiers': ['Shift']})]:
        link('https').click(**kw); pg.wait_for_timeout(300)
        check(f'{what}: tiež sa opýta', pg.locator('.modal').count() == 1 and alive() and len(ctx.pages) == 1)
        pg.get_by_role('button', name='Zrušiť').click(); pg.wait_for_timeout(150)
    link('mailto').click(); pg.wait_for_timeout(200); check('e-mail: poštový program', 'poštovom programe' in pg.locator('.modal').inner_text()); pg.get_by_role('button', name='Zrušiť').click()
    if link('ftp').count():
        link('ftp').click(); pg.wait_for_timeout(200); check('iný typ odkazu sa neotvorí', pg.locator('.modal').count() == 0 and 'neotvára' in pg.locator('.banner').inner_text() and alive())
    pg.locator('.annotationLayer .linkAnnotation a').last.click(); pg.wait_for_timeout(700)
    check('odkaz vnútri dokumentu funguje ako doteraz', 'Strana 2 z 2' in pg.locator('.sb').inner_text() and pg.locator('.modal').count() == 0, pg.locator('.sb').inner_text())
    check('program sám nič zo siete nenačítal', ext == [], ext)
    check('žiadne chyby na stránke', not errs, errs[:3])
    b.close()
print(f'{sum(R)}/{len(R)} OK'); raise SystemExit(0 if all(R) else 1)
