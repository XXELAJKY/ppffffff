"""Vytvorí testovacie PDF (12 strán, záložky, jedna strana na šírku, zaheslovaná kópia a chybný súbor).
Použitie: python3 tests/make_fixtures.py <priečinok>   (potrebuje reportlab a pypdf)"""
import sys, os, subprocess
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/t'
os.makedirs(out, exist_ok=True)
c = canvas.Canvas(f'{out}/test.pdf', pagesize=A4)
c.setTitle('Testovacia zmluva'); c.setAuthor('Via.Imagia test')
for i in range(1, 13):
    ps = landscape(A4) if i == 7 else A4
    c.setPageSize(ps); w, h = ps
    c.setFont('Helvetica-Bold', 22); c.drawString(60, h - 80, f'Kapitola {i}: Zmluva o dielo')
    c.setFont('Helvetica', 12)
    for k in range(12):
        c.drawString(60, h - 130 - k * 22, f'Odsek {k+1}. Zhotovitel sa zavazuje vykonat dielo; zmluva nadobuda platnost podpisom (strana {i}).')
    c.bookmarkPage(f'p{i}'); c.addOutlineEntry(f'Kapitola {i}', f'p{i}', level=0 if i % 4 == 1 else 1)
    c.showPage()
c.save()
w = PdfWriter(); w.append(PdfReader(f'{out}/test.pdf')); w.encrypt('tajne'); w.write(f'{out}/enc.pdf')
# chránený len heslom vlastníka (otvorí sa bez hesla, úpravy zakázané), AES-256 aj staršie RC4-128
subprocess.run(['qpdf', '--encrypt', '', 'owner123', '256', '--modify=none', '--extract=n', '--', f'{out}/test.pdf', f'{out}/owneronly.pdf'], check=True)
subprocess.run(['qpdf', '--allow-weak-crypto', '--encrypt', '', 'owner123', '128', '--modify=none', '--', f'{out}/test.pdf', f'{out}/owneronly128.pdf'], check=True)
open(f'{out}/bad.pdf', 'wb').write(b'tohto nie je pdf')
# formulár
c = canvas.Canvas(f'{out}/form.pdf', pagesize=A4)
c.setFont('Helvetica-Bold', 16); c.drawString(60, 780, 'Prihlaska')
c.setFont('Helvetica', 12); c.drawString(60, 740, 'Meno:'); c.drawString(60, 700, 'Suhlas:'); c.drawString(60, 660, 'Mesto:')
c.acroForm.textfield(name='meno', x=130, y=732, width=250, height=22, borderStyle='solid', forceBorder=True)
c.acroForm.checkbox(name='suhlas', x=130, y=696, size=16, borderStyle='solid', forceBorder=True)
c.acroForm.choice(name='mesto', x=130, y=652, width=150, height=22, options=['Bratislava', 'Kosice', 'Zilina'], value='Bratislava', fieldFlags='combo', forceBorder=True)
c.showPage(); c.setFont('Helvetica', 12); c.drawString(60, 780, 'Druha strana'); c.showPage(); c.save()
# upravená verzia (strana 3 zmenená, chýba posledná strana) a skenovaný dokument (obrázky bez textu)
c = canvas.Canvas(f'{out}/test2.pdf', pagesize=A4)
for i in range(1, 12):
    ps = landscape(A4) if i == 7 else A4
    c.setPageSize(ps); w, h = ps
    c.setFont('Helvetica-Bold', 22); c.drawString(60, h - 80, f'Kapitola {i}: Zmluva o dielo')
    c.setFont('Helvetica', 12)
    for k in range(12):
        txt = f'Odsek {k+1}. Zhotovitel sa zavazuje vykonat dielo; zmluva nadobuda platnost podpisom (strana {i}).'
        if i == 3 and k == 4: txt = 'Odsek 5. Objednavatel zaplati cenu diela do tridsiatich dni od prevzatia diela.'
        c.drawString(60, h - 130 - k * 22, txt)
    c.showPage()
c.save()
import subprocess
from PIL import Image
subprocess.run(['pdftoppm', '-r', '200', '-f', '1', '-l', '2', '-png', f'{out}/test.pdf', f'{out}/scanpg'], check=True)
imgs = [Image.open(f).convert('RGB') for f in sorted(__import__('glob').glob(f'{out}/scanpg*.png'))]
imgs[0].save(f'{out}/scan.pdf', save_all=True, append_images=imgs[1:], resolution=200)
print('fixtures v', out)
