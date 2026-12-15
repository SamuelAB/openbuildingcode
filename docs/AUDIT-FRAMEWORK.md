# Audit framework: reading the building code like source code

The idea: a building code is a program that a country "runs" on every building. Like any large codebase maintained by many teams over decades, it has bugs. This project logs them the way a software team would, one issue per bug, with evidence, severity and a proposed patch.

## 1. What is in scope

| Layer | What it is | Examples |
|---|---|---|
| National model codes | Written by the Canadian Board for Harmonized Construction Codes (CBHCC), published by NRC. Not law until adopted. | NBC, NFC, NPC, NECB (2025 editions released Dec 22, 2025) |
| Provincial/territorial codes | The actual law. Either adopt the national code with modifications, or publish their own. | Ontario Building Code (O. Reg. 163/24), Quebec Code de construction, BC Building Code, NBC Alberta Edition |
| Municipal layer | Charter cities and local by-laws, step codes, permit practice. | Vancouver Building By-law, BC Energy Step Code levels, Toronto Green Standard, Quebec small-residential by-laws |
| Incorporated standards | Third-party documents the codes make mandatory by reference. | CSA (incl. Canadian Electrical Code C22.1), ULC, ASTM, NFPA |
| Process | How codes are written, costed, adopted, interpreted. | CFTA Reconciliation Agreement, CBHCC committees, alternative-solution approvals |

## 2. Bug categories

| Category | Software analogy | Test question |
|---|---|---|
| `access` | Closed-source dependency | Can a citizen read every rule that binds them, for free? |
| `format` | No API | Is there a structured, linkable, machine-readable version with a clear licence? |
| `fragmentation` | Forked codebase | Does the same building get different rules across a border, without a documented reason? |
| `lag` | Running an unsupported version | How many years between national publication and local enforcement? |
| `layering` | Monkey-patching | Are there local rules stacked on top that are not visible in the main text? |
| `transition` | Two versions in production | Are two editions legally usable at once? For how long? |
| `ambiguity` | Undefined behaviour | Would two competent officials reach different answers on the same facts? |
| `process` | No code review / no tests | Are changes justified, costed, and reviewable in public? |
| `stale-info` | Outdated docs | Do official sources contradict each other? |

Future categories to add once we parse the text: `contradiction` (two provisions that cannot both be satisfied), `dead-reference` (a reference to a withdrawn standard or missing article), `unreachable` (a provision that can never apply), `absurd-outcome` (a rule that produces an outcome its own objective would reject, e.g. Granby's pool sprinklers).

## 3. Severity and status

- **Severity:** `high` affects most projects or creates nationwide legal uncertainty; `medium` affects a building type or one jurisdiction; `low` is narrow or cosmetic.
- **Status:** `verified` (primary or official source linked), `reported` (credible stakeholder claim, not independently verified; e.g. industry cost estimates), `needs-verification` (believed true, source pending).

Cost figures from builders' associations are logged as `reported`, never as fact. The bug in those cases is usually the absence of an official cost analysis, not the number itself.

## 4. How the audit proceeds

1. **Inventory (done, v1):** which edition each jurisdiction enforces; see `data/jurisdictions.json`.
2. **System-level bugs (v1):** access, lag, fragmentation, process. See the [bug list](../index.html#issues).
3. **Text-level diff (next):** get each provincial code into structured form and diff it article by article against the national model. Each variation becomes a candidate bug, tagged as justified (climate, seismic, language) or unjustified.
4. **Static analysis (later):** automated checks on the structured text for dead references, circular references, undefined terms, contradictory numeric limits.
5. **Field reports:** practitioners submit real-world absurdities through the [Report a bug](../report.html) form.

## 5. Copyright note

The national codes are Crown copyright and the incorporated standards are privately copyrighted (CSA's copyright in the Electrical Code was upheld by the Federal Court of Appeal in *P.S. Knight Co. v. Canadian Standards Association*, 2018 FCA 222). This site cites article numbers and links to official sources; it does not republish code text in bulk. Any bulk structured copy needs NRC's permission first.
