"""Test v0.7.4: vloženie podpisu ako objekt (ťahanie, zmena veľkosti, klik mimo zafixuje, Esc, Enter)."""
import subprocess, os
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
FIX=os.environ.get('FIX','/tmp/t'); OUT=os.environ.get('OUT','/tmp/t/out073'); os.makedirs(OUT,exist_ok=True)
R=[]
def check(n,c,x=''): R.append(bool(c)); print(('PASS ' if c else 'FAIL ')+n, x, flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {})); ctx=b.new_context(viewport={'width':1360,'height':900},accept_downloads=True); pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    def settle(): pg.wait_for_timeout(500); pg.wait_for_function("!document.querySelector('.busyov')", timeout=60000); pg.wait_for_timeout(700)
    def save(name):
        with pg.expect_download() as d: pg.get_by_role('button', name='Uložiť', exact=True).first.click()
        path=OUT+'/'+name; d.value.save_as(path); return path
    pg.goto(os.environ.get('BASE_URL','http://localhost:4173/'))
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Otvoriť súbor…', exact=False).first.click()
    fc.value.set_files(FIX+'/test.pdf'); pg.wait_for_selector('.pdfViewer .page canvas'); pg.wait_for_timeout(1200)
    pg.get_by_role('button', name='Podpis', exact=True).first.click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='Nakresliť podpis…').first.click(); cv=pg.locator('.sigcv').bounding_box()
    pg.mouse.move(cv['x']+40, cv['y']+cv['height']*0.6); pg.mouse.down()
    for i in range(30): pg.mouse.move(cv['x']+40+i*12, cv['y']+cv['height']*(0.6-0.3*((i%10)/10)), steps=2)
    pg.mouse.up(); pg.get_by_role('button', name='Použiť podpis').click(); pg.wait_for_timeout(600)
    check('podpis sa zobrazí ako plávajúci objekt', pg.locator('.fsig').count()==1)
    check('uložený podpis pribudol v lište', pg.locator('.sigthumb').count()>=1)
    pg.screenshot(path=OUT+'/float1.png')
    box=pg.locator('.fsig').bounding_box(); page1=pg.locator('.pdfViewer .page').first.bounding_box()
    # presun do ľavého horného rohu strany
    pg.mouse.move(box['x']+box['width']/2, box['y']+box['height']/2); pg.mouse.down()
    tx, ty = page1['x']+60+box['width']/2, page1['y']+60+box['height']/2
    pg.mouse.move(tx, ty, steps=12); pg.mouse.up(); pg.wait_for_timeout(200)
    b2=pg.locator('.fsig').bounding_box()
    check('ťahanie presunie objekt', abs(b2['x']-(page1['x']+60))<4 and abs(b2['y']-(page1['y']+60))<4, str((b2['x']-page1['x'], b2['y']-page1['y'])))
    # zväčšenie za pravý dolný roh
    h=pg.locator('.fsig .fs-se').bounding_box(); pg.mouse.move(h['x']+6,h['y']+6); pg.mouse.down(); pg.mouse.move(h['x']+6+80,h['y']+6+10,steps=8); pg.mouse.up()
    b3=pg.locator('.fsig').bounding_box()
    check('zmena veľkosti so zachovaním pomeru', b3['width']>b2['width']+60 and abs(b3['width']/b3['height']-b2['width']/b2['height'])<0.05, str((b2['width'],b3['width'])))
    check('kým nie je zafixovaný, dokument je nezmenený', pg.locator('.dtab').inner_text().startswith('test'))
    pg.screenshot(path=OUT+'/float2.png')
    # klik mimo zafixuje
    pg.mouse.click(page1['x']+page1['width']-40, page1['y']+page1['height']-60); settle()
    check('klik mimo objekt vloží', pg.locator('.fsig').count()==0)
    f=save('signed.pdf'); r=PdfReader(f); pg1=r.pages[0]
    imgs=subprocess.run(['pdfimages','-list','-f','1','-l','1',f],capture_output=True,text=True).stdout
    check('obrázok podpisu je na strane 1', 'image' in imgs and imgs.count('\n')>=3, imgs[-160:])
    # poloha: vľavo hore (bbox z pdftotext nejde, overíme cez vykreslenie)
    subprocess.run(['pdftoppm','-r','40','-f','1','-l','1','-png',f,OUT+'/sig'])
    from PIL import Image
    im=Image.open(OUT+'/sig-01.png' if os.path.exists(OUT+'/sig-01.png') else OUT+'/sig-1.png').convert('RGB'); W,H=im.size
    blue=[(x,y) for x in range(W) for y in range(H) if (lambda c: c[2]>120 and c[0]<90 and c[1]<110)(im.getpixel((x,y)))]
    check('podpis je vľavo hore, kde bol položený', bool(blue) and max(x for x,y in blue)<W*0.7 and min(y for x,y in blue)<H*0.25, str((W,H, blue[:1])))
    # Esc zruší, klik na uložený podpis vloží objekt
    pg.locator('.sigthumb').first.click(); pg.wait_for_timeout(400)
    check('klik na uložený podpis vloží objekt', pg.locator('.fsig').count()==1)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check('Esc objekt zruší bez zmeny', pg.locator('.fsig').count()==0)
    pg.locator('.sigthumb').first.click(); pg.wait_for_timeout(400)
    pg.get_by_role('button', name='Priblížiť').first.click()
    pg.wait_for_timeout(500)
    check('objekt ostane po zmene priblíženia', pg.locator('.fsig').count()==1)
    pg.keyboard.press('Enter'); settle()
    check('Enter vloží', pg.locator('.fsig').count()==0)
    print('errs', errs)
print(sum(R),'/',len(R))
