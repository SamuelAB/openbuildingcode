"""Add original word counts to a Clear Code rule file, so the site can show how much shorter the rewrite is.
Usage: python3 tools/code_stats.py nbc.txt data/code/nbc2020-part9.json
nbc.txt is `pdftotext` output (no -layout) of the NBC PDF. Only counts are stored, never the text."""
import json, re, sys
sys.path.insert(0, 'tools')
from parse import parse

FOOT = re.compile(r'^(National Building Code of Canada|Division [AB]|©|\d+-\d+ Division B|Division B \d+-\d+)')

def words(s):
    return len(re.findall(r"[A-Za-z0-9][A-Za-z0-9.,'’()/-]*", s))

arts, titles, order, _ = parse(sys.argv[1])
path = sys.argv[2]
doc = json.load(open(path))
counts = {}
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
doc['stats'] = {
    'articles': len(counts) + len(not_compared),
    'original_words': sum(counts.values()),
    'clear_words': sum(words(r['plain']) for r in doc['rules'] if not r['id'].endswith('-objectives')),
    'not_compared': not_compared,
    'original_words_by_article': counts,
    'note': 'Original counts include article titles, sentence text and table text of the covered NBC articles, without page headers. Clear counts are the plain-language sentences only.'
}
json.dump(doc, open(path, 'w'), indent=1, ensure_ascii=False)
print(doc['stats']['original_words'], '->', doc['stats']['clear_words'])
