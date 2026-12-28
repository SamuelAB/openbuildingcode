#!/usr/bin/env python3
"""The top menu and the frame every page shares, defined once. Run after changing MENU or adding a page:  python3 tools/build_nav.py  (then tools/stamp.py)
It rewrites the search box and the <nav class="top-links"> of every page and makes sure each page loads assets/menu.js and assets/search.js.
It also gives every page its address for search engines and shared links (canonical, og:url), a "Skip to the page" link for keyboard users,
and the row of links at the foot of the page. Run it after tools/build_docs.py too, which writes the docs pages without them.
tools/build_docs.py imports nav_html() from here, so the docs pages get the same menu.
A new page: add one line to the group it belongs to. A new group needs a symbol in assets/icons.svg."""
import glob, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# (group label, group icon, [(href, icon, label, one line for the home page card), ...])
MENU = [
    ('Read the code', 'i-g-read', [
        ('search.html', 'i-search', 'Search everything', 'Rules, bugs, by-laws, standards and towns in one search.'),
        ('book.html', 'i-code', 'Clear Code', 'The four national codes rewritten in plain words, chapter by chapter, with drawings for the house rules.'),
        ('codemap.html', 'i-treemap', 'Code map', 'Every Article of the national code as one box: what we have rewritten, and what each province changed.'),
        ('find.html', 'i-find', 'Find your code', 'Type an address or pick your town on the map: which code applies there and where to read it.'),
        ('diff.html', 'i-diff', 'Compare codes', 'How far each province departs from the national code.'),
        ('tree.html', 'i-tree', 'Code tree', 'Every layer of code, and which documents are free, restricted or sold.'),
    ]),
    ('Check a design', 'i-g-check', [
        ('project.html', 'i-zone', 'Start a project', 'Type the address and answer five questions: the code in force, the zone and the set of rules that applies.'),
        ('check.html', 'i-permit', 'Check a house', 'Drop in a house model and see its stairs, guards and smoke alarms pass or fail. A demonstration, not a permit.'),
        ('dashboard.html', 'i-dash', 'Building dashboard', 'One building at one address, version by version: what falls short, since when, and its code summary.'),
        ('models.html', 'i-cube', '3D models', 'Seven buildings run through the checker. Turn each one around, coloured by what passed and what failed.'),
        ('scoreboard.html', 'i-score', '52 designs tested', 'Every design in the federal Housing Design Catalogue run through the house checker, with each failure looked up in the drawings.'),
        ('code.html', 'i-check', 'Rules for your project', 'Answer a few questions and see only the rules that apply to you.'),
        ('prove.html', 'i-prove', 'Prove it', 'Every goal of the code, the software that can prove it, and the gaps.'),
        ('walk.html', 'i-walk', 'Walk-through', 'Simulated people walk and roll through a model to find where a wheelchair cannot go and where people could trip or fall.'),
        ('fire.html', 'i-flame', 'Fire checks', 'How much glazing a wall may have near the property line, and the fire rating of each wall and floor from its layers.'),
        ('moisture.html', 'i-drop', 'Moisture in walls', 'Where foam or sheathing would trap water vapour in a wall, checked layer by layer for the climate of the site.'),
        ('smoke.html', 'i-smoke', 'Smoke and escape', 'A fire in every room of a house: smoke on plan, in section and in 3D, and each person walking out.'),
        ('escape.html', 'i-escape', 'Escape calculator', "Compare a design's escape time with the code's benchmark, and print a report."),
        ('openbep.html', 'i-param', 'What a model must say', 'Every OpenBEP parameter our checks and simulations read, how to classify each element, and what OpenBEP still has to add.'),
    ]),
    ('Local rules', 'i-g-local', [
        ('bylaws.html', 'i-bylaw', 'Local by-laws', 'Every town by-law we checked, with the code edition it names.'),
        ('local-rules.html', 'i-grid', 'Local rules database', 'What every town by-law requires, rule by rule, with the article and the numbers.'),
        ('template.html', 'i-model', 'Model by-law', 'One short by-law every town could adopt, with the reason beside each rule.'),
        ('docs/ZONING.html', 'i-zone', 'Zoning at an address', 'Type an address on Find your code: the zone, height limit and setbacks there, with the source of each.'),
        ('stories.html', 'i-story', 'Stories', 'Why neighbouring towns have different rules, in six documented cases.'),
    ]),
    ("What's wrong", 'i-g-wrong', [
        ('bugs.html', 'i-bug', 'Bugs', 'Every bug we have logged, with its evidence and its fix.'),
        ('changes.html', 'i-fix', 'What needs to change', 'The fixes that would close these bugs, national first.'),
        ('standards.html', 'i-std', 'Mandatory standards', 'The outside standards the code makes law, who sells them and what they cost.'),
        ('lobbying.html', 'i-lobby', 'Who lobbies', 'Who asks governments to change the code, and who is paid to write it.'),
    ]),
    ('About', 'i-g-about', [
        ('mission.html', 'i-mission', "Where we're going", 'Rules written like software, checked in seconds, proven by simulation.'),
        ('about.html', 'i-about', 'About this site', 'Who is behind this site and who is not.'),
        ('docs/AUDIT-FRAMEWORK.html', 'i-method', 'Method', 'How we look for bugs and how sure we are of each one.'),
        ('docs/ROADMAP.html', 'i-roadmap', 'Roadmap', 'From a list of bugs to a code you can check automatically.'),
        ('docs/VALIDATION-SOFTWARE.html', 'i-cube', 'Our validation software', 'Which checks and simulations we write ourselves, where each one runs, and which are built.'),
    ]),
]
CTA = ('report.html', 'i-flag', 'Report a bug')
# home page cards that are not menu items, by group
HOME_EXTRA = {
    'Check a design': [('docs/COMPLIANCE-REPORT.html', 'i-check', 'Automatic checks', 'An open format so the same design always gets the same answer.')],
    'About': [('report.html', 'i-flag', 'Report a bug', 'Tell us about a rule that contradicts another or makes no sense.')],
}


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
        here = any(h == current for h, _, _, _ in items)
        out.append(f'      <details class="mg{" cur" if here else ""}" name="mg"><summary>{icon(up, gi)}{label}{icon(up, "i-chev", "mg-c")}</summary><div class="mg-p">')
        for h, i, t, _ in items:
            cur = ' aria-current="page"' if h == current else ''
            out.append(f'        <a href="{up}{h}"{cur}>{icon(up, i)}{t}</a>')
        out.append('      </div></details>')
    h, i, t = CTA
    cur = ' aria-current="page"' if h == current else ''
    out.append(f'      <a class="cta" href="{up}{h}"{cur}>{icon(up, i)}{t}</a>')
    out.append('    </nav>')
    return '\n'.join(out)


SITE = 'https://openbuildingcode.ca/'
FOOT = [('search.html', 'Search'), ('report.html', 'Report a bug'), ('docs/AUDIT-FRAMEWORK.html', 'Method'), ('about.html', 'About'),
        ('https://github.com/SamuelAB/openbuildingcode', 'Source and data on GitHub')]


def frame(s, rel, up):
    """The parts of a page that are the same everywhere and are not the menu."""
    # its one public address, as the sitemap spells it (Cloudflare Pages serves pages without .html)
    url = SITE + ('' if rel == 'index.html' else rel[:-5])
    s = re.sub(r'<link rel="canonical"[^>]*>\n?|<meta property="og:url"[^>]*>\n?', '', s)
    if rel != '404.html':
        s = s.replace('<link rel="icon"', f'<link rel="canonical" href="{url}">\n<meta property="og:url" content="{url}">\n<link rel="icon"', 1)
    # keyboard and screen-reader users jump over the menu
    m = re.search(r'<main\b[^>]*>', s)
    if m:
        tag = m.group(0); mid = re.search(r'\bid="([^"]+)"', tag)
        if not mid:
            s = s.replace(tag, tag[:-1] + ' id="main">', 1); target = 'main'
        else:
            target = mid.group(1)
        s = re.sub(r'<a class="skip"[^>]*>[^<]*</a>\n?', '', s)
        s = re.sub(r'<body([^>]*)>\n?', lambda b: f'<body{b.group(1)}>\n<a class="skip" href="#{target}">Skip to the page</a>\n', s, count=1)
    # the same row of links at the foot of every page, under the page's own note
    s = re.sub(r'\s*<nav class="foot-links"[\s\S]*?</nav>', '', s)
    links = ''.join(f'<a href="{h if h.startswith("http") else up + h}">{t}</a>' for h, t in FOOT)
    s = re.sub(r'(<footer\b[\s\S]*?)(\s*</footer>)', lambda f: f'{f.group(1)}\n  <nav class="foot-links" aria-label="About this site">{links}</nav>{f.group(2)}', s, count=1)
    return s


def home_cards():
    """The home page's "Where to go next": every menu item as a card, under the same five headings as the menu."""
    out = []
    for label, gi, items in MENU:
        out.append(f'    <h3 class="start-h">{icon("", gi)}{label}</h3>\n    <div class="start-grid">')
        for h, i, t, d in items + HOME_EXTRA.get(label, []):
            out.append(f'      <a class="start-card" href="{h}">{icon("", i)}<b>{t}</b><span>{d}</span></a>')
        out.append('    </div>')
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
        t = frame(t, rel, up)
        if rel == 'index.html':
            t, k2 = re.subn(r'(<!-- cards:start[^>]*-->)[\s\S]*?(\s*<!-- cards:end -->)', lambda m: m.group(1) + '\n' + home_cards() + m.group(2), t, count=1)
            if not k2: print('index.html has no <!-- cards:start --> ... <!-- cards:end --> block for the home page cards')
        for js in ('menu.js', 'search.js'):
            if f'assets/{js}' not in t:
                t = t.replace('</body>', f'<script src="{up}assets/{js}"></script>\n</body>', 1)
        if t != s:
            open(f, 'w', encoding='utf-8').write(t); n += 1
    print(f'Menu written to {n} page(s).')


if __name__ == '__main__':
    main()
