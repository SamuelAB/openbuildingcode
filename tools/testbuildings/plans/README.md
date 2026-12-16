# Compliance plans for the Montreal test buildings

Each building has two plans. Together they define what "compliant" means for that building, and VIM Flex ingests them.

| File | What it is | Top-level keys |
|---|---|---|
| `mtl_<b>.openbep.json` | OpenBEP BEP Builder project file. Open it in openbep.com/app/bep-builder.html with "Open a project file". | example, project, opts (BIM uses), elUse (element types), ms (milestone dates), people, firms, ... |
| `OpenBEP-requirements-mtl_<b>.json` | The Builder's requirement file: what each element type must carry at each milestone. Exported by the Builder itself (Builder 0.84). | format, plan, milestones, elementTypes[].requiredAt / requirements[], requirementGroups, modelRules |
| `OpenBEP-mtl_<b>.ids`, `OpenBEP-mtl_<b>-revit.ids` | The same requirements as IDS (buildingSMART), in two versions: one for IFC property sets and one using Revit parameter names. | IDS XML |
| `mtl_<b>.obc-project.json` | Open Building Code project file, in the format `openbep-project/1` (the format project.html downloads). It holds the site, the zone rules, the ruleset stack, the targets, and the answer key. | format, site (lot, zoning), ruleset, targets, parameters[], expected {code, quality, zoning, probes} |

`<b>` is `triplex` (4389 rue Marquette, zone 0443) or `walkup` (4365 rue Fabre, zone 0390). The projects are fictional; the lots are real.

Target: OpenBEP parameters filled at 90 to 95 % at milestone `final90`. Every seeded code, zoning and parameter problem is listed under `expected`.

How these files were made, from a cloud session with the openbep repository cloned next to this one:

1. `make_plans.py` writes the two plans from the Montréal library example.
2. `export_req.js` loads each plan into the Builder with Playwright, then downloads the requirement file and both IDS files.
3. `make_obc.js` runs `assets/project.js` `build()` to make the Open Building Code project files.
4. `sync_obc.py` renames the zoning parameters to the register names the models carry (OB_Zoning_HeightMax, OB_Zoning_SetbackSide, ...), adds PR 14's minimums and copies the lot polygon from the spec. Run it after `make_obc.js`.

The two files VIM Flex ingests for testing are `OpenBEP-requirements-mtl_<b>.json` (the OpenBEP plan) and `mtl_<b>.obc-project.json` (the Open Building Code plan).

The paths inside these scripts are absolute, so adjust them before running.

Gaps found while making these files are listed in GAPS.md.
