"""Vytvorí testovacie PDF (12 strán, záložky, jedna strana na šírku, zaheslovaná kópia a chybný súbor).
Použitie: python3 tests/make_fixtures.py <priečinok>   (potrebuje reportlab a pypdf)"""
import sys, os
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
open(f'{out}/bad.pdf', 'wb').write(b'tohto nie je pdf')
print('fixtures v', out)
