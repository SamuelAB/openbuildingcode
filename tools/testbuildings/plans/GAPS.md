# Gaps found in OpenBEP and Open Building Code (Montreal test buildings)

Found on 2026-12-15 while writing the plans in this folder. Each gap says what is wrong, the evidence, and a proposed fix. Status: open, except the Open Building Code items, which PR 14 says it fixes (not yet re-tested here).

## OpenBEP

1. **Turning on the code-review uses does not add the parameters the code checker needs.** The plan turns on code.plans, code.access and security.lifesafety. Even so, the requirement file asks for none of these: OB_RoomUse, OB_SleepingRoom, OB_MajorOccupancy (on Rooms), OB_ClearOpeningArea, OB_ClearOpeningMinDimension, OB_EgressWindow (windows), OB_Interconnected (smoke alarms), OB_InfillMaxOpening (guards), or any zoning parameter. Spaces at final90 ask only for the IFC class, status, area, name and number.
   *Fix:* add a "building code review (Part 9)" BIM use that requires these parameters by element type.
2. **No element type covers Project Information.** No elementType has Revit category Project Information, so project facts are never required by the plan. These include OB_ZoneCode, OB_DwellingUnits, OB_StoreysAboveGrade, OB_ApplicableCode and OB_Sprinklered.
   *Fix:* add a "project" element type, with an IfcProject/IfcBuilding mapping.
3. **The code-check parameters are only proposed.** They are in openbuildingcode `data/openbep/reference.json` with status "proposed". They are not in OpenBEP's locked list (`shared-parameters/OpenBEP_Parameters_Lock.csv`). The affected parameters include OB_RoomUse, OB_SleepingRoom, OB_ClearOpening*, OB_Interconnected, OB_InfillMaxOpening, OB_ZoneCode, OB_HeightMax, OB_StoreysMax, OB_Setback*, OB_LotCoverageMax, OB_DwellingUnits, OB_StoreysAboveGrade, OB_BuildingArea, OB_Municipality, OB_ProvinceTerritory and OB_ApplicableCode. Two more are not in OpenBEP at all: OB_SuiteId and OB_ClearWidth.
   *Fix:* review and lock them, which fixes their GUIDs.
4. **The requirement file's milestones have no dates.** The plan sets them in `ms`, for example final90 = 2027-07-16, but the milestones in the requirement file carry no date at all (only id, name, targetPercent, lodFrom). A dashboard therefore cannot tell whether a version is late, or score compliance by date.
   *Fix:* write each milestone's date into the requirement file.
5. **The requirement file includes milestones from stages the plan turned off.** It contains a "handover" milestone even though the plan turns off the operations stage.
6. **OB_RoomUse values don't match the checker.** The checker reads "Public corridor" and "Exit stair", but neither is an allowed OB_RoomUse value.
   *Fix:* add both, or add an OB_RoomUse code for exits.
7. **Window clear-opening parameters can't be set per window.** OB_ClearOpeningArea and OB_ClearOpeningMinDimension are type parameters in OpenBEP. The test buildings bind them as instance parameters so that two windows of the same type can differ, which means each opening size needs its own type. Decide which binding is right.

8. **OB_SeparatesSuites is needed.** Open Building Code PR 14 checks suite separations through a new proposed wall parameter, OB_SeparatesSuites (text naming what the wall separates, for example "U101 / Public corridor"). OpenBEP doesn't have it yet.
   *Fix:* add it to the register and lock list as a wall instance text parameter, and require it in the code-review use from item 1.

9. **Some requirements name no Revit parameter.** These have `revitParameter: null`: lf_rated_voltage, is_external, wall_layers, pf_fixture_units, pf_mounting_height, circ_clear_width, el_voltage, load_bearing (slab, roof, stair) and col_material_grade (marked notCheckable). The file doesn't say whether a model check counts them as failed or leaves them out.
   *Fix:* give each a Revit parameter, or mark it `notCheckable` with a scoring rule (out of the %).
10. **Some requirement fields are not one parameter.** ifc_export_class ("Export to IFC As / IFC Predefined Type (names vary by Revit version - verify)") and material ("Material / Structural Material / compound structure") list several candidates. type_name and status (Phase Created) are Revit built-ins. Every model checker has to hand-map them.
   *Fix:* make `revitParameter` a list of exact names, plus a `builtIn` flag.
11. **The score rules are written for exported schedules, not models.** scoreRule and tableRule score schedule columns. Scoring model elements means re-implementing them: the wall kind (from the family plus Function), the structural-wall row groups, `noneAllowed` pairs, and `when.structuralMaterialClass`.
   *Fix:* publish the evaluator as a small library the dashboards call, so every tool scores the same way.
12. **Categories map to more than one element type.** water_heater claims both Mechanical and Plumbing Equipment; `unresolvedSplits` admits that Mechanical Equipment can't be split. slab and paving_parking both claim Floors.

## Open Building Code

1. **The project page and the OpenBEP register use different names.** `assets/project.js` writes OB_MaxBuildingHeight, OB_MaxStoreys, OB_SideSetback, OB_RearSetback and OB_MaxLotCoverage, plus OB_Latitude and OB_Longitude. The register (`data/openbep/reference.json`) uses OB_HeightMax, OB_StoreysMax, OB_SetbackSide, OB_SetbackRear and OB_LotCoverageMax, and has no latitude or longitude parameters. As a result, a model filled from project.html fails the OpenBEP check, and the zoning checks can't find their facts.
   *Fix:* make project.js write the register's names. PR 14 does this. Until it merges, `sync_obc.py` renames them in the two project files here.
2. **There is no Quebec ruleset.** The QC-montreal stack is NBC2020+QC+MTL, but only the national Part 9 rules are encoded. A Montréal building is therefore checked against rules that Quebec changes. The report should at least say "refer" for the articles Quebec changes.
3. **Montreal zoning isn't connected.** project.html has no zone lookup for Montréal. The City's map (spectrum.montreal.ca) gives the zone number at a point, and the Plateau zone sheets (RU_Zone_XXXX.pdf) give the limits. Neither is open data, so these plans typed the limits by hand.
4. **No rules check zoning.** The answer keys expect zoning checks: uses (dwellings), storeys, coverage and setbacks. No ruleset encodes them yet.
5. **Room-level fire separations can't be read from the model.** Walls carry a single rating. There is no way to say which suites a wall separates (OB_SuiteId is proposed, not in OpenBEP).

6. **The answer keys can't all be scored automatically.** The `expected.probes` rows have no `rule`. Code rows locate the element by `where_has` or by `where`, and zoning rows give no location at all. Most seeded code failures exist only on the IFC route (`routes: ["ifc"]`), so on the native .vim only the corridor rows apply. The quality row for U002 Kitchen is the reverse: it exists only on the native route.
   *Fix:* give each expected row a rule id and one locator field, and list the routes on every row.
7. **Values need converting before comparison.** parameters[] carries yes/no as `false` and numbers in m, m2 and %. The model stores `raw|display`, with lengths in feet. The file should say the unit of each value, as it already does for some.

## Revit 2027 native VIM (found 2026-12-15)

1. **The answer keys' route notes are out of date for 2027.** They skip stairs, railings and smoke alarms on the native route because Revit 2020's VIM export left out stairs and family instances. Vim.Revit 1.5.9.6 in Revit 2027 exports them: the triplex's 2027 native VIM shows handrail-height, guard-openings and both smoke-alarm failures that the keys only expect from the IFC route.
   *Fix:* add `native-2027` (or a Revit-version field) to the keys' routes, so the 2027 native VIM is scored against those rows too.
2. **Revit 2027's VIM export writes every room twice, and windows point at the copy.** Each Room appears as two Vim.Room rows that share one UniqueId but have different Element rows. Windows' and doors' FromRoom/ToRoom point at the second row, and furniture and alarms at the first. So the reader found "no window in this room" for every bedroom, and evaluated every room twice. Revit itself links all windows (triplex 12/12, walk-up 32/32). The one exception is the walk-up's U001 basement hopper, which has no From or To room, only `get_Room`.
   *Fixed for these buildings:* `revit_export_vim.py` now also writes `<vim>.rooms.json` (each window's and door's From, To and Room, by UniqueId). The post-step `node tools/testbuildings/vim_room_fix.js <vim>` empties the duplicate room rows, moves every link to the first row, and gives the hopper its room. After it, bedroom-escape-size gives the seeded results on the native VIM (triplex F3 Bedroom 2 fail, F1 Bedroom 1 pass, F1 Double bedroom missing-info; walk-up U001 fail, U002 pass).
   *Still to do (dashboards thread, `tools/vimflex/BuildingCodeCheck/vim.js`):* dedupe rooms by UniqueId in the reader too, so a VIM exported without the post-step is read correctly. I haven't changed vim.js, because it's shared.
3. **separate-residential-suites now gives results on the native VIM** after the room fix: walk-up Level 3 fail, Level 1 pass, as the key expects.
4. **Fill is 73–80 % of slots** after adding floors and the roof (it was 55–58 %). Counted like the dashboard (`fill_vim.js`): triplex 72.6 % of all OpenBEP slots and 70.4 % of the slots the checks read; walk-up 79.9 % and 81.2 %. Nothing is set yet for door OB_SelfClosing and OB_FireExit, wall Fire Rating, STC and ASTC, smoke-alarm listing and type, stair width and OB_PartOfAnExit, guard infill, or project grade elevation, construction and occupant load. Some of these are deliberate seeded defects; the rest are the build's job before V1.
5. **Smoke alarms on the ceiling were outside every room.** Floor slabs hang below their level, so an alarm 150 mm under the wall top sat inside the slab above, and Revit gave it no room. That happened on triplex floors 1 and 2, and it made smoke-alarms-bedrooms and -hallway fail there spuriously. The builder now lowers each alarm in 50 mm steps until its room contains it. The triplex now shows only the seeded failure (no alarm in the F2 Double bedroom).
6. **The answer keys' exact `where` doesn't match native room labels.** The VIM labels carry the room number ("F3 Bedroom 2 19"). The bedroom-escape-size key items now use `where_has`.
7. **Revit 2027 upgrades every 2020 family on each load,** which shows a progress window for each one. The 17 families the builds use were upgraded once into `testbuildings/families2027/`, with the originals left as they were. `revit_build.py` loads the `families<version>` copy when there is one.
