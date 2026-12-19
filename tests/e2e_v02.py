"""Test etapy 1: strany (otočiť, zmazať, vložiť, poradie, extrahovať, rozdeliť, zlúčiť) a anotácie.
Overuje aj výstupné súbory nezávislými nástrojmi (pypdf, poppler)."""
import os, re, sys, subprocess, zipfile, glob
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

FIX = os.environ.get('FIX', '/tmp/t'); BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
OUT = os.environ.get('OUT', '/tmp/t/out'); os.makedirs(OUT, exist_ok=True)
import shutil; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
R = []
def check(name, cond, extra=''):
    R.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name, extra, flush=True)

def settle(pg):
    pg.wait_for_function("!document.querySelector('.busyov')", timeout=30000); pg.wait_for_timeout(400)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(BASE)
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…').click()
    fc.value.set_files(FIX + '/test.pdf'); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1000)

    def save(name):
        with pg.expect_download(timeout=30000) as d: pg.get_by_role('button', name='Uložiť', exact=True).click()
        path = f'{OUT}/{name}'; d.value.save_as(path); return path
    def npages(path): return len(PdfReader(path).pages)

    # ---------- STRANY ----------
    pg.get_by_role('button', name='Strany', exact=True).click()
    pg.wait_for_selector('.tile'); check('mriežka: 12 strán', pg.locator('.tile').count() == 12)
    pg.locator('.tile').nth(1).click(); pg.get_by_role('button', name='Otočiť vpravo').click(); settle(pg)
    path = save('rot.pdf'); rot = [pg_.get('/Rotate', 0) for pg_ in PdfReader(path).pages]
    check('otočenie strany 2 o 90°', rot[1] == 90 and rot[0] == 0, str(rot[:3]))
    pg.get_by_role('button', name='Späť', exact=True).click(); settle(pg)
    path = save('undo.pdf'); check('späť vráti otočenie', PdfReader(path).pages[1].get('/Rotate', 0) == 0)
    pg.get_by_role('button', name='Znova', exact=True).click(); settle(pg)
    check('znova použije otočenie', PdfReader(save('redo.pdf')).pages[1].get('/Rotate', 0) == 90)
    pg.get_by_role('button', name='Späť', exact=True).click(); settle(pg)
    # viacnásobný výber a zmazanie
    pg.locator('.tile').nth(2).click(); pg.locator('.tile').nth(4).click(modifiers=['Shift']); pg.get_by_role('button', name='Zmazať', exact=True).click()
    pg.get_by_role('button', name='Zmazať', exact=True).last.click(); settle(pg)
    check('zmazanie 3 strán (3-5)', pg.locator('.tile').count() == 9)
    p9 = save('del.pdf'); check('výstup má 9 strán', npages(p9) == 9)
    pg.get_by_role('button', name='Späť', exact=True).click(); settle(pg)
    check('späť po zmazaní: 12', pg.locator('.tile').count() == 12)
    # vloženie prázdnej
    pg.locator('.tile').nth(0).click(); pg.get_by_role('button', name='Vložiť prázdnu').click(); settle(pg)
    pb = save('blank.pdf'); r = PdfReader(pb)
    check('prázdna strana vložená za 1.', len(r.pages) == 13 and not (r.pages[1].extract_text() or '').strip(), str(len(r.pages)))
    pg.get_by_role('button', name='Späť', exact=True).click(); settle(pg)
    # preusporiadanie ťahaním: strana 1 pred stranu 4
    pg.locator('.tile').nth(0).drag_to(pg.locator('.tile').nth(3)); settle(pg)
    pr = save('reorder.pdf'); txt = [(x.extract_text() or '')[:14] for x in PdfReader(pr).pages[:4]]
    check('preusporiadanie ťahaním', 'Kapitola 2' in txt[0] and 'Kapitola 1' in txt[2], str(txt))
    pg.get_by_role('button', name='Späť', exact=True).click(); settle(pg)
    # extrahovať
    pg.get_by_role('button', name='Extrahovať…').click(); pg.locator('.modal input[type=text]').fill('2-3,7')
    with pg.expect_download() as d: pg.locator('.modal').get_by_role('button', name='Uložiť').click()
    d.value.save_as(OUT + '/ext.pdf'); r = PdfReader(OUT + '/ext.pdf')
    check('extrakcia strán 2-3,7', len(r.pages) == 3 and 'Kapitola 7' in r.pages[2].extract_text())
    # rozdeliť po 5
    pg.get_by_role('button', name='Rozdeliť…').click(); pg.locator('.modal input[type=number]').fill('5')
    with pg.expect_download() as d: pg.get_by_role('button', name='Rozdeliť a uložiť').click()
    d.value.save_as(OUT + '/split.zip'); z = zipfile.ZipFile(OUT + '/split.zip'); names = z.namelist(); z.extractall(OUT + '/split')
    counts = sorted(npages(OUT + '/split/' + n) for n in names)
    check('rozdelenie po 5: 3 súbory (5,5,2)', counts == [2, 5, 5], str(counts))
    # rozdeliť podľa záložiek
    pg.get_by_role('button', name='Rozdeliť…').click(); pg.get_by_label('Podľa záložiek najvyššej úrovne').check()
    with pg.expect_download() as d: pg.get_by_role('button', name='Rozdeliť a uložiť').click()
    d.value.save_as(OUT + '/split2.zip'); z = zipfile.ZipFile(OUT + '/split2.zip'); z.extractall(OUT + '/split2')
    counts = sorted(npages(OUT + '/split2/' + n) for n in z.namelist()); check('rozdelenie podľa záložiek (4,4,4)', counts == [4, 4, 4], str(counts))
    # zlúčiť
    pg.get_by_role('button', name='Zlúčiť PDF…').click(); pg.wait_for_timeout(3000); pg.screenshot(path=OUT+'/merge.png'); print(pg.locator('.modal').all_inner_texts(), errs[-3:]); pg.wait_for_selector('.mlist li')
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Pridať súbory…').click()
    fc.value.set_files(FIX + '/test.pdf'); pg.wait_for_function("document.querySelectorAll('.mlist li').length==2")
    pg.locator('.mlist input').nth(1).fill('1-2'); pg.get_by_role('button', name='Zlúčiť', exact=True).click(); settle(pg)
    pm = save('merged.pdf'); r = PdfReader(pm)
    check('zlúčenie 12 + 2 strany', len(r.pages) == 14 and 'Kapitola 2' in r.pages[13].extract_text(), str(len(r.pages)))
    pg.get_by_role('button', name='Späť', exact=True).click(); settle(pg)
    check('späť po zlúčení: 12', pg.locator('.tile').count() == 12)

    # ---------- ANOTÁCIE ----------
    pg.get_by_role('button', name='Komentáre', exact=True).click(); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1000)
    def line_box(text):
        return pg.evaluate("""(t)=>{const s=[...document.querySelectorAll('.page[data-page-number="1"] .textLayer span')].find(x=>x.textContent.includes(t));
          if(!s) return null; s.scrollIntoView({block:'center'}); const r=s.getBoundingClientRect(); return {l:r.left,t:r.top,w:r.width,h:r.height}}""", text)
    def select_line(text):
        bx = line_box(text); pg.wait_for_timeout(200); bx = line_box(text)
        y = bx['t'] + bx['h'] / 2; pg.mouse.move(bx['l'] + 3, y); pg.mouse.down(); pg.mouse.move(bx['l'] + bx['w'] - 4, y, steps=8); pg.mouse.up()
        settle(pg)
    pg.get_by_role('button', name='Zvýrazniť', exact=True).click(); select_line('Odsek 1.')
    pg.get_by_role('button', name='Podčiarknuť', exact=True).click(); select_line('Odsek 3.')
    pg.get_by_role('button', name='Prečiarknuť', exact=True).click(); select_line('Odsek 5.')
    check('panel: 3 anotácie textu', pg.locator('.right .card').count() == 3, str(pg.locator('.right .card').count()))
    # kreslenie
    pg.get_by_role('button', name='Kresliť').click()
    pg.evaluate("document.querySelector('.scroll').scrollTop=0"); pg.wait_for_timeout(300)
    box = pg.locator('.page[data-page-number="1"]').bounding_box(); box['height'] = min(box['height'], 560)
    x0, y0 = box['x'] + box['width'] * 0.2, box['y'] + box['height'] * 0.7
    pg.mouse.move(x0, y0); pg.mouse.down()
    for i in range(1, 25): pg.mouse.move(x0 + i * 8, y0 + (30 if i % 4 < 2 else -30), steps=2)
    pg.mouse.up(); settle(pg)
    # poznámka
    pg.get_by_role('button', name='Poznámka').click(); pg.mouse.click(box['x'] + box['width'] * 0.8, box['y'] + box['height'] * 0.1)
    pg.wait_for_selector('.modal textarea'); pg.locator('.modal textarea').fill('Poznámka: čaká ďalší ťah ľadu'); pg.get_by_role('button', name='Vložiť').click(); settle(pg)
    # textové pole
    pg.get_by_role('button', name='Textové pole').click()
    bx2, by2 = box['x'] + box['width'] * 0.15, box['y'] + box['height'] * 0.5
    pg.mouse.move(bx2, by2); pg.mouse.down(); pg.mouse.move(bx2 + 260, by2 + 70, steps=6); pg.mouse.up()
    pg.wait_for_selector('.modal textarea'); pg.locator('.modal textarea').fill('Žltý ľad čaká ňufáka'); pg.locator('.modal select').select_option('14'); pg.get_by_role('button', name='Vložiť').click(); settle(pg)
    pg.wait_for_function("document.querySelectorAll('.right .card').length>=6", timeout=15000)
    kinds = pg.locator('.right .card small').all_inner_texts()
    check('panel: všetky druhy anotácií', all(any(k in x for x in kinds) for k in ['Zvýraznenie', 'Podčiarknutie', 'Prečiarknutie', 'Kreslenie', 'Poznámka', 'Textové pole']), str(kinds))
    pg.screenshot(path=OUT + '/annots.png')
    pa = save('annots.pdf'); r = PdfReader(pa)
    subs = sorted(str(a.get_object()['/Subtype']) for a in r.pages[0]['/Annots'])
    check('PDF obsahuje 6 anotácií správnych typov', subs == ['/FreeText', '/Highlight', '/Ink', '/StrikeOut', '/Text', '/Underline'], str(subs))
    ft = [a.get_object() for a in r.pages[0]['/Annots'] if a.get_object()['/Subtype'] == '/FreeText'][0]
    check('FreeText: diakritika v obsahu', str(ft['/Contents']) == 'Žltý ľad čaká ňufáka', str(ft['/Contents']))
    check('všetky anotácie majú AP', all('/AP' in a.get_object() for a in r.pages[0]['/Annots']))
    # nezávislé vykreslenie (poppler)
    res = subprocess.run(['pdftoppm', '-r', '80', '-f', '1', '-l', '1', '-png', pa, OUT + '/pop'], capture_output=True, text=True)
    check('poppler vykreslí bez chýb', res.returncode == 0 and not res.stderr.strip(), res.stderr[:200])
    from PIL import Image
    im = Image.open(glob.glob(OUT + '/pop*.png')[0]).convert('RGB'); px = im.load(); W, H = im.size
    yellow = sum(1 for x in range(0, W, 2) for y in range(0, H, 2) if px[x, y][0] > 240 and px[x, y][1] > 215 and px[x, y][2] < 140)
    red = sum(1 for x in range(0, W, 2) for y in range(0, H, 2) if px[x, y][0] > 180 and px[x, y][1] < 90 and px[x, y][2] < 90)
    check('poppler: žlté zvýraznenie viditeľné', yellow > 80, str(yellow)); check('poppler: červené čiary (podčiarknutie, kreslenie)', red > 80, str(red))
    # mazanie a úprava z panela
    n0 = pg.locator('.right .card').count()
    pg.locator('.right .card', has_text='Poznámka ·').first.get_by_role('button', name='Upraviť').click()
    pg.locator('.modal textarea').fill('Upravený text'); pg.get_by_role('button', name='Vložiť').click(); settle(pg)
    pg.wait_for_function("[...document.querySelectorAll('.right .ctext')].some(e=>e.textContent==='Upravený text')", timeout=10000); check('úprava poznámky', True)
    pg.locator('.right .card', has_text='Kreslenie').first.get_by_role('button', name='Zmazať').click(); settle(pg)
    pg.wait_for_function(f"document.querySelectorAll('.right .card').length=={n0-1}", timeout=10000); check('zmazanie anotácie', True)
    r2 = PdfReader(save('annots2.pdf')); subs2 = sorted(str(a.get_object()['/Subtype']) for a in r2.pages[0]['/Annots'])
    check('uložený PDF: bez kreslenia', '/Ink' not in subs2 and len(subs2) == 5, str(subs2))
    # znovuotvorenie uloženého súboru
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť…').click()
    fc.value.set_files(OUT + '/annots2.pdf')
    pg.get_by_role('button', name='Zahodiť a otvoriť').click() if pg.get_by_role('button', name='Zahodiť a otvoriť').count() else None
    pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1500)
    check('znovuotvorenie: anotácie v paneli', pg.locator('.right .card').count() == 5, str(pg.locator('.right .card').count()))
    check('žiadne chyby v konzole', not [e for e in errs if 'Failed to load resource' not in e], str(errs[:4]))
    b.close()
print(f'\n{sum(R)}/{len(R)} OK'); sys.exit(0 if all(R) else 1)
