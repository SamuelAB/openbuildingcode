"""Attach the plain-language notes in data/diffs/notes.json to the diff files.

kind "reading-error" marks a change that only comes from PDF text extraction; it is
moved out of the substantive count (class "reading-error"). Rerun after publish_diff.py.

Two more classes keep the substantive count honest for changes nobody has read by hand:
"unpaired" = the two texts share under a fifth of their words, so the province may use this
number for a different rule; "table" = the Article is an attribution table, not a rule.
A hand-written note always wins over both.

kind "wording" = a person read both texts and what a builder must do is the same (a cross-reference,
a sentence moved), so the change counts as an edit (class "editorial"), not as a changed rule.
notes.json "titles" holds the real title of national Articles whose title the PDF reader got wrong.
"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
notes = json.loads((root / 'data/diffs/notes.json').read_text())
UNPAIRED = 0.2
for p in sorted((root / 'data/diffs').glob('*.json')):
    code = p.stem
    if code in ('notes', 'overview'):
        continue
    titles = notes.get('titles', {}) if code in ('BC', 'AB', 'QC') else {}  # these compare against the 2020 national text
    items = notes.get(code, {})
    raw = p.read_text(); d = json.loads(raw)
    ind = 2 if raw.startswith('{\n  "') else 1 if raw.startswith('{\n') else None
    before_unread = sum(c['class'] == 'unreadable' for c in d['changed'])
    for c in d['changed']:
        was = c.pop('note', None); c.pop('plain', None)
        if c['class'] in ('reading-error', 'unpaired', 'table') or (was == 'wording' and c['class'] == 'editorial'):
            c['class'] = 'substantive'
        if c['div'] == 'B' and c['art'] in titles: c['title'] = titles[c['art']]
        n = items.get(c['art']) if c['div'] == 'B' else None
        if n:
            c['note'], c['plain'] = n
            if n[0] == 'reading-error':
                c['class'] = 'reading-error'
            elif n[0] == 'wording':
                c['class'] = 'editorial'
            elif c['class'] == 'unreadable':
                c['class'] = 'substantive'  # a person read both texts, so the automatic doubt no longer applies
        if c['class'] == 'substantive' and c['title'].startswith('Attributions to Acceptable Solutions'):
            c['class'] = 'table'  # a lookup table, whatever a note says about its number
        elif not n and c['class'] == 'substantive' and c['similarity'] < UNPAIRED:
            c['class'] = 'unpaired'
    # a rule the province dropped while reusing its number: the hand note explains what sits there now
    for r in d.get('removed', []) + d.get('added', []):
        r.pop('plain', None); r.pop('note', None)
        n = items.get(r['art']) if r['div'] == 'B' else None
        if n: r['note'], r['plain'] = n
    for part in d['parts'].values():
        part['substantive'] = 0
    for c in d['changed']:
        key = f"{c['div']}-{c['art'].split('.')[0]}"
        if c['class'] == 'substantive' and key in d['parts']:
            d['parts'][key]['substantive'] += 1
    t = d['totals']
    t['substantive'] = sum(c['class'] == 'substantive' for c in d['changed'])
    t['reading_errors'] = sum(c['class'] == 'reading-error' for c in d['changed'])
    t['unreadable'] = t.get('unreadable', 0) - before_unread + sum(c['class'] == 'unreadable' for c in d['changed'])
    t['unpaired'] = sum(c['class'] == 'unpaired' for c in d['changed'])
    t['tables'] = sum(c['class'] == 'table' for c in d['changed'])
    t['real'] = sum(c.get('note') in ('rule', 'renumbered') for c in d['changed'] + d.get('removed', []) + d.get('added', []))
    if items:
        t['explained'] = sum(1 for c in d['changed'] + d.get('removed', []) + d.get('added', []) if c.get('plain'))
    p.write_text(json.dumps(d, ensure_ascii=False, indent=ind) + ('\n' if raw.endswith('\n') else ''))
    print(code, t)
