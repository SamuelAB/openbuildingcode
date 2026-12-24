# Reporting a building code bug

Anyone can report one: designers, contractors, inspectors, owners.

**On this site:** fill in the form on the [Report a bug](report.html) page. You do not need an account.

**On GitHub:** open an issue with the [Building code bug form](https://github.com/SamuelAB/openbuildingcode/issues/new?template=code-bug.yml). You need a free GitHub account.

**Directly:** add an entry to `data/issues.json` and open a pull request. Fields:

- `id`: jurisdiction code + number, e.g. `ON-004`
- `jurisdiction`: `CA`, `BC`, `AB`, `SK`, `MB`, `ON`, `QC`, `NB`, `NS`, `PE`, `NL`, `YT`, `NT`, `NU`
- `level`: `national`, `provincial`, `territorial`, `municipal`
- `category`: one of the categories in `docs/AUDIT-FRAMEWORK.md`
- `severity`: `high`, `medium`, `low`
- `status`: `verified` (official source linked), `reported` (stakeholder claim), `needs-verification`
- `title`, `summary`, `evidence` (label + URL), `proposed_fix`

Rules: cite article numbers and link official sources; don't paste large passages of code text (copyright); keep advocacy numbers marked `reported`.

## Every bug needs a drawing

Each bug and each fix has a small drawing in `assets/art.js`, keyed by its id. After adding one to the data, run `node tools/check_art.js`. It lists every bug or fix without a drawing and exits with an error until they all have one. Until then the site shows a placeholder drawing.

## Adding a page

Every page needs the full top menu with an icon on each item, a drawing, and tables inside `<div class="table-wrap">` so their header row stays frozen. Check with:

```
python3 tools/stamp.py      # after any change to assets
node tools/check_pages.js
```

## Tests

Every change is tested automatically (`.github/workflows/tests.yml`). To run the same tests yourself:

```
node tools/check_pages.js   # pages are well formed, menus and asset versions are current
node tools/check_art.js     # lists any bug or fix with no drawing
node tools/check_data.js    # the data files agree with each other
for t in tools/test_*.js; do node "$t" || break; done   # calculations, model readers, and every page opened in a browser
```

`tools/test_pages.js` opens every page in a real browser and needs Playwright (`npm install --no-save playwright && npx playwright install chromium`).
