# Roadmap: from audit to automated code checking

## Phase 1: Audit site (now)
Static site, driven by `data/issues.json` and `data/jurisdictions.json`. Contributions through the [Report a bug](../report.html) form or by pull request.

## Phase 2: Structured code corpus
- Convert the free NRC PDFs (NBC/NFC/NPC/NECB 2020 and 2025) and provincial codes into structured JSON: one record per article, with ID, parent, text hash, defined terms, cross-references, referenced standards, and edition.
- **Blocker to clear first:** NRC permission for a structured derivative (Crown copyright). Until then, store article IDs, structure and references, and link to the official text.
- **Started:** [Clear Code](CLEAR-CODE.md), a plain-language, machine-readable rewrite of NBC Part 9 stairs, guards and escape windows, each rule citing its source article. See it on the [Clear Code page](../code.html).
- Output: edition-to-edition and national-to-provincial diffs, which feed new audit bugs automatically.

## Phase 3: Building analysis tool (Revit and beyond)
**Recommendation: IFC first, Revit plug-in as a front end.** Revit exports IFC; checking IFC (with the open-source IfcOpenShell library) keeps the engine vendor-neutral and works for ArchiCAD and other tools too. A thin Revit add-in (pyRevit or C#) then gives one-click "check my model" inside Revit.

Start with a narrow, high-value slice where rules are geometric and deterministic:
- Part 9 stairs, guards, handrails (rise/run, heights, openings)
- Egress: travel distance, exit count and width, dead-end corridors
- Fire separations and spatial separation (unprotected openings vs limiting distance)
- Barrier-free path widths and turning spaces

Each rule is code (Python), written once per provision and per jurisdiction variant, with unit tests built from worked examples. Output: a report listing each checked article, pass/fail, the elements involved, and what could not be checked because the model lacked data.

Known hard parts: models are often missing the data a rule needs (occupancy classification, fire ratings, room function); many provisions need judgment. Prior art exists (Solibri rule sets, US UpCodes, Singapore's CORENET X, ÉTS Montréal research on NECB checking with IFC), so the opportunity in Canada is the jurisdiction-aware rule library, not the geometry engine.

## Phase 4: AI code analyzer
Two separate roles, deliberately kept apart:
1. **Code assistant (low risk, high value now):** question answering over the structured corpus with retrieval, always citing article numbers and the edition that applies in the user's jurisdiction and date. "Which guard height applies to a deck in Laval, permit filed March 2026?"
2. **Rule author (human-reviewed):** an LLM drafts the Phase 3 rule code from the article text; an engineer reviews and tests it before it ships. Research (e.g. arXiv 2506.20551) shows LLMs can generate Revit checking scripts, but reliability is far too low for unsupervised compliance decisions.

The AI never issues a pass/fail itself; deterministic, tested rules do. The tool is positioned as a pre-check that cuts review time, not a substitute for a professional or the authority having jurisdiction.

## Phase 5: Static analysis of the code itself
With the corpus structured, run automated "linters" over the law: dead references, references to withdrawn standards, undefined terms, numeric limits that conflict across articles, provisions no building can trigger. Each hit becomes an audit bug.
