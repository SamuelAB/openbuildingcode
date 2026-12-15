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

## Open Building Code

1. **The project page and the OpenBEP register use different names.** `assets/project.js` writes OB_MaxBuildingHeight, OB_MaxStoreys, OB_SideSetback, OB_RearSetback and OB_MaxLotCoverage, plus OB_Latitude and OB_Longitude. The register (`data/openbep/reference.json`) uses OB_HeightMax, OB_StoreysMax, OB_SetbackSide, OB_SetbackRear and OB_LotCoverageMax, and has no latitude or longitude parameters. As a result, a model filled from project.html fails the OpenBEP check, and the zoning checks can't find their facts.
   *Fix:* make project.js write the register's names. PR 14 does this. Until it merges, `sync_obc.py` renames them in the two project files here.
2. **There is no Quebec ruleset.** The QC-montreal stack is NBC2020+QC+MTL, but only the national Part 9 rules are encoded. A Montréal building is therefore checked against rules that Quebec changes. The report should at least say "refer" for the articles Quebec changes.
3. **Montreal zoning isn't connected.** project.html has no zone lookup for Montréal. The City's map (spectrum.montreal.ca) gives the zone number at a point, and the Plateau zone sheets (RU_Zone_XXXX.pdf) give the limits. Neither is open data, so these plans typed the limits by hand.
4. **No rules check zoning.** The answer keys expect zoning checks: uses (dwellings), storeys, coverage and setbacks. No ruleset encodes them yet.
5. **Room-level fire separations can't be read from the model.** Walls carry a single rating. There is no way to say which suites a wall separates (OB_SuiteId is proposed, not in OpenBEP).
