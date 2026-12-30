import sys, re, markdown
sys.path.insert(0, '/home/user/manual/scripts'); from slug import slug
src, out = sys.argv[1], sys.argv[2]
md = open(src, encoding='utf-8').read()
title = re.search(r'^# (.*)$', md, re.M).group(1)
body_md = re.sub(r'^# .*\n', '', md, count=1, flags=re.M)
html = markdown.markdown(body_md, extensions=['tables', 'toc', 'sane_lists'], extension_configs={'toc': {'slugify': lambda v, sep: 'kap-' + __import__('unicodedata').normalize('NFKD', slug(v)).encode('ascii','ignore').decode()}})
# figures
html = re.sub(r'<p><img alt="([^"]*)" src="([^"]*)" ?/?></p>', r'<figure><a href="\2" target="_blank"><img src="\2" alt="\1" loading="lazy"></a><figcaption>\1</figcaption></figure>', html)
html = html.replace('<table>', '<div class="scroll"><table class="stack">').replace('</table>', '</table></div>')
sections = re.findall(r'<h2 id="(kap-\d+[^"]*)">(\d+)\. ([^<]*)</h2>', html)
nav = ''.join(f'<a href="#{i}">{n}. {t.split(":")[0]}</a>' for i, n, t in sections)
html = re.sub(r'^<p>Verzia programu[^<]*</p>\s*', '', html)
html = re.sub(r'<h2 id="kap-obsah">Obsah</h2>\s*<ol>.*?</ol>\s*<hr ?/?>', '', html, flags=re.S)
tpl = open('/home/user/manual/scripts/template.html', encoding='utf-8').read()
open(out, 'w', encoding='utf-8').write(tpl.replace('{{TITLE}}', title).replace('{{NAV}}', nav).replace('{{BODY}}', html))
