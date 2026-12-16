#!/usr/bin/env python3
"""Say, for each standard in data/standards.json, whether anyone on a project has to read it, and who.

A product standard ("plywood must meet CSA O121") asks nothing of the builder but to buy plywood with the
stamp on it. A design or installation standard ("install the gas line to CSA B149.1") has to be read and
understood by whoever does that work. This script adds two fields to every standard:

  how      label    buy a product with the stamp, label or certification mark; nobody on the job reads it
           listing  pick a product or assembly a lab has already tested and listed, and check its rating
           report   a certified specialist does the work or test and hands over a report or certificate
           read     someone on the project must read and apply the standard itself
  read_by  for "read": who has to read it, from builder, designer, trade, owner (empty otherwise)

Mandatory standards are classified one by one below. Standards cited only in explanatory notes (not law)
start from their "kind" and the roles named in "used_by".
Run:  python3 tools/build_standard_readers.py     (rewrites data/standards.json in place)
"""
import json, os, re

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.join(root, 'data', 'standards.json')
d = json.load(open(path, encoding='utf-8'))
S = d['standards']

# Mandatory standards that someone must read: number -> who.  Keyed by number so a reordered list still works.
READ = {
    'C22.1-18': 'trade designer',                                 # Canadian Electrical Code
    'CAN/ULC-S524:2019': 'trade designer',                        # fire alarm installation
    'ASME A17.1-2016/CSA B44-16': 'trade',                        # elevators
    'A82.31-M1980': 'trade builder',                              # gypsum board application
    'ISO 15712-1:2005': 'designer',
    'A23.1:19': 'builder trade designer',                         # concrete construction
    'A23.3:19': 'designer',
    'B651-18': 'designer',                                        # accessible design
    '2017 Edition': 'trade builder',                              # HRAI Digest
    'B149.1-15': 'trade',
    'B365-17': 'trade owner',                                     # wood stove installation
    'CAN/CSA-F326-M91': 'trade designer',                         # house ventilation
    '2014': 'designer builder',                                   # CWC Engineering Guide for Wood Frame Construction
    'O86:19': 'designer', 'S16:19': 'designer',
    '28th Edition': 'designer',                                   # ACGIH industrial ventilation
    'C840-18b': 'trade',
    'CAN/CSA-A371-14': 'trade',                                   # masonry construction
    'ASCE/SEI (7-10)': 'designer', 'ANSI/ASHRAE 62.1-2016': 'designer',
    'Guideline 12-2000': 'owner designer',                        # Legionella
    'A440.4:19': 'trade builder',                                 # window installation
    'B139 Series:19': 'trade', 'B214-16': 'trade', 'B51:19': 'trade',
    'CAN/CSA-A405-M87': 'trade builder',                          # masonry chimneys and fireplaces
    'F280-12': 'trade',                                           # heat loss and furnace sizing
    'S269.1-16': 'builder', 'CAN/CSA-S269.3-M92': 'builder', 'S269.2-16': 'builder',
    'S304-14': 'designer', 'S406-16': 'designer builder', 'Z240.10.1:19': 'trade', 'Z32-15': 'designer',
    'C1193-16': 'trade', 'C1472-16': 'designer', 'E1300-16': 'designer',
    'A123.51-14': 'trade builder',                                # asphalt shingle application
    'B52:18': 'designer trade', 'CAN/CSA-S37-18': 'designer', 'CAN/CSA-Z317.2-15': 'designer',
    'S413-14': 'designer', 'S6-14': 'designer', 'ANSI/SMACNA 006-2006': 'trade',
    'CAN/ULC-S553-14': 'trade builder',                           # smoke alarm installation
    'CAN/ULC-S705.2-05': 'trade',                                 # spray foam application
    'CAN/ULC-S716.3-12': 'designer', 'CAN/ULC-S716.2-12': 'trade',  # EIFS design, installation
    'ANSI/CSA-B149.6-15': 'trade designer', 'CAN/CSA-B72-M87': 'trade', 'CAN/CSA-C448 Series-13': 'trade designer',
    'S157-17/S157.1-17': 'designer', '2019': 'designer',          # TPIC truss design procedures
    '13-2019 (6)': 'designer trade', '13D-2016': 'trade builder', '13R-2019 (7)': 'designer trade',
    '101-2018': 'designer', '20-2016': 'trade designer', '14-2013': 'designer trade',
    'NRCC-CONST-56437E': 'owner designer',                        # National Fire Code
    'NRCC-CONST-56529E': 'designer', 'NRCC-CONST-56438E': 'designer', 'NRCC-CONST-56436E': 'trade designer',
    'CAN/CGSB-12.20-M89': 'designer', 'NRCC 38732': 'designer builder', '625/R-92/016 (1994)': 'designer',
    'S136-16': 'designer', 'ICC 400-2012': 'builder designer',
    # listed as product or test standards, but someone on the job still has to read them
    'CAN/CSA-A179-14': 'trade',                                   # mortar and grout: the mason mixes it
    'C1280-13': 'trade', 'A82.30-M1980': 'trade',                 # how to apply gypsum panels, plaster
    'C282-15': 'designer trade',                                  # emergency generators
    'CAN/CSA-Z662-15': 'designer', 'S367-12': 'designer', 'S832:14': 'designer trade', 'Z7396.1-17': 'designer trade',
    '80-2013': 'trade owner',                                     # fire doors: install, then inspect yearly
    '96-2014': 'designer trade owner', '68-2013': 'designer', '211-2019': 'trade owner', '82-2014': 'designer owner',
    'SOR/2001-286': 'designer owner', 'SOR/2015-17': 'designer owner', 'SOR/96-433': 'designer',
    '37-GP-55M-1979': 'trade', 'CAN/CGSB-37.51-M90': 'trade',     # how to apply roofing membranes
    'CAN/ULC-S540-13': 'trade',                                   # installing home warning systems
    '91-2015': 'designer', 'G115-10': 'designer',
}
# Mandatory standards met by a certified specialist's report or certificate.
REPORT = {'CAN/ULC-S537:2019', 'CAN/ULC-S561-13', 'CAN/CGSB-149.10-2019', 'CAN/CGSB-51.71-2005', 'E336-11', 'CAN/ULC-S1001-11'}
# Called design standards in the data, but met by buying a stamped or labelled product.
LABEL = {'2017', 'No. 17 (2004)', 'O177-06', 'CAN/CGSB-12.1-2017', 'CAN/CGSB-12.11-M90', 'A440.2:19/A440.3:19',
         'ISO 7010:2011', 'ISO 3864-1:2011'}
NLGA_2017 = lambda r: r['publisher'] in ('NLGA', 'WWPA')  # lumber grading rules: the grade stamp is the proof

ROLE_WORDS = [('designer', r'engineer|architect|designer|consultant|modell'),
              ('trade', r'contractor|installer|fitter|electrician|roofer|mason|plumber|technician|insulator|glazier|waterproofer'),
              ('builder', r'builder|framer'), ('owner', r'owner|manager|operator')]

def guess_roles(r):
    u = r.get('used_by', '').lower()
    roles = [k for k, p in ROLE_WORDS if re.search(p, u)]
    return roles or ['designer']

seen = set()
for r in S:
    n = r['number']
    full = f"{r['publisher']} {n}"
    if n not in READ and n not in REPORT and n not in LABEL: n = full  # some numbers carry no publisher prefix
    if r['mandatory']:
        if n in READ and not NLGA_2017(r):
            r['how'], r['read_by'] = 'read', READ[n].split(); seen.add(n)
        elif n in REPORT:
            r['how'], r['read_by'] = 'report', []; seen.add(n)
        elif n in LABEL or NLGA_2017(r):
            r['how'], r['read_by'] = 'label', []; seen.add(n)
        else:
            r['how'], r['read_by'] = ('listing' if r['kind'] == 'test' else 'label'), []
            if r['kind'] == 'design':
                raise SystemExit(f'Mandatory design standard not classified: {r["publisher"]} {n}')
    else:  # explanatory notes only: not law, so nobody must read it; record who would
        if r['kind'] == 'design':
            r['how'], r['read_by'] = 'read', guess_roles(r)
        else:
            r['how'], r['read_by'] = ('listing' if r['kind'] == 'test' else 'label'), []
    r['read_by'] = [x for x in ('builder', 'designer', 'trade', 'owner') if x in r['read_by']]

missing = (set(READ) | REPORT | LABEL) - seen
if missing: raise SystemExit('Listed but not found among mandatory standards: ' + ', '.join(sorted(missing)))

M = [r for r in S if r['mandatory']]
cad = lambda r: r.get('price_cad') if r.get('price_cad') is not None else r.get('buy_cad')
def tally(rows):
    paid = [r for r in rows if r['access'] == 'paid']; priced = [cad(r) for r in paid if cad(r) is not None]
    return {'all': len(rows), 'paid': len(paid), 'view': sum(r['access'] == 'view' for r in rows),
            'free': sum(r['access'] == 'free' for r in rows), 'priced': len(priced), 'total_cad': round(sum(priced))}
d['meta']['how'] = {
    'label': 'Buy a product that carries the stamp, label or certification mark. The maker and the certifier follow the standard; the builder and the inspector only check the mark.',
    'listing': 'Pick a product or assembly that a lab has already tested and listed, and check its rating (fire rating, R-value, efficiency). Only labs and makers read the test method.',
    'report': 'A certified specialist does the test or the work and hands over a report or certificate. You hire them; you do not read the standard.',
    'read': 'Someone on the project has to read the standard and apply it: to size, design, install, build or maintain something.'}
d['meta']['readers'] = {
    'builder': 'Builder or general contractor', 'designer': 'Designer, architect or engineer',
    'trade': 'Installing trade (electrician, gas fitter, roofer, mason, sprinkler fitter and others)',
    'owner': 'Owner or operator, after the building is in use'}
d['meta']['by_how'] = {h: tally([r for r in M if r['how'] == h]) for h in ('label', 'listing', 'report', 'read')}
d['meta']['by_reader'] = {k: tally([r for r in M if k in r['read_by']]) for k in d['meta']['readers']}
d['meta']['how_note'] = ('"Who must read it" is our own judgment for each standard, from what the code asks of it: '
                         'a material that must "conform to" a standard is met by the mark on the product; '
                         'a design, installation or maintenance method has to be read by whoever does that work.')
json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for h, t in d['meta']['by_how'].items(): print(h, t)
for h, t in d['meta']['by_reader'].items(): print(h, t)
