# Reporting a building code bug

Anyone can report one: designers, contractors, inspectors, owners.

**Easiest:** fill in the [report form](report.html). It takes two minutes and needs no account.

**On GitHub (project members only, the repository is private):** open an issue with the "Building code bug" form.

**Directly (project members):** add an entry to `data/issues.json` and open a pull request. Fields:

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
