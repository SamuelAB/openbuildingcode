"""Count and list amendment instructions in a regulation schedule written as 'N(M) <target> is amended/replaced/repealed' or 'The following is added after <target>'."""
import re, sys, json
REF = r'((?:Sentence|Article|Clause|Subclause|Subsection|Section|Table|Part|Note|Figure|Division|Appendix)s?\s+[A-Z]?-?\d[\d.()a-z⁠-]*)'
ACT = re.compile(r'(is|are) (amended|replaced|repealed|struck out|renumbered)|following is added|is added', re.I)
def run(path, start_marker, out):
    t = open(path, encoding='utf-8', errors='replace').read()
    i = t.find(start_marker); t = t[i:] if i >= 0 else t
    parts = re.split(r'\n(\d+\(\d+\))\s*\n', t)
    items = []; div = '?'
    for k in range(1, len(parts) - 1, 2):
        body = re.sub(r'\s+', ' ', parts[k + 1])[:400]
        m = re.match(r'\s*(Division [ABC]) is amended', body)
        if m: div = m.group(1)[-1]; continue
        a = ACT.search(body[:250])
        if not a: continue
        ref = re.search(REF, body[:a.end() + 80])
        act = 'added' if 'added' in a.group(0).lower() else a.group(2).lower()
        items.append({'n': parts[k], 'div': div, 'ref': ref.group(1).replace('⁠', '') if ref else '', 'action': act, 'text': body[:160]})
    json.dump(items, open(out, 'w'), indent=1, ensure_ascii=False)
    from collections import Counter
    print(len(items), Counter(x['action'] for x in items), Counter(x['div'] for x in items))
if __name__ == '__main__':
    run(*sys.argv[1:4])
