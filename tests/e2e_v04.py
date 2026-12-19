"""Test etapy 3: OCR, redakcia, porovnanie, optimalizácia, metadáta. Výstupy overuje nezávisle (poppler, qpdf, pypdf)."""
import os, sys, shutil, subprocess
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

FIX = os.environ.get('FIX', '/tmp/t'); BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
OUT = os.environ.get('OUT', '/tmp/t/out4'); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
R = []
def check(name, cond, extra=''):
    R.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name, extra, flush=True)
def text(path, page=None):
    a = ['pdftotext', '-layout'] + (['-f', str(page), '-l', str(page)] if page else []) + [path, '-']
    return subprocess.run(a, capture_output=True, text=True).stdout

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    def settle(t=300000): pg.wait_for_function("!document.querySelector('.busyov')", timeout=t); pg.wait_for_timeout(500)
    def opendoc(path):
        if pg.locator('.pdfViewer .page').count() == 0:
            with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…').click()
        else:
            with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť…', exact=True).click()
        fc.value.set_files(path); pg.wait_for_timeout(700)
        if pg.get_by_role('button', name='Zahodiť a otvoriť').count(): pg.get_by_role('button', name='Zahodiť a otvoriť').click()
        pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1500)
    def save(name):
        with pg.expect_download(timeout=60000) as d: pg.get_by_role('button', name='Uložiť', exact=True).click()
        path = f'{OUT}/{name}'; d.value.save_as(path); return path
    def mode(n): pg.get_by_role('button', name=n, exact=True).click(); pg.wait_for_timeout(500)
    pg.goto(BASE)

    # ---------- OCR ----------
    opendoc(FIX + '/scan.pdf'); mode('OCR')
    check('sken nemá text pred OCR', len(text(FIX + '/scan.pdf').strip()) < 5)
    pg.get_by_role('button', name='Rozpoznať text…').click(); pg.locator('.modal select').nth(1).select_option('150')
    pg.locator('.modal').get_by_role('button', name='Rozpoznať', exact=True).click(); settle()
    o1 = save('ocr.pdf'); t = text(o1)
    check('OCR: rozpoznané kľúčové slová', 'Kapitola' in t and 'Odsek' in t and 'zmluva' in t.lower(), t[:80].replace('\n', ' '))
    check('OCR: rozpoznané obe strany', 'strana 1' in text(o1, 1).lower() and 'strana 2' in text(o1, 2).lower(), text(o1, 2)[:60].replace('\n', ' '))
    r = subprocess.run(['pdftoppm', '-r', '50', '-png', o1, OUT + '/o'], capture_output=True, text=True)
    check('OCR: výstup sa vykreslí', r.returncode == 0 and not r.stderr.strip(), r.stderr[:100])
    chk = subprocess.run(['qpdf', '--check', o1], capture_output=True, text=True)
    check('OCR: qpdf nehlási chyby štruktúry', chk.returncode in (0, 3) and 'No syntax or stream encoding errors' in chk.stdout, chk.stdout[-120:])
    pg.get_by_label if False else None
    pg.get_by_role('button', name='Zobrazenie', exact=True).click(); pg.locator('input[type=search]').fill('zhotovitel'); pg.wait_for_timeout(1500)
    check('po OCR sa dá v aplikácii hľadať', pg.locator('.qc').inner_text().strip() not in ('', 'nenájdené'), pg.locator('.qc').inner_text())
    pg.locator('input[type=search]').fill('')

    # ---------- REDAKCIA ----------
    opendoc(FIX + '/test.pdf'); mode('Redakcia')
    pg.get_by_role('button', name='Nájsť a označiť text…').click(); pg.locator('.modal input.wide').fill('Zhotovitel'); pg.locator('.modal').get_by_role('button', name='Nájsť a označiť', exact=True).click(); settle()
    pg.wait_for_selector('.redmark'); n = pg.locator('.right .card').count()
    check('redakcia: označené výskyty na všetkých stranách', n == 12 * 12, str(n))
    # zmaž označenia z druhej strany ďalej: ponechaj len strany 1 a 3
    pg.get_by_role('button', name='Zrušiť označenia').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Nájsť a označiť text…').click(); pg.locator('.modal input.wide').fill('Odsek 3.'); pg.locator('.modal').get_by_role('button', name='Nájsť a označiť', exact=True).click(); settle()
    # ponechať len označenia na stranách 1 a 3
    cards = pg.locator('.right .card'); total = cards.count()
    i = total - 1
    while i >= 0:
        small = cards.nth(i).locator('small').inner_text()
        if small.strip() not in ('Strana 1', 'Strana 3'): cards.nth(i).get_by_role('button', name='Zmazať').click()
        i -= 1
    pg.wait_for_timeout(300); check('redakcia: ponechané 2 označenia (strany 1 a 3)', pg.locator('.right .card').count() == 2, str(pg.locator('.right .card').count()))
    pg.screenshot(path=OUT + '/marks.png')
    # ručná oblasť na strane 2: nadpis
    pg.get_by_role('button', name='Označiť oblasť').click(); pg.locator('.page[data-page-number="2"]').scroll_into_view_if_needed(); pg.wait_for_timeout(500)
    pg.evaluate("() => { const el = document.querySelector('.scroll'); const p = el.querySelector('.page[data-page-number=\"2\"]'); el.scrollTop = p.offsetTop - 20; }"); pg.wait_for_timeout(500)
    bx = pg.locator('.page[data-page-number="2"]').bounding_box(); vis_y = bx['y'] + 40
    pg.mouse.move(bx['x'] + 80, vis_y + 60); pg.mouse.down(); pg.mouse.move(bx['x'] + 600, vis_y + 130, steps=5); pg.mouse.up(); pg.wait_for_timeout(500)
    check('redakcia: ručne označená oblasť', pg.locator('.right .card').count() == 3)
    pg.get_by_role('button', name=lambda n: n.startswith('Zakryť natrvalo')) if False else None
    pg.get_by_role('button', name='Zakryť natrvalo (3)').click(); pg.locator('.modal select').select_option('150')
    pg.locator('.modal').get_by_role('button', name='Zakryť natrvalo').click(); settle()
    rd = save('redacted.pdf')
    t1, t2, t3 = text(rd, 1), text(rd, 2), text(rd, 3)
    check('redakcia: strana 1 bez extrahovateľného textu', len(t1.strip()) == 0, repr(t1[:40]))
    check('redakcia: strana 2 zakrytá (text odstránený)', len(t2.strip()) == 0)
    check('redakcia: neoznačená strana 4 ostala s textom', 'Zhotovitel' in text(rd, 4))
    q = subprocess.run(['qpdf', '--qdf', '--object-streams=disable', '--stream-data=uncompress', rd, OUT + '/rd.qdf'], capture_output=True, text=True)
    raw = open(OUT + '/rd.qdf', 'rb').read()
    check('redakcia: v súbore nezostal pôvodný text strán 1-3 (Kapitola 1/2/3)', b'Kapitola 1:' not in raw and b'Kapitola 2:' not in raw and b'Kapitola 3:' not in raw)
    check('redakcia: súbor je platný', subprocess.run(['qpdf', '--check', rd], capture_output=True, text=True).returncode in (0, 3))
    r = PdfReader(rd); check('redakcia: počet strán zachovaný (12)', len(r.pages) == 12)
    subprocess.run(['pdftoppm', '-r', '40', '-f', '1', '-l', '1', '-png', rd, OUT + '/rp'])
    from PIL import Image
    im = Image.open([f for f in sorted(os.listdir(OUT)) if f.startswith('rp')][0] and OUT + '/' + [f for f in sorted(os.listdir(OUT)) if f.startswith('rp')][0]).convert('L')
    dark = sum(1 for v in im.getdata() if v < 40)
    check('redakcia: na strane sú čierne zakrytia', dark > 40, str(dark))
    pg.get_by_role('button', name='Späť', exact=True).click(); settle()
    check('späť po redakcii vráti text', 'Zhotovitel' in text(save('undo_red.pdf'), 1))

    # ---------- POROVNANIE ----------
    opendoc(FIX + '/test.pdf'); mode('Nástroje')
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Porovnať s iným PDF…').click()
    fc.value.set_files(FIX + '/test2.pdf'); pg.wait_for_selector('.cmp'); pg.wait_for_function("document.querySelector('.modal p.err, .modal p.okl')?.textContent.includes('Odlišných')", timeout=240000)
    summ = pg.locator('.modal').inner_text()
    check('porovnanie: nájdená odlišná strana 3 aj chýbajúca strana 12', 'Odlišných strán: 2' in summ, summ[:200].replace('\n', ' '))
    pg.locator('.cmplist button', has_text='Strana 3:').click(); pg.wait_for_timeout(1500)
    tx = pg.locator('.cmptxt').inner_text()
    check('porovnanie: text strany 3 – odstránené aj pridané slová', 'Zhotovitel' in tx and 'Objednavatel' in tx, tx[:120].replace('\n', ' '))
    check('porovnanie: strana 1 rovnaká', 'Strana 1: rovnaká' in summ)
    pg.screenshot(path=OUT + '/compare.png'); pg.get_by_role('button', name='Zavrieť').last.click()

    # ---------- REDAKCIA + OCR (obnovenie textu mimo zakrytých miest) ----------
    opendoc(FIX + '/test.pdf'); mode('Redakcia')
    pg.get_by_role('button', name='Nájsť a označiť text…').click(); pg.locator('.modal input.wide').fill('Zhotovitel'); pg.locator('.modal').get_by_role('button', name='Nájsť a označiť', exact=True).click(); settle()
    cards = pg.locator('.right .card'); i = cards.count() - 1
    while i >= 0:
        if cards.nth(i).locator('small').inner_text().strip() != 'Strana 1': cards.nth(i).get_by_role('button', name='Zmazať').click()
        i -= 1
    pg.get_by_role('button', name=lambda n: False) if False else None
    pg.get_by_role('button', name='Zakryť natrvalo (12)').click(); pg.locator('.modal select').select_option('150'); pg.locator('.modal input[type=checkbox]').nth(1).check()
    pg.locator('.modal').get_by_role('button', name='Zakryť natrvalo').click(); settle()
    ro = save('red_ocr.pdf'); tt = text(ro, 1)
    check('redakcia + OCR: text mimo zakrytia obnovený', 'Kapitola' in tt and 'dielo' in tt, tt[:60].replace('\n', ' '))
    check('redakcia + OCR: zakryté slovo sa v texte neobjaví', 'Zhotovitel' not in tt and 'Zhotovite' not in tt, tt[:200].replace('\n', ' '))

    # ---------- OPTIMALIZÁCIA A METADÁTA ----------
    opendoc(FIX + '/test.pdf'); mode('Nástroje'); pg.get_by_role('button', name='Odstrániť metadáta').click(); pg.locator('.modal').get_by_role('button', name='Odstrániť').click(); settle()
    mp = save('nometa.pdf'); md = PdfReader(mp).metadata
    check('metadáta odstránené', not (md and (md.get('/Title') or md.get('/Author'))), str(md))
    pg.get_by_role('button', name='Zmenšiť veľkosť súboru').click(); settle(); pg.wait_for_timeout(500)
    op = save('opt.pdf'); chk = subprocess.run(['qpdf', '--check', op], capture_output=True, text=True)
    check('optimalizácia: platný výstup so všetkými stranami', chk.returncode in (0, 3) and len(PdfReader(op).pages) == 12)
    check('optimalizácia: veľkosť sa nezväčšila', os.path.getsize(op) <= os.path.getsize(FIX + '/test.pdf') * 1.05, f'{os.path.getsize(FIX + "/test.pdf")} -> {os.path.getsize(op)}')
    check('žiadne chyby v konzole', not [e for e in errs if 'Failed to load resource' not in e and 'invalid password' not in e], str(errs[:3]))
    b.close()
print(f'\n{sum(R)}/{len(R)} OK'); sys.exit(0 if all(R) else 1)
