#!/usr/bin/env python3
"""Make the Clear Code rules that the house checker runs decidable by a computer.

Run after editing data/code/nbc2020-part9.json by hand or by another tool:  python3 tools/checker_rules.py
It is safe to run again: every change is written as "this rule should look like this".

What it does:
  * gives rules an 'applies_to' (which part of a design they are checked on) and facts a model reader can supply,
    in place of free-text 'manual' requirements;
  * turns workmanship items into 'site' requirements (checked at inspection, not at design review);
  * adds a few split rules where one article sets different limits for different cases;
  * adds the facts and element kinds these rules use to data/code/facts.json.
Requirement forms (see assets/engine.js): {fact,min|max|is}, {fact,present}, {manual}, {site}, {test:{any|all|not},say},
and on any of them 'only_if': [conditions] and 'else_site': "text" (used when the design does not hold the fact).
"""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'data/code/nbc2020-part9.json')
FP = os.path.join(ROOT, 'data/code/facts.json')
C = {'fact': 'group', 'is': 'C'}
STAIR = {'fact': 'stair', 'is': True}

# rule id -> fields to set
SET = {
 'occupant-load-homes': {'applies_to': ['home'], 'when': [C, {'fact': 'occupant_load', 'present': True}],
   'require': [{'fact': 'occupant_load', 'min': 1, 'unit': 'people'}]},
 'home-travel-limit': {'applies_to': ['home'], 'when': [C, {'fact': 'home_storeys', 'gt': 1}],
   'require': [{'test': {'any': [{'fact': 'storeys_to_way_out', 'max': 1}, {'fact': 'far_floor_escape', 'is': True}]}, 'fact': 'storeys_to_way_out',
                'say': 'no floor more than one storey from a way out, or a balcony or a large, low, openable window on the far floor'}]},
 'hallway-width': {'applies_to': ['hallway'], 'when': [C, {'fact': 'public_corridor', 'is': False}], 'overridden_by': ['hallway-width-bedroom-end'],
   'require': [{'fact': 'hallway_width', 'min': 860}]},
 'corridor-width': {'applies_to': ['hallway'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'public_corridor', 'is': True}],
   'require': [{'fact': 'hallway_width', 'min': 1100}]},
 'ceiling-heights-homes': {'applies_to': ['room', 'bedroom', 'hallway'], 'when': [C, {'fact': 'secondary_suite', 'is': False}],
   'require': [{'fact': 'ceiling_height', 'min': 2100}]},
 'ceiling-heights-suites': {'applies_to': ['room', 'bedroom', 'hallway'], 'when': [{'fact': 'secondary_suite', 'is': True}],
   'require': [{'fact': 'ceiling_height', 'min': 1950}]},
 'door-sizes-homes': {'applies_to': ['door'], 'when': [C, {'fact': 'door_role', 'is': ['room', 'outside']}], 
   'require': [{'fact': 'door_width', 'min': 760}, {'fact': 'door_height', 'min': 1980, 'only_if': [{'fact': 'secondary_suite', 'is': False}]},
               {'fact': 'door_height', 'min': 1890, 'only_if': [{'fact': 'secondary_suite', 'is': True}]}]},
 'door-width': {'applies_to': ['door'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'suite_exit', 'is': True}],
   'require': [{'fact': 'door_width', 'min': 800},
               {'fact': 'door_clear_width', 'min': 800, 'else_site': 'The clear opening of at least 800 mm is measured on site: a model gives the door leaf, and the stops and the open door take some of it.'}]},
 'door-height': {'applies_to': ['door'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'suite_exit', 'is': True}],
   'require': [{'fact': 'door_height', 'min': 1980}, {'site': 'Clear height of 2 030 mm, or 1 980 mm under a door closer, is measured on site.'}]},
 'garage-door': {'applies_to': ['door'], 'when': [C, {'fact': 'door_role', 'is': 'garage'}],
   'require': [{'fact': 'opens_into_bedroom', 'is': False},
               {'fact': 'self_closing', 'is': True, 'else_site': 'Tight fit, weather-stripping and the self-closer are checked on site.'}]},
 'separate-residential-suites': {'applies_to': ['separation'], 'when': [C, {'fact': 'is_house', 'is': False}, {'fact': 'separation', 'is': True}],
   'overridden_by': ['separate-residential-suites-storeys'], 'require': [{'fact': 'fire_rating', 'min': 45, 'unit': 'min'}]},
 'bedroom-escape': {'require': [{'fact': 'has_escape_opening', 'is': True},
               {'site': 'That it opens from the inside without keys, tools or special knowledge is checked on site.'}]},
 'smoke-alarms-install': {'require': [{'fact': 'alarms_on_ceiling', 'is': True},
               {'site': 'Installation to CAN/ULC-S553 is checked on site by the installer and the inspector.'}]},
 'headroom-one-home': {'require': [{'fact': 'headroom', 'min': 1950, 'only_if': [{'fact': 'secondary_suite', 'is': False}]},
               {'fact': 'headroom', 'min': 1850, 'only_if': [{'fact': 'secondary_suite', 'is': True}]},
               {'manual': 'Headroom between 1 850 and 1 950 mm is allowed only under beams and ducts.', 'only_if': [{'fact': 'secondary_suite', 'is': True}, {'fact': 'headroom', 'lt': 1950}]}]},
 'riser-sloped-ground': {'when': [STAIR, {'fact': 'exit_stair', 'is': False}, {'fact': 'lands_on_slope', 'is': True}]},
 'run-uniformity': {'require': [{'fact': 'run_diff_adjacent', 'max': 5}, {'fact': 'run_diff_flight', 'max': 10},
               {'site': 'Tread slope of no more than 1 in 50 is a building tolerance, measured on site.'}]},
 'handrail-sides': {'when': [STAIR, {'any': [{'fact': 'within_home', 'is': True}, {'fact': 'stair_width', 'lt': 1100}]}],
   'overridden_by': ['handrail-exemptions', 'handrail-sides-wide'], 'require': [{'fact': 'handrail_count', 'min': 1, 'unit': 'handrails'}]},
 'handrail-exemptions': {'when': [STAIR, {'fact': 'serves_one_home', 'is': True},
               {'any': [{'all': [{'fact': 'exterior', 'is': False}, {'fact': 'risers', 'max': 2}]}, {'all': [{'fact': 'exterior', 'is': True}, {'fact': 'risers', 'max': 3}]}]}],
   'require': []},
 'guard-doors-windows': {'applies_to': ['door'], 'when': [{'fact': 'occupancy', 'is': 'residential'}, {'fact': 'drop', 'gt': 600}]},
 'guard-glazing': {'when': [STAIR, {'fact': 'glazing_beside_stair', 'is': True}]},
 'guard-openings': {'require': [{'fact': 'guard_gap', 'max': 100},
               {'fact': 'guard_triangle_gap', 'max': 150, 'only_if': [{'fact': 'stair', 'present': True}], 'else_site': 'The triangle under the bottom rail of a stair guard is tested on site with a 150 mm ball.'}]},
 'guard-openings-optional': {'require': [{'test': {'any': [{'fact': 'guard_gap', 'lt': 100}, {'fact': 'guard_gap', 'min': 200}]}, 'fact': 'guard_gap', 'say': 'gaps under 100 mm, or at least 200 mm'}]},
}

# new rules, each placed after the rule it splits from: (after_id, rule)
NEW = [
 ('hallway-width', {'id': 'hallway-width-bedroom-end', 'group': 'rooms', 'title': 'Narrower hallway to bedrooms with a second way out',
   'plain': 'A hallway may be 710 mm wide where only bedrooms and bathrooms sit at its far end and there is a second way out, at that end of the hallway or in each bedroom.',
   'when': [C, {'fact': 'public_corridor', 'is': False}, {'fact': 'hallway_narrow_ok', 'is': True}], 'applies_to': ['hallway'],
   'require': [{'fact': 'hallway_width', 'min': 710}], 'source': {'article': '9.5.4.1.', 'sentences': ['(1)']}}),
 ('door-sizes-homes', {'id': 'door-sizes-homes-entrance', 'group': 'rooms', 'title': 'The main entrance door',
   'plain': 'The entrance to a home needs a door opening at least 810 mm wide. The checker reads this as: the widest outside door of the home must be at least 810 mm.',
   'when': [C, {'fact': 'entrance_door_width', 'present': True}], 'applies_to': ['home'],
   'require': [{'fact': 'entrance_door_width', 'min': 810}], 'source': {'article': '9.5.5.1.', 'sentences': ['(1)'], 'table': '9.5.5.1.'}, 'issues': ['CA-036']}),
 ('door-sizes-homes-entrance', {'id': 'door-sizes-homes-bathroom', 'group': 'rooms', 'title': 'Bathroom doors',
   'plain': 'A door to a bathroom, toilet room or shower room may be as narrow as 610 mm, and must be at least 1 980 mm high.',
   'when': [C, {'fact': 'door_role', 'is': 'bathroom'}], 'applies_to': ['door'],
   'require': [{'fact': 'door_width', 'min': 610}, {'fact': 'door_height', 'min': 1980, 'only_if': [{'fact': 'secondary_suite', 'is': False}]}],
   'source': {'article': '9.5.5.1.', 'sentences': ['(1)'], 'table': '9.5.5.1.'}}),
 ('separate-residential-suites', {'id': 'separate-residential-suites-storeys', 'group': 'fire', 'title': 'Walls around a home on two or more storeys',
   'plain': 'Where a home in a building of several homes has 2 or more storeys (basements count), the walls and floors around it must resist fire for 1 hour.',
   'when': [C, {'fact': 'is_house', 'is': False}, {'fact': 'separation', 'is': True}, {'fact': 'home_storeys', 'min': 2}], 'applies_to': ['separation'],
   'require': [{'fact': 'fire_rating', 'min': 60, 'unit': 'min'}], 'source': {'article': '9.10.9.16.', 'sentences': ['(2)']}}),
 ('handrail-sides', {'id': 'handrail-sides-wide', 'group': 'handrails', 'title': 'Handrails on both sides of wide or curved shared stairs',
   'plain': 'Outside a home, a stair 1 100 mm or wider, or a curved stair, needs a handrail on both sides.',
   'when': [STAIR, {'fact': 'within_home', 'is': False}, {'any': [{'fact': 'stair_width', 'min': 1100}, {'fact': 'tapered_treads', 'is': True}]}], 'applies_to': ['stair'],
   'require': [{'fact': 'handrail_count', 'min': 2, 'unit': 'handrails'}], 'source': {'article': '9.8.7.1.', 'sentences': ['(1)'], 'table': '9.8.7.1.'}}),
]

# every value a list fact can take; code.html builds its drop-down lists from these, so a list fact with no values breaks the page
ROOM_TYPES = ['bedroom', 'hallway', 'living', 'dining', 'kitchen', 'bathroom', 'entry', 'laundry', 'other']  # the room types assets/ifc.js checks
DOOR_ROLES = ['room', 'outside', 'bathroom', 'garage']

FACTS = {
 'dwelling_units': ('count', 'Homes in the building'), 'bedrooms': ('count', 'Bedrooms'), 'home_storeys': ('count', 'Floors one home has rooms on, basement included'),
 'storeys_to_way_out': ('count', 'Storeys from the farthest floor of a home to a floor with a way out'),
 'far_floor_escape': ('bool', 'The far floor has a balcony or a large, low, openable window'),
 'entrance_door_width': ('mm', 'Widest outside door of the home'),
 'room': ('bool', 'Checking a room'), 'room_type': ('enum', 'What the room is', ROOM_TYPES), 'room_area': ('m2', 'Room floor area'), 'ceiling_height': ('mm', 'Ceiling height'),
 'hallway_width': ('mm', 'Narrowest clear width of the hallway'), 'public_corridor': ('bool', 'A corridor shared by several homes'),
 'hallway_narrow_ok': ('bool', 'Only bedrooms and bathrooms beyond, with a second way out'),
 'door': ('bool', 'Checking a door'), 'door_role': ('enum', 'What the door serves', DOOR_ROLES), 'door_width': ('mm', 'Door width'), 'door_height': ('mm', 'Door height'),
 'door_clear_width': ('mm', 'Clear opening of the door'), 'suite_exit': ('bool', 'A door on the way out of a home or building with several homes'),
 'opens_into_bedroom': ('bool', 'The garage door opens into a bedroom'), 'self_closing': ('bool', 'The door closes by itself'),
 'separation': ('bool', 'A wall or floor between two homes'), 'fire_rating': ('minutes', 'Fire-resistance rating'),
 'has_escape_opening': ('bool', 'The bedroom has an outside window or door that opens'),
 'handrail_count': ('count', 'Handrails along the stair'), 'lands_on_slope': ('bool', 'The top or bottom step meets a sloping surface'),
 'glazing_beside_stair': ('bool', 'Glass beside the stair or its landing'), 'guard_triangle_gap': ('mm', 'Largest ball through the triangle under the bottom rail'),
}
KINDS = {'room': 'A room that is not a bedroom or a hallway', 'hallway': 'A hallway or corridor', 'separation': 'A wall or floor between two homes'}


def main():
    d = json.load(open(P, encoding='utf8'))
    rules = d['rules']; by = {r['id']: r for r in rules}
    for rid, fields in SET.items():
        if rid not in by: raise SystemExit('missing rule ' + rid)
        by[rid].update(json.loads(json.dumps(fields)))
    for after, rule in NEW:
        if rule['id'] in by: by[rule['id']].clear(); by[rule['id']].update(json.loads(json.dumps(rule))); continue
        i = next(i for i, r in enumerate(rules) if r['id'] == after)
        rules.insert(i + 1, json.loads(json.dumps(rule))); by[rule['id']] = rules[i + 1]
    d['how_to_read'] = ("A rule applies when every condition in 'when' is true. If a rule listed in 'overridden_by' also applies, that more specific rule wins. "
        "'require' lists what must be true. A 'manual' item cannot be decided from facts yet. A 'site' item is checked when the building is inspected, not when the design is reviewed. "
        "'only_if' limits an item to some cases, and 'else_site' sends it to the site inspection when the design does not hold the fact.")
    open(P, 'w', encoding='utf8').write(json.dumps(d, indent=1, ensure_ascii=False))
    f = json.load(open(FP, encoding='utf8'))
    for k, (t, label, *values) in FACTS.items():
        f['facts'].setdefault(k, {}).update({'type': t, 'label': label, **({'values': values[0]} if values else {})})
    f['facts']['occupant_load']['label'] = 'Occupant load'
    f['element_kinds']['kinds'].update(KINDS)
    f['element_kinds']['kinds']['home'] = 'One home, or the whole building where it holds several'
    open(FP, 'w', encoding='utf8').write(json.dumps(f, indent=1, ensure_ascii=False))
    n = sum(1 for r in rules if isinstance(r.get('applies_to'), list))
    man = sum(1 for r in rules if isinstance(r.get('applies_to'), list) and any('manual' in q for q in r.get('require', [])))
    print(len(rules), 'rules;', n, 'name the part of the design they apply to;', man, 'of those still have a part a person must judge')


main()
