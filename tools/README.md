# Code diff pipeline

Compares a provincial or territorial building code to the national model code, article by article.

```
# 1. download the PDFs listed in sources.json (NRC Publications Archive serves them free)
curl -L -o nbc2020_en.pdf "<base url>";  curl -L -o qc.pdf "<jurisdiction url>"
# 2. extract text
pdftotext nbc2020_en.pdf nbc.txt; pdftotext qc.pdf qc.txt
# 3. diff
python3 tools/diffcodes.py nbc.txt qc.txt QC qc_raw.json
# 4. publish trimmed data for the site
python3 tools/publish_diff.py qc_raw.json data/diffs/QC.json QC Quebec "NBC 2020" "<label>" "<base url>" "<other url>"
```

How it works
- `parse.py` splits the PDF text into articles keyed by Division and number (e.g. `B 9.8.8.1.`). Page headers, running titles, notes and the index are filtered out.
- `diffcodes.py` pairs articles by number and title, then by title within a Part. Two articles that share only a number are paired only if their titles or texts are clearly related; otherwise it looks for the same text under another number in the same Section (`new_art`), and failing that lists the national article as removed, with `reused_for` naming the rule that now sits at that number. It normalises text (objective tags, note references, edition names such as NBC(AE)) and runs a word-level diff. Articles whose title is really a line of body text, or that lost most of their text on one side, are marked `suspect` and published as `unreadable`.
- Each changed article is classed `editorial` (3 words or fewer), `minor` (15 or fewer) or `substantive`.
- `apply_diff_notes.py` then attaches the hand-written notes and moves three groups out of `substantive`: `reading-error` (our text extraction went wrong), `unpaired` (the two texts share under a fifth of their words, so the province may use the number for a different rule; not read by hand yet) and `table` (attribution tables, which are not rules).

Limits: tables and figures are extracted imperfectly from PDF, so some "changes" inside tables are layout noise. Treat results as leads to verify against the official text, not as legal findings. Accuracy will jump once codes are published as structured data (see [What needs to change](../changes.html#F2), fix 2).

## OpenBEP parameter register

`build_openbep_register.py` builds `data/openbep-register.json` and `data/openbep/to-add.csv` (shown on `openbep.html` and as parameter chips on `prove.html`) from `data/openbep/needs.json`, checked against OpenBEP's own parameter list (`data/openbep/openbep-parameters.csv` and `openbep-families.csv`, copied from github.com/SamuelAB/openbep). When a check starts reading a new model fact, add it to `needs.json` and rerun. When OpenBEP adds parameters, download the two CSV files again over the copies and rerun: proposed names that now exist make the build fail, so move them out of `new`.

`openbep_rename.py` switches the repository to OpenBEP's parameter names. Since Builder v0.85 OpenBEP names every new parameter subject first (`OB_SmokeAlarm_Interconnected`, `OB_Room_Use`, `OB_Zoning_SetbackFront`), and its GUID is a hash of that name. The map is OpenBEP's own file, `data/openbep/openbuildingcode-names.csv` (copied from `shared-parameters/sync/` in the OpenBEP repository), plus `data/openbep/rename-extra.csv` for names that file leaves out (zoning minimums, `OB_Wall_SeparatesSuites` / `OB_Floor_SeparatesSuites`, and the misspelled names the test buildings carry on purpose). It renames English and French names and GUIDs everywhere, splits a name that became one parameter per subject (the clear width of a corridor and of a door are now `OB_Room_WidthClear` and `OB_Door_WidthClear`) in the test-building specs and `needs.json`, and writes the table of old names that `assets/vim.js` and `assets/ifc.js` still read from older models (with a warning naming each rename). `python3 tools/openbep_rename.py --check` fails if an old name is back. After a rename, refresh the OpenBEP copies and rerun `build_openbep_register.py`, `node tools/openbep_reference.js <openbep>/shared-parameters` and `node tools/build_vimflex.js`.

`openbep_sync.py` keeps this site on OpenBEP's names without copying them by hand. OpenBEP publishes every parameter (English and French names, GUIDs), every retired name with what replaces it, and the names this site asked for, in one file: [openbep.com/names/openbep-parameters.json](https://openbep.com/names/openbep-parameters.json). `python3 tools/openbep_sync.py --check` fails when a file here uses a name OpenBEP retired (and says the new one) or a name OpenBEP doesn't have. The automatic tests run it on every change and every morning; when the morning run fails, it opens an issue labelled `openbep-sync`. To follow a rename: `--update` downloads OpenBEP's lists into `data/openbep/` and renames names and GUIDs (one-to-one renames; it lists the rest), then run `openbep_rename.py`, `build_openbep_register.py` and `build_vimflex.js`. Names that are allowed on purpose (the test buildings' seeded mistakes, old names kept as history, names asked of OpenBEP in an open issue) are listed with the files they may appear in and why in `data/openbep/sync-allow.csv`. To ask OpenBEP for a new parameter, open a [parameter request](https://github.com/SamuelAB/openbep/issues/new?template=parameter-request.yml) there.

## Building code dashboard

`node tools/build_dashboard.js FOLDER` checks every dated version of the two Montréal test buildings and writes `data/dashboard/{walkup,triplex}.json`, which `dashboard.html` reads. The .vim files are not in the repository because each holds the path and user name of the computer that exported it. Rerun it after the rules, the overlays or `assets/vim.js` change. `tools/dashboard/projects.json` lists the projects, where the lot lines sit in the model and what each version changed. `assets/history.js` compares versions and also runs in the browser on a visitor's own dated .vim files. `assets/dash.js` and `assets/dash.css` (version strip, figures, floor plan, grid) are the originals of the copies in openbep's `compliance/plan/`; `assets/floorplan.js` is a copy of openbep's `floor-plan.js`.

## Clear Code for the Fire, Plumbing and Energy codes

`build_code_volume.py CODE batch*.json` (CODE = NFC, NPC or NECB) merges writer batches into `data/code/<code>2020.json`, logs their bugs in `data/issues.json` (CA-5xx Plumbing, CA-6xx Energy, CA-7xx Fire; a rerun replaces that range) and writes the rewrite status into `data/code/codemap-<CODE>.json`. It reads the Article list from that code map file, so it needs no PDF. `build_codemap_codes.py` keeps that status when it rebuilds the code map files. Every new bug needs a drawing in `assets/art.js`.
