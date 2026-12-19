"""Test v0.6.2: úprava PDF chráneného len heslom vlastníka (obmedzenia bez hesla na otvorenie)."""
import os
FIX = os.environ.get('FIX', '/tmp/t'); OUT = os.environ.get('OUT', '/tmp/t/out62'); os.makedirs(OUT, exist_ok=True)
import sys, subprocess
from playwright.sync_api import sync_playwright
R=[]
def check(n,c,x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ')+n, x, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    for f in ['owneronly.pdf','owneronly128.pdf']:
        ctx = b.new_context(viewport={'width':1360,'height':900}, accept_downloads=True); pg = ctx.new_page()
        def settle(): pg.wait_for_timeout(500); pg.wait_for_function("!document.querySelector('.busyov')", timeout=120000); pg.wait_for_timeout(600)
        pg.goto(os.environ.get('BASE_URL', 'http://localhost:4173/'))
        with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…', exact=False).first.click()
        fc.value.set_files(FIX + '/' + f); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1200)
        check(f+': otvorí sa bez hesla', pg.locator('.modal').count()==0)
        pg.get_by_role('button', name='Strany', exact=True).click(); pg.get_by_role('button', name='Otočiť vpravo').click(); settle()
        body = pg.locator('body').inner_text()
        check(f+': otočenie strany bez chyby', 'encrypted' not in body and 'chránený' not in body, [l for l in body.split('\n') if 'encrypt' in l or 'chrán' in l][:2])
        pg.get_by_role('button', name='Upraviť text', exact=True).first.click(); pg.wait_for_timeout(600)
        sp = pg.locator('.textLayer span').filter(has_text='Zhotovitel').first.bounding_box()
        pg.mouse.move(sp['x']+5, sp['y']+sp['height']/2); pg.wait_for_timeout(400); pg.mouse.click(sp['x']+5, sp['y']+sp['height']/2); pg.wait_for_selector('.txedit input')
        pg.locator('.txedit input').fill('Upravený riadok ľščť'); pg.keyboard.press('Enter'); settle()
        with pg.expect_download() as d: pg.get_by_role('button', name='Uložiť', exact=True).click()
        out=OUT + '/' + f.replace('.pdf','_out.pdf'); d.value.save_as(out)
        t = subprocess.run(['pdftotext', out, '-'], capture_output=True, text=True).stdout
        check(f+': úprava textu uložená', 'Upravený riadok ľščť' in ' '.join(t.split()) or 'Upravený' in t, ' '.join(t.split())[:80])
        check(f+': uložený súbor je platný', subprocess.run(['qpdf','--check',out],capture_output=True).returncode in (0,3))
        ctx.close()
print(sum(R),'/',len(R))
