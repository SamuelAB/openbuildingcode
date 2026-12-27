# Automatic code checks: the open format

A building permit check should work like arithmetic: the same design, checked against the same rules, gives the same answer every time, and anyone can redo the math. This page describes two open tools that make that possible in Canada:

1. **"What applies here"**: for every province, territory and 1,494 cities and towns, a machine-readable file that says which code layers apply and whether our encoded rules are valid there as written.
2. **The Open Compliance Report**: one shared format for the result of a check, whoever runs it: a city pre-check, a vendor's AI, or a Revit or IFC (Industry Foundation Classes, the open building model format) checker.

Both are free to use, with no sign-up.

## Why a shared format

Toronto, Ottawa, Kingston, Surrey, Burlington and British Columbia's Building Permit Hub all started automated pre-checks in 2025 and 2026. Each one encodes the same Ontario or British Columbia rules privately, and each writes its results in its own format. None of them can be compared, audited or reused. The National Research Council's 2026 grant for compliance checkers asks for the same thing this format provides: deterministic results, traceable to the code, with "pass", "fail", "information not available" and "uncertain" outcomes.

## How a check is decided

Every rule is checked against the facts of one part of the design (a stair, a guard, a bedroom window). The result is one of five statuses:

| Status | Meaning |
| --- | --- |
| pass | Every measurable requirement is met. Decided by arithmetic alone. |
| fail | At least one measured value is outside the limit. |
| not-applicable | The rule's conditions are false for this part, or a more specific rule replaces it. |
| missing-info | A fact needed to decide is not in the design. |
| not-automated | Part of the rule cannot yet be decided from facts. |

The report then reaches one decision for the whole design:

| Decision | When |
| --- | --- |
| reject | Any result is fail. |
| incomplete | Nothing fails, but a fact is missing. |
| refer | Nothing fails or is missing, but some part needs a person's judgment, or the place changes an article the rules encode. |
| approve | Every applicable rule passed by arithmetic alone. |

A result may also carry `site_checks`: points about how something is built or installed, such as "the alarm is installed to the maker's instructions". No drawing shows them, so they do not change the result. An inspector confirms them on site, as today. They are kept apart from "not-automated" on purpose: a point checked on site is not an unclear rule.

Three things can stop a computer from deciding, and the report tells them apart: the design lacks a fact ("missing-info": add the fact), the point belongs to the site inspection (`site_checks`), or the code's own words can be read two ways ("not-automated": fix the code).

**A rule a computer cannot decide is a rule two inspectors can read differently.** So every "not-automated" result is treated as a bug: either in the code's wording or in our encoding. As those bugs get fixed, "refer" turns into "approve" or "reject", and the human step disappears for that rule.

## What the first rule set shows

The pilot rule set is the [Clear Code](../code.html) rewrite of National Building Code 2020 Part 9 (houses and small buildings): which Part applies, occupant load, exits, corridors and doors, stairs, handrails, guards and bedroom escape windows. It has 45 rules covering 23 articles.

- **25 of the 45 rules have a part a computer cannot decide yet**, and 21 of them can't be checked by a computer at all yet. Examples: "a handrail must be reachable for the whole length of the stair", or a minimum that "drops under beams and ducts in a secondary suite" without saying how the model should show it.
- **One national rule becomes several rules.** Of the 100 rules the house checker runs, British Columbia changes what 17 of them test, Quebec 10 and Nunavut (on the 2015 edition) 14. Ontario changes the Articles under 67 of them, and its text is only handed out by email, so we cannot read it yet. A checker has to know which version applies where; the overlays in `data/code/overlays/` hold that.

## "What applies here"

`https://openbuildingcode.ca/api/v1/applies/{place}.json`

The place is a province or territory code (`ON`) or a town id from [the index](../api/v1/applies/index.json) (`ON-ottawa`). Each file gives:

- `ruleset_stack` and `ruleset_stack_label`: the code layers in order, for example `NBC2020+ON` (National Building Code 2020 as changed by Ontario) or `NBC2020+ON+TOR` (plus a Toronto standard).
- `layers`: national, provincial or territorial, and local, with the edition in force, official links, and how many national articles the province changes.
- `rulesets`: for each machine-readable rule set, `valid_here` is `yes`, `changed-here` (with the article numbers) or `unknown`, and `why`. `overlays` and `checked_here` are described under the three layers below.
- `changed_national_articles` (province files only): the provision numbers the province changes, written as division and number (`B:9.8.4.1.`). We publish numbers only, never code text.

The files are static and allow requests from any website.

## Three layers: national, provincial, local

A house answers to three layers of rules, and the checker tests each one at its own value.

1. **National.** The rule file (`data/code/nbc2020-part9.json`) encodes the national text.
2. **Provincial or territorial.** An overlay file, `data/code/overlays/{PLACE}.json`, says what one province, territory, code edition or own-code city does to those rules. `engine.localize(doc, overlays)` applies overlays in order (edition, then province or territory, then city) and returns the rules as they read at that place.
3. **Local.** A town's construction by-law is its own small rule file, `api/v1/local/{place}.json`, checked as a second rule set.

Each place file under `api/v1/applies/` lists its `overlays`, a `local` entry when a by-law file exists, and `checked_here`: how many of the checker's rules use local values, were confirmed the same, are left out, or sit on a changed Article nobody has read yet. `api/v1/applies/layers.json` gives the same picture for the whole country in one small file.

### Overlay file

```json
{
  "place": "BC", "level": "provincial", "code": "BCBC 2024",
  "title": "British Columbia Building Code 2024", "source_url": "https://…", "read": "2026-12-24",
  "rules": [
    { "op": "replace", "id": "ceiling-heights-suites", "why": "One plain sentence on what changed.",
      "set": { "require": [{ "fact": "ceiling_height", "min": 2100 }], "source": { "article": "9.5.3.1." } } },
    { "op": "add", "why": "…", "rule": { "id": "bc-…", "title": "…", "applies_to": ["hallway"], "require": [] } },
    { "op": "remove", "id": "stair-spiral", "why": "This place did not adopt the Article." }
  ],
  "same": [{ "article": "B:9.8.2.1.", "rules": ["stair-width-in-home"], "why": "Only cross-references changed." }],
  "open": [{ "article": "B:9.10.9.16.", "rules": ["separate-secondary-suite"], "why": "Not read yet." }],
  "facts": {}
}
```

- `replace` keeps the national rule and sets only the fields that differ. `add` is a rule only this place has. `remove` drops a national rule the place did not adopt.
- `same` records that the place changed the Article but not what these rules test. Without `rules`, it covers every rule on the Article.
- `open` lists what is known to differ and is not encoded yet. Those results stay tested at the national value and carry `source.amended_here`.
- `facts` declares any fact name the overlay's rules use that the national rules do not.

Every result from a rule an overlay touched carries `layer`: `{ "level": "provincial", "place": "BC", "code": "BCBC 2024", "how": "replaced" | "added" | "same", "why": "…" }`. A result with a layer is never marked `amended_here`.

### Local rule file

```json
{
  "api": "local/1", "place": { "id": "QC-…", "name": "…", "province": "QC" },
  "bylaw": { "title": "…", "url": "https://…", "read": "full", "adopted": "2020" },
  "code": { "v": "Which code the by-law names, in one sentence.", "art": "2.1" },
  "ruleset": { "id": "local/QC-…", "title": "…", "code": "By-law 1234", "rules": [] },
  "paper": [{ "subject": "backwater-valve", "name": "Backwater valve", "v": "…", "art": "3.2" }]
}
```

`ruleset.rules` are ordinary rules with `layer.level` set to `local`. `paper` lists the by-law's other rules, about the site, the paperwork or the work, which a model cannot show. A rule taken from a summary that no person has confirmed carries `advisory: "unconfirmed"`. A design that falls short of an advisory rule is referred to a person, never rejected: when a sample of summaries was read a second time, about one in three had an error.

## The report format

The JSON Schema is at [schema/compliance-report.v1.json](../schema/compliance-report.v1.json). A complete example, a house in Winnipeg with one failing stair riser, is at [data/examples/compliance-report-example.json](../data/examples/compliance-report-example.json). In short:

```json
{
  "format": "open-compliance-report/1",
  "id": "sha256:…",
  "place": { "id": "MB-winnipeg", "ruleset_stack": "NBC2020+MB" },
  "rulesets": [{ "id": "clear-code/nbc2020-part9", "valid_here": "yes", "digest": "sha256:…" }],
  "elements": [{ "id": "2Hk$9xQ1v0wPZ3b6mT1aAq", "kind": "stair", "facts": { "rise": 208, "run": 255 } }],
  "results": [{
    "rule": "rise-private", "element": "2Hk$9xQ1v0wPZ3b6mT1aAq", "status": "fail",
    "source": { "code": "NBC 2020", "provision": "9.8.4.1.(1)" },
    "checks": [{ "fact": "rise", "test": "max", "required": 200, "actual": 208, "unit": "mm", "ok": false }]
  }],
  "decision": { "outcome": "reject", "reason": "1 rule check failed." }
}
```

Three rules make a report trustworthy without trusting whoever made it:

1. **Repeatable.** `id` is a SHA-256 hash of the place, the exact rule files (each pinned by its own hash) and the design facts. The same id must always mean the same results.
2. **Traceable.** Every result names the code and the provision number it comes from, and flags when the place amends that provision.
3. **Checkable by hand.** Every comparison is written out (fact, limit, actual value, unit), so a homeowner, a designer or a judge can redo it.

Element ids should be the IFC GlobalId when the facts come from a building model, so a result points to the exact object in Revit or any other building-model tool.

## Run it

The reference engine is [assets/engine.js](../assets/engine.js): about 200 lines, no dependencies, and it runs in a browser or in Node. It reads rule files in the Clear Code format and writes this report.

```js
const engine = require('./assets/engine.js');
const report = await engine.check({ place, rulesets: [{ id, doc: rulesJson, valid_here }], elements });
```

`tools/make_example_report.js` builds the example above, and `tools/build_applies.py` rebuilds the "what applies here" files from this site's data.

**Try it on a house model:** [Check a house in a second](../check.html) reads an IFC file in the browser with [assets/ifc.js](../assets/ifc.js), runs this engine and shows the report, with a floor plan of every storey. Two sample models are built by `tools/make_sample_ifc.py`.

## What comes next

- Read facts straight from an IFC model export: started with stairs, guards, smoke alarms and bedroom windows ([Check a house](../check.html)). Next: doors, exits and fire separations.
- Encode the provincial versions of the stair articles, starting with Ontario, so `changed-here` turns into a rule set of its own.
- Invite the cities and vendors running pre-checks to publish their results in this format.

## Project parameters a model should carry

Some facts belong to the whole project, not to one stair or door. Most models leave them out, so the checker has to work them out or ask. We propose these as project parameters, named as in the [OpenBEP register](../openbep.html) (tools/test_project_names.js checks that Start a project writes only register names) and by OpenBEP's rules (`OB_` prefix, the unit carried by the data type). [Start a project](../project.html) fills them in from an address and a few questions, and writes them into a Revit or IFC model. In Revit they are Project Information parameters; in an IFC file they are properties on the building, the site or the project, in any property set.

"Reads it today" means the [house checker](../check.html) uses the parameter when a model has it.

| Parameter | Type | What it is | Can be filled automatically from | Reads it today |
|---|---|---|---|---|
| `Project Address` (Revit built-in) | text | Street address of the site | Typed once by the designer | yes (shown) |
| `OB_Site_Municipality` | text | City or town that issues the permit | The address | yes (sets the place) |
| `OB_Site_Region` | text | Province or territory, name or two-letter code | The address | yes (sets the place) |
| Site location (Revit built-in, Manage > Location) | latitude, longitude | Where the site is. Not an OpenBEP parameter: Revit and IFC (`IfcSite.RefLatitude`) already hold it | The address | no |
| `OB_Code_Applicable` | text | The code in force, for example "NBC 2020 as adopted by New Brunswick" | The place, from this site's "what applies here" files | no |
| `OB_Code_Part` | text | "Part 9" (houses and small buildings) or "Part 3" | Occupancy, building area and storeys | no (worked out) |
| `OB_Code_MajorOccupancy` | text | Major occupancy group, for example "C" | Room names | yes |
| `OB_Building_Area` | number | Footprint: the largest area inside the outside walls, above ground | The model's outside walls | yes |
| `OB_Building_StoreysAboveGrade` | whole number | Building height in storeys | The model's levels and the ground level | yes |
| `OB_Site_GradeElevation` | number | Height of the ground at the building | A level named Grade, or the site surface | no (reads a level named Grade) |
| `OB_Building_DwellingUnits` | whole number | Homes in the building | Kitchens, or spaces named Unit 1, Unit 2 | yes |
| `OB_Building_SecondarySuite` | yes/no | One of the homes is a secondary suite | No: the designer declares it | yes |
| `OB_Code_Sprinklered` | yes/no | Sprinklers throughout | Sprinkler heads in the model | yes |
| `OB_Assembly_CombustibleConstruction` | yes/no | The structure is wood or another combustible material | Wall and floor types | no |
| `OB_Room_OccupantLoad` | number | People the building is designed for | Two per bedroom in homes | no (worked out) |
| `OB_Building_SmokeAlarmsModelled` | yes/no | The model shows every smoke alarm, so "none found" means none | No: the designer declares it | yes |
| `OB_Zoning_Zone` | text | Zoning zone of the lot | The address, from the city's zoning map | yes (shown) |
| `OB_Zoning_Uses` | text | Uses the zone allows, as written, for example "H.2-4" in Montréal | The zone | yes (zoning rules) |
| `OB_Zoning_DwellingUnitsMin`, `OB_Zoning_DwellingUnitsMax` | whole number | Fewest and most homes the zone allows | The zone (in Montréal, from `OB_Zoning_Uses`) | yes (zoning rules) |
| `OB_Zoning_Bylaw` | text | Name and number of the zoning by-law | The address | no |
| `OB_Zoning_HeightMax` | number | Height the zone allows | The zone | yes (zoning rules) |
| `OB_Building_Height` | number | Height of the building as the by-law measures it | The model's roof level | yes (zoning rules) |
| `OB_Zoning_StoreysMin`, `OB_Zoning_StoreysMax` | whole number | Fewest and most storeys the zone allows | The zone | yes (zoning rules) |
| `OB_Zoning_SetbackFront`, `OB_Zoning_SetbackSide`, `OB_Zoning_SetbackRear` | number | Distance the zone keeps between the building and each lot line | The zone | yes (zoning rules; the building's own distances are checked on the site plan) |
| `OB_Zoning_LotCoverageMin`, `OB_Zoning_LotCoverageMax` | number | Share of the lot a building must and may cover | The zone | yes (zoning rules) |
| `OB_Site_Area` (OpenBEP) | area | Area of the lot, for lot coverage | The city's parcel map, or a survey | yes (zoning rules) |
| `OB_Site_FireStationDriveTime` | number | Drive time from the nearest fire station, in minutes | The address | yes (fire spread) |
| `OB_ExteriorWall_LimitingDistance` | number | Shortest distance from an outside wall to the lot line it faces. It sets how many windows that wall may have. | Lot lines drawn in the model | no |

The zoning rows repeat what the [address lookup](ZONING.html) already returns, so a design program could fill them in from the address alone. The rows that only the designer can declare are few: the address, whether there is a secondary suite, and whether the smoke alarms are drawn.
