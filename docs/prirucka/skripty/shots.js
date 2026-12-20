const { chromium } = require('playwright');
const OUT = '/home/user/manual/shots/', FIX = '/tmp/ukazka/';
const only = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 880 }, deviceScaleFactor: 1.5, acceptDownloads: true });
  const pg = await ctx.newPage(); pg.setDefaultTimeout(10000);
  pg.on('pageerror', e => console.log('PAGEERR', e.message));
  const shot = async (n, opts = {}) => { await pg.waitForTimeout(700); await pg.screenshot({ path: OUT + n + '.png', ...opts }); console.log('shot', n); };
  const settle = async () => { await pg.waitForTimeout(500); await pg.waitForFunction("!document.querySelector('.busyov')", null, { timeout: 240000 }); await pg.waitForTimeout(800); };
  const mode = async (n) => { await pg.getByRole('button', { name: n, exact: true }).click(); await pg.waitForTimeout(600); };
  const btn = (n) => pg.getByRole('button', { name: n, exact: false }).first();
  const modal = () => pg.locator('.modal');
  const esc = async () => { const z = pg.locator('.modal').getByRole('button', { name: /Zrušiť|Zavrieť/ }); if (await z.count()) await z.first().click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); };
  const zoom = async (v) => { await pg.getByLabel('Priblíženie').selectOption(v); await pg.waitForTimeout(900); };
  const selLine = async (t) => { const bx = await pg.evaluate((t)=>{const s=[...document.querySelectorAll('.page[data-page-number="1"] .textLayer span')].find(x=>x.textContent.includes(t)); s.scrollIntoView({block:'center'}); const r=s.getBoundingClientRect(); return {l:r.left,t:r.top,w:r.width,h:r.height}}, t);
    await pg.waitForTimeout(300); const y = bx.t + bx.h/2; await pg.mouse.move(bx.l+3,y); await pg.mouse.down(); await pg.mouse.move(bx.l+bx.w-4,y,{steps:8}); await pg.mouse.up(); await settle(); };
  const open = async (f) => {
    const [fc] = await Promise.all([pg.waitForEvent('filechooser'), (await pg.locator('.empty').count() ? btn('Otvoriť súbor…') : btn('Otvoriť…')).click()]);
    await fc.setFiles(FIX + f); await pg.waitForTimeout(800); const z = pg.getByRole('button', { name: 'Zahodiť a otvoriť' }); if (await z.count()) await z.click(); await pg.waitForSelector('.pdfViewer .page canvas'); await pg.waitForTimeout(1800);
  };
  const step = async (name, fn) => { if (only && parseInt(name) < parseInt(only)) return; try { await fn(); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); try { await esc(); } catch {} } };
  await pg.goto('http://localhost:4173/');
  await pg.waitForTimeout(1000);
  await shot('01-uvod');
  await open('zmluva.pdf');
  await step('02', async () => { await zoom('page-fit'); await btn('Miniatúry').click(); await shot('02-citanie'); });
  await step('03', async () => { await pg.getByPlaceholder('Hľadať v dokumente').fill('záruku'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1200); await shot('03-hladanie'); await pg.getByPlaceholder('Hľadať v dokumente').fill(''); });
  await step('04', async () => { await btn('Záložky').click(); await shot('04-zalozky'); await btn('Záložky').click(); });
  await step('05', async () => {
    await mode('Komentáre'); await pg.waitForSelector('.pdfViewer .page canvas'); await pg.waitForTimeout(800); await zoom('1');
    await pg.getByRole('button', { name: 'Zvýrazniť', exact: true }).click(); await selLine('Cena diela je');
    await pg.getByRole('button', { name: 'Podčiarknuť', exact: true }).click(); await selLine('Faktúra je splatná');
    await pg.getByRole('button', { name: 'Poznámka (komentár)', exact: true }).click();
    const bx = await pg.evaluate(()=>{const s=[...document.querySelectorAll('.page[data-page-number="1"] .textLayer span')].find(x=>x.textContent.includes('Cena diela je')); const r=s.getBoundingClientRect(); return {l:r.right,t:r.top}});
    await pg.mouse.click(bx.l + 40, bx.t + 5); await pg.waitForSelector('.modal textarea');
    await pg.locator('.modal textarea').fill('Skontrolovať sumu s účtovníčkou pred podpisom.'); await shot('05a-komentar-dialog');
    await pg.getByRole('button', { name: 'Vložiť' }).click(); await settle();
    await pg.getByRole('button', { name: 'Výber', exact: true }).click();
    await shot('05-komentare');
  });
  await step('06', async () => {
    await mode('Upraviť text');
    await pg.waitForSelector('.pdfViewer .page canvas'); await pg.waitForTimeout(1000); const sp = pg.locator('.page[data-page-number="1"] .textLayer span').filter({ hasText: 'Dielo bude odovzdané' }).first(); await sp.scrollIntoViewIfNeeded(); await pg.waitForTimeout(400); const s = await sp.boundingBox();
    await pg.mouse.move(s.x + 40, s.y + s.height / 2); await pg.waitForTimeout(400); await pg.mouse.click(s.x + 40, s.y + s.height / 2);
    await pg.waitForSelector('.txedit input', { timeout: 5000 }); await shot('06-uprava-textu'); await esc();
  });
  await step('07', async () => { await mode('Upraviť text'); await btn('Nájsť a nahradiť všade…').click(); await modal().locator('input').first().fill('Zhotoviteľ'); await modal().locator('input').nth(1).fill('Dodávateľ'); await shot('07-nahradit'); await esc(); });
  await step('08', async () => {
    await mode('Formuláre'); await pg.locator('#viewerContainer, .scroll').first().evaluate(el => el.scrollTop = el.scrollHeight); await pg.waitForTimeout(1500);
    await btn('Zvýrazniť polia').click();
    const f = pg.locator('.annotationLayer input[type=text]').first(); await f.fill('Ján Novák'); 
    const cb = pg.locator('.annotationLayer input[type=checkbox]').first(); await cb.check().catch(() => {});
    await shot('08-formulare');
  });
  await step('09', async () => { await mode('Podpis'); await btn('Nakresliť podpis…').click(); await pg.waitForTimeout(600);
    const cv = modal().locator('canvas').first(); const c = await cv.boundingBox();
    await pg.mouse.move(c.x + 40, c.y + c.height * 0.6); await pg.mouse.down();
    for (let i = 0; i <= 120; i++) { const t = i / 120; const x = c.x + 60 + t * (c.width - 140) + 28 * Math.cos(t * 26); const y = c.y + c.height * (0.55 - 0.22 * Math.sin(t * 26) * (1 - 0.6 * t) - 0.08 * t); await pg.mouse.move(x, y); }
    await pg.mouse.up(); await shot('09-podpis-kreslenie'); await esc(); });
  await step('10', async () => { await mode('Podpis'); await btn('Podpísať certifikátom…').click(); await shot('10-podpis-certifikat'); await esc(); });
  await step('11', async () => { await mode('Strany'); await pg.waitForTimeout(1500); await pg.locator('.gridwrap [role=option], .gridwrap .pcell, .gridwrap > * > *').nth(1).click().catch(() => {}); await shot('11-strany'); });
  await step('12', async () => { await mode('Strany'); await btn('Rozdeliť…').click(); await shot('12-rozdelit'); await esc(); });
  await step('13', async () => { await mode('Strany'); await btn('Zlúčiť PDF…').click(); await pg.waitForTimeout(800); await shot('13-zlucit'); await esc(); });
  await step('14', async () => { await mode('Ochrana'); await btn('Nastaviť heslo…').click(); await shot('14-ochrana'); await esc(); });
  await step('15', async () => { await mode('Redakcia'); await btn('Nájsť a označiť text…').click(); await modal().locator('input').first().fill('12 400 eur'); await modal().getByRole('button').last().click(); await settle(); await pg.getByLabel('Číslo strany').fill('1'); await pg.waitForTimeout(1200); await shot('15-redakcia'); await btn('Zrušiť označenia').click(); });
  await step('16', async () => { await mode('Nástroje'); await shot('16-nastroje'); });
  await step('17', async () => { await btn('Uložiť ako…').click(); await shot('17-ulozit-ako'); await esc(); });
  await step('18', async () => { await mode('Čítať'); await pg.getByRole('button', { name: 'Tmavé rozhranie' }).click(); await shot('18-tmavy-rezim'); await pg.getByRole('button', { name: 'Svetlé rozhranie' }).click(); });
  await step('19', async () => { await btn('Vlastnosti').click(); await shot('19-vlastnosti'); await esc(); });
  await step('20', async () => { await btn('O programe').click(); await shot('20-o-programe'); await esc(); });
  await step('20', async () => { await mode('Podpis'); await pg.getByRole('button', { name: 'Pomocník', exact: true }).click(); await pg.waitForTimeout(1500); await shot('23-pomocnik'); await pg.getByRole('button', { name: 'Pomocník', exact: true }).click(); });
  await step('20', async () => { await mode('Komentáre'); await pg.getByRole('button', { name: 'Vzhľad Microsoft 365' }).click(); await pg.waitForTimeout(1200); await shot('24-vzhlad-m365'); await pg.getByRole('button', { name: 'Vzhľad Via' }).click(); await pg.waitForTimeout(800); });
  await step('21', async () => {
    await esc(); await esc(); await open('sken.pdf'); await mode('OCR'); await btn('Rozpoznať text…').click(); await shot('21-ocr-dialog');
    await modal().getByRole('button', { name: 'Rozpoznať', exact: true }).click(); await settle(); await shot('22-ocr-hotovo');
  });
  await b.close();
})();
