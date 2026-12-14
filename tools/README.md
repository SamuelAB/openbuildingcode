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
