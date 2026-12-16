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
- `diffcodes.py` matches articles by number and title (catches renumbering), normalises text (objective tags, note references, edition names such as NBC(AE)) and runs a word-level diff.
- Each changed article is classed `editorial` (3 words or fewer), `minor` (15 or fewer) or `substantive`.

Limits: tables and figures are extracted imperfectly from PDF, so some "changes" inside tables are layout noise. Treat results as leads to verify against the official text, not as legal findings. Accuracy will jump once codes are published as structured data (see [What needs to change](../changes.html#F2), fix 2).

## OpenBEP parameter register

`build_openbep_register.py` builds `data/openbep-register.json` and `data/openbep/to-add.csv` (shown on `openbep.html` and as parameter chips on `prove.html`) from `data/openbep/needs.json`, checked against OpenBEP's own parameter list (`data/openbep/openbep-parameters.csv` and `openbep-families.csv`, copied from github.com/SamuelAB/openbep). When a check starts reading a new model fact, add it to `needs.json` and rerun. When OpenBEP adds parameters, download the two CSV files again over the copies and rerun: proposed names that now exist make the build fail, so move them out of `new`.

## Clear Code for the Fire, Plumbing and Energy codes

`build_code_volume.py CODE batch*.json` (CODE = NFC, NPC or NECB) merges writer batches into `data/code/<code>2020.json`, logs their bugs in `data/issues.json` (CA-5xx Plumbing, CA-6xx Energy, CA-7xx Fire; a rerun replaces that range) and writes the rewrite status into `data/code/codemap-<CODE>.json`. It reads the Article list from that code map file, so it needs no PDF. `build_codemap_codes.py` keeps that status when it rebuilds the code map files. Every new bug needs a drawing in `assets/art.js`.
