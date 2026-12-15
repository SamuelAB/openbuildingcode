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

**A rule a computer cannot decide is a rule two inspectors can read differently.** So every "not-automated" result is treated as a bug: either in the code's wording or in our encoding. As those bugs get fixed, "refer" turns into "approve" or "reject", and the human step disappears for that rule.

## What the first rule set shows

The pilot rule set is the [Clear Code](../code.html) rewrite of National Building Code 2020 Part 9 (houses and small buildings): which Part applies, occupant load, exits, corridors and doors, stairs, handrails, guards and bedroom escape windows. It has 45 rules covering 23 articles.

- **25 of the 45 rules have a part a computer cannot decide yet**, and 21 of them can't be checked by a computer at all yet. Examples: "a handrail must be reachable for the whole length of the stair", or a minimum that "drops under beams and ducts in a secondary suite" without saying how the model should show it.
- **The same rules are only valid as written in 6 of the 13 provinces and territories.** Ontario changes 14 of the 23 encoded articles, Quebec 5, Alberta 4 and Saskatchewan 1. British Columbia hasn't been compared yet. Newfoundland and Labrador builds on the 2025 edition and Nunavut on the 2015 edition. One national rule for a stair riser becomes several rules, and a checker has to know which one applies at each address.

## "What applies here"

`https://openbuildingcode.ca/api/v1/applies/{place}.json`

The place is a province or territory code (`ON`) or a town id from [the index](../api/v1/applies/index.json) (`ON-ottawa`). Each file gives:

- `ruleset_stack` and `ruleset_stack_label`: the code layers in order, for example `NBC2020+ON` (National Building Code 2020 as changed by Ontario) or `NBC2020+ON+TOR` (plus a Toronto standard).
- `layers`: national, provincial or territorial, and local, with the edition in force, official links, and how many national articles the province changes.
- `rulesets`: for each machine-readable rule set, `valid_here` is `yes`, `changed-here` (with the article numbers) or `unknown`, and `why`.
- `changed_national_articles` (province files only): the provision numbers the province changes, written as division and number (`B:9.8.4.1.`). We publish numbers only, never code text.

The files are static and allow requests from any website.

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
