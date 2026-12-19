"""Koncový test rozhrania v headless prehliadači.
Spustenie: npm run build && npx vite preview --port 4173 &  potom  python3 tests/e2e.py
Premenné: BASE_URL, FIX (priečinok z make_fixtures.py), SHOTS (kam uložiť snímky)."""
import os, re, sys
FIX=os.environ.get('FIX','/tmp/t'); BASE=os.environ.get('BASE_URL','http://localhost:4173/'); SHOTS=os.environ.get('SHOTS','/tmp/t')
from playwright.sync_api import sync_playwright, expect
R=[]
def check(name, cond, extra=''):
    R.append((name,bool(cond),extra)); print(('PASS ' if cond else 'FAIL ')+name, extra)
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=b.new_page(viewport={'width':1360,'height':860})
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(BASE)
    pg.screenshot(path=SHOTS+'/s0-empty.png')
    def open_file(path):
        with pg.expect_file_chooser() as fc:
            pg.get_by_role('button',name='Otvoriť súbor…').click() if pg.get_by_role('button',name='Otvoriť súbor…').count() else pg.get_by_role('button',name='Otvoriť…').click()
        fc.value.set_files(path)
    open_file(FIX+'/test.pdf')
    pg.wait_for_selector('.pdfViewer .page canvas',timeout=15000)
    pg.wait_for_timeout(1500)
    check('render: canvas s obsahom', pg.evaluate("document.querySelector('.pdfViewer .page canvas').width>100"))
    check('počet strán 12', pg.locator('.vnav').inner_text().count('12')>=1 and pg.locator('.pdfViewer .page').count()==12, str(pg.locator('.pdfViewer .page').count()))
    pg.wait_for_selector('.th canvas',timeout=10000); pg.wait_for_timeout(800)
    check('miniatúry: 12 tlačidiel', pg.locator('.th').count()==12)
    check('miniatúra vykreslená', pg.evaluate("document.querySelector('.th canvas').width>50"))
    pg.screenshot(path=SHOTS+'/s1-open.png')
    check('bez vodorovného posunu po otvorení', pg.evaluate("(()=>{const s=document.querySelector('.scroll');return document.querySelector('.pdfViewer .page').getBoundingClientRect().width<=s.clientWidth+1})()"))
    pg.get_by_role('button',name='Miniatúry').click(); pg.wait_for_timeout(500)
    check('bez vodorovného posunu po skrytí panela', pg.evaluate("(()=>{const s=document.querySelector('.scroll');return document.querySelector('.pdfViewer .page').getBoundingClientRect().width<=s.clientWidth+1})()"))
    pg.get_by_role('button',name='Miniatúry').click(); pg.wait_for_timeout(500)
    check('bez vodorovného posunu po zobrazení panela', pg.evaluate("(()=>{const s=document.querySelector('.scroll');return document.querySelector('.pdfViewer .page').getBoundingClientRect().width<=s.clientWidth+1})()"))
    # hľadanie
    pg.get_by_label('Hľadať v dokumente').fill('zmluva'); pg.wait_for_timeout(1500)
    qc=pg.locator('.qc').inner_text()
    check('hľadanie: počet výskytov', re.match(r'\d+ / \d+',qc), qc)
    check('hľadanie: zvýraznenie', pg.locator('.textLayer .highlight').count()>0, str(pg.locator('.textLayer .highlight').count()))
    pg.get_by_label('Hľadať v dokumente').press('Enter'); pg.wait_for_timeout(500)
    pg.screenshot(path=SHOTS+'/s2-search.png')
    pg.get_by_label('Hľadať v dokumente').fill('xyzxyz'); pg.wait_for_timeout(1200)
    check('hľadanie: nenájdené', 'nenájdené' in pg.locator('.qc').inner_text(), pg.locator('.qc').inner_text())
    pg.get_by_label('Hľadať v dokumente').fill('')
    # zoom
    w0=pg.evaluate("document.querySelector('.pdfViewer .page').getBoundingClientRect().width")
    pg.get_by_label('Priblíženie').select_option('2'); pg.wait_for_timeout(800)
    w1=pg.evaluate("document.querySelector('.pdfViewer .page').getBoundingClientRect().width")
    check('zoom 200 % zväčší stranu', w1>w0*1.2, f'{w0:.0f}->{w1:.0f}')
    pg.get_by_role('button',name='Priblížiť').click(); pg.wait_for_timeout(500)
    check('zoom + (vlastná hodnota)', '%' in pg.get_by_label('Priblíženie').locator('option:checked').inner_text(), pg.get_by_label('Priblíženie').locator('option:checked').inner_text())
    pg.get_by_label('Priblíženie').select_option('page-width'); pg.wait_for_timeout(500)
    # navigácia
    pg.get_by_label('Číslo strany').fill('5'); pg.wait_for_timeout(700)
    check('navigácia na stranu 5', pg.locator('.th.cur').get_attribute('aria-label')=='Strana 5', pg.locator('.th.cur').get_attribute('aria-label'))
    pg.get_by_role('button',name='Nasledujúca strana').click(); pg.wait_for_timeout(500)
    check('ďalšia strana', pg.locator('.th.cur').get_attribute('aria-label')=='Strana 6')
    pg.locator('.th').nth(8).click(); pg.wait_for_timeout(600)
    check('klik na miniatúru', pg.get_by_label('Číslo strany').input_value()=='9', pg.get_by_label('Číslo strany').input_value())
    # záložky
    pg.get_by_role('button',name='Záložky').click(); pg.wait_for_timeout(600)
    items=pg.locator('.bm').count()
    check('záložky načítané', items>=3, str(items))
    pg.locator('.bm',has_text='Kapitola 1').first.click(); pg.wait_for_timeout(300)
    pg.get_by_role('button',name='Rozbaliť').first.click() if pg.get_by_role('button',name='Rozbaliť').count() else None
    pg.locator('.bm',has_text='Kapitola 3').first.click(); pg.wait_for_timeout(700)
    check('záložka prejde na stranu 3', pg.get_by_label('Číslo strany').input_value()=='3', pg.get_by_label('Číslo strany').input_value())
    pg.screenshot(path=SHOTS+'/s3-outline.png')
    # otočenie
    a=pg.evaluate("document.querySelector('.pdfViewer .page').getBoundingClientRect().width")
    pg.get_by_role('button',name='Otočiť zobrazenie').click(); pg.wait_for_timeout(600)
    b2=pg.evaluate("document.querySelector('.pdfViewer .page').getBoundingClientRect().width")
    check('otočenie mení rozmer', abs(a-b2)>20, f'{a:.0f}->{b2:.0f}')
    pg.get_by_role('button',name='Otočiť zobrazenie').click(); pg.get_by_role('button',name='Otočiť zobrazenie').click(); pg.get_by_role('button',name='Otočiť zobrazenie').click()
    # vlastnosti
    pg.get_by_role('button',name='Vlastnosti').click(); pg.wait_for_selector('.props div')
    txt=pg.locator('.props').inner_text()
    check('vlastnosti: názov, autor, 12 strán', 'Testovacia zmluva' in txt and 'Via.Imagia test' in txt and '12' in txt)
    check('vlastnosti: formát A4', 'A4' in txt)
    pg.screenshot(path=SHOTS+'/s4-props.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check('Esc zatvorí dialóg', pg.locator('.modal').count()==0)
    # tlač
    pg.evaluate("window.__p=0;window.print=()=>{window.__p=document.querySelectorAll('#print-root img').length}")
    pg.get_by_role('button',name='Tlačiť').click(); pg.wait_for_function('window.__p>0',timeout=40000)
    n=pg.evaluate('window.__p'); check('tlač: pripravené všetky strany', n==12, str(n))
    check('tlač: @page rozmer', 'pt' in pg.evaluate("document.getElementById('print-page-style')?.textContent||''"))
    pg.wait_for_function("document.querySelectorAll('.modal').length===0",timeout=5000)
    # tmavé
    pg.get_by_role('button',name='Tmavé rozhranie').click(); pg.get_by_role('button',name='Tmavé strany').click(); pg.wait_for_timeout(500)
    check('tmavé rozhranie', pg.evaluate("document.documentElement.dataset.theme")=='dark')
    pg.screenshot(path=SHOTS+'/s5-dark.png')
    pg.get_by_role('button',name='Tmavé strany').click(); pg.get_by_role('button',name='Svetlé rozhranie').click()
    # chybný súbor
    open_file(FIX+'/bad.pdf'); pg.wait_for_selector('.banner',timeout=8000)
    check('chybný súbor: hláška', 'PDF' in pg.locator('.banner').inner_text(), pg.locator('.banner').inner_text())
    pg.get_by_role('button',name='Zavrieť').click()
    # heslo
    open_file(FIX+'/enc.pdf'); pg.wait_for_selector('input[type=password]',timeout=8000)
    pg.screenshot(path=SHOTS+'/s6-pass.png')
    pg.locator('input[type=password]').fill('zle'); pg.get_by_role('button',name='Otvoriť',exact=True).click()
    pg.wait_for_selector('.err',timeout=8000); check('nesprávne heslo: hláška', True)
    pg.locator('input[type=password]').fill('tajne'); pg.get_by_role('button',name='Otvoriť',exact=True).click()
    pg.wait_for_selector('.pdfViewer .page canvas',timeout=15000); pg.wait_for_timeout(800)
    check('správne heslo otvorí dokument', pg.locator('.pdfViewer .page').count()==12)
    # zrušenie hesla
    open_file(FIX+'/enc.pdf'); pg.wait_for_selector('input[type=password]',timeout=8000)
    pg.get_by_role('button',name='Zrušiť').click(); pg.wait_for_timeout(800)
    check('zrušenie hesla: bez chyby, prázdny stav', pg.locator('.banner').count()==0 and pg.locator('.empty').count()==1)
    check('žiadne chyby v konzole', not [e for e in errs if 'Failed to load resource' not in e and 'invalid password' not in e], str(errs[:4]))
    b.close()
bad=[r for r in R if not r[1]]
print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
