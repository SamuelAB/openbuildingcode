import re, sys
ART = re.compile(r'^(\d{1,2})\.(\d{1,2})\.(\d{1,2})\.(\d{1,2})\.$')
DIV = re.compile(r'^Division ([ABC])$')
STOP = re.compile(r'^(Notes to Part \d+|Index|Appendix [CD])$')
BAD = ('Table', 'Figure', 'Division', '©', 'National Building', 'Section', 'Part ', 'Notes', 'Forming Part')

def titlelike(s):
    return bool(s) and s[0].isupper() and len(s) < 95 and not s.endswith(('.', ',', ';', ':')) and not s.startswith(BAD) and not ART.match(s)

def parse(path):
    lines = [l.strip() for l in open(path, encoding='utf-8', errors='replace').read().split('\n')]
    arts, titles, order = {}, {}, []
    div = 'A'; cur = None; buf = []; dups = 0
    def flush():
        nonlocal dups
        if cur is None: return
        if cur in arts: dups += 1; arts[cur] += '\n' + '\n'.join(buf)
        else: arts[cur] = '\n'.join(buf); order.append(cur)
    for i, s in enumerate(lines):
        d = DIV.match(s)
        if d: div = d.group(1); continue
        if STOP.match(s): flush(); buf = []; cur = None; continue
        if ART.match(s): continue  # numbers are consumed when a title follows
        if titlelike(s):
            nums = []; j = i - 1
            while j >= 0 and i - j <= 8:
                t = lines[j]
                if not t or DIV.match(t): j -= 1; continue
                if ART.match(t): nums.insert(0, t); j -= 1; continue
                break
            if nums:
                pick = next((n for n in nums if (div, n) not in arts and (div, n) != cur), None)
                if pick:
                    flush(); buf = []; cur = (div, pick); titles[cur] = s; continue
        if cur is not None: buf.append(s)
    flush()
    return arts, titles, order, dups

if __name__ == '__main__':
    from collections import Counter
    arts, titles, order, dups = parse(sys.argv[1])
    print(sys.argv[1], len(order), dict(Counter(k[0] for k in order)), 'dups', dups)
