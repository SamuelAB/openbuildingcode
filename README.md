# Open Building Code: Canada

[openbuildingcode.ca](https://openbuildingcode.ca) treats Canada's building code system like software: it logs the bugs, rewrites the code in plain language, and checks designs against it automatically.

## What is here

| Part of the site | Pages | Data |
|---|---|---|
| Read the code | `book.html` (Clear Code, our plain-language rewrite of the four national codes), `codemap.html`, `find.html`, `diff.html`, `tree.html` | `data/code/`, `data/diffs/`, `data/jurisdictions.json` |
| Check a design | `project.html`, `check.html`, `models.html`, `code.html`, `prove.html`, `walk.html`, `fire.html`, `moisture.html`, `smoke.html`, `escape.html`, `openbep.html` | `data/code/facts.json`, `data/code/nbc2020-part9.json`, `data/examples/`, `data/openbep/` |
| Local rules | `bylaws.html`, `local-rules.html`, `template.html`, `stories.html`, zoning at an address | `data/local-bylaws.json`, `data/local-rules/`, `data/zoning/` |
| What's wrong | `bugs.html`, `changes.html`, `standards.html`, `lobbying.html` | `data/issues.json`, `data/fixes.json`, `data/standards.json` |

- **Scripts for the pages:** `assets/`. The rule engine is `assets/engine.js`; model readers are `assets/ifc.js` and `assets/vim.js`.
- **Server functions** (Cloudflare Pages): `functions/api/` for address lookup, zoning and fire station distance.
- **Build and check scripts:** `tools/`. See [tools/README.md](tools/README.md).
- **Method:** [docs/AUDIT-FRAMEWORK.md](docs/AUDIT-FRAMEWORK.md). **Roadmap:** [docs/ROADMAP.md](docs/ROADMAP.md). **Contribute:** [CONTRIBUTING.md](CONTRIBUTING.md).

## Run it

`python3 -m http.server` in this folder, then open http://localhost:8000. The pages are static files. The three server functions only run on Cloudflare, so address lookup does not answer locally.

## Change it

- The top menu is defined once in `tools/build_nav.py`. Never edit a page's menu by hand.
- The site search reads `data/search-index.json` and `data/search-text.json`. After changing a rule, bug, by-law, standard, town or page title, run `python3 tools/build_search.py`.
- After any change to a file in `assets/`, run `python3 tools/stamp.py`.
- The pages in `docs/`, `CONTRIBUTING.html` and `tools/README.html` are built from their `.md` files by `python3 tools/build_docs.py` (needs `pip install markdown`).
- Tests run on every pull request and every push to main (`.github/workflows/tests.yml`). To run them yourself, see the Tests section of [CONTRIBUTING.md](CONTRIBUTING.md).
- Merging to main publishes to the live site at once.

## Licence

Code MIT, our writing and data CC BY 4.0; outside sources keep their own licences. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).

Not legal advice. Always confirm the code in force with the authority having jurisdiction.
