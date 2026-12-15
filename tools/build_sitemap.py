#!/usr/bin/env python3
"""Write sitemap.xml from the pages in the repository. Run after adding or removing a page: python3 tools/build_sitemap.py"""
import glob, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {'404.html', 'docs/REFORM-PROPOSALS.html'}
pages = sorted(os.path.relpath(f, root) for f in glob.glob(root + '/*.html') + glob.glob(root + '/docs/*.html') + glob.glob(root + '/tools/*.html'))
urls = ['https://openbuildingcode.ca/' + ('' if p == 'index.html' else p[:-5]) for p in pages if p not in SKIP]
open(os.path.join(root, 'sitemap.xml'), 'w', encoding='utf-8').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{u}</loc></url>\n' for u in urls) + '</urlset>\n')
print('wrote sitemap.xml with', len(urls), 'pages')
