"""Test v0.7.5: podpisy ako objekty upraviteľné až do uloženia, klik na uložený podpis, CSP ako v aplikácii (Tauri)."""
import os, json, subprocess
from playwright.sync_api import sync_playwright
from PIL import Image
FIX = os.environ.get('FIX', '/tmp/t'); OUT = os.environ.get('OUT', '/tmp/t/out075'); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
CSP = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'src-tauri', 'tauri.conf.json')))['app']['security']['csp']
R = []
def check(n, c, x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x, flush=True)
def blue_box(path):
    im = Image.open(path).convert('RGB'); W, H = im.size; px = im.load()
    pts = [(x, y) for x in range(0, W, 2) for y in range(0, H, 2) if px[x, y][2] > 120 and px[x, y][0] < 90 and px[x, y][1] < 110]
    return (W, H, min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)) if pts else None
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    ctx = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True)
    # rovnaká bezpečnostná politika ako v nainštalovanej aplikácii
    def add_csp(route):
        r = route.fetch(); h = dict(r.headers); h['content-security-policy'] = CSP; route.fulfill(response=r, headers=h)
    ctx.route(lambda u: u.rstrip('/') == BASE.rstrip('/') or u.endswith('index.html'), add_csp)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'favicon' not in m.text else None)
    def settle(): pg.wait_for_timeout(500); pg.wait_for_function("!document.querySelector('.busyov')", timeout=60000); pg.wait_for_timeout(700)
    def save(name):
        with pg.expect_download() as d: pg.get_by_role('button', name='Uložiť', exact=True).first.click()
        path = f'{OUT}/{name}'; d.value.save_as(path); settle(); return path
    def render(f, n=1):
        subprocess.run(['pdftoppm', '-r', '40', '-f', str(n), '-l', str(n), '-png', f, f + '.p'], check=True)
        return next(x for x in [f + '.p-01.png', f + '.p-1.png', f + f'.p-{n:02d}.png'] if os.path.exists(x))
    pg.goto(BASE)
    # uložený podpis do pamäte (ako po predchádzajúcom kreslení)
    pg.evaluate("""() => { const c = document.createElement('canvas'); c.width = 300; c.height = 100; const g = c.getContext('2d');
      g.strokeStyle = '#1c3fb8'; g.lineWidth = 8; g.beginPath(); g.moveTo(10, 80); g.bezierCurveTo(80, 0, 150, 100, 290, 20); g.stroke();
      localStorage.setItem('via-imagia-signatures', JSON.stringify([{ id: '1', url: c.toDataURL('image/png') }])); }""")
    pg.reload()
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…', exact=False).first.click()
    fc.value.set_files(FIX + '/test.pdf'); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1200)
    pg.get_by_role('button', name='Podpis', exact=True).first.click(); pg.wait_for_timeout(300)
    check('uložený podpis je v lište', pg.locator('.sigthumb').count() == 1)
    pg.locator('.sigthumb').first.click(); pg.wait_for_timeout(600)
    check('klik na uložený podpis ho vloží ako objekt (aj s CSP aplikácie)', pg.locator('.fsig').count() == 1, str(errs[-2:]))
    page1 = pg.locator('.pdfViewer .page').first.bounding_box()
    def drag_to(x, y):
        bx = pg.locator('.fsig').first.bounding_box()
        pg.mouse.move(bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2); pg.mouse.down()
        pg.mouse.move(x + bx['width'] / 2, y + bx['height'] / 2, steps=10); pg.mouse.up(); pg.wait_for_timeout(200)
    drag_to(page1['x'] + 50, page1['y'] + 50)
    # klik mimo: zruší výber, ale objekt ostane
    pg.mouse.click(page1['x'] + page1['width'] - 30, page1['y'] + page1['height'] - 40); pg.wait_for_timeout(200)
    check('klik mimo objekt nezafixuje (ostane objektom)', pg.locator('.fsig').count() == 1 and pg.locator('.fsig.sel').count() == 0)
    # znova ho chytiť a presunúť, potom zväčšiť
    drag_to(page1['x'] + page1['width'] * 0.55, page1['y'] + page1['height'] * 0.55)
    b2 = pg.locator('.fsig').bounding_box()
    check('po kliku mimo sa dá objekt znova presunúť', abs(b2['x'] - (page1['x'] + page1['width'] * 0.55)) < 4, str(b2))
    pg.locator('.fsig').click(); pg.wait_for_timeout(150)
    h = pg.locator('.fsig .fs-se').bounding_box(); pg.mouse.move(h['x'] + 6, h['y'] + 6); pg.mouse.down(); pg.mouse.move(h['x'] + 66, h['y'] + 26, steps=8); pg.mouse.up()
    b3 = pg.locator('.fsig').bounding_box()
    check('zväčšenie za roh, pomer ostane', b3['width'] > b2['width'] + 40 and abs(b3['width'] / b3['height'] - b2['width'] / b2['height']) < 0.05)
    # druhý podpis a jeho odstránenie
    pg.locator('.sigthumb').first.click(); pg.wait_for_timeout(400)
    check('druhý podpis pribudne', pg.locator('.fsig').count() == 2)
    pg.keyboard.press('Delete'); pg.wait_for_timeout(200)
    check('Delete odstráni vybraný podpis', pg.locator('.fsig').count() == 1)
    # priblíženie: objekt ostane
    pg.get_by_role('button', name='Priblížiť').first.click(); pg.wait_for_timeout(600)
    check('objekt ostane po priblížení', pg.locator('.fsig').count() == 1)
    pg.get_by_role('button', name='Oddialiť').first.click(); pg.wait_for_timeout(600)
    # uloženie zapíše podpis do PDF na miesto objektu
    f = save('signed.pdf')
    check('po uložení je podpis v PDF a objekt zmizol', pg.locator('.fsig').count() == 0 and 'image' in subprocess.run(['pdfimages', '-list', '-f', '1', '-l', '1', f], capture_output=True, text=True).stdout.split('\n', 2)[-1])
    bb = blue_box(render(f))
    check('podpis je v PDF tam, kde bol objekt (pravá dolná časť)', bb and bb[2] > bb[0] * 0.5 and bb[3] > bb[1] * 0.5, str(bb))
    pg.get_by_role('button', name='Späť').first.click(); settle()
    check('Späť vráti vloženie podpisu', 'image' not in subprocess.run(['pdfimages', '-list', '-f', '1', '-l', '1', save('undo.pdf')], capture_output=True, text=True).stdout.split('\n', 2)[-1])
    # nový podpis z okna kreslenia, nakreslený, ostáva objektom
    pg.get_by_role('button', name='Nakresliť podpis…').first.click(); cv = pg.locator('.sigcv').bounding_box()
    pg.mouse.move(cv['x'] + 40, cv['y'] + 60); pg.mouse.down(); pg.mouse.move(cv['x'] + 300, cv['y'] + 90, steps=15); pg.mouse.up()
    pg.get_by_role('button', name='Použiť podpis').click(); pg.wait_for_timeout(500)
    check('nakreslený podpis je objekt', pg.locator('.fsig').count() == 1)
    pg.get_by_role('button', name='Nakresliť podpis…').first.click(); pg.locator('.sigpick').first.click(); pg.wait_for_timeout(500)
    check('výber uloženého podpisu v okne ho vloží ako objekt', pg.locator('.fsig').count() == 2)
    check('žiadne chyby v konzole', not errs, str(errs[:3]))
print(f'{sum(R)}/{len(R)} OK')
