# Building Code Bug Tracker: Canada

An open audit of Canada's building code system, treated like software: contradictions, lag, paywalls, local patches and absurd outcomes logged as bugs, with evidence and proposed fixes, at the national, provincial and municipal level.

- **Site:** `index.html` (static, GitHub Pages ready; no build step)
- **Data:** `data/issues.json` (the bugs), `data/jurisdictions.json` (which code edition each province/territory enforces)
- **Method:** [docs/AUDIT-FRAMEWORK.md](docs/AUDIT-FRAMEWORK.md)
- **Fixes:** [changes.html](changes.html), data in [data/fixes.json](data/fixes.json)
- **Roadmap (structured code corpus, Revit/IFC checker, AI analyzer):** [docs/ROADMAP.md](docs/ROADMAP.md)
- **Contribute:** [CONTRIBUTING.md](CONTRIBUTING.md)

Licence: code MIT, our writing and data CC BY 4.0; outside sources keep their own licences. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).

Run locally: `python3 -m http.server` in this folder, then open http://localhost:8000.

Not legal advice. Always confirm the code in force with the authority having jurisdiction.
