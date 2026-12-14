"""Render docs/*.md, CONTRIBUTING.md and tools/README.md to HTML so the site works on any static host
(Cloudflare Pages does not render Markdown the way GitHub Pages' Jekyll does).
Run: pip install markdown && python3 tools/build_docs.py"""
import pathlib, re, markdown
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ['docs/AUDIT-FRAMEWORK.md', 'docs/REFORM-PROPOSALS.md', 'docs/ROADMAP.md', 'CONTRIBUTING.md', 'tools/README.md']
TPL = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | Building Code Bug Tracker</title><link rel="stylesheet" href="{up}assets/style.css"></head>
<body><header><nav><a href="{up}index.html">Bugs</a> <a href="{up}diff.html">Code diffs</a> <a href="{up}docs/AUDIT-FRAMEWORK.html">Method</a> <a href="{up}docs/REFORM-PROPOSALS.html">Proposed fixes</a> <a href="{up}docs/ROADMAP.html">Roadmap</a> <a href="{up}CONTRIBUTING.html">Report a bug</a></nav></header>
<main class="doc">{body}</main></body></html>
"""
for rel in PAGES:
    src = ROOT / rel
    text = src.read_text(encoding='utf-8')
    text = re.sub(r'\]\(([^)#]+)\.md(#[^)]*)?\)', lambda m: f']({m.group(1)}.html{m.group(2) or ""})', text)
    body = markdown.markdown(text, extensions=['tables', 'fenced_code'])
    title = (re.search(r'^#\s+(.+)$', text, re.M) or [None, rel])[1]
    up = '../' * rel.count('/')
    (ROOT / rel).with_suffix('.html').write_text(TPL.format(title=title, body=body, up=up), encoding='utf-8')
    print('wrote', (ROOT / rel).with_suffix('.html').relative_to(ROOT))
