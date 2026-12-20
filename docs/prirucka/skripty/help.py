"""Z PRIRUCKA.md vytvorí pomocníka: help/index.html (kapitoly, hľadanie, F1 kontext)."""
import sys, re, json, unicodedata, markdown
src, out = sys.argv[1], sys.argv[2]
APPMODE = '--app' in sys.argv
APP = 'Via.Imagia PDF Editor'
def aslug(t):
    t = re.sub(r'[^\w\- ]', '', t.strip().lower()).replace(' ', '-')
    return unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode()
md = open(src, encoding='utf-8').read()
md = md.replace('Via.Imagia PDF ProViewer', APP)
md = re.sub(r'^# .*\n', '', md, count=1, flags=re.M)
md = re.sub(r'^Verzia programu.*\n', '', md, flags=re.M)
md = re.sub(r'## Obsah\n.*?\n---\n', '', md, flags=re.S)
intro, *parts = re.split(r'^## ', md, flags=re.M)
secs = []
for p in parts:
    head, body = p.split('\n', 1)
    num, title = head.split('. ', 1)
    h = markdown.markdown(body, extensions=['tables', 'sane_lists'])
    h = re.sub(r'<p><img alt="([^"]*)" src="([^"]*)" ?/?></p>', r'<figure><img src="\2" alt="\1" loading="lazy"><figcaption>\1</figcaption></figure>', h)
    h = h.replace('<table>', '<div class="tw"><table>').replace('</table>', '</table></div>')
    h = re.sub(r'\(kapitola (\d+)\)|kapitole (\d+)|\(kapitola (\d+)\)', lambda m: m.group(0), h)
    secs.append({'id': 'k' + num + '-' + aslug(title.split(':')[0]), 'n': num, 't': title, 'h': h})
intro_h = markdown.markdown(intro.strip())
import os, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
tpl = open(os.path.join(HERE, 'help-template.html'), encoding='utf-8').read()
if APPMODE: tpl = re.sub(r'<!--DEMO-->.*?<!--/DEMO-->', '', tpl, flags=re.S)
shutil.copy(os.path.join(HERE, 'help.js'), os.path.join(os.path.dirname(os.path.abspath(out)), 'help.js'))
nav = ''.join(f'<a href="#{s["id"]}" data-id="{s["id"]}"><span>{s["n"]}</span>{s["t"]}</a>' for s in secs)
body = ''.join(f'<section id="{s["id"]}" hidden><h1><span>{s["n"]}</span>{s["t"]}</h1>{s["h"]}</section>' for s in secs)
open(out, 'w', encoding='utf-8').write(tpl.replace('{{APP}}', APP).replace('{{NAV}}', nav).replace('{{BODY}}', body).replace('{{INTRO}}', intro_h))
print([s['id'] for s in secs])
