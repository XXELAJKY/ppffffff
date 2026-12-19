"""Test etapy 4: nahradenie textu (iba prekrytie a natrvalo)."""
import os, re, sys, shutil, subprocess
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
FIX = os.environ.get('FIX', '/tmp/t'); BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
OUT = os.environ.get('OUT', '/tmp/t/out5'); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
R = []
def check(name, cond, extra=''):
    R.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name, extra, flush=True)
def text(path, page): return subprocess.run(['pdftotext', '-f', str(page), '-l', str(page), path, '-'], capture_output=True, text=True).stdout
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    def settle(): pg.wait_for_function("!document.querySelector('.busyov')", timeout=240000); pg.wait_for_timeout(600)
    def opendoc(path):
        with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…' if pg.locator('.pdfViewer .page').count() == 0 else 'Otvoriť…', exact=False).first.click()
        fc.value.set_files(path); pg.wait_for_timeout(700)
        if pg.get_by_role('button', name='Zahodiť a otvoriť').count(): pg.get_by_role('button', name='Zahodiť a otvoriť').click()
        pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1500)
    def save(name):
        with pg.expect_download(timeout=60000) as d: pg.get_by_role('button', name='Uložiť', exact=True).click()
        path = f'{OUT}/{name}'; d.value.save_as(path); return path
    pg.goto(BASE)
    opendoc(FIX + '/test.pdf'); pg.get_by_role('button', name='Upraviť text', exact=True).first.click(); pg.wait_for_timeout(400)
    def replace(permanent):
        pg.get_by_role('button', name='Nájsť a nahradiť všade…').click()
        pg.locator('.modal input.wide').nth(0).fill('Zhotovitel'); pg.locator('.modal input.wide').nth(1).fill('Zhotoviteľ ČŠŽ')
        if permanent: pg.locator('.modal input[type=checkbox]').nth(1).check()
        pg.locator('.modal').get_by_role('button', name='Pokračovať').click(); pg.wait_for_selector('.modal:has-text("Nájdených slov")')
        pg.locator('.modal').get_by_role('button', name='Nahradiť', exact=True).click(); settle()
    replace(False)
    f1 = save('cover.pdf'); t = text(f1, 1)
    tp = PdfReader(f1).pages[0].extract_text()
    check('nahradenie (prekrytie): nový text s diakritikou na strane 1', tp.count('Zhotoviteľ ČŠŽ') == 12, str(tp.count('Zhotoviteľ ČŠŽ')))
    check('nahradenie: strana 2 nezmenená (iba aktuálna strana)', 'Zhotoviteľ' not in text(f1, 2) and 'Zhotovitel' in text(f1, 2))
    check('nahradenie: platný PDF', subprocess.run(['qpdf', '--check', f1], capture_output=True).returncode in (0, 3))
    subprocess.run(['pdftoppm', '-r', '70', '-f', '1', '-l', '1', '-png', f1, OUT + '/cv'])
    pg.get_by_role('button', name='Späť', exact=True).click(); settle()
    check('späť vráti pôvodný text', 'Zhotoviteľ' not in text(save('undo.pdf'), 1))
    replace(True)
    f2 = save('perm.pdf'); t2 = text(f2, 1)
    check('natrvalo: nový text je v dokumente', t2.count('Zhotoviteľ ČŠŽ') == 12, str(t2.count('Zhotoviteľ ČŠŽ')))
    check('natrvalo: pôvodné slovo nie je extrahovateľné', not re.search(r'\bZhotovitel\b', t2), t2[:80].replace('\n', ' '))
    raw = subprocess.run(['qpdf', '--qdf', '--object-streams=disable', '--stream-data=uncompress', f2, OUT + '/p.qdf'], capture_output=True); data = open(OUT + '/p.qdf', 'rb').read()
    check('natrvalo: v súbore nezostalo pôvodné slovo na strane 1', data.count(b'Zhotovitel') == 11 * 12, str(data.count(b'Zhotovitel')))
    # úprava klikom na text
    opendoc(FIX + '/test.pdf'); pg.get_by_role('button', name='Upraviť text', exact=True).first.click(); pg.wait_for_timeout(500)
    def click_edit(word, newword, perm=False):
        sp = pg.locator('.textLayer span').filter(has_text=word).first.bounding_box()
        pg.mouse.move(sp['x'] + 5, sp['y'] + sp['height'] / 2); pg.wait_for_timeout(500)
        pg.mouse.click(sp['x'] + 5, sp['y'] + sp['height'] / 2); pg.wait_for_selector('.txedit input')
        v = pg.locator('.txedit input').input_value()
        pg.locator('.txedit input').fill(v.replace(word, newword, 1)); pg.keyboard.press('Enter'); settle()
    click_edit('Zhotovitel', 'Zhotoviteľ ČŠŽ')
    f3 = save('click.pdf'); tp3 = PdfReader(f3).pages[0].extract_text()
    check('klik na text: úprava s diakritikou v dokumente', 'Zhotoviteľ ČŠŽ' in tp3, tp3[:120])
    check('klik na text: platný PDF', subprocess.run(['qpdf', '--check', f3], capture_output=True).returncode in (0, 3))
    pg.get_by_role('button', name='Späť', exact=True).click(); settle()
    check('klik na text: späť', 'Zhotoviteľ ČŠŽ' not in PdfReader(save('click_undo.pdf')).pages[0].extract_text())
    # po OCR sa text dá upraviť
    opendoc(FIX + '/scan.pdf'); pg.get_by_role('button', name='OCR', exact=True).click()
    pg.get_by_role('button', name='Rozpoznať text…').click(); pg.wait_for_selector('.modal'); pg.get_by_role('button', name='Rozpoznať', exact=False).last.click(); settle()
    pg.get_by_role('button', name='Upraviť text', exact=True).first.click(); pg.wait_for_timeout(800)
    click_edit('Kapitola', 'KAPITOLA2')
    f4 = save('ocr_edit.pdf'); tp4 = subprocess.run(['pdftotext', f4, '-'], capture_output=True, text=True).stdout
    check('po OCR: úprava klikom funguje', 'KAPITOLA2' in tp4, tp4[:100])
    # komentár k zvýrazneniu
    opendoc(FIX + '/test.pdf'); pg.get_by_role('button', name='Komentáre', exact=True).click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Zvýrazniť', exact=True).click(); pg.get_by_label('Pridať komentár k označeniu').check()
    sp = pg.locator('.textLayer span').filter(has_text='Zhotovitel').first.bounding_box()
    pg.mouse.move(sp['x'] + 2, sp['y'] + sp['height'] / 2); pg.mouse.down(); pg.mouse.move(sp['x'] + 300, sp['y'] + sp['height'] / 2, steps=8); pg.mouse.up()
    pg.wait_for_selector('.modal textarea'); pg.locator('.modal textarea').fill('Môj komentár ľščť'); pg.get_by_role('button', name='Vložiť').click(); settle()
    f5 = save('hlc.pdf'); an = [a.get_object() for a in PdfReader(f5).pages[0].get('/Annots', [])]
    check('zvýraznenie s komentárom: /Contents v súbore', any(a.get('/Subtype') == '/Highlight' and 'Môj komentár ľščť' in str(a.get('/Contents')) for a in an), str(an)[:200])
    pg.locator('.right .card', has_text='Zvýraznenie').first.get_by_role('button', name='Upraviť komentár').click()
    pg.wait_for_selector('.modal textarea'); pg.locator('.modal textarea').fill('Zmenený'); pg.get_by_role('button', name='Vložiť').click(); settle()
    an = [a.get_object() for a in PdfReader(save('hlc2.pdf')).pages[0].get('/Annots', [])]
    check('úprava komentára k zvýrazneniu', any('Zmenený' in str(a.get('/Contents')) for a in an))
    check('žiadne chyby v konzole', not [e for e in errs if 'Failed to load resource' not in e and 'invalid password' not in e], str(errs[:3]))
    b.close()
print(f'\n{sum(R)}/{len(R)} OK'); sys.exit(0 if all(R) else 1)
