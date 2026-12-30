"""Test v0.9.0: voliteľný priečinok custom/ (rozhranie s podstrčeným priečinkom, CSP ako v aplikácii).
Čítanie z disku a správanie pri aktualizácii overuje tests/native_custom.mjs na serveroch GitHubu."""
import os, json, base64, copy
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FIX = os.environ.get('FIX', '/tmp/t'); OUT = os.environ.get('OUT', '/tmp/t/out090'); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
CSP = json.load(open(os.path.join(ROOT, 'src-tauri', 'tauri.conf.json')))['app']['security']['csp']
VER = json.load(open(os.path.join(ROOT, 'package.json')))['version']
EX = os.path.join(ROOT, 'custom-example')
FILES = {n: open(os.path.join(EX, n), 'rb').read() for n in os.listdir(EX) if n != 'README.md' and os.path.isfile(os.path.join(EX, n))}
CONF = json.loads(FILES['custom.json'])
R = []
def check(n, c, x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x if not c else '', flush=True)
MOCK = """
window.__log = []; window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; };
const F = %s;
window.__VIA_CUSTOM_TEST__ = {
  async exists() { return F !== null; },
  async read(n) { if (F === 'hang') return new Promise(() => {}); if (!(n in F)) throw 'súbor neexistuje'; return Uint8Array.from(atob(F[n]), c => c.charCodeAt(0)); },
  async log(t) { window.__log.push(t); } };
"""
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    errs = []
    def start(files, scheme='light', storage=None, conf=None):
        """files: None = bez priečinka, dict = obsah priečinka; conf = zmenený custom.json"""
        if conf is not None: files = {**files, 'custom.json': conf if isinstance(conf, bytes) else json.dumps(conf).encode()}
        ctx = b.new_context(viewport={'width': 1360, 'height': 860}, color_scheme=scheme)
        def add_csp(route):
            r = route.fetch(); h = dict(r.headers); h['content-security-policy'] = CSP; route.fulfill(response=r, headers=h)
        ctx.route(lambda u: u.split('4173')[-1].split('?')[0] in ('', '/', '/index.html'), add_csp)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        enc = files if files is None or files == 'hang' else {k: base64.b64encode(v).decode() for k, v in files.items()}
        pg.add_init_script(MOCK % json.dumps(enc))
        if storage: pg.add_init_script('if(!sessionStorage.s){sessionStorage.s=1;' + ''.join(f'localStorage.setItem({k!r},{v!r});' for k, v in storage.items()) + '}')
        pg.goto(BASE); pg.wait_for_selector('.tb', timeout=9000); pg.wait_for_timeout(150)
        return pg
    log = lambda pg: '\n'.join(pg.evaluate('window.__log'))
    var = lambda pg, v: pg.evaluate(f"getComputedStyle(document.documentElement).getPropertyValue('{v}').trim()").upper()
    bg = lambda pg, s, prop='backgroundColor': pg.evaluate(f"getComputedStyle(document.querySelector('{s}')).{prop}")
    ds = lambda pg, k: pg.evaluate(f'document.documentElement.dataset.{k} ?? null')
    def about(pg): pg.get_by_role('button', name='O programe').click(); pg.wait_for_timeout(200); return pg.locator('.about')
    def opendoc(pg):
        with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…').first.click()
        fc.value.set_files(FIX + '/test.pdf'); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(500)
    def original(pg, what):
        """Program vyzerá presne ako bez custom/."""
        check(f'{what}: predvolený vzhľad Via bez vlastných farieb', ds(pg, 'ui') == 'via' and ds(pg, 'custom') is None and '--acc' not in (pg.evaluate("document.documentElement.getAttribute('style')") or '') and var(pg, '--acc') == '#087F91')
        check(f'{what}: hlavička Via.Imagia', pg.locator('.tb .logo').inner_text().split() == ['Via.Imagia', 'PDF', 'Editor'] and pg.locator('.tb .logo img').count() == 0)
        a = about(pg)
        check(f'{what}: pôvodné okno O programe', 'VIAIMAGIA.COM' in a.inner_text() and a.locator('.ab-coffee').count() == 1 and a.locator('.ab-img').count() == 0)
        pg.keyboard.press('Escape'); pg.context.close()

    # 1) bez custom/
    pg = start(None)
    check('bez custom/: nič sa nezapisuje do logu', log(pg) == '')
    pg.get_by_role('button', name='Vzhľad Microsoft 365').click(); check('bez custom/: prepínač Via -> M365', ds(pg, 'ui') == 'm365')
    pg.get_by_role('button', name='Vzhľad Via').click(); check('bez custom/: prepínač M365 -> Via', ds(pg, 'ui') == 'via' and pg.evaluate("localStorage.getItem('via-custom-ui')") is None)
    original(pg, 'bez custom/')

    # 2) platný custom/ (custom-example); používateľ mal predtým uložený iný vzhľad
    pg = start(FILES, storage={'via-ui': 'm365'})
    check('platný: log bez chýb', 'načítané bez chýb' in log(pg) and VER in log(pg), log(pg))
    check('platný: téma je predvolená', ds(pg, 'custom') == '1' and var(pg, '--acc') == '#3F6B3A')
    check('platný: logo a názov v hlavičke', 'Vzorová firma' in pg.locator('.tb .logo').inner_text() and pg.evaluate("document.querySelector('.logo-img').naturalWidth") > 0)
    check('platný: farba hlavičky', bg(pg, '.tb') == 'rgb(46, 58, 43)', bg(pg, '.tb'))
    opendoc(pg); pg.get_by_role('button', name='Komentáre', exact=True).click(); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/svetla.png')
    a = about(pg); t = a.inner_text()
    check('platný: údaje o autorovi sú z custom/', 'Meno Priezvisko' in t and 'VIAIMAGIA' not in t and 'Claude' not in t and '© 2026 Vzorová firma' in t, t)
    check('platný: bez bloku Buy Me a Coffee', a.locator('.ab-coffee').count() == 0)
    check('platný: verzia je z programu', f'Verzia {VER}' in t)
    check('platný: zmienka o licenciách ostáva', 'THIRD-PARTY-NOTICES' in t)
    a.get_by_role('link', name='example.com', exact=True).click(); check('platný: odkaz sa otvorí', pg.evaluate('window.__opened') == ['https://example.com'])
    pg.screenshot(path=f'{OUT}/o-programe.png'); pg.keyboard.press('Escape')
    if pg.locator('.about').count(): pg.get_by_role('button', name='Zavrieť', exact=True).last.click()
    check('platný: stavový riadok', '© 2026 Vzorová firma' in pg.locator('.sb').inner_text() and VER in pg.locator('.sb').inner_text())
    pg.get_by_role('button', name='Vzhľad Via').click(); pg.wait_for_timeout(100)
    check('platný: existujúca téma Via je nezmenená', var(pg, '--acc') == '#087F91' and ds(pg, 'custom') is None and 'Via.Imagia' in pg.locator('.tb .logo').inner_text())
    pg.reload(); pg.wait_for_selector('.tb'); pg.wait_for_timeout(150)
    check('platný: vlastná voľba používateľa sa zapamätá', ds(pg, 'custom') is None and ds(pg, 'ui') == 'via')
    pg.get_by_role('button', name='Vzhľad Microsoft 365').click(); pg.get_by_role('button', name='Vzhľad Vzorová téma').click(); pg.wait_for_timeout(100)
    check('platný: návrat na vlastnú tému', ds(pg, 'custom') == '1')
    check('platný: pôvodná voľba bez custom/ ostala', pg.evaluate("localStorage.getItem('via-ui')") == 'm365')
    pg.context.close()
    pg = start(FILES, 'dark')
    check('platný, tmavý režim', var(pg, '--acc') == '#8CC084' and bg(pg, '.tb') == 'rgb(27, 36, 26)')
    opendoc(pg); pg.get_by_role('button', name='Komentáre', exact=True).click(); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/tmava.png'); pg.context.close()

    # 3) rozloženie m365, svetlá hlavička, dopočítané farby textu, BOM
    c = copy.deepcopy(CONF); c['theme']['layout'] = 'm365'; c['theme']['light'] = {'accent': '#FFD400', 'header': '#FFFFFF'}; c['theme']['header'] = {'title': '', 'subtitle': '', 'logo': 'logo.svg'}
    pg = start(FILES, conf=b'\xef\xbb\xbf' + json.dumps(c).encode())
    check('m365 + BOM: bez chýb', 'bez chýb' in log(pg), log(pg))
    check('m365: pás nástrojov a svetlá hlavička s tmavým textom', ds(pg, 'ui') == 'm365' and var(pg, '--on-navy') == '#14202E' and var(pg, '--on-acc') == '#14202E')
    check('m365: len logo bez názvu', pg.locator('.tb .logo').inner_text().strip() == '' and pg.locator('.logo-img').count() == 1)
    opendoc(pg); pg.screenshot(path=f'{OUT}/m365-svetla-hlavicka.png'); pg.context.close()

    # 4) chybný custom/ ako celok
    for what, f in {'chýba custom.json': {}, 'neplatný JSON': {'custom.json': b'{"theme": {'}, 'JSON nie je objekt': {'custom.json': b'[1,2]'}, 'prázdny súbor': {'custom.json': b''}, 'binárny odpad': {'custom.json': bytes(range(256))}, 'zlé typy častí': {'custom.json': b'{"format":1,"theme":5,"about":[]}'}}.items():
        pg = start(f); check(f'{what}: chyba je v logu', 'Počet problémov' in log(pg), log(pg)); original(pg, what)
    pg = start('hang'); check('zaseknuté čítanie: program sa spustí a zapíše chybu', 'príliš dlho' in log(pg)); original(pg, 'zaseknuté čítanie')

    # 5) čiastočne chybný: dobré položky platia, zlé majú predvolené hodnoty
    c = copy.deepcopy(CONF)
    c['theme']['light']['accent'] = 'red;} body{display:none'; c['theme']['light']['panel'] = 5; c['theme']['layout'] = 'iny'; c['theme']['css'] = 'x'
    c['theme']['header']['logo'] = '../tajne.png'; c['about']['logo'] = 'zly.png'; c['about']['version'] = '99.0'; c['about']['title'] = '<img src=x onerror=window.__xss=1>'
    c['about']['credits'] = [{'label': 'Autor', 'value': 'Dobrý Riadok', 'url': 'javascript:window.__xss=1'}, {'label': 'bez hodnoty'}, 7]
    pg = start({**FILES, 'zly.png': b'nie som obrazok'}, conf=c); l = log(pg)
    check('čiastočne chybný: zlé farby sú predvolené, dobré platia', var(pg, '--acc') == '#087F91' and var(pg, '--panel') in ('#FFF', '#FFFFFF') and var(pg, '--navy') == '#2E3A2B')
    for k in ['light.accent', 'light.panel', 'theme.layout', 'theme.css', 'header.logo', 'about.logo', 'about.version', 'credits[0].url', 'credits[1]', 'credits[2]']: check(f'čiastočne chybný: v logu je {k}', k in l, l)
    check('čiastočne chybný: predvolené logo v hlavičke', pg.locator('.logo-img').count() == 0 and pg.locator('.tb .logo svg').count() == 1)
    a = about(pg); t = a.inner_text()
    check('čiastočne chybný: O programe funguje, verzia je z programu', 'Dobrý Riadok' in t and f'Verzia {VER}' in t and '99.0' not in t and a.locator('.ab-credits a').count() == 0)
    check('HTML a skripty z custom/ sa nespustia', '<img src=x' in t and pg.evaluate('window.__xss') is None)
    pg.context.close()
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" onload="parent.__xss=1"><script>window.top.__xss=1</script><rect width="9" height="9"/></svg>'
    pg = start({**FILES, 'logo-hlavicka.svg': svg}); check('skript v SVG sa nespustí', pg.locator('.logo-img').count() == 1 and pg.evaluate('window.__xss') is None); pg.context.close()

    check('žiadne chyby na stránke', not errs, errs[:3])
    b.close()
print(f'{sum(R)}/{len(R)} OK'); raise SystemExit(0 if all(R) else 1)
