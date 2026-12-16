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

13. **"TBD" counts as a real value in the requirement file.** placeholders.always matches tbc and tba but not tbd, so "TBD" passes 21 requirements, for example every type_name and material, whose own placeholders have no TBD either. Found by the ComplianceDashboards thread.
   *Fix:* add tbd to placeholders.always.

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
4. **Fill is now 89.7 % (triplex) and 91.7 % (walk-up) of slots** (it was 73–80 %, and 55–58 % before floors and the roof). Counted like the dashboard (`fill_vim.js`): triplex 89.7 % of all OpenBEP slots (612/682) and 81.1 % of the slots the checks read; walk-up 91.7 % (1300/1418) and 85.1 %. `montreal_gen.py` `more_values()` now binds and fills: wall OB_CombustibleConstruction, window OB_EgressWindow (bedrooms yes), door OB_ClearOpeningWidth (= OB_ClearWidth), smoke-alarm OB_ListingCertification (CAN/ULC-S531), OB_DetectorType (Smoke-Photoelectric) and OB_PowerSource (120 V), stair OB_PartOfAnExit, railing OB_InfillType (Horizontal rails) and OB_Climbable (yes), and project OB_SmokeAlarmsModelled, OB_SecondarySuite (no) and OB_GradeElevation (-150 mm); on the triplex also door OB_SelfClosing and OB_FireExit, and sleeping-room OB_OccupantLoad. The values match the model: both buildings' stair railings are Revit's "900mm Pipe" type (horizontal pipe rails, a baluster every 1000 mm), so they are climbable. All four checks still give the seeded results (`check_vim.js --all`, native and IFC).
   *Left empty on purpose:* wall Fire Rating (it would decide the walk-up's seeded separation fail), the walk-up's OB_Headroom and OB_InfillMaxOpening (a true value for the pipe rails would add a guard failure that isn't seeded), and the seeded defects (triplex OB_DwellingUnits near-miss, walk-up OB_Sprinklered wrong GUID, and so on).
   *Can't be filled:* stair "Actual Run Width" belongs to Stair Runs, not the Stair, so the stair slot stays empty. The smoke alarms' "Export to IFC As / IFC Predefined Type" slot never matches a Revit 2027 parameter name.
5. **Smoke alarms on the ceiling were outside every room.** Floor slabs hang below their level, so an alarm 150 mm under the wall top sat inside the slab above, and Revit gave it no room. That happened on triplex floors 1 and 2, and it made smoke-alarms-bedrooms and -hallway fail there spuriously. The builder now lowers each alarm in 50 mm steps until its room contains it. The triplex now shows only the seeded failure (no alarm in the F2 Double bedroom).
6. **The answer keys' exact `where` doesn't match native room labels.** The VIM labels carry the room number ("F3 Bedroom 2 19"). The bedroom-escape-size key items now use `where_has`.
7. **Revit 2027 upgrades every 2020 family on each load,** which shows a progress window for each one. The 17 families the builds use were upgraded once into `testbuildings/families2027/`, with the originals left as they were. `revit_build.py` loads the `families<version>` copy when there is one.
8. **Every Text and Integer parameter is flagged "wrong data type" in a Revit export (dashboards thread, `paramquality.js`).** Revit 2027's VIM stores data types as Forge spec ids: `autodesk.spec:spec.string-2.0.0` for text, `autodesk.spec:spec.int64-2.0.0` for integers, `autodesk.spec:spec.bool-1.0.0`, `autodesk.spec.aec:length-2.0.1`, `autodesk.spec.aec:number-2.0.0`. The TEXT pattern `^(text|string|multilinetext|url)$` is anchored, and INTEGER looks for "integer", so both miss: OB_MajorOccupancy, OB_RoomUse, OB_StoreysMax and the new OB_DetectorType, OB_InfillType, OB_ListingCertification and OB_PowerSource are all reported wrong-type although they are bound as Text and Integer. Yes/No, Length, Area and Number are matched correctly. The header comment already says the mapping wasn't checked against a Revit export; this is that check.
   *Fix:* drop the anchors for TEXT (match `string|text|url`) and let INTEGER match `int`. I haven't changed paramquality.js, because it's shared.
9. **Other dashboard counting notes.** `presence.js` counts one extra empty element in each group (21/22 doors, 12/13 windows, 11/12 alarms in a building that has 21, 12 and 11), which costs about a point of fill. The register's OB_PowerSource categories don't include Fire Alarm Devices, although smoke alarms are what it describes. On the walk-up, OB_SelfClosing and OB_FireExit are bound to door instances while the register binds them to types (left as it was).

## Dated versions V1–V5 (found 2026-12-16)

`python versions.py all` rebuilds both buildings' V1–V5 in Revit 2027, each version opened from the one before, so element ids carry over. No id changed between versions in either building. For each version it exports the VIM, runs `check_vim.js --all` and `fill_vim.js`, and merges the results into `testbuildings/2027/versions-summary.json`. Every version of both buildings finds everything its answer key expects.

| | V1 | V2 | V3 | V4 | V5 |
|---|---|---|---|---|---|
| triplex fill | 56.0 % | 71.3 % | 83.6 % | 89.7 % | 89.5 % |
| walk-up fill | 58.2 % | 77.8 % | 86.5 % | 91.7 % | 91.7 % |

1. **Fill stops at about 90 % (triplex) and 92 % (walk-up), short of the 93–95 % targets for V4–V5.** What is left is empty on purpose or can't be filled:
   - Wall Fire Rating is left empty. A value would decide the walk-up's seeded separation failure (Revit 2027 section, item 4), and no rating is known for these walls, so none is made up. On the triplex this is 0/48 slots. The triplex's V5 light-well walls add 6 more empty slots, which is why V5 is a little below V4.
   - The smoke-alarm IFC slot never matches (0/13).
   - The stair's Actual Run Width can't be set.
   - OB_DwellingUnits is left empty on purpose: it is the triplex's seeded near-miss.
   - `presence.js` counts each family type as an element (item 9).
2. **`fill_vim.js` counts unset numbers and Yes/No values ("0|") as filled,** as the dashboard does. So deferring a parameter means unbinding it, not leaving it blank.
3. **With no smoke alarms modelled (V1), the smoke-alarm rules return fail or not-applicable, not missing-info:** smoke-alarms-bedrooms fails and smoke-alarms-linked is not-applicable. If "no alarms in the model" should mean "missing information", the checker would have to treat it so.
4. **With no wall flagged OB_FireCompartmentBoundary (walk-up V1), separate-residential-suites gives no result at all,** only a reader warning. A dashboard comparing versions sees the rule appear from nowhere in V2 instead of moving from missing-info to a result.
5. **The VIM Flex workflows were not run per version.** The vim-flex MCP server timed out on every connect (CONNECT_TIMEOUT) in this session. The per-version results come from `check_vim.js` and `fill_vim.js` only.
6. **Uploading to the VIM server:** done 2026-12-16 with a personal access token through `vim_server_upload.py` (see VIM_SERVER.md). The walk-up pilot has v1–v5, plus a duplicate v6. The Revit exporter route would still need a sign-in. Post-rename uploads wait for the OpenBEP v0.85 RENAME table.

## VIM Flex workflows (found 2026-12-16, walk-up V5 loaded locally in Flex 1.5.9.6)
- BuildingCodeCheck and ComplianceDashboards both stop with "The check could not run: Cannot read properties of undefined (reading 'digest')" and the header shows "no model". The cause is in engine.js `sha256()`: it falls through to `crypto.subtle.digest`, but `crypto.subtle` is undefined in Flex's workflow webview (not a secure context). It needs a pure-JS SHA-256 fallback. These dashboards belong to the dashboard thread; I didn't change them.
- Flex "Import…" rejects a raw `.vxwf` ("file is not a readable workflow package"). Copying the workflow folder into the user Workflows folder and pressing Refresh works.
- I found no visible way to open a VIM from the VIM server inside Flex; I used the local file.

### Re-run with the crypto.subtle fix (593e31d, 2026-12-16)
Both workflows now run on walk-up V5. Screenshots are in `testbuildings/pictures/flex/`.
- **Building code check:** does not comply. 16 fail, 79 missing info, 123 pass, 2 not automated, 5360 not applicable; 62 rules, 292 ms. It notes 47 rooms written twice in the Revit 2027 VIM, and 1 of 49 rooms with no OB_RoomUse or OB_SleepingRoom.
- **Compliance dashboards, plan mtl_walkup · 4365-4375, Final design 90 %:**
  - OpenBEP fill is 40 % (1699 of 4245 values), 0 of 13 element types at 90 %, 112 gaps. Choosing the triplex plan gives the same figures.
  - The answer key finds 6 of 7. The miss is public corridor width on Corridor 3: expected fail, got not-applicable.
- **Dashboard issues seen (left alone, since the dashboards belong to the other thread):**
  1. Zoning lot coverage reads **732 %** of the lot (the zone allows 30–70 %). That is impossible, so it looks like a units or area-sum bug, perhaps ft² against m², or every floor's area summed.
  2. "Project values: plan vs model" shows 0 match and 27 missing. Every OB_ project value shows as "not in the model", yet Building code check reads Project and building 11/11. The dashboard seems to look for project parameters somewhere the Revit 2027 VIM doesn't put them.
  3. The Versions tab shows 0 of 5 checked even with V5 open. The open model isn't matched to a version in versions.json.
  4. Dashboard fill (40 %) is far below `fill_vim.js` (91.7 % for V5) on the same model. They don't use the same requirement set or the same milestone.
- To restore the old installs, delete the new `BuildingCodeCheck` and `ComplianceDashboards` folders in `%LOCALAPPDATA%\VIM\VIM Flex\Workflows\`, then rename the `.bak-2026-12-16` folders back.
