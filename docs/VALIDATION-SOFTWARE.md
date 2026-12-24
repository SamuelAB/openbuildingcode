# Our own validation software

Plan and status, first written December 15, 2026, status updated December 24, 2026. The goal: every goal on [Prove it](../prove.html) gets a check or a simulation that reads a building model, so a designer can show a design is at least as safe as the code's own design. We write our own where the method is simple and what exists is costly, old, or doesn't read a model.

## How it fits together

| Where | What runs there | Why |
|---|---|---|
| **The browser** (pages on this site) | Every check that can: fire spread to neighbours, fire-resistance ratings, stairs and guards, wheelchair access and falls, travel distance, smoke alarm timing | Nothing to install. The model never leaves the visitor's computer. VIM and IFC files are read directly. |
| **A VIM plugin** (.NET, using VIM's open-source [vim-format](https://github.com/vimaec/vim-format) library) | The same JavaScript checks, plus what can't run in a browser: smoke spread with CFAST (Fortran), later moisture and energy runs | Heavy or native engines. Writes the same report format as the web pages. |
| **Revit** | Nothing is computed in Revit. Export a VIM with VIM's free exporter and open it on the site or in the VIM plugin. A small add-in that colours elements in Revit from our report can come later. | Revit is one way to make the model among several. One engine, not one per program. |

**One engine.** Each check is one plain JavaScript file in `assets/`, with no dependencies: [spatial.js](../assets/spatial.js) (fire spread to neighbours), [firerating.js](../assets/firerating.js) (Appendix D), [engine.js](../assets/engine.js) (rule checks), [walk3d.js](../assets/walk3d.js) (walk-through). The browser loads them as scripts. Node loads them with `require` for tests. .NET runs them unchanged through [Jint](https://github.com/sebastienros/jint), a JavaScript interpreter written in C# that also runs on .NET Framework 4.8 (Revit 2024 and older). `tools/dotnet/ProofHost` proves it: it runs the full Node test file inside .NET and gets the same 94 results.

## Ranking

Order = how simple the method is, how big the gap in the market, and how much harm the goal covers.

| # | Check | Method | What exists | Runs in | Status |
|---|---|---|---|---|---|
| 1 | Fire spread to the house next door | Table 9.10.15.4. and a radiation (configuration factor) calculation | Web calculators where the wall's numbers are typed by hand; none we found reads a model | Browser | **Built**, [fire.html](../fire.html#neighbours) |
| 2 | Fire-resistance ratings from layers | Appendix D component additive method (Tables D-2.3.4.-A to -G) | Done by hand from the tables; none we found reads a model's layers | Browser | **Built**, [fire.html](../fire.html#ratings) |
| 3 | Stairs, guards, windows, alarms | Measurements against limits | Commercial rule checkers | Browser | Built, [check.html](../check.html) |
| 4 | Wheelchair access and falls | Shortest paths on a walkable grid | Commercial checkers test widths one by one | Browser | Built, [walk.html](../walk.html) |
| 5 | Travel distance to exits | Shortest paths on the same grid | Measured by hand, or full evacuation software | Browser | Built, [walk.html](../walk.html#travel) |
| 6 | Smoke alarm timing | Published ceiling-jet correlations | Old free programs with no model input | Browser | Built, [walk.html](../walk.html#alarms) |
| 7 | Smoke spread | CFAST zone model (NIST, public domain, validated) | CFAST is free, but has no model import | VIM plugin or server | Recorded runs of one sample house, [smoke.html](../smoke.html). Running it on a model you upload is planned |
| 8 | Moisture in walls | The code's resistance ratio (Table 9.25.5.2.) and a steady-state dew point; year-long simulation next | Commercial (WUFI) | Browser; year-long simulation in a VIM plugin or server | Code check built, [moisture.html](../moisture.html) |

Left out: energy (HOT2000, ASHRAE 140), structure (structural software) and sound between homes (soundPATHS), which existing tools already prove.

## What was checked

- **Table 9.10.15.4.:** all 60 printed cells, the lesser-column rule and the optional interpolation of Note A-9.10.15.4.(2), Figure A-9.10.15.4.(2)-C worked through portion by portion, Clause (1)(c) (distance squared), doubling for sprinklers, halving for slow fire department response, and the 50 % rule for single openings within 2 m.
- **Radiation:** with the values in the National Research Council's 2025 summary of how the tables were made (178 kW/m² from openings, a mirror building across the property line, a 1.83 m flame front, 12.5 kW/m² critical flux), glazing at the table's limits gives a median of 11.3 kW/m² at the mirror building over 104 cases (6.2 to 14.1). The method reproduces the table's basis, so it can serve as the "as well as" comparison for an alternative solution.
- **Appendix D:** 20 hand-worked assemblies (walls, floors, roofs; loadbearing or not; channels, insulation, concrete topping, the 90 min cap).
- **Two code bugs found on the way:** [CA-410](../bugs.html#CA-410) (the code's worked example reads the wrong row of the table) and [CA-411](../bugs.html#CA-411) (15.9 mm Type X on non-loadbearing wood walls has no value).
- **Real models:** the Wolford Residence (VIM, Revit 2025) and the buildingSMART Duplex (IFC) run in about 1.5 s per side in the browser. Neither model marks any gypsum board as Type X, so neither gets an Appendix D rating: the model, not the method, is the gap.

## What the model must say (OpenBEP)

Read today: material layer names (Revit compound structures in VIM, IfcMaterialLayerSet in IFC), Revit's Structural and Structural Usage, Function (exterior or interior), Fire Rating.

Proposed for OpenBEP:

- `OB_Wall_FramingSpacing`, `OB_Floor_FramingSpacing`, `OB_Roof_FramingSpacing` (mm), on wall, floor and roof types. Without it, 600 mm is assumed. The older `OB_FramingSpacing` is still read.
- Revit's built-in Structural / Structural Usage on walls (OpenBEP's Part 9 code review now asks for it). Revit's default "Non-bearing" is rarely set on purpose, so it is read as unknown. The older `OB_LoadBearing` (yes/no) is still read.
- `OB_Element_FireResistanceRating_min` (min), declared, to compare with the calculated value.
- `OB_Door_GlazingArea` (m²), on doors.
- "Type X" in gypsum board material names, or `OB_Wall_GypsumType` / `OB_Floor_GypsumType` / `OB_Ceiling_GypsumType` (Type X or Type C) on the type.
- A property line in the model (Revit property lines are not in VIM exports yet). Until then it is placed on the plan.
- From the project: `OB_Code_Sprinklered` and `OB_Site_FireStationDriveTime`, used for Sentence 9.10.15.4.(7) and Article 9.10.15.3.

## What still needs a test in Revit or VIM

- **A VIM file exported from Revit with Type X layers, property lines and OpenBEP parameters.** The VIM reader is tested on the Wolford Residence only. Sam's sample house has no layers.
- **A VIM plugin host.** The Jint bridge is tested in .NET 8 on Linux. Running it inside VIM's desktop tools, and on .NET Framework 4.8, still needs a test.
- **A Revit add-in to colour elements from the report.** Not built: it needs Revit to test, and VIM export plus the web page covers the checks today.

## Run it

- Tests: `node tools/test_proof_tools.js`
- The same tests in .NET: `cd tools/dotnet/ProofHost && dotnet run -- test`
- One assembly or one face from .NET: `dotnet run -- rate assembly.json`, `dotnet run -- face face.json`

## Travel distance and smoke alarm timing (added December 15, 2026)

Both run on the walk-through's map of the model (`assets/walk3d.js`), in the browser, in Node and in .NET (Jint), with the same hand checks (`tools/test_travel.js`, `tools/test_smokealarm.js`; `dotnet run -- test` runs all three test files).

**Travel distance** (`assets/travel.js`). From every place a person can stand, the shortest walking route to the nearest exit: a door to the outside, or, when the option is ticked, an enclosed exit stair. Stairs count the walking line plus the rise. Per floor it reports the farthest point and its room against Sentence 9.9.8.2.(1) (30 m; 40 m for business and personal services; 45 m sprinklered). In homes it counts the storeys to a level with a door outside (Article 9.9.9.1.), treating landings and split levels less than 1.8 m apart as one storey. Floor the walkers cannot reach is reported as a model problem, not a failure.

**Smoke alarm timing** (`assets/smokealarm.js`). A t-squared fire (slow, medium, fast or ultra-fast) starts at the place in each room farthest from every alarm. The ceiling jet is computed with the correlations NIST's DETACT-T2 uses (Evans and Stroup, NBSIR 85-3167, 1985), and a smoke alarm sounds when the gas under the ceiling is 13 °C warmer than the room (the same report, section 4). The engine reproduces the report's worked example: 297.82 s against DETACT-T2's printed 297.88 s, and 1 038 kW. To get there, the plume arrival time has to be counted twice, as the scanned program listing does; the equations exactly as printed give 276.7 s. The report says the program matches the NFPA tables within 7.5 %, so either reading is within the method's stated accuracy. The page uses the printed equations, which give the earlier time.

Limits, stated on the page: the method is for flaming fires under a ceiling. For alarms in another room, the ceiling jet is followed along the route through open doors, so the time is an early estimate, because door heads hold smoke back. The CFAST simulation gives the firm number; it is recorded for one sample house on [Smoke and escape](../smoke.html) and does not yet run on a model you upload. The placement rules of Sentence 9.10.19.3.(1) (every storey, every bedroom, the hallway outside the bedrooms) are checked from the model. Interconnection (9.10.19.5.) is assumed unless the model says otherwise.

## Moisture in walls (added December 15, 2026)

`assets/moisture.js` reads each exterior wall type's layers, using the same readers as the fire-resistance ratings (Revit compound structures in VIM, `IfcMaterialLayerSet` in IFC). It checks Article 9.25.5.2. for the place picked from Table C-2 (672 places: heating degree-days and the January design temperature, in `data/climate-c2.json`).

Every sheet or panel layer that stops air and vapour (Article 9.25.5.1.) must meet one of three conditions:
- it sits on the warm face;
- it sits outboard of a vented air space;
- the ratio of outboard to inboard thermal resistance is at least the value Table 9.25.5.2. gives for those degree-days.

Two exemptions apply: wood sheathing up to 12.5 mm, and boards of at least 30 ng/(Pa·s·m²) and RSI 0.7 below 6 000 degree-days. Layer values come from Tables A-9.36.2.4.(1)-D and A-9.25.5.1.(1). The engine reproduces the four worked examples in Note A-9.25.5.2.: ratios 0.44, 0.28, 0.25 and 0.16 (`tools/test_moisture.js`, 21 checks, also run in .NET).

For information, the page also draws the temperature and the dew point through each wall on the coldest design day (steady-state Glaser). The code's table rests on season-long averages, so a dew point inside the wall on that day is shown as a warning, not a failure.

Two assumptions are shown dashed and stated in words:
- When the model draws the studs but not the batts, the cavity is taken to be full of batts.
- When the model draws no vapour barrier, one is placed on the warm side of the insulation, as Article 9.25.4.1. requires. This is skipped when the innermost insulation is itself vapour-tight.

Revit's 12.7 mm (1/2 inch) plywood is read as the Canadian 12.5 mm panel.

