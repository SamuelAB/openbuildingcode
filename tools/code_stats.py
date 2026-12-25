"""Add original word counts to a Clear Code rule file, so the site can show how much shorter the rewrite is.
Usage: python3 tools/code_stats.py nbc.txt data/code/nbc2020-part9.json
nbc.txt is `pdftotext` output (no -layout) of the NBC PDF. Only counts are stored, never the text."""
import json, re, sys
sys.path.insert(0, 'tools')
from parse import parse

FOOT = re.compile(r'^(National Building Code of Canada|Division [AB]|©|\d+-\d+ Division B|Division B \d+-\d+)')

def words(s):
    return len(re.findall(r"[A-Za-z0-9][A-Za-z0-9.,'’()/-]*", s))

# A table in the PDF text starts at its heading ("Table 9.8.4.1." then, within a few lines, "Forming Part of ...") and runs
# until the next numbered Sentence ("2) Where ...") or the end of the Article. Its notes count as part of the table.
T_HEAD = re.compile(r'^Table \d+\.\d+\.\d+\.\d+\.(-[A-Z])?\.?$')
S_START = re.compile(r'^\d+\)\s+[A-Z][a-z]+ \S+ \S+')

def split_tables(body):
    """(text, table text, number of tables) of one Article body"""
    lines = body.split('\n'); text, table, n, inside = [], [], 0, False
    for i, l in enumerate(lines):
        if T_HEAD.match(l.strip()) and any('Forming Part of' in x for x in lines[i + 1:i + 6]):
            inside = True; n += 1
        elif inside and S_START.match(l.strip()):
            inside = False
        (table if inside else text).append(l)
    return '\n'.join(text), '\n'.join(table), n

def table_words(t):
    return words(' '.join([t.get('caption', ''), t.get('note', ''), *t['cols'], *[c for row in t['rows'] for c in row]]))

arts, titles, order, _ = parse(sys.argv[1])
path = sys.argv[2]
doc = json.load(open(path))
counts = {}
split = {'text': 0, 'table': 0, 'tables': 0}
not_compared = {}  # attribution tables: lookup tables, not rules, so they stay out of the word comparison
for r in doc['rules']:
    div = r['source'].get('division', 'B')
    for a in [r['source']['article'], *r['source'].get('also', [])]:  # also = further Articles the same rule covers
        if a in counts or (div, a) not in arts: continue  # an Article the PDF parser merged into its neighbour
        body = '\n'.join(l for l in arts[(div, a)].split('\n') if not FOOT.match(l))
        body = re.split(r'\n\d+\.\d+\.\d+\.\n', body)[0]  # drop a following subsection heading
        if r['id'].endswith('-objectives'):
            not_compared[a] = words(titles[(div, a)] + '\n' + body); continue
        counts[a] = words(titles[(div, a)] + '\n' + body)
        text, table, n = split_tables(body)
        split['text'] += words(titles[(div, a)] + '\n' + text); split['table'] += words(table); split['tables'] += n
# our own tables: on the rule itself, or in data/code/clear-tables.json by rule id
try: extra = json.load(open('data/code/clear-tables.json'))['tables']
except FileNotFoundError: extra = {}
ours = []
for r in doc['rules']:
    own = r.get('table') or []
    ours += (own if isinstance(own, list) else [own]) + (extra.get(r['id']) or [])
doc['stats'] = {
    'articles': len(counts) + len(not_compared),
    'original_words': sum(counts.values()),
    'clear_words': sum(words(r['plain']) for r in doc['rules'] if not r['id'].endswith('-objectives')),
    # like with like: sentences against sentences, tables against tables
    'original_text_words': split['text'], 'original_table_words': split['table'], 'original_tables': split['tables'],
    'clear_table_words': sum(table_words(t) for t in ours), 'clear_tables': len(ours),
    'not_compared': not_compared,
    'original_words_by_article': counts,
    'note': 'original_words is everything in the covered NBC articles (titles, sentences, tables), without page headers. clear_words is the plain-language sentences only. To compare like with like, use original_text_words (titles and sentences) against clear_words, and original_table_words against clear_table_words. Tables are split from sentences by their headings in the PDF text, so both halves are close estimates.'
}
json.dump(doc, open(path, 'w'), indent=1, ensure_ascii=False)
print(doc['stats']['original_words'], '->', doc['stats']['clear_words'])
