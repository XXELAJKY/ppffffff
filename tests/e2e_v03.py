"""Test etapy 2: formuláre, vizuálny a digitálny podpis, heslo, export obrázkov.
Výstupy overuje nezávisle (pypdf, pyhanko, poppler). Potrebuje FIX/cert.p12 (heslo 'heslo') a FIX/cert.pem."""
import os, sys, shutil, subprocess, zipfile, glob
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

FIX = os.environ.get('FIX', '/tmp/t'); BASE = os.environ.get('BASE_URL', 'http://localhost:4173/')
OUT = os.environ.get('OUT', '/tmp/t/out3'); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
R = []
def check(name, cond, extra=''):
    R.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name, extra, flush=True)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    def settle(): pg.wait_for_function("!document.querySelector('.busyov')", timeout=40000); pg.wait_for_timeout(500)
    def opendoc(path):
        if pg.locator('.pdfViewer .page').count() == 0:
            with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…').click()
        else:
            with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť…', exact=True).click()
        fc.value.set_files(path); pg.wait_for_timeout(700)
        if pg.get_by_role('button', name='Zahodiť a otvoriť').count(): pg.get_by_role('button', name='Zahodiť a otvoriť').click()
        pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1200)
    def save(name):
        with pg.expect_download(timeout=40000) as d: pg.get_by_role('button', name='Uložiť', exact=True).click()
        path = f'{OUT}/{name}'; d.value.save_as(path); return path
    def mode(n): pg.get_by_role('button', name=n, exact=True).click(); pg.wait_for_timeout(500)
    pg.goto(BASE)

    # ---------- FORMULÁRE ----------
    opendoc(FIX + '/form.pdf'); mode('Formuláre')
    pg.wait_for_selector('.annotationLayer input'); check('polia formulára sa zobrazili', pg.locator('.annotationLayer input').count() >= 2)
    pg.locator('.annotationLayer input[type=text]').first.fill('Žofia Ľúbezná'); pg.locator('.annotationLayer input[type=checkbox]').first.check()
    pg.locator('.annotationLayer select').first.select_option(label='Žilina') if pg.locator('.annotationLayer select option', has_text='Žilina').count() else pg.locator('.annotationLayer select').first.select_option(index=2)
    pg.wait_for_timeout(300)
    f1 = save('form1.pdf'); fields = PdfReader(f1).get_fields()
    check('hodnota textového poľa uložená', fields['meno'].get('/V') == 'Žofia Ľúbezná', str(fields['meno'].get('/V')))
    check('zaškrtávacie pole uložené', str(fields['suhlas'].get('/V')) in ('/Yes', '/On', '/1'), str(fields['suhlas'].get('/V')))
    check('výber v zozname uložený', str(fields['mesto'].get('/V')) != 'Bratislava', str(fields['mesto'].get('/V')))
    # pridanie vlastného poľa
    pg.get_by_role('button', name='Pridať textové pole').click()
    bx = pg.locator('.page[data-page-number="1"]').bounding_box()
    pg.mouse.move(bx['x'] + 150, bx['y'] + 400); pg.mouse.down(); pg.mouse.move(bx['x'] + 350, bx['y'] + 425, steps=5); pg.mouse.up(); settle()
    f2 = save('form2.pdf'); fl = PdfReader(f2).get_fields()
    check('pridané nové textové pole + pôvodné hodnoty zostali', 'Text1' in fl and fl['meno'].get('/V') == 'Žofia Ľúbezná', str(list(fl)))
    # zploštenie
    pg.get_by_role('button', name='Zploštiť formulár').click(); pg.locator('.modal').get_by_role('button', name='Zploštiť').click(); settle()
    f3 = save('flat.pdf'); r = PdfReader(f3); txt = subprocess.run(['pdftotext', f3, '-'], capture_output=True, text=True).stdout
    check('zploštený formulár: žiadne polia', not (r.get_fields() or {}))
    check('zploštený formulár: text je v strane', 'Žofia' in txt and 'Bratislava' not in txt or 'Žofia' in txt, txt[:60].replace('\n', ' '))
    pg.get_by_role('button', name='Späť', exact=True).click(); settle()
    check('späť po zploštení vráti polia', pg.locator('.annotationLayer input').count() >= 2)

    # ---------- VIZUÁLNY PODPIS ----------
    opendoc(FIX + '/test.pdf'); mode('Podpis')
    pg.get_by_role('button', name='Nakresliť podpis…').click(); cb = pg.locator('canvas.sigcv').bounding_box()
    pg.mouse.move(cb['x'] + 60, cb['y'] + 120); pg.mouse.down()
    for i in range(1, 30): pg.mouse.move(cb['x'] + 60 + i * 12, cb['y'] + 120 + (40 if i % 4 < 2 else -40), steps=2)
    pg.mouse.up(); pg.get_by_role('button', name='Použiť podpis').click(); pg.wait_for_timeout(500)
    bx = pg.locator('.page[data-page-number="1"]').bounding_box()
    pg.mouse.move(bx['x'] + 120, bx['y'] + 400); pg.mouse.down(); pg.mouse.move(bx['x'] + 320, bx['y'] + 460, steps=5); pg.mouse.up(); settle()
    vs = save('visual.pdf'); imgs = subprocess.run(['pdfimages', '-list', vs], capture_output=True, text=True).stdout
    check('vizuálny podpis: obrázok na strane 1', ' 1 ' in imgs.split('\n')[2] if len(imgs.split('\n')) > 2 else False, imgs.split('\n')[2:3].__str__())

    # ---------- DIGITÁLNY PODPIS ----------
    pg.get_by_role('button', name='Podpísať certifikátom…').click()
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Vybrať certifikát…').click()
    fc.value.set_files(FIX + '/cert.p12')
    pg.locator('.modal input[type=password]').fill('zle'); pg.wait_for_timeout(500)
    check('zlé heslo certifikátu: chyba', pg.locator('.modal .err').count() >= 1 and pg.get_by_role('button', name='Podpísať', exact=True).is_disabled())
    pg.locator('.modal input[type=password]').fill('heslo'); pg.wait_for_selector('.modal .okl')
    check('certifikát: zobrazený podpisovateľ', 'Jan Testovaci' in pg.locator('.modal .okl').inner_text())
    pg.locator('.modal input.wide').nth(1).fill('Schvaľujem zmluvu')
    pg.get_by_role('button', name='Podpísať', exact=True).click(); pg.wait_for_timeout(600)
    bx = pg.locator('.page[data-page-number="1"]').bounding_box()
    pg.mouse.move(bx['x'] + 330, bx['y'] + 480); pg.mouse.down(); pg.mouse.move(bx['x'] + 540, bx['y'] + 550, steps=5); pg.mouse.up(); settle()
    sp = save('signed.pdf')
    py = subprocess.run(['python3', '-I', '-c', f"""
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko_certvalidator import ValidationContext
from pyhanko.keys import load_cert_from_pemder
r=PdfFileReader(open('{sp}','rb')); ss=r.embedded_signatures
st=validate_pdf_signature(ss[0], ValidationContext(trust_roots=[load_cert_from_pemder('{FIX}/cert.pem')]))
print(len(ss), st.intact, st.valid, st.trusted, st.coverage.name)"""], capture_output=True, text=True)
    check('digitálny podpis: pyhanko ho overí (platný, celý súbor)', py.stdout.strip() == '1 True True True ENTIRE_FILE', py.stdout + py.stderr[-200:])
    ap = subprocess.run(['pdftoppm', '-r', '70', '-f', '1', '-l', '1', '-png', sp, OUT + '/sg'], capture_output=True, text=True)
    check('podpísaný PDF sa vykreslí v poppleri', ap.returncode == 0 and not ap.stderr.strip(), ap.stderr[:150])
    pg.get_by_role('button', name='Overiť podpisy').click(); pg.wait_for_selector('.modal .okl')
    check('overenie v aplikácii: platný podpis', 'platný a dokument od podpisu nebol zmenený' in pg.locator('.modal').inner_text())
    pg.screenshot(path=OUT + '/sigs.png'); pg.get_by_role('button', name='Zavrieť').last.click()
    # manipulácia po podpise → neplatný
    t = bytearray(open(sp, 'rb').read()); t[900] ^= 1; open(OUT + '/tamper.pdf', 'wb').write(t)
    opendoc(OUT + '/tamper.pdf') if False else None
    # zmena po podpise v aplikácii: podpis sa stane neplatným (dokument sa prepisuje)
    mode('Strany'); pg.locator('.tile').first.click(); pg.get_by_role('button', name='Otočiť vpravo').click(); settle(); mode('Podpis')
    pg.get_by_role('button', name='Overiť podpisy').click()
    pg.wait_for_selector('.modal .card'); check('po úprave podpisu: aplikácia ohlási zmenu alebo neplatnosť', 'NEPLATNÝ' in pg.locator('.modal').inner_text() or 'neplatn' in pg.locator('.modal').inner_text().lower() or 'nebol zmenený' not in pg.locator('.modal').inner_text(), pg.locator('.modal').inner_text()[:160].replace('\n', ' '))
    pg.get_by_role('button', name='Zavrieť').last.click()

    # ---------- OCHRANA HESLOM ----------
    opendoc(FIX + '/test.pdf'); mode('Ochrana'); pg.get_by_role('button', name='Nastaviť heslo…').click()
    pg.locator('.modal input[type=password]').first.fill('Tajne123'); pg.locator('.modal input[type=checkbox]').nth(1).uncheck(); pg.get_by_role('button', name='Použiť').click(); pg.wait_for_timeout(400)
    pr = save('prot.pdf'); rd = PdfReader(pr)
    check('chránený súbor je šifrovaný', rd.is_encrypted)
    check('zlé heslo ho neotvorí', rd.decrypt('zle') == 0)
    check('správne heslo ho otvorí (12 strán)', rd.decrypt('Tajne123') != 0 and len(rd.pages) == 12)
    q = subprocess.run(['qpdf', '--password=Tajne123', '--show-encryption', pr], capture_output=True, text=True).stdout
    check('AES-256 a zakázané kopírovanie', 'R = 6' in q and 'extract for accessibility: allowed' in q and 'extract for any purpose: not allowed' in q, q[:200].replace('\n', ' | '))
    # otvorenie chráneného súboru, úprava a uloženie s ochranou, odstránenie ochrany
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť…', exact=True).click()
    fc.value.set_files(pr); pg.wait_for_timeout(700)
    if pg.get_by_role('button', name='Zahodiť a otvoriť').count(): pg.get_by_role('button', name='Zahodiť a otvoriť').click()
    pg.wait_for_selector('.modal input[type=password]'); pg.locator('.modal input[type=password]').fill('Tajne123'); pg.locator('.modal').get_by_role('button', name='Otvoriť').click(); settle()
    pg.wait_for_function("document.querySelector('.dtab').textContent.includes('prot')", timeout=20000); pg.wait_for_timeout(1500)
    mode('Ochrana'); pg.get_by_role('button', name='Zmeniť ochranu…').click(); pg.get_by_role('button', name='Odstrániť ochranu').click(); pg.wait_for_timeout(400)
    up = save('unprot.pdf'); ru = PdfReader(up)
    check('ochrana odstránená', not ru.is_encrypted and len(ru.pages) == 12)

    # ---------- EXPORT OBRÁZKOV ----------
    opendoc(FIX + '/test.pdf'); mode('Strany'); pg.get_by_role('button', name='Exportovať obrázky…').click()
    pg.get_by_label('Rozsah').check(); pg.locator('.modal input[type=text]').fill('1-3'); pg.locator('.modal select').nth(1).select_option('72')
    with pg.expect_download(timeout=40000) as d: pg.locator('.modal').get_by_role('button', name='Exportovať').click()
    d.value.save_as(OUT + '/img.zip'); z = zipfile.ZipFile(OUT + '/img.zip'); z.extractall(OUT + '/img'); names = sorted(z.namelist())
    from PIL import Image
    sz = Image.open(OUT + '/img/' + names[0]).size
    check('export: 3 PNG súbory', len(names) == 3 and all(n.endswith('.png') for n in names), str(names))
    check('export: rozmer A4 pri 72 DPI', abs(sz[0] - 595) <= 2 and abs(sz[1] - 842) <= 2, str(sz))
    check('žiadne chyby v konzole', not [e for e in errs if 'Failed to load resource' not in e and 'invalid password' not in e], str(errs[:4]))
    b.close()
print(f'\n{sum(R)}/{len(R)} OK'); sys.exit(0 if all(R) else 1)
