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

ONE = {'any': [{'fact': 'serves_one_home', 'is': True}, {'fact': 'is_house', 'is': True}]}
NOT_ONE = {'not': ONE}
F = lambda k, **t: {'fact': k, **{n.rstrip('_'): v for n, v in t.items()}}  # is_ because 'is' is a Python word
# Table 9.15.4.2.-A, walls braced at the top: (thickness, most soil, taller than, no taller than, concrete strength in MPa). The rest of the table is stricter.
SOIL_CONCRETE = [{'all': [F('wall_top_supported', is_=True), F('wall_thickness', min=t), F('soil_height', max=h), *([F('wall_height', gt=lo)] if lo else []), *([F('wall_height', max=hi)] if hi else []), *([F('concrete_strength', min=mpa)] if mpa else [])]}
  for t, h, lo, hi, mpa in [(150, 1400, 0, 0, 0), (150, 1500, 0, 2750, 0), (200, 2100, 0, 0, 0), (200, 2150, 0, 2750, 0), (250, 2300, 0, 0, 0), (250, 2500, 2500, 0, 0), (250, 2600, 2500, 2750, 0), (300, 2600, 2500, 0, 0), (300, 2850, 2750, 0, 0),
                            (150, 1600, 0, 0, 20), (150, 1800, 0, 2500, 20), (200, 2200, 0, 0, 20), (200, 2300, 0, 2750, 20), (250, 2850, 2750, 0, 20)]
] + [{'all': [F('wall_thickness', min=t), F('soil_height', max=h)]} for t, h in [(150, 800), (200, 1200), (250, 1400), (300, 1500)]]
SOIL_BLOCK = [{'all': [F('wall_top_supported', is_=True), F('wall_height', max=2500), F('wall_thickness', min=t), F('soil_height', max=h)]} for t, h in [(140, 800), (190, 1200), (240, 1800), (290, 2200)]] \
  + [{'all': [F('wall_thickness', min=t), F('soil_height', max=h)]} for t, h in [(140, 600), (190, 900), (240, 1200), (290, 1400)]] + [F('wall_reinforced', is_=True)]
# Table 9.23.10.1, outside walls: (floors above besides the roof, stud depth, widest spacing)
# past 600 mm the panel tables stop, so a wider spacing fails; an unknown one is written down as an assumption
# the code also takes a panel by its CSA O325 stamp, whatever its thickness, so a thin one waits for that answer
RATED = {'fact': 'panel_rated', 'is': True}
WIDEST = {'fact': 'support_spacing', 'max': 600, 'only_if': [{'fact': 'support_spacing', 'present': True}]}
STUDS = [{'all': [F('floors_supported', max=n), F('framing_depth', min=d), F('support_spacing', max=s)]} for n, d, s in [(0, 89, 600), (1, 89, 400), (1, 140, 600), (2, 89, 300), (2, 140, 400), (3, 140, 300)]]
def slope(cover, least, say, most=None, also=None):
    t = F('roof_slope', min=least, **({'max': most} if most else {}))
    return {'test': {'any': [t, also]} if also else t, 'only_if': [F('roof_covering', is_=cover)], 'fact': 'roof_slope', 'say': say}
ROOF_SLOPES = [slope('asphalt-shingles', 0.166, 'at least 1 in 6 for asphalt shingles (1 in 3 without the low-slope method)'), slope('wood-shingles', 0.25, 'at least 1 in 4 for wood shingles'), slope('shakes', 0.333, 'at least 1 in 3 for shakes'),
  slope('tile-slate', 0.5, 'at least 1 in 2 for clay tile and slate'), slope('membrane', 0.02, 'between 1 in 50 and 1 in 4 for modified bitumen membranes', 0.25),
  slope('metal', 0.25, 'at least 1 in 4 for metal roofing, unless the maker designed it for a lower slope', None, F('low_slope_system', is_=True)),
  {'site': 'Asphalt shingles on slopes under 1 in 3 need the low-slope method, checked on site.', 'only_if': [F('roof_covering', is_='asphalt-shingles')]}]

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
 # ---- rules added with reader 2.2: what the building is made of, footings, columns, garages, ramps, fixtures ----
 'garage-height': {'applies_to': ['garage'], 'require': [{'fact': 'ceiling_height', 'min': 2000}]},
 'garage-floor': {'applies_to': ['garage'], 'when': [{'fact': 'garage_attached', 'is': True}],
   'require': [{'test': {'any': [{'fact': 'garage_floor_step', 'min': 50}, {'fact': 'garage_drained', 'is': True}]}, 'fact': 'garage_floor_step',
                'say': 'the house floor at least 50 mm above the garage floor, or a garage floor that slopes out or has a 50 mm curb'}]},
 'door-bathroom-wide': {'applies_to': ['hallway'], 'when': [C, {'fact': 'public_corridor', 'is': False}, {'fact': 'widest_bathroom_door', 'present': True}, {'fact': 'hallway_width', 'min': 860}],
   'require': [{'fact': 'widest_bathroom_door', 'min': 760}, {'fact': 'wide_door_reaches_all', 'is': True, 'only_if': [{'fact': 'widest_bathroom_door', 'min': 760}]}]},
 'footing-sizes': {'applies_to': ['footing'], 'require': [
   {'test': {'any': [{'fact': 'footing_width', 'min': 250}, {'all': [{'fact': 'footing_under', 'is': 'inside wall'}, {'fact': 'footing_width', 'min': 200}]}]}, 'only_if': [{'fact': 'floors_supported', 'max': 1}],
    'fact': 'footing_width', 'say': 'at least 250 mm wide under outside walls, 200 mm under inside walls, for 1 floor'},
   {'test': {'fact': 'footing_width', 'min': 350}, 'only_if': [{'fact': 'floors_supported', 'is': 2}], 'fact': 'footing_width', 'say': 'at least 350 mm wide for 2 floors'},
   {'test': {'any': [{'fact': 'footing_width', 'min': 500}, {'all': [{'fact': 'footing_under', 'is': 'outside wall'}, {'fact': 'footing_width', 'min': 450}]}]}, 'only_if': [{'fact': 'floors_supported', 'min': 3}],
    'fact': 'footing_width', 'say': 'at least 450 mm wide under outside walls, 500 mm under inside walls, for 3 floors'},
   {'site': 'These widths are for joists spanning up to 4.9 m and dry ground. Longer spans, brick walls and a high water table need wider footings: confirm with the framing plan and the soil on site.'}]},
 'footing-thickness': {'applies_to': ['footing'], 'require': [{'fact': 'footing_thickness', 'min': 100},
   {'fact': 'footing_thickness', 'min': {'fact': 'footing_projection'}, 'only_if': [{'fact': 'footing_projection', 'present': True}]}]},
 'foundation-above-grade': {'applies_to': ['foundation-wall'], 'when': [{'fact': 'exterior', 'is': True}], 'require': [{'fact': 'foundation_above_ground', 'min': 150}]},
 'foundation-wall-thickness': {'applies_to': ['foundation-wall'], 'when': [{'fact': 'wall_height', 'max': 3000}], 'require': [
   {'fact': 'wall_thickness', 'min': 150, 'only_if': [{'fact': 'foundation_material', 'is': 'concrete'}]},
   {'fact': 'wall_thickness', 'min': 140, 'only_if': [{'fact': 'foundation_material', 'is': 'block'}]},
   {'test': {'any': SOIL_CONCRETE}, 'only_if': [{'fact': 'foundation_material', 'is': 'concrete'}, {'fact': 'wall_thickness', 'min': 150}], 'fact': 'soil_height', 'say': 'at most 1 400 mm of soil against a 150 mm wall, 2 100 mm against 200 mm and 2 300 mm against 250 mm where the floor above holds the top of the wall, or 800, 1 200 and 1 400 mm where it does not. Some wall heights and stronger concrete allow more'},
   {'test': {'any': SOIL_BLOCK}, 'only_if': [{'fact': 'foundation_material', 'is': 'block'}, {'fact': 'wall_thickness', 'min': 140}], 'fact': 'soil_height', 'say': 'reinforced block, or at most 800 mm of soil against 140 mm block, 1 200 mm against 190 mm, 1 800 mm against 240 mm and 2 200 mm against 290 mm where the floor above holds the top of a wall up to 2 500 mm high, or 600, 900, 1 200 and 1 400 mm where it does not'}]},
 'wood-columns': {'applies_to': ['column'], 'when': [{'fact': 'column_material', 'is': 'wood'}], 'overridden_by': ['garage-columns'], 'require': [
   {'test': {'any': [{'all': [{'fact': 'column_round', 'is': False}, {'fact': 'column_width', 'min': 140}]}, {'fact': 'column_width', 'min': 184}, {'fact': 'column_calculated', 'is': True}]}, 'fact': 'column_width',
    'say': 'at least 140 × 140 mm, or 184 mm round, unless calculated'},
   {'site': 'The column is at least as wide as the beam it holds, and built-up columns are bolted or nailed as the code lists.'}]},
 'garage-columns': {'applies_to': ['column'], 'when': [{'fact': 'column_material', 'is': 'wood'}, {'fact': 'garage_column', 'is': True}], 'require': [{'fact': 'column_width', 'min': 89}]},
 'steel-columns': {'applies_to': ['column'], 'when': [{'fact': 'column_material', 'is': 'steel'}], 'require': [
   {'test': {'any': [{'all': [{'fact': 'column_width', 'min': 73}, {'fact': 'column_wall_thickness', 'min': 4.76}]}, {'fact': 'column_calculated', 'is': True}]}, 'fact': 'column_width',
    'say': 'at least 73 mm across with a 4.76 mm wall, unless calculated'},
   {'site': 'End plates, fastening to the beam and rust protection outdoors are checked on site.'}]},
 'masonry-columns': {'applies_to': ['column'], 'when': [{'fact': 'column_material', 'is': ['concrete', 'block']}], 'require': [
   {'test': {'any': [{'fact': 'column_width', 'min': 230}, {'all': [{'fact': 'column_round', 'is': False}, {'fact': 'column_width', 'min': 200}]}]}, 'only_if': [{'fact': 'column_material', 'is': 'concrete'}],
    'fact': 'column_width', 'say': 'at least 200 × 200 mm, or 230 mm round'},
   {'test': {'any': [{'fact': 'column_width', 'min': 290}, {'all': [{'fact': 'column_width', 'min': 240}, {'fact': 'column_depth', 'min': 380}]}]}, 'only_if': [{'fact': 'column_material', 'is': 'block'}],
    'fact': 'column_width', 'say': 'at least 290 × 290 mm or 240 × 380 mm'}]},
 'slab-concrete': {'applies_to': ['slab'], 'require': [{'fact': 'concrete_thickness', 'min': 75}, {'site': 'The bond break against footings or rock, and the finish, are checked on site.'}]},
 'slab-gravel': {'applies_to': ['slab'], 'when': [{'fact': 'garage_slab', 'is': False}], 'require': [{'fact': 'gravel_thickness', 'min': 100}, {'site': 'That the gravel is clean and coarse is checked on site.'}]},
 'slab-dampproofing': {'applies_to': ['slab'], 'when': [{'fact': 'garage_slab', 'is': False}], 'require': [{'fact': 'slab_dampproofed', 'is': True}, {'site': 'Polyethylene of 0.15 mm under the slab (0.05 mm on top), laps of 100 mm and sealed foam joints are checked on site.'}]},
 'roof-slopes': {'applies_to': ['roof-type'], 'when': [{'fact': 'roof_covering', 'present': True}], 'require': ROOF_SLOPES},
 'roof-sheathing': {'applies_to': ['roof-type'], 'when': [{'fact': 'sheathing_thickness', 'present': True}], 'require': [
   {'test': {'any': [{'fact': 'sheathing_thickness', 'min': 12.5}, {'all': [{'fact': 'sheathing_thickness', 'min': 9.5}, {'fact': 'support_spacing', 'max': 400}]}, {'all': [{'fact': 'sheathing_thickness', 'min': 7.5}, {'fact': 'support_spacing', 'max': 300}]},
     {'all': [{'fact': 'sheathing_thickness', 'min': 9.5}, {'fact': 'panel_edges_supported', 'is': True}]}, {'all': [{'fact': 'sheathing_thickness', 'min': 7.5}, {'fact': 'support_spacing', 'max': 400}, {'fact': 'panel_edges_supported', 'is': True}]}, RATED]},
    'fact': 'sheathing_thickness', 'say': 'plywood of 12.5 mm on supports up to 600 mm apart, 9.5 mm up to 400 mm, 7.5 mm up to 300 mm (9.5 mm up to 600 mm and 7.5 mm up to 400 mm with the edges on clips or blocking), or a panel stamped for the spacing'},
   WIDEST, {'site': 'OSB of the weaker grade is slightly thicker. The panel stamp and the edges are checked on site. Where the model gives no spacing, supports are taken to be no more than 600 mm apart, the widest the table covers.'}]},
 'subfloor': {'applies_to': ['floor-type'], 'require': [
   {'test': {'any': [{'fact': 'subfloor_thickness', 'min': 18.5}, {'all': [{'fact': 'subfloor_thickness', 'min': 15.5}, {'fact': 'support_spacing', 'max': 500}]},
     {'all': [{'fact': 'subfloor_thickness', 'min': 12.5}, {'fact': 'subfloor_topping', 'is': True}, {'fact': 'support_spacing', 'max': 400}]},
     {'all': [{'fact': 'subfloor_thickness', 'min': 12.5}, {'fact': 'wood_strip_floor', 'is': True}]}, RATED]},
    'fact': 'subfloor_thickness', 'say': 'plywood of 18.5 mm on joists up to 600 mm apart, 15.5 mm up to 500 mm, 12.5 mm under an underlay or topping up to 400 mm or under 19 mm wood strip flooring, or a panel stamped for the spacing'},
   WIDEST, {'site': 'The panel stamp, tongue-and-groove edges and nailing are checked on site. OSB of the weaker grade is slightly thicker. Where the model gives no spacing, supports are taken to be no more than 600 mm apart, the widest the table covers.'}]},
 'studs': {'applies_to': ['wall-type'], 'when': [{'fact': 'exterior', 'is': True}, {'fact': 'framing', 'present': True}, {'fact': 'framing', 'is': 'wood'}, {'fact': 'floors_supported', 'present': True}, {'fact': 'floors_supported', 'max': 3}], 'require': [
   {'test': {'any': STUDS}, 'fact': 'framing_depth', 'say': '89 mm studs at most 600 mm apart under a roof alone, 400 mm under 1 floor and 300 mm under 2 floors, or 140 mm studs at most 600 mm apart under 1 floor, 400 mm under 2 and 300 mm under 3'},
   {'site': 'Inside loadbearing walls, double studs at openings and corner studs are checked on the framing plan and on site.'}]},
 'wall-sheathing': {'applies_to': ['wall-type'], 'when': [{'fact': 'exterior', 'is': True}, {'fact': 'framing', 'present': True}, {'fact': 'framing', 'is': 'wood'}, {'fact': 'sheathing_thickness', 'present': True}], 'require': [
   {'test': {'any': [{'fact': 'sheathing_thickness', 'min': 7.5}, {'all': [{'fact': 'sheathing_thickness', 'min': 6}, {'fact': 'support_spacing', 'max': 400}]}, RATED]}, 'fact': 'sheathing_thickness',
    'say': 'plywood or OSB of 7.5 mm on studs up to 600 mm apart, 6 mm up to 400 mm, or a panel stamped for the spacing'},
   WIDEST, {'site': 'Gaps between panels, edge support and the panel stamp are checked on site. Where the model gives no spacing, supports are taken to be no more than 600 mm apart, the widest the table covers.'}]},
 'finish-gypsum-supports': {'applies_to': ['wall-type'], 'when': [{'fact': 'gypsum_thickness', 'present': True}], 'require': [
   {'test': {'any': [{'fact': 'gypsum_thickness', 'min': 12.7}, {'all': [{'fact': 'gypsum_thickness', 'min': 9.5}, {'fact': 'support_spacing', 'max': 400}]}]}, 'fact': 'gypsum_thickness',
    'say': 'gypsum board of 12.7 mm on studs up to 600 mm apart, or 9.5 mm across studs up to 400 mm'},
   WIDEST, {'site': 'Which way the boards run, and ceilings, are checked on site. Where the model gives no spacing, supports are taken to be no more than 600 mm apart, the widest the table covers.'}]},
 'foam-plastic': {'applies_to': ['wall-type'], 'when': [{'fact': 'foam_in_wall', 'is': True}], 'require': [{'fact': 'foam_covered', 'is': True}]},
 'capillary-break': {'applies_to': ['wall-type'], 'when': [{'fact': 'exterior', 'is': True}, {'fact': 'cladding_gap', 'present': True}], 'require': [{'fact': 'cladding_gap', 'min': 9.5},
   {'site': 'That the space drains and is vented is checked on site.'}]},
 'stair-open-risers': {'applies_to': ['stair'], 'when': [STAIR, C, {'fact': 'serves_one_home', 'is': False}, {'fact': 'secondary_suite', 'is': False}, {'fact': 'service_only', 'is': False}], 'require': [{'fact': 'open_risers', 'is': False}]},
 'stair-spiral': {'applies_to': ['stair'], 'when': [STAIR, {'fact': 'spiral', 'is': True}], 'require': [{'fact': 'rise', 'max': 240}, {'fact': 'headroom', 'min': 1980}, {'fact': 'stair_width', 'min': 660},
   {'fact': 'handrail_count', 'min': 2, 'unit': 'handrails'}, {'fact': 'exit_stair', 'is': False}, {'site': 'The tread depth of 190 mm at 300 mm from the narrow handrail, and the outer handrail at 1 070 mm, are measured on site.'}]},
 'landing-size': {'applies_to': ['landing'], 'require': [
   {'test': {'any': [{'fact': 'landing_size', 'min': {'fact': 'stair_width'}}, {'all': [{'fact': 'landing_turns', 'is': False}, {'fact': 'landing_size', 'min': 1100}]}, {'all': [{'fact': 'landing_turns', 'is': False}, {'fact': 'serves_one_home', 'is': True}, {'fact': 'landing_size', 'min': 860}]}]},
    'fact': 'landing_size', 'say': 'at least as wide and as long as the stair is wide, or 1 100 mm (860 mm in one home) where the stair does not turn'},
   {'site': 'A slope of no more than 1 in 50, and doors that swing over the landing, are checked on site.'}]},
 'ramp-width-height': {'applies_to': ['ramp'], 'when': [{'fact': 'barrier_free_ramp', 'is': False}], 'require': [
   {'fact': 'ramp_width', 'min': 860, 'only_if': [ONE]}, {'fact': 'ramp_width', 'min': 1100, 'only_if': [NOT_ONE]},
   {'fact': 'headroom', 'min': 1950, 'only_if': [ONE], 'else_site': 'Clear height of 1 950 mm over the ramp is measured on site.'},
   {'fact': 'headroom', 'min': 2050, 'only_if': [NOT_ONE], 'else_site': 'Clear height of 2 050 mm over the ramp is measured on site.'}]},
 'ramp-slope': {'applies_to': ['ramp'], 'when': [C], 'require': [{'fact': 'ramp_slope', 'max': 0.1, 'unit': 'rise over length'},
   {'fact': 'ramp_rise', 'max': 1500, 'only_if': [{'fact': 'ramp_slope', 'gt': 0.0834}]}]},
 'required-fixtures': {'applies_to': ['home'], 'require': [
   {'fact': 'toilets', 'min': {'fact': 'dwelling_units'}, 'unit': 'toilets'}, {'fact': 'baths', 'min': {'fact': 'dwelling_units'}, 'unit': 'tubs or showers'},
   {'fact': 'basins', 'min': {'fact': 'dwelling_units'}, 'unit': 'washbasins'}, {'fact': 'kitchen_sinks', 'min': {'fact': 'dwelling_units'}, 'unit': 'kitchen sinks'}, {'site': 'Hot water at the sink, washbasin and tub is checked on site.'}]},
 'co-alarms': {'applies_to': ['bedroom'], 'when': [C, {'fact': 'co_source', 'is': True}], 'require': [{'fact': 'co_alarm_on_floor', 'is': True}, {'fact': 'co_alarm_distance', 'max': 5000, 'only_if': [{'fact': 'co_alarm_on_floor', 'present': True}, {'fact': 'co_alarm_on_floor', 'is': True}]},
   {'site': 'The distance along hallways and through doorways, the CSA 6.19 listing and (with a suite) the interconnection are checked on site.'}]},
 'part9-suite-size': {'applies_to': ['home'], 'when': [{'fact': 'secondary_suite', 'is': True}], 'require': [{'fact': 'suite_area', 'max': 80, 'unit': 'm²'}, {'fact': 'suite_area', 'max': {'fact': 'main_home_area', 'times': 0.8}, 'unit': 'm²'}]},
 'firefighter-windows': {'applies_to': ['storey'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'sprinklered', 'is': False}, {'fact': 'storey_number', 'is': [2, 3]}, {'fact': 'homes_stacked', 'is': True}],
   'require': [{'fact': 'firefighter_opening', 'is': True}, {'site': 'That one such window faces a street, and opens or has plain glass, is checked against the site plan.'}]},
 'basement-access': {'applies_to': ['storey'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'sprinklered', 'is': False}, {'fact': 'storey_number', 'is': 0}],
   'require': [{'test': {'any': [{'fact': 'basement_length', 'max': 25000}, {'fact': 'firefighter_opening', 'is': True}]}, 'fact': 'basement_length', 'say': 'no longer than 25 m, or with a door or a large, low window to the outside'}]},
 'exit-headroom': {'applies_to': ['hallway'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'public_corridor', 'is': True}], 'require': [{'fact': 'ceiling_height', 'min': 2100}]},
 'public-corridor-separation': {'applies_to': ['separation'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'beside_corridor', 'is': True}], 'require': [{'fact': 'fire_rating', 'min': 45, 'unit': 'min'}]},
 'floor-fire-rating': {'applies_to': ['separation'], 'when': [{'fact': 'is_house', 'is': False}, {'fact': 'separation_part', 'is': 'floor'}], 'require': [{'fact': 'fire_rating', 'min': 45, 'unit': 'min'}]},
 'separate-secondary-suite': {'applies_to': ['separation'], 'when': [{'fact': 'secondary_suite', 'is': True}],
   'require': [{'test': {'any': [{'fact': 'gypsum_each_side', 'min': 12.7}, {'fact': 'fire_rating', 'min': 45}]}, 'fact': 'gypsum_each_side', 'say': '12.7 mm gypsum board on both sides of the wall or under the floor, or a 45 minute rating'},
     {'site': 'That the board is continuous and smoke-tight is checked on site.'}]},
 'sound-required': {'applies_to': ['separation'], 'when': [C], 'require': [
   {'test': {'any': [{'fact': 'stc', 'min': 50}, {'fact': 'astc', 'min': 47}]}, 'only_if': [{'fact': 'secondary_suite', 'is': False}], 'fact': 'stc', 'say': 'STC 50 or more, or ASTC 47 or more'},
   {'test': {'any': [{'fact': 'stc', 'min': 43}, {'fact': 'astc', 'min': 40}]}, 'only_if': [{'fact': 'secondary_suite', 'is': True}], 'fact': 'stc', 'say': 'STC 43 or more, or ASTC 40 or more'},
   {'site': 'With the STC route, the details that stop sound going around the wall or floor are checked on the drawings and on site.'}]},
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
 ('masonry-thickness', {'id': 'masonry-veneer-thickness', 'group': 'masonry', 'title': 'Brick veneer over a wood frame',
   'plain': 'Brick or stone veneer over a wood frame is at least 75 mm thick, solid units, with an air space of at least 25 mm behind it.',
   'when': [{'fact': 'veneer_thickness', 'present': True}, {'fact': 'framing', 'present': True}], 'applies_to': ['wall-type'],
   'require': [{'fact': 'veneer_thickness', 'min': 75}, {'fact': 'veneer_air_space', 'min': 25}, {'site': 'Unraked joints on units under 90 mm thick are checked on site.'}],
   'source': {'article': '9.20.6.4.', 'sentences': ['(1)']}}),
 ('handrail-sides', {'id': 'handrail-sides-wide', 'group': 'handrails', 'title': 'Handrails on both sides of wide or curved shared stairs',
   'plain': 'Outside a home, a stair 1 100 mm or wider, or a curved stair, needs a handrail on both sides.',
   'when': [STAIR, {'fact': 'within_home', 'is': False}, {'any': [{'fact': 'stair_width', 'min': 1100}, {'fact': 'tapered_treads', 'is': True}]}], 'applies_to': ['stair'],
   'require': [{'fact': 'handrail_count', 'min': 2, 'unit': 'handrails'}], 'source': {'article': '9.8.7.1.', 'sentences': ['(1)'], 'table': '9.8.7.1.'}}),
]

# every value a list fact can take; code.html builds its drop-down lists from these, so a list fact with no values breaks the page
ROOM_TYPES = ['bedroom', 'hallway', 'living', 'dining', 'kitchen', 'bathroom', 'entry', 'laundry', 'other']  # the room types assets/ifc.js checks
DOOR_ROLES = ['room', 'outside', 'bathroom', 'garage', 'closet']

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
 'homes_stacked': ('bool', 'One home is above another'), 'toilets': ('count', 'Toilets'), 'baths': ('count', 'Tubs and showers'), 'basins': ('count', 'Washbasins'), 'kitchen_sinks': ('count', 'Kitchen sinks'),
 'suite_area': ('m2', 'Floor area of the secondary suite'), 'main_home_area': ('m2', 'Floor area of the main home, without the garage and shared spaces'),
 'co_source': ('bool', 'A fuel-burning appliance or an attached garage'), 'co_alarm_on_floor': ('bool', 'A carbon monoxide alarm on the bedroom floor'), 'co_alarm_distance': ('mm', 'Distance from the bedroom door to a carbon monoxide alarm (0 if inside)'),
 'storey_number': ('count', 'Storey, counted from the ground (0 for a basement)'), 'firefighter_opening': ('bool', 'A window at least 550 × 1 100 mm, sill within 900 mm of the floor, or a door outside'), 'basement_length': ('mm', 'Longest side of the basement'),
 'widest_bathroom_door': ('mm', 'Widest bathroom door off the hallway'), 'wide_door_reaches_all': ('bool', 'A 760 mm door leads to a toilet and to a tub or shower'),
 'garage': ('bool', 'Checking a garage'), 'garage_attached': ('bool', 'The garage opens into the home'), 'garage_floor_step': ('mm', 'House floor above the garage floor'), 'garage_drained': ('bool', 'The garage floor slopes out, or has a 50 mm curb at the house'),
 'wall_type': ('bool', 'Checking a type of wall'), 'floor_type': ('bool', 'Checking a type of floor'), 'roof_type': ('bool', 'Checking a type of roof'),
 'framing': ('enum', 'Framing', ['wood', 'steel']), 'framing_depth': ('mm', 'Depth of the studs or joists'), 'support_spacing': ('mm', 'Spacing of the studs, joists or rafters, centre to centre'), 'floors_supported': ('count', 'Floors carried, besides the roof'),
 'panel_rated': ('bool', 'The panels are stamped (CSA O325) for this spacing'), 'panel_edges_supported': ('bool', 'Panel edges on clips or blocking'), 'wood_strip_floor': ('bool', 'Wood strip flooring of 19 mm across the joists'),
 'gypsum_thickness': ('mm', 'Gypsum board thickness'), 'sheathing_thickness': ('mm', 'Sheathing thickness'), 'cladding_gap': ('mm', 'Air space behind the cladding'), 'foam_in_wall': ('bool', 'Foam plastic insulation in the wall'), 'foam_covered': ('bool', 'The foam is covered on the room side'),
 'veneer_thickness': ('mm', 'Brick veneer thickness'), 'veneer_air_space': ('mm', 'Air space behind the brick'), 'subfloor_thickness': ('mm', 'Subfloor thickness'), 'subfloor_topping': ('bool', 'An underlay or topping over the subfloor'),
 'roof_covering': ('enum', 'Roof covering', ['asphalt-shingles', 'wood-shingles', 'shakes', 'tile-slate', 'membrane', 'metal']), 'roof_slope': ('number', 'Roof slope (rise over run)'), 'low_slope_system': ('bool', 'Metal roofing its maker designed for low slopes'),
 'slab_on_ground': ('bool', 'Checking a slab on the ground'), 'garage_slab': ('bool', 'A garage slab'), 'concrete_thickness': ('mm', 'Concrete thickness'), 'gravel_thickness': ('mm', 'Gravel under the slab'), 'slab_dampproofed': ('bool', 'Polyethylene, membrane or rigid foam with the slab'),
 'foundation_wall': ('bool', 'Checking a foundation wall'), 'foundation_material': ('enum', 'Foundation wall material', ['concrete', 'block']), 'wall_thickness': ('mm', 'Wall thickness'), 'wall_height': ('mm', 'Wall height'), 'soil_height': ('mm', 'Ground outside above the basement or crawl space floor'),
 'wall_top_supported': ('bool', 'The floor above braces the top of the wall'), 'wall_reinforced': ('bool', 'Block wall reinforced by the code table'), 'concrete_strength': ('number', 'Concrete strength (MPa)'), 'foundation_above_ground': ('mm', 'Foundation wall above the finished ground'),
 'footing': ('bool', 'Checking a footing'), 'footing_width': ('mm', 'Footing width'), 'footing_thickness': ('mm', 'Footing thickness'), 'footing_projection': ('mm', 'Footing beyond the face of the wall'), 'footing_under': ('enum', 'What the footing carries', ['outside wall', 'inside wall']),
 'column': ('bool', 'Checking a column'), 'column_material': ('enum', 'Column material', ['wood', 'steel', 'concrete', 'block']), 'column_width': ('mm', 'Smaller side of the column'), 'column_depth': ('mm', 'Larger side of the column'), 'column_round': ('bool', 'A round column'),
 'column_wall_thickness': ('mm', 'Steel wall of the column'), 'column_calculated': ('bool', 'The column size is shown by calculation'), 'garage_column': ('bool', 'A garage or carport column'),
 'ramp': ('bool', 'Checking a ramp'), 'ramp_slope': ('number', 'Ramp slope (rise over length)'), 'ramp_rise': ('mm', 'Rise of the ramp between landings'), 'ramp_width': ('mm', 'Ramp width'), 'barrier_free_ramp': ('bool', 'Part of a barrier-free path'),
 'landing': ('bool', 'Checking a landing'), 'landing_size': ('mm', 'Shorter side of the landing'), 'landing_turns': ('bool', 'The stair turns at the landing'), 'spiral': ('bool', 'A spiral stair'), 'open_risers': ('bool', 'Open risers'),
 'separation_part': ('enum', 'What separates the homes', ['wall', 'floor']), 'beside_corridor': ('bool', 'A shared hallway on one side'), 'gypsum_each_side': ('mm', 'Gypsum board on each side of the wall, or under the floor'), 'stc': ('number', 'Sound rating of the wall or floor (STC)'), 'astc': ('number', 'Sound rating with the paths around it (ASTC)'),
 'glazing_beside_stair': ('bool', 'Glass beside the stair or its landing'), 'guard_triangle_gap': ('mm', 'Largest ball through the triangle under the bottom rail'),
}
KINDS = {'room': 'A room that is not a bedroom or a hallway', 'hallway': 'A hallway or corridor', 'separation': 'A wall or floor between two homes', 'garage': 'A garage or carport', 'landing': 'A stair landing', 'ramp': 'A ramp',
 'wall-type': 'A type of wall and its layers', 'floor-type': 'A type of framed floor and its layers', 'roof-type': 'A type of roof and its layers', 'slab': 'A concrete slab on the ground', 'foundation-wall': 'A concrete or block foundation wall', 'footing': 'A strip footing', 'column': 'A column or post'}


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
    # facts that only a province's, territory's or city's rules use (data/code/overlays/*.json, key 'facts')
    ov_dir = os.path.join(ROOT, 'data/code/overlays')
    for name in sorted(os.listdir(ov_dir)) if os.path.isdir(ov_dir) else []:
        if name.endswith('.json'):
            for k, v in (json.load(open(os.path.join(ov_dir, name), encoding='utf8')).get('facts') or {}).items():
                f['facts'].setdefault(k, {}).update(v if isinstance(v, dict) else {'type': v[0], 'label': v[1], **({'values': v[2]} if len(v) > 2 else {})})
    f['element_kinds']['kinds'].update(KINDS)
    f['element_kinds']['kinds']['home'] = 'One home, or the whole building where it holds several'
    open(FP, 'w', encoding='utf8').write(json.dumps(f, indent=1, ensure_ascii=False))
    n = sum(1 for r in rules if isinstance(r.get('applies_to'), list))
    man = sum(1 for r in rules if isinstance(r.get('applies_to'), list) and any('manual' in q for q in r.get('require', [])))
    print(len(rules), 'rules;', n, 'name the part of the design they apply to;', man, 'of those still have a part a person must judge')


main()
