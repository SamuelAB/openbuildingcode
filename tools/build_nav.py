#!/usr/bin/env python3
"""The top menu, defined once. Run after changing MENU:  python3 tools/build_nav.py  (then tools/stamp.py)
It rewrites the search box and the <nav class="top-links"> of every page and makes sure each page loads assets/menu.js and assets/search.js.
tools/build_docs.py imports nav_html() from here, so the docs pages get the same menu.
A new page: add one line to the group it belongs to. A new group needs a symbol in assets/icons.svg."""
import glob, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# (group label, group icon, [(href, icon, label), ...])
MENU = [
    ('Read the code', 'i-g-read', [
        ('search.html', 'i-search', 'Search everything'),
        ('book.html', 'i-code', 'Clear Code'),
        ('codemap.html', 'i-treemap', 'Code map'),
        ('find.html', 'i-find', 'Find your code'),
        ('diff.html', 'i-diff', 'Compare codes'),
        ('tree.html', 'i-tree', 'Code tree'),
    ]),
    ('Check a design', 'i-g-check', [
        ('project.html', 'i-zone', 'Start a project'),
        ('check.html', 'i-permit', 'Check a house'),
        ('models.html', 'i-cube', '3D models'),
        ('scoreboard.html', 'i-score', '52 designs tested'),
        ('code.html', 'i-check', 'Rules for your project'),
        ('prove.html', 'i-prove', 'Prove it'),
        ('walk.html', 'i-walk', 'Walk-through'),
        ('fire.html', 'i-prove', 'Fire checks'),
        ('moisture.html', 'i-prove', 'Moisture in walls'),
        ('smoke.html', 'i-smoke', 'Smoke and escape'),
        ('escape.html', 'i-escape', 'Escape calculator'),
        ('openbep.html', 'i-param', 'What a model must say'),
    ]),
    ('Local rules', 'i-g-local', [
        ('bylaws.html', 'i-bylaw', 'Local by-laws'),
        ('local-rules.html', 'i-grid', 'Local rules database'),
        ('template.html', 'i-model', 'Model by-law'),
        ('docs/ZONING.html', 'i-zone', 'Zoning at an address'),
        ('stories.html', 'i-story', 'Stories'),
    ]),
    ("What's wrong", 'i-g-wrong', [
        ('bugs.html', 'i-bug', 'Bugs'),
        ('changes.html', 'i-fix', 'What needs to change'),
        ('standards.html', 'i-std', 'Mandatory standards'),
        ('lobbying.html', 'i-lobby', 'Who lobbies'),
    ]),
    ('About', 'i-g-about', [
        ('mission.html', 'i-mission', "Where we're going"),
        ('about.html', 'i-about', 'About this site'),
        ('docs/AUDIT-FRAMEWORK.html', 'i-method', 'Method'),
        ('docs/ROADMAP.html', 'i-roadmap', 'Roadmap'),
        ('docs/VALIDATION-SOFTWARE.html', 'i-cube', 'Our validation software'),
    ]),
]
CTA = ('report.html', 'i-flag', 'Report a bug')


def icon(up, i, cls='ni'):
    return f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="{up}assets/icons.svg#{i}"/></svg>'


def search_box(up=''):
    """The site search in the header. assets/search.js adds the suggestions; the results are on search.html."""
    return (f'<form class="site-q" role="search" action="{up}search.html">{icon(up, "i-search")}'
            '<input type="search" name="q" autocomplete="off" placeholder="Search rules, bugs, towns" aria-label="Search the whole site"></form>\n    ')


def nav_html(up='', current=''):
    """The search box and the menu. up: '' for a page at the site root, '../' for a page one folder down. current: the page's path from the root."""
    # the results page has its own, larger box
    out = [('' if current == 'search.html' else search_box(up)) + '<nav class="top-links" aria-label="Site pages">']
    for label, gi, items in MENU:
        here = any(h == current for h, _, _ in items)
        out.append(f'      <details class="mg{" cur" if here else ""}" name="mg"><summary>{icon(up, gi)}{label}{icon(up, "i-chev", "mg-c")}</summary><div class="mg-p">')
        for h, i, t in items:
            cur = ' aria-current="page"' if h == current else ''
            out.append(f'        <a href="{up}{h}"{cur}>{icon(up, i)}{t}</a>')
        out.append('      </div></details>')
    h, i, t = CTA
    cur = ' aria-current="page"' if h == current else ''
    out.append(f'      <a class="cta" href="{up}{h}"{cur}>{icon(up, i)}{t}</a>')
    out.append('    </nav>')
    return '\n'.join(out)


def main():
    n = 0
    for f in sorted(glob.glob(ROOT + '/*.html') + glob.glob(ROOT + '/docs/*.html') + glob.glob(ROOT + '/tools/*.html')):
        rel = os.path.relpath(f, ROOT).replace(os.sep, '/')
        up = '../' * rel.count('/')
        s = open(f, encoding='utf-8').read()
        t, k = re.subn(r'(?:<form class="site-q"[\s\S]*?</form>\s*)?<nav class="top-links"[\s\S]*?</nav>', lambda m: nav_html(up, rel), s, count=1)
        if not k:
            print('no top menu in', rel); continue
        for js in ('menu.js', 'search.js'):
            if f'assets/{js}' not in t:
                t = t.replace('</body>', f'<script src="{up}assets/{js}"></script>\n</body>', 1)
        if t != s:
            open(f, 'w', encoding='utf-8').write(t); n += 1
    print(f'Menu written to {n} page(s).')


if __name__ == '__main__':
    main()
