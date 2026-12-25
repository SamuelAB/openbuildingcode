#!/usr/bin/env python3
"""Compare every town by-law we read with the model by-law (data/local-rules/template.json).

For each rule a town sets, say how it stands against the model:
  same    in line with the model clause
  option  one of the model's menu options
  good    a local idea worth keeping or spreading
  bad     a bad idea: bans something the code allows, stricter than the code with no stated reason, overreach
  bug     a defect: outdated or frozen edition, stale copy, weaker than the code, obsolete measure, taste as a building rule
  copy    repeats a rule the code already has (harmless today, stale tomorrow)
  diff    a different number or detail, no judgment
  adds    a rule on something the model does not cover, no judgment

Input:  data/local-rules/towns.json (built by build_local_rules.py), subjects.json, template.json
        data/local-rules/checked.json  the second reading: towns whose flagged rules were re-read against the by-law text,
        with a short quote and whether the summary was confirmed or corrected. Add a town there after re-reading it;
        a corrected summary ("v") replaces ours in towns.json, and the verdict follows from judge() as for any rule.
Output: data/local-rules/compare.json   per town: findings and counts; per clause: how many towns match
        data/local-rules/compare-lite.json  per town: only the tags of its good ideas, bad ideas and bugs (for the map summaries)
        data/local-rules/model-bylaw.txt  the model by-law as plain text, to copy into a draft
Run:    python3 -I tools/build_template_compare.py   (build_local_rules.py runs it at the end)"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, 'data', 'local-rules')
load = lambda f: json.load(open(os.path.join(D, f), encoding='utf-8'))
towns_doc, subj, tpl = load('towns.json'), load('subjects.json'), load('template.json')
T = towns_doc['towns']
SUBJ = {s['id']: s for s in subj['subjects']}
CLAUSE = {s: c['id'] for p in tpl['parts'] for c in p['clauses'] for s in c.get('subjects', [])}
CLAUSE.update({'smoke-alarms': 'M2', 'co-alarms': 'M2', 'sump-pump': 'C3', 'excavation-fence': 'D3', 'outdoor-lighting': 'G2'})
EDITIONS = {1985, 1990, 1995, 2005, 2008, 2010, 2015, 2020, 2025}
has = lambda pat, v: re.search(pat, v, re.I) is not None
TASTE = 'Taste as a building rule'
EXISTING = r'existing|within \d+ (months|days)|rental|rooming|boarding|seniors|lodging|guest|resource housing|residence'


# block bans and poured-only rules: a local answer to a national code gap, not the towns' fault (bug CA-037)
BLOCK_TAG = 'Block banned: national code gap'
POUR_TAG = 'Poured concrete only: national code gap'

def judge(sid, v, n, prov):
    """Return (kind, tag, why) for one rule. v = our summary of the rule, n = its number if any."""
    if sid == 'code-edition':
        if has(r'none ever was', v):
            return 'bad', 'No code for houses', 'The by-law adopts no building code. For a house the provincial code leaves out, it names no technical code.'
        if has(r'no building code (edition is )?adopted|repealed', v):
            return 'bad', 'No code for houses', 'The article that adopted a building code was repealed. For a house the provincial code leaves out, the by-law now names no technical code.'
        if has(r'not enforce|reference only', v):  # checked.json: Shannon, Saint-Augustin, Saint-Anselme
            return 'bad', 'Code not enforced', 'The by-law names a code and says the town does not enforce it: the owner alone answers for meeting it.'
        ys = [int(y) for y in re.findall(r'\b((?:19|20)\d\d)\b', v) if int(y) in EDITIONS]
        if ys and max(ys) < 2015 and not has(r'future editions|later editions (also )?apply|most recent', v):
            return 'bug', 'Outdated edition', f'Still names the {max(ys)} edition. Quebec\'s own code has used the 2015 national edition since 2022, and the 2020 and 2025 editions exist.' + (' The by-law says later amendments apply, but a reader has to work out whether a whole new edition counts as one.' if has(r'automatic|amendments', v) else '') if prov == 'QC' else f'Still names the {max(ys)} edition; the national code has had three or more editions since.'
        if has(r'closed|not automatic|do(es)? not apply automatically|modifying by-law|only by (by-law|a new)', v) and not has(r'resolution', v):
            return 'bug', 'Frozen edition', 'Later changes to the code do not apply without a new by-law, so the edition will fall behind.'
        if has(r'exclud', v):
            return 'diff', 'Parts of the code left out', 'Adopts the code but leaves out some of its sections.'
        return 'same', '', ''
    if sid == 'code-houses':
        if has(r'except interior handrails, guards and bedroom emergency windows', v):
            return 'bug', 'Exempts houses from safety rules', 'Exempts single homes from the code\'s rules on guards, handrails and bedroom escape windows, which exist to prevent falls and fire deaths.'
        if has(r'overrides conflicting provisions', v):
            return 'diff', 'Own standards override the code', 'Sets its own standards for new homes and says they prevail over the code.'
        return 'same', '', ''
    if sid == 'foundation-type':
        if has(r'screw piles (are )?banned|block foundations and screw piles are banned', v):
            return 'bad', 'Bans foundations the code allows', 'Bans screw piles, block and wood foundations outright. The block ban answers a national code gap (bug CA-037), but screw piles and wood foundations are allowed by the code when designed for the soil, and no reason is given for ruling them out.'
        if has(r'engineer|professional|concrete block|blocks|insulated slab|stone|piles, pilotis|slab-on-grade or frost wall|or the other foundations|meeting the quebec|wood foundations|(piles|piers) (are )?allowed(?! only)|or concrete, steel or wood piers|permanent foundations\.', v):
            return 'same', '', ''
        if has(r'only (cast|poured|monolithic)|(poured|cast-in-place|cast|monolithic)[^.;]*(foundation|footing|wall)|foundations? (must be|of) (poured|cast)|concrete foundations? (set|with)', v) and not has(r'screw piles anchored|composite', v):
            return 'diff', POUR_TAG, 'Allows only poured concrete for a main building. Behind it is a national code gap: the code still lets plain, unreinforced block hold back shallow soil, and that is how block basements crack and leak. The fix belongs in the national code (bug CA-037), not in each town; insulated forms and engineered piles should stay allowed.'
        return 'same', '', ''
    if sid == 'block-foundation':
        if has(r'flood', v) and not has(r'banned for (the foundation wall of a )?main|not allowed for main', v):
            return 'diff', 'Block banned in flood zones only', ''
        if has(r'\ballowed\b', v) and not has(r'only|not allowed|banned|not permitted|not listed|not among|not named', v):
            return 'same', '', ''
        if has(r'engineer', v):
            return 'same', '', ''
        return 'diff', BLOCK_TAG, 'Rules out concrete block. The national code still lets plain, unreinforced block hold back shallow soil, and that is how block basements crack and leak, so the ban is an understandable answer to a gap in the national code. The fix belongs there (national bug CA-037): require reinforced block wherever it holds back soil, and towns no longer need the ban.'
    if sid == 'foundation-depth':
        if n is not None:
            return 'diff', f'Own depth: {n:g} m', 'Names one depth for the whole town. The code sets depth by soil and frost; towns that name a depth use 11 different ones.'
        return 'same', '', ''
    if sid == 'foundation-wall':
        return ('copy', 'Repeats a code value', 'Wall thickness is already set by the code.') if n is not None else ('same', '', '')
    if sid == 'accessory-foundation':
        if n is None or 54 <= n <= 56:
            return 'same', '', ''
        return ('diff', f'Own threshold: {n:g} m²', 'Stricter than the code, which lets a detached one-storey garage up to 55 m² sit on a slab or sills.') if n < 54 else ('diff', f'Own threshold: {n:g} m²', '')
    if sid == 'foundation-exposed':
        if has(r'street', v) and has(r'at least 0[.,]3|300 mm', v):
            return 'diff', 'Foundation height tied to the street', ''
        if prov == 'NL':
            return 'adds', '', ''
        return 'bug', TASTE, 'Controls how much foundation shows or how it is finished. That is about appearance and belongs in zoning.'
    if sid == 'backwater-valve':
        if has(r'flood', v) and has(r'no general|not addressed elsewhere|in flood zones', v):
            return 'diff', 'Valve required in flood zones only', ''
        return 'same', '', ''
    if sid == 'sump-pump':
        if has(r'(required|mandatory|must have)[^.]*(all new|every|each)|every (main )?building', v) and not has(r'no general|not required', v):
            return 'option', 'Sump pump in every basement', ''
        return 'same', '', ''
    if sid == 'downspouts':
        if n is not None and abs(n - 1.5) > .01:
            return 'diff', f'Own distance: {n:g} m', ''
        return 'same', '', ''
    if sid in ('sewer-connection', 'must-connect', 'vacant-building', 'damaged-building', 'street-number', 'fortification'):
        return 'same', '', ''
    if sid == 'floor-above-sewer':
        if n is None or abs(n - .6) < .01:
            return 'same', '', ''
        if abs(n - .3) < .01:
            return 'option', '0.3 m above the sewer', ''
        return 'diff', f'Own height: {n:g} m', ''
    if sid == 'floor-above-street':
        if has(r'maximum height|cannot differ|match nearby', v):
            return 'bug', TASTE, 'Caps the height of the ground floor so houses line up. That is about appearance and belongs in zoning.'
        return 'option', 'Openings above the street', ''
    if sid == 'flood-zone':
        if prov == 'QC' and has(r'100-year|20-100|0-20|flood level|immuniz|high water', v):
            return 'bug', 'Flood rules the province replaced', 'Writes out flood-zone construction rules. Quebec replaced its flood regime on March 1, 2026, so this text describes rules that no longer apply as written.'
        return 'diff', '', ''
    if sid == 'water-fixtures':
        if has(r'4[.,]8', v):
            return 'copy', 'Repeats the plumbing code', 'The Quebec plumbing code already limits toilets to 4.8 litres.'
        if has(r'\b6(\.0)? ?(l\b|lit)', v):
            return 'bug', '6-litre toilets, past the code', 'Allows 6-litre toilets. The Quebec plumbing code has limited them to 4.8 litres since 2021, so the by-law now asks for less than the code.'
        return 'copy', 'Repeats the plumbing code', 'The plumbing code already sets flow limits.'
    if sid in ('smoke-alarms', 'co-alarms'):
        if has(r'blasting', v):
            return 'adds', '', ''
        if has(EXISTING, v):
            return 'option', 'Alarms in existing or shared homes', ''
        return 'copy', 'Repeats the code', 'The building code already requires these alarms in new homes.'
    if sid == 'sprinklers':
        if has(r'access road', v):
            return 'good', 'Sprinklers where the fire truck cannot reach', 'Asks for sprinklers only where a house is too far from a road for firefighters to reach it: a rule tied to a real local risk. It is option M1 of the model.'
        return 'diff', 'Own sprinkler rule', 'Requires sprinklers in more buildings than the code does.'
    if sid == 'fire-access':
        if has(r'private road|properties|dead-end|turnaround', v):
            return 'good', 'Fire truck access for houses', 'Sets the lane a fire truck needs to reach a house off the public road. It is option M1 of the model.'
        return 'adds', '', ''
    if sid == 'party-wall':
        if has(r'combustible construction is allowed|instead of a fire wall|demolition|1-hour (fire )?separation (is acceptable|is allowed|running)|may use a 1-hour', v):
            return 'copy', 'Repeats the code', ''
        if has(r'does not apply to single-family houses', v):
            return 'diff', 'Block wall, but not between single-family houses', 'Names the material of the wall between attached buildings and leaves single-family houses out of the rule.'
        if has(r'follow the code', v):
            return 'copy', 'Repeats the code', 'Sends the reader back to the code\'s own rule for walls between homes.'
        if (n is not None and n >= 2) or has(r'2[- ]?h(our)?\b', v):
            hrs = f'{n:g}-hour' if n is not None and n >= 2 else '2-hour'
            return 'bad', 'Stricter than the code, no reason given', f'Asks for a {hrs} fire wall between attached houses. The code asks for a 1-hour fire separation; the by-law gives no evidence that 1 hour fails.'
        if has(r'masonry|concrete block|non-combustible', v):
            return 'bad', 'Stricter than the code, no reason given', 'Requires the wall between attached houses to be masonry or concrete. The code sets a fire rating (1 hour) and lets the builder choose how to reach it; the by-law gives no reason for ruling out a rated wood-frame wall.'
        if has(r'same materials|colours', v):
            return 'bug', TASTE, 'Makes both halves of a semi-detached house match or be built together. That is about appearance and belongs in zoning.'
        return 'copy', 'Repeats the code', 'Sends the reader back to the code\'s own rule for walls between homes.'
    if sid == 'lot-line-wall':
        return 'copy', 'Repeats the code', 'The code already sets walls and openings by distance to the lot line.'
    if sid == 'spark-arrestor':
        return 'option', 'Chimney spark screen', ''
    if sid == 'bedroom-window':
        if has(r'0[.,]22', v) or has(r'does not apply to windows installed before', v):
            return 'diff', 'Looser rule for older windows', ''
        if has(r'0[.,]35|9\.9\.10', v):
            return 'copy', 'Repeats the code', 'The code already sets the size of a bedroom escape window.'
        return 'diff', 'Own window rule', ''
    if sid == 'guards':
        return 'copy', 'Repeats the code', 'The code already sets when a guard is needed and how high.'
    if sid == 'ceiling-height':
        if n is not None and n > 2.15:
            return 'bad', 'Stricter than the code, no reason given', f'Asks for {n:g} m ceilings. The current code asks for 2.1 m; older editions asked for more, and the by-law kept the old figure.'
        if n is not None and n < 2:
            return 'diff', 'Lower ceilings for small homes', ''
        return 'copy', 'Repeats the code', 'The code already sets ceiling heights.'
    if sid == 'wood-stoves':
        if has(r'new solid-fuel appliances indoors banned', v):
            return 'diff', 'Bans new wood stoves', 'Goes further than the model: no new wood-burning appliance at all, only certified pellet stoves.'
        if has(r'2[.,]5|EPA|B415', v):
            return 'good', 'Clean wood heat', 'New wood stoves must be certified low-emission, which cuts winter smog. It is option M4 of the model.'
        return 'adds', '', ''
    if sid == 'ev-outlet':
        return 'good', 'Ready for an electric car', 'Asks for a charger circuit or conduit while the walls are open, when it costs least. It is option M5 of the model.'
    if sid == 'radon':
        return 'good', 'Radon protection', 'Prepares new homes for a radon system. Radon is the second cause of lung cancer. See option M10 of the model.'
    if sid == 'insulation':
        if has(r'sawdust|urea|straw', v):
            return 'bug', 'Bans insulation nobody sells', 'Bans insulating with sawdust or urea-formaldehyde foam. Canada banned that foam in 1980 and nobody sells sawdust insulation; the clause is a leftover.'
        if has(r'recycled content', v) and has(r'^only in the zones', v):
            return 'diff', 'Green-building rules in named zones', 'Sets material rules (recycled content in insulation, foam types) that apply only in zones the zoning by-law marks, not across the town.'
        if has(r'recycled content', v):
            return 'bad', 'Dictates products', 'Requires recycled content in insulation and allows only some foam types. That fixes product choices in a by-law instead of a performance level.'
        if has(r'R-?\d|RSI', v):
            return 'diff', 'Own insulation values', 'Sets its own insulation values instead of a tier of the code.'
        return 'copy', 'Repeats provincial rules', ''
    if sid == 'roof-colour':
        if has(r'bright|fluorescent', v):
            return 'bug', TASTE, 'Bans roof colours, white included. A white roof is what other towns require to fight summer heat.'
        if has(r'allowed, subject', v):
            return 'adds', '', ''
        return 'good', 'Cool or green flat roofs', 'New flat roofs must be white, reflective or planted, which lowers summer heat. It is option M6 of the model.'
    if sid == 'cameras':
        if has(r'repealed|allowed if they do not|allowed provided|must respect|allowed, but|no count limit|no set camera|no maximum number', v):
            return 'same', '', ''
        # a rule that only keeps cameras off the neighbours is the Civil Code's privacy rule, not a ban or a cap
        if has(r'adjacent propert', v) and has(r'(building|property) (itself )?and its (own )?lot|own lot', v) and not has(r'front|one other side|limited to|no more than|banned on', v):
            return 'same', '', ''
        if has(r'allowed, mounted no higher', v):
            return 'diff', 'Camera height limit', 'Allows cameras on homes and caps only how high they are mounted.'
        return 'bad', 'Limits home security cameras', 'Bans or caps outdoor cameras on homes. Written against fortified clubhouses, the clause now catches a video doorbell; filming a neighbour is already unlawful under the Civil Code.'
    if sid == 'gates':
        if has(r'guard|gate|porte|vehicle access', v):
            return 'diff', 'Bans driveway gates', 'An anti-clubhouse clause the model leaves out: it bans gates and guard booths at a home\'s driveway.'
        return 'adds', '', ''
    if sid == 'outdoor-lighting':
        if has(r'shielded and aimed', v):
            return 'good', 'Shielded outdoor lights', 'Controls glare by aiming and shielding lights instead of counting watts. It is option M9 of the model.'
        if has(r'\d ?w\b|watt', v):
            return 'bug', 'Floodlights limited by watts', 'Limits floodlights by watts (usually 150 W). That figure meant something for incandescent lamps; a 150 W LED is several times brighter, so the rule no longer limits glare.'
        if has(r'shield|downward|spill', v) and not has(r'construction-site', v):
            return 'good', 'Shielded outdoor lights', 'Controls glare by aiming and shielding lights instead of counting watts. It is option M9 of the model.'
        return 'diff', 'Limits lamp posts', ''
    if sid in ('excavation-fence', 'site-fence'):
        if sid == 'excavation-fence' and n is not None and n < 1.75:
            return 'diff', f'Lower fence: {n:g} m', 'A fence under 1.8 m is easier to climb; the model asks for 1.8 m.'
        return 'same', '', ''
    if sid == 'finish-deadline':
        if n is not None and abs(n - 12) > .5:
            return 'diff', f'Own deadline: {n:g} months', ''
        return 'same', '', ''
    if sid == 'retaining-wall':
        if has(r'railway|only of|must use|must be built of|architectural treatment', v):
            return 'bug', TASTE, 'Lists the materials a retaining wall may be made of. Strength is an engineering question; the look belongs in zoning.'
        if n is not None and 1.4 < n < 1.6:
            return 'diff', 'Engineer from 1.5 m', ''
        return 'same', '', ''
    if sid == 'pool-fence':
        if has(r'under construction|during (pool )?construction|temporary|excavation', v):
            return 'same', '', ''
        return ('copy', 'Repeats provincial rules', 'Quebec has a province-wide pool safety regulation.') if prov == 'QC' else ('adds', '', '')
    if sid == 'mobile-homes':
        return 'same', '', ''
    if sid == 'factory-built':
        if has(r'(modular|prefabricated)[^.;]{0,90}(is|are) banned', v):
            return 'bad', 'Bans factory-built homes', 'Bans modular or prefabricated buildings. A certified factory-built home meets the same code as one built on site, and is one of the faster and cheaper ways to add housing.'
        if has(r'modular construction banned', v):
            return 'bad', 'Bans factory-built homes', 'Bans modular construction for apartment buildings of 8 homes or more. Certified modular buildings meet the same code as site-built ones.'
        if has(r'CSA|ACNOR|A277|certif|code applies to both', v):
            return 'same', '', ''
        return 'adds', '', ''
    if sid == 'cladding':
        if has(r'good repair|kept in|rot-resistant|prevent air and water|needs a permit', v) and not has(r'banned|prohibited|only listed', v):
            return 'adds', '', ''
        if prov == 'NL':
            return 'adds', '', ''
        return 'bug', TASTE, 'Lists cladding materials that are banned or required. That is about appearance and belongs in zoning.'
    if sid == 'snow-guards':
        if has(r'12/12', v):
            return 'diff', 'Snow guards by roof pitch', ''
        return 'same', '', ''
    if sid == 'building-shape':
        if has(r'shaped|shape|form|circular|cylindr|dome', v):
            return 'bug', TASTE, 'Bans buildings of certain shapes (animals, fruit, domes). That is about appearance and belongs in zoning.'
        return 'adds', '', ''
    if sid == 'balcony':
        if has(r'must have a balcony', v):
            return 'bad', 'Mandatory balconies', 'Every upper-floor home must have a balcony. That adds cost to each apartment and is a comfort choice, not a safety rule.'
        return 'adds', '', ''
    if sid == 'min-size':
        m = re.search(r'(?:minimum|min) (?:dwelling )?floor area[^.]*?(\d+(?:\.\d+)?) ?m', v, re.I) or re.search(r'floor area (?:of a single[^.]*?)?is (\d+) ?m', v, re.I)
        if m and float(m.group(1)) >= 60 and not has(r'^(seniors|private seniors|residence for seniors)', v):
            return 'bad', 'Minimum house size', f'A house must be at least {float(m.group(1)):g} m². The code sets no minimum; the rule bans small, cheaper homes and has nothing to do with safety.'
        return 'adds', '', ''
    return 'adds', '', ''


# rules outside the 53 subjects that stand out
OTHER = [
    (r'^only in the zones.*LEED', 'diff', 'Green-building rules in named zones', 'Asks buildings to meet the prerequisites of a LEED-type certification, only in zones the zoning by-law marks, not across the town.'),
    (r'LEED', 'bad', 'A private rating system as law', 'Makes a privately owned, fee-based rating system (LEED) a condition of building.'),
    (r'will not hire building inspectors|shall not hire or appoint a building inspector', 'bad', 'No inspections', 'Applies the code but states the town will not inspect: builders answer for the code themselves and are told to hire their own inspector.'),
    (r'^radon', 'good', 'Radon protection', 'Requires a radon system where a long-term test passes Health Canada\'s guideline of 200 Bq/m³: a measured trigger, not a blanket rule. It is option M10 of the model.'),
    (r'attached garages?: fire separation of 2 hours', 'bad', 'Stricter than the code, no reason given', 'A 2-hour masonry separation around an attached garage, far above what the code asks, with no stated reason.'),
    (r'main buildings need at least two exits', 'bad', 'Stricter than the code, no reason given', 'Two exits from every main building. The code lets a house have one.'),
    (r'exterior (open )?stairs[^.]*banned on front|fire escapes are allowed only on side and rear', 'bug', TASTE, 'Bans outside stairs on the front of a building: a rule about looks placed among construction rules.'),
    (r'service entries are banned on the front wall', 'bug', TASTE, 'Bans electrical and gas entries on the front wall: a rule about looks.'),
    (r'roof coverings are limited to listed materials|dormers: maximum', 'bug', TASTE, 'Limits roof materials or the number of dormers: rules about looks.'),
    (r'erosion control|sediment barrier', 'good', 'Erosion control on site', 'Requires a sediment barrier during earthwork, which keeps soil out of lakes and storm sewers at low cost.'),
    (r'insulation (materials )?banned|^insulation: no sawdust', 'bug', 'Bans insulation nobody sells', 'Bans insulating with sawdust or urea-formaldehyde foam, a leftover from another era.'),
]

# one explanation per label for the lists that group towns (a town's own finding keeps its own figures)
ISSUE_WHY = {
    'Minimum house size': 'Sets a minimum floor area for a house, from 70 to 110 m² in the towns flagged. The code sets no minimum; the rule rules out small, cheaper homes and has nothing to do with safety. In Newfoundland and Labrador it sits in the zoning tables of the Development Regulations.',
    'Stricter than the code, no reason given': 'Asks for more than the code with no stated reason: a 2-hour or 4-hour wall, or a masonry-only wall, between attached houses where the code asks for a 1-hour fire separation; ceilings higher than the code\'s 2.1 m; or two exits from every house.',
    'No code for houses': 'The by-law names no building code: the article that adopted one was repealed, or none was ever adopted. For a house the provincial code leaves out, no technical code applies through the by-law.',
}
# second reading of the by-laws: which findings were re-read against the text, and what came of it
try:
    CHECKED = load('checked.json')
except FileNotFoundError:
    CHECKED = {'towns': {}}

def check_of(k, sid, v):
    if T[k].get('reread'):  # the whole by-law was re-read from its full text: every rule carries its own quote
        return None
    for x in CHECKED['towns'].get(k, {}).get('items', []):
        if x['s'] == sid and (sid != 'other' or x.get('v') == v or (x.get('m') and re.search(x['m'], v, re.I))):
            return {kk: x[kk] for kk in ('r', 'art', 'q', 'note') if x.get(kk)}
    return None

KINDS = ['good', 'bad', 'bug', 'option', 'same', 'copy', 'diff', 'adds']
out, clause_stats = {}, {}
for k, t in T.items():
    if t['read'] not in ('full', 'part'):
        continue
    fs = []
    for sid, items in t['rules'].items():
        best = None
        for i, it in enumerate(items):
            kind, tag, why = judge(sid, it['v'], it.get('n'), t['prov'])
            f = {'s': sid, 'i': i, 'k': kind, 'c': CLAUSE.get(sid, '')}
            if tag: f['tag'] = tag
            if why: f['why'] = why
            if best is None or KINDS.index(kind) < KINDS.index(best['k']):
                best = f
        ck = check_of(k, sid, items[best['i']]['v'])
        if ck: best['ck'] = ck
        fs.append(best)
    # one finding, not two, when a town both asks for poured concrete and bans block
    if any(f['s'] == 'foundation-type' and f.get('tag') in (POUR_TAG, 'Bans foundations the code allows') for f in fs):
        for f in fs:
            if f['s'] == 'block-foundation' and f.get('tag') == BLOCK_TAG:
                f['k'], f['tag'] = 'diff', 'Covered by the poured-concrete rule'; f.pop('why', None)
    for i, it in enumerate(t['other']):
        for pat, kind, tag, why in OTHER:
            if re.search(pat, it['v'], re.I):
                f = {'s': 'other', 'i': i, 'k': kind, 'tag': tag, 'why': why, 'c': ''}
                ck = check_of(k, 'other', it['v'])
                if ck: f['ck'] = ck
                fs.append(f); break
    n = {kk: sum(f['k'] == kk for f in fs) for kk in KINDS}
    n['adds'] += len(t['other']) - sum(f['s'] == 'other' for f in fs)
    fs.sort(key=lambda f: KINDS.index(f['k']))
    out[k] = {'f': fs, 'n': n}
    c = None if t.get('reread') else CHECKED['towns'].get(k)
    if c:
        out[k]['ck'] = {'doc': c['doc'], **({'unread': c['unread']} if c.get('unread') else {})}
    for f in fs:
        if f['c']:
            st = clause_stats.setdefault(f['c'], {kk: 0 for kk in KINDS})
            st[f['k']] += 1

read = len(out)
totals = {kk: sum(o['n'][kk] for o in out.values()) for kk in KINDS}
flag = {kk: sum(1 for o in out.values() if o['n'][kk]) for kk in ('good', 'bad', 'bug')}
tags = {}
for k, o in out.items():
    for f in o['f']:
        if f['k'] in ('good', 'bad', 'bug'):
            e = tags.setdefault((f['k'], f['tag']), {'k': f['k'], 'tag': f['tag'], 'why': ISSUE_WHY.get(f['tag'], f.get('why', '')), 'towns': [], 'checked': []})
            if k not in e['towns']: e['towns'].append(k)
            if f.get('ck') and k not in e['checked']: e['checked'].append(k)
# towns whose block or poured-only rule traces back to the national code gap (bug CA-037)
block_gap = sorted(k for k, o in out.items() if any(f.get('tag') in (BLOCK_TAG, POUR_TAG) or (f['s'] == 'foundation-type' and f.get('tag') == 'Bans foundations the code allows') for f in o['f']))
issues = sorted(tags.values(), key=lambda e: (KINDS.index(e['k']), -len(e['towns'])))
ck_towns = sorted(k for k in out if k in CHECKED['towns'] and not T[k].get('reread'))
checked = {'as_of': CHECKED.get('as_of', ''), 'how': CHECKED.get('how', ''), 'towns': ck_towns,
           'confirmed': sum(x['r'] == 'confirmed' for k in ck_towns for x in CHECKED['towns'][k]['items']),
           'corrected': sum(x['r'] == 'corrected' for k in ck_towns for x in CHECKED['towns'][k]['items'])}
json.dump({'as_of': towns_doc['as_of'], 'read': read, 'checked': checked, 'totals': totals, 'towns_with': flag, 'issues': issues, 'block_gap': block_gap, 'clauses': clause_stats, 'towns': out},
          open(os.path.join(D, 'compare.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# a small file for the town summaries on the maps: only the flagged tags per town
lite = {k: {kk: sorted({f['tag'] for f in o['f'] if f['k'] == kk}) for kk in ('good', 'bad', 'bug') if o['n'][kk]} for k, o in out.items()}
json.dump({'as_of': towns_doc['as_of'], 'towns': lite}, open(os.path.join(D, 'compare-lite.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# the model by-law as plain text
L = [tpl['title'].upper(), f"Version {tpl['version']}, {tpl['as_of']}. openbuildingcode.ca/template.html", '', tpl['summary'], '']
for p in tpl['parts']:
    L += ['', f"PART {p['id']}. {p['title'].upper()}", '']
    if p.get('intro'): L += [p['intro'], '']
    for c in p['clauses']:
        L += [f"{c['id']}. {c['title']}", c['text'], f"Reason: {c['why']}", f"Value: {c['default']} {c['basis']}"]
        for o in c.get('options', []): L.append(f"Option: {o[0]}. {o[1]}")
        if c.get('when'): L.append(f"For: {c['when']}")
        L.append('')
open(os.path.join(D, 'model-bylaw.txt'), 'w', encoding='utf-8').write('\n'.join(L))
print(json.dumps({'towns_compared': read, **totals, 'towns_with': flag, 'reread': len(ck_towns)}))
