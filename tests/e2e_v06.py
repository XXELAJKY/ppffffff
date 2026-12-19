"""Test v0.6.0: OCR po riadkoch, úprava riadka po OCR, uloženie ako Word/TXT."""
import os
FIX = os.environ.get('FIX', '/tmp/t'); OUT = os.environ.get('OUT', '/tmp/t/out6'); os.makedirs(OUT, exist_ok=True)
import subprocess, docx
from playwright.sync_api import sync_playwright
R=[]
def check(n,c,x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ')+n, x, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {})); ctx = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    def settle(): pg.wait_for_timeout(500); pg.wait_for_function("!document.querySelector('.busyov')", timeout=240000); pg.wait_for_timeout(800)
    def dl(click, path):
        with pg.expect_download(timeout=60000) as d: click()
        d.value.save_as(path); return path
    pg.goto(os.environ.get('BASE_URL', 'http://localhost:4173/'))
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…', exact=False).first.click()
    fc.value.set_files('' + FIX + '/scan.pdf'); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1500)
    # pred OCR: export hlási chybu
    pg.get_by_role('button', name='Nástroje', exact=True).click(); pg.get_by_role('button', name='Uložiť ako text…').click(); settle()
    check('pred OCR: export textu vysvetlí, že treba OCR', 'OCR' in pg.locator('body').inner_text())
    pg.get_by_role('button', name='OCR', exact=True).click()
    pg.get_by_role('button', name='Rozpoznať text…').click(); pg.locator('.modal').get_by_role('button', name='Rozpoznať').click(); settle()
    pg.screenshot(path=OUT + '/a_after.png')
    check('po OCR: panel s ďalšími krokmi', pg.locator('.ocrdone').count() == 1)
    f = dl(lambda: pg.get_by_role('button', name='Uložiť', exact=True).click(), OUT + '/ocr.pdf')
    t = subprocess.run(['pdftotext','-layout',f,'-'],capture_output=True,text=True).stdout
    print(t[:400])
    tx = dl(lambda: pg.locator('.tbar, body').get_by_role('button', name='Uložiť ako text…').first.click(), OUT + '/o.txt')
    txt = open(tx, encoding='utf-8-sig').read(); print(txt[:300])
    check('txt obsahuje text oboch strán', 'Kapitola 1' in txt and 'Kapitola 2' in txt and 'Strana 2' in txt)
    pg.get_by_role('button', name='Uložiť ako…').click(); pg.locator('.modal input[type=radio]').nth(1).check()
    dx = dl(lambda: pg.locator('.modal').get_by_role('button', name='Uložiť…').click(), OUT + '/o.docx')
    d = docx.Document(dx); ps = [x.text for x in d.paragraphs if x.text.strip()]
    print(len(ps), ps[:3])
    check('docx: odseky s textom', any('Zhotovitel sa zavazuje' in x for x in ps) and any('Kapitola 1' in x for x in ps))
    # úprava celého riadka po OCR
    pg.locator('.ocrdone').get_by_role('button', name='Upraviť text').click(); pg.wait_for_timeout(800)
    sp = pg.locator('.textLayer span').filter(has_text='Odsek 3.').first.bounding_box()
    pg.mouse.move(sp['x']+5, sp['y']+sp['height']/2); pg.wait_for_timeout(400); pg.mouse.click(sp['x']+5, sp['y']+sp['height']/2); pg.wait_for_selector('.txedit input')
    v = pg.locator('.txedit input').input_value(); print('edit value:', v)
    check('po OCR sa upravuje celý riadok', 'Odsek 3.' in v and 'podpisom' in v)
    pg.locator('.txedit input').fill('Odsek 3. Objednávateľ zaplatí cenu diela do 14 dní.'); pg.keyboard.press('Enter'); settle()
    pg.screenshot(path=OUT + '/a_edit.png')
    f2 = dl(lambda: pg.get_by_role('button', name='Uložiť', exact=True).click(), OUT + '/ocr_edit.pdf')
    t2 = subprocess.run(['pdftotext',f2,'-'],capture_output=True,text=True).stdout
    check('upravený riadok je v PDF a starý zmizol z textu', 'Objednávateľ zaplatí cenu diela do 14 dní.' in t2 and t2.count('Odsek 3. Zhotovitel') == 1, t2[:400])
    subprocess.run(['pdftoppm','-r','60','-f','1','-l','1','-png',f2,OUT + '/edited'])
    dx2 = dl(lambda: pg.get_by_role('button', name='Nástroje', exact=True).click() or pg.get_by_role('button', name='Uložiť ako Word…').click(), OUT + '/o2.docx'); ps2=[x.text for x in docx.Document(dx2).paragraphs]
    check('docx po úprave má nový riadok bez starého', any('Objednávateľ zaplatí' in x for x in ps2) and sum('Odsek 3. Zhotovitel' in x for x in ps2)==1)
    print('errs', errs)
print(sum(R), '/', len(R))
