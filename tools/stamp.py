#!/usr/bin/env python3
"""Add a version to every stylesheet and script link, so browsers never mix a new page with an old cached file.
Run after any change to assets (and after tools/build_docs.py):  python3 tools/stamp.py
Check only (exit 1 if a page is out of date):                    python3 tools/stamp.py --check"""
import glob, hashlib, os, re, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
check = '--check' in sys.argv
pat = re.compile(r'((?:href|src)=")((?:\.\./)*assets/[\w./-]+\.(?:css|js|svg))(?:\?v=[0-9a-f]+)?((?:#[\w-]+)?")')
stale = []
for f in sorted(glob.glob(root + '/*.html') + glob.glob(root + '/docs/*.html') + glob.glob(root + '/tools/*.html')):
    s = open(f, encoding='utf-8').read()
    def rep(m):
        p = os.path.normpath(os.path.join(os.path.dirname(f), m.group(2)))
        if not os.path.exists(p): return m.group(0)
        return f'{m.group(1)}{m.group(2)}?v={hashlib.sha1(open(p, "rb").read()).hexdigest()[:8]}{m.group(3)}'
    t = pat.sub(rep, s)
    if t != s:
        stale.append(os.path.relpath(f, root))
        if not check: open(f, 'w', encoding='utf-8').write(t)
if check and stale:
    print('Asset versions are out of date in: ' + ', '.join(stale) + '\nRun: python3 tools/stamp.py'); sys.exit(1)
print(('Checked' if check else 'Stamped') + f' asset versions ({len(stale)} page(s) changed).')
