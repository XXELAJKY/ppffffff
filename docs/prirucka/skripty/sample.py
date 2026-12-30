import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
F='/home/user/repo/public/fonts/'
pdfmetrics.registerFont(TTFont('DV', F+'DejaVuSans.ttf')); pdfmetrics.registerFont(TTFont('DVB', F+'DejaVuSans-Bold.ttf'))
out=sys.argv[1]
c=canvas.Canvas(out+'/zmluva.pdf',pagesize=A4); c.setTitle('Zmluva o dielo'); c.setAuthor('Via.Imagia')
W,H=A4
chap=['Predmet zmluvy','Cena a platobné podmienky','Termín plnenia','Záruka a reklamácie','Zodpovednosť za škodu','Záverečné ustanovenia']
para=['Zhotoviteľ sa zaväzuje vykonať dielo podľa tejto zmluvy riadne a včas.',
'Objednávateľ sa zaväzuje dielo prevziať a zaplatiť dohodnutú cenu.',
'Dielo bude odovzdané na základe písomného preberacieho protokolu.',
'Cena diela je stanovená dohodou zmluvných strán vo výške 12 400 eur.',
'Faktúra je splatná do 14 dní odo dňa jej doručenia objednávateľovi.',
'Zmluvné strany sa dohodli, že zmeny je možné robiť len písomne.',
'Zhotoviteľ poskytuje na dielo záruku v trvaní 24 mesiacov.',
'Táto zmluva nadobúda platnosť dňom podpisu oboma zmluvnými stranami.']
for i,t in enumerate(chap,1):
    c.setFillColorRGB(0.055,0.165,0.278); c.rect(0,H-40,W,40,fill=1,stroke=0)
    c.setFillColorRGB(1,1,1); c.setFont('DVB',11); c.drawString(50,H-26,'ZMLUVA O DIELO č. 2026/118'); c.drawRightString(W-50,H-26,f'strana {i} / {len(chap)+1}')
    c.setFillColorRGB(0.03,0.5,0.57); c.setFont('DVB',22); c.drawString(50,H-100,f'Článok {i}: {t}')
    c.setFillColorRGB(0.1,0.1,0.1); c.setFont('DV',11.5)
    y=H-140
    for k in range(18):
        c.drawString(50,y,f'{i}.{k+1}  {para[(k+i)%len(para)]}'); y-=24
        if k%6==5: y-=12
    c.bookmarkPage(f'p{i}'); c.addOutlineEntry(f'Článok {i}: {t}',f'p{i}',level=0)
    c.showPage()
# formulár
c.setFillColorRGB(0.055,0.165,0.278); c.rect(0,H-40,W,40,fill=1,stroke=0)
c.setFillColorRGB(1,1,1); c.setFont('DVB',11); c.drawString(50,H-26,'ZMLUVA O DIELO č. 2026/118'); c.drawRightString(W-50,H-26,f'strana 7 / 7')
c.setFillColorRGB(0.03,0.5,0.57); c.setFont('DVB',22); c.drawString(50,H-100,'Príloha: Údaje objednávateľa')
c.setFillColorRGB(0.1,0.1,0.1); c.setFont('DV',12)
for j,(lab,y) in enumerate([('Meno a priezvisko:',H-160),('Mesto:',H-210),('Súhlas s podmienkami:',H-260)]): c.drawString(50,y,lab)
c.acroForm.textfield(name='meno',x=210,y=H-168,width=300,height=22,borderStyle='solid',forceBorder=True)
c.acroForm.choice(name='mesto',x=210,y=H-218,width=180,height=22,options=['Bratislava','Košice','Žilina'],value='Bratislava',fieldFlags='combo',forceBorder=True)
c.acroForm.checkbox(name='suhlas',x=210,y=H-266,size=16,borderStyle='solid',forceBorder=True)
c.drawString(50,H-360,'Podpis objednávateľa: ..............................................'); c.drawString(50,H-400,'Dátum: ............................')
c.bookmarkPage('p7'); c.addOutlineEntry('Príloha',f'p7',level=0)
c.showPage(); c.save()
