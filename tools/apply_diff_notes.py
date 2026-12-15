"""Attach the plain-language notes in data/diffs/notes.json to the diff files.

kind "reading-error" marks a change that only comes from PDF text extraction; it is
moved out of the substantive count (class "reading-error"). Rerun after publish_diff.py.
"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
notes = json.loads((root / 'data/diffs/notes.json').read_text())
for code, items in notes.items():
    if code == 'about':
        continue
    p = root / f'data/diffs/{code}.json'
    raw = p.read_text(); d = json.loads(raw)
    ind = 2 if raw.startswith('{\n  "') else 1
    for c in d['changed']:
        c.pop('plain', None); c.pop('note', None)
        if c['class'] == 'reading-error':
            c['class'] = 'substantive'
        n = items.get(c['art']) if c['div'] == 'B' else None
        if n:
            c['note'], c['plain'] = n
            if n[0] == 'reading-error':
                c['class'] = 'reading-error'
    for part in d['parts'].values():
        part['substantive'] = 0
    for c in d['changed']:
        key = f"{c['div']}-{c['art'].split('.')[0]}"
        if c['class'] == 'substantive' and key in d['parts']:
            d['parts'][key]['substantive'] += 1
    t = d['totals']
    t['substantive'] = sum(c['class'] == 'substantive' for c in d['changed'])
    t['reading_errors'] = sum(c['class'] == 'reading-error' for c in d['changed'])
    t['explained'] = sum(1 for c in d['changed'] if c.get('plain'))
    p.write_text(json.dumps(d, ensure_ascii=False, indent=ind) + ('\n' if raw.endswith('\n') else ''))
    print(code, t)
