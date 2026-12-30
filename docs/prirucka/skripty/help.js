{
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const secs = $$('section[id^="k"]');
const links = $$('aside a');
const esc = (t) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
$('#tiles').innerHTML = secs.map((s) => { const h = s.querySelector('h1'); return `<a href="#${s.id}"><b>${h.firstChild.textContent}</b>${esc(h.lastChild.textContent)}</a>`; }).join('');
// mapovanie aj na krátke názvy (F1 z aplikácie posiela #k4-komentare a pod.)
const find = (id) => secs.find((s) => s.id === id) || secs.find((s) => id && s.id.startsWith(id));
function show(id) {
  const target = id === 'uvod' || !id ? $('#uvod') : find(id) || $('#uvod');
  $$('main section').forEach((s) => (s.hidden = s !== target));
  links.forEach((a) => a.classList.toggle('on', a.dataset.id === target.id));
  const i = secs.indexOf(target), pn = $('#pn');
  const lk = (s, lab) => s ? `<a href="#${s.id}"><small>${lab}</small>${esc(s.querySelector('h1').textContent.replace(/^\d+/, '$& '))}</a>` : '<span></span>';
  pn.innerHTML = target.id === 'uvod' ? '' : lk(secs[i - 1], 'Predchádzajúca') + lk(secs[i + 1], 'Ďalšia');
  pn.hidden = target.id === 'uvod';
  $('#main').scrollTop = 0; $('#side').classList.remove('open');
}
function route() { const h = decodeURIComponent(location.hash.slice(1)); if ($('#q').value && h) $('#q').value = ''; show(h); }
addEventListener('hashchange', route); route();
// hľadanie
const idx = secs.map((s) => ({ id: s.id, title: s.querySelector('h1').textContent.replace(/^\d+/, '$&. '), text: [...s.children].filter((c) => c.tagName !== 'H1').map((c) => c.textContent).join(' ').replace(/\s+/g, ' ') }));
const norm = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
$('#q').addEventListener('input', (e) => {
  const q = e.target.value.trim();
  if (!q) { route(); return; }
  const nq = norm(q), res = [];
  for (const s of idx) {
    const nt = norm(s.text), at = nt.indexOf(nq);
    if (at < 0) continue;
    const a = Math.max(0, at - 60), b = Math.min(s.text.length, at + nq.length + 90);
    const snip = esc(s.text.slice(a, at)) + '<mark>' + esc(s.text.slice(at, at + nq.length)) + '</mark>' + esc(s.text.slice(at + nq.length, b));
    res.push({ s, n: nt.split(nq).length - 1 + (norm(s.title).includes(nq) ? 50 : 0), snip: (a ? '… ' : '') + snip + ' …' });
  }
  res.sort((x, y) => y.n - x.n);
  $('#reslist').innerHTML = res.length ? res.map((r) => `<a href="#${r.s.id}"><b>${esc(r.s.title)}</b><p>${r.snip}</p></a>`).join('') : '<p>Nič sa nenašlo. Skúste iné slovo.</p>';
  $$('main section').forEach((x) => (x.hidden = x.id !== 'res')); $('#pn').hidden = true; links.forEach((a) => a.classList.remove('on'));
});
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#q').focus(); $('#q').select(); } if (e.key === 'Escape') { const z = $('.zoom'); if (z) z.remove(); else if ($('#q').value) { $('#q').value = ''; route(); } else if (window.top !== window) window.parent.postMessage('help:close', '*'); } });
// zväčšenie obrázka
$('#main').addEventListener('click', (e) => { const im = e.target.closest('figure img'); if (!im) return; const z = document.createElement('div'); z.className = 'zoom'; z.innerHTML = `<img src="${im.getAttribute('src')}" alt="">`; z.addEventListener('click', () => z.remove()); document.body.append(z); });
$('#menu').addEventListener('click', () => $('#side').classList.toggle('open'));
const demo = $('#demo'); if (demo) { $$('#demo [data-go]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.go; })); $('#demox').addEventListener('click', () => { demo.hidden = true; }); }
if (window.top !== window) document.documentElement.classList.add('emb');
const th = new URLSearchParams(location.search).get('theme'); if (th) document.documentElement.dataset.theme = th;
}
