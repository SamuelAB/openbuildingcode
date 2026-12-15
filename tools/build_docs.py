"""Render docs/*.md, CONTRIBUTING.md and tools/README.md to HTML so the site works on any static host
(Cloudflare Pages does not render Markdown the way GitHub Pages' Jekyll does).
Run: pip install markdown && python3 tools/build_docs.py"""
import pathlib, re, markdown
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ['docs/AUDIT-FRAMEWORK.md', 'docs/REFORM-PROPOSALS.md', 'docs/ROADMAP.md', 'docs/CLEAR-CODE.md', 'docs/COMPLIANCE-REPORT.md', 'docs/ZONING.md', 'CONTRIBUTING.md', 'tools/README.md']
# Drawing shown under each page title (keys are defined in assets/art.js), plus drawings placed after a given heading.
ART = {'docs/AUDIT-FRAMEWORK.md': 'method', 'docs/COMPLIANCE-REPORT.md': 'compliance', 'docs/REFORM-PROPOSALS.md': 'changes', 'docs/ROADMAP.md': 'roadmap', 'docs/CLEAR-CODE.md': 'clearcode', 'docs/ZONING.md': 'zoning', 'CONTRIBUTING.md': 'report', 'tools/README.md': 'tools'}
ART_AFTER = {'docs/AUDIT-FRAMEWORK.md': [('2. The kinds of bugs', 'cats')]}
SCRIPTS = {'docs/ROADMAP.md': ['assets/treemap.js', 'assets/roadmap-map.js']}  # page-specific scripts
CURRENT = {'docs/AUDIT-FRAMEWORK.md': 'cur_method', 'docs/ROADMAP.md': 'cur_roadmap'}
TPL = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | Building Code Bug Tracker</title><meta name="description" content="{title}. Part of an open audit of Canada's building codes."><meta property="og:type" content="website"><meta property="og:site_name" content="Building Code Bug Tracker"><meta property="og:title" content="{title}"><meta property="og:image" content="https://openbuildingcode.ca/assets/share.png"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="{up}favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="{up}assets/style.css"></head>
<body>
<header class="top">
  <div class="wrap">
    <a class="brand" href="{up}index.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V8l8-5 8 5v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="14" r="3.2" fill="#B8400E"/><path d="M12 10.8v-1.6M9 12l-1.6-.8M15 12l1.6-.8M9 15.5l-1.6.8M15 15.5l1.6.8" stroke="#B8400E" stroke-width="1.4" stroke-linecap="round"/></svg>Building Code Bug Tracker</a>
    <nav class="top-links" aria-label="Site pages">
      <a href="{up}check.html#gallery"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-cube"/></svg>3D models</a>
      <a href="{up}find.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-find"/></svg>Find your code</a>
      <a href="{up}tree.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-tree"/></svg>Code tree</a>
      <a href="{up}bylaws.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-bylaw"/></svg>Local by-laws</a>
      <a href="{up}standards.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-std"/></svg>Mandatory standards</a>
      <a href="{up}bugs.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-bug"/></svg>Bugs</a>
      <a href="{up}diff.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-diff"/></svg>Compare codes</a>
      <a href="{up}changes.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-fix"/></svg>What needs to change</a>
      <a href="{up}lobbying.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-lobby"/></svg>Who lobbies</a>
      <a href="{up}book.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-code"/></svg>Clear Code</a>
      <a href="{up}codemap.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-treemap"/></svg>Code map</a>
      <a href="{up}prove.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-prove"/></svg>Prove it</a>
      <a href="{up}docs/AUDIT-FRAMEWORK.html"{cur_method}><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-method"/></svg>Method</a>
      <a href="{up}docs/ROADMAP.html"{cur_roadmap}><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-roadmap"/></svg>Roadmap</a>
      <a class="cta" href="{up}report.html"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#i-flag"/></svg>Report a bug</a>
    </nav>
  </div>
</header>
<main class="wrap doc">{body}</main>
<footer class="wrap"><p>Not legal advice. Always confirm the code in force with your permit office. <a href="{up}about.html">About this site</a>.</p></footer>
<script src="{up}assets/art.js"></script>{scripts}
</body></html>
"""
for rel in PAGES:
    src = ROOT / rel
    text = src.read_text(encoding='utf-8')
    text = re.sub(r'\]\(([^)#]+)\.md(#[^)]*)?\)', lambda m: f']({m.group(1)}.html{m.group(2) or ""})', text)
    body = markdown.markdown(text, extensions=['tables', 'fenced_code'])
    # every table sits in a scrolling frame so its header row stays frozen
    body = body.replace('<table>', '<div class="table-wrap"><table>').replace('</table>', '</table></div>')
    title = (re.search(r'^#\s+(.+)$', text, re.M) or [None, rel])[1]
    up = '../' * rel.count('/')
    if rel in ART:
        body = body.replace('</h1>', f'</h1>\n<div data-art="{ART[rel]}"></div>', 1)
    for heading, key in ART_AFTER.get(rel, []):
        body = body.replace(f'<h2>{heading}</h2>', f'<h2>{heading}</h2>\n<div data-art="{key}"></div>', 1)
    cur = {k: '' for k in ('cur_method', 'cur_roadmap')}
    if rel in CURRENT:
        cur[CURRENT[rel]] = ' aria-current="page"'
    (ROOT / rel).with_suffix('.html').write_text(TPL.format(title=title, body=body, up=up, scripts=''.join(f'\n<script src="{up}{x}"></script>' for x in SCRIPTS.get(rel, [])), **cur), encoding='utf-8')
    print('wrote', (ROOT / rel).with_suffix('.html').relative_to(ROOT))
