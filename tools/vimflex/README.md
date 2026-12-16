# VIM Flex workflows

| Folder | Menu name | What it answers |
|---|---|---|
| `ModelDataCheck/` | Model data check (OpenBEP) | Is the data the project's OpenBEP plan asks for in the model? |
| `BuildingCodeReview/` | Building code review | Does the design meet the building code, and if not, where? |
| `ComplianceDashboards/` | Checker test bench (dev) | For testing the checker itself: answer keys, versions, probes |
| `BuildingCodeCheck/` | Building code check | The first workflow; superseded by the two above, to be retired |

## Install in VIM Flex

1. Get the files: clone https://github.com/SamuelAB/openbuildingcode (public) and check out the branch
   `claude/vimflex-compliance-dashboards`, or download it as a zip from GitHub.
2. Copy a workflow **folder** (for example `tools/vimflex/BuildingCodeReview`) into
   `%LOCALAPPDATA%\VIM\VIM Flex\Workflows\`. Import refuses a lone `.vxwf`; the whole folder is needed.
3. Restart VIM Flex (or reload workflows) and pick it from the workflow menu. Open a `.vim`; the panel fills in.

Every folder is complete on its own: the shared code is copied in by the build.

## Change the code

- Edit the shared code in `shared/` (and each workflow's own `app.js`, `index.html`, `.vxwf`), never the copies.
- `node tools/build_vimflex.js` copies `shared/*`, the checker engine, reader, rules, facts and plans into every folder.
- `node tools/vimflex/vendor_openbep.js <openbep clone>` refreshes OpenBEP's evaluator (`shared/openbep-eval.js`).
- `node tools/test_compliance_dashboards.js` checks all three workflows without VIM Flex.

| Shared file | |
|---|---|
| `flexload.js` | reads the open model through `VimFlex.data.query`, finds its file name, runs the reader and engine |
| `openbepcheck.js`, `datacheck.js`, `dataviews.js` | Model data check: OpenBEP snapshot and score, the grid, the value explorer |
| `issues.js`, `reviewviews.js` | Building code review: issues as sentences by topic, undecided facts, issue detail |
| `answerkey.js`, `trend.js`, `views.js` | zoning and project values (used by the review too), answer keys and versions (test bench) |
| `ui.css` | the look of the two user-facing workflows |

The view files (`dataviews.js`, `reviewviews.js`, `views.js`) turn plain data into HTML and do not touch VIM Flex,
so they can move to the VIM web viewer.

## The 2D hook (Building code review)

The issue detail has an empty slot, `<div id="slot-2d" data-element="...">`, hidden while empty. To draw a plan or
section of each issue, load a script that defines:

```js
window.OBC2D = {
  // called each time an issue is shown (click, Previous/Next, Play all)
  async show(slot, { viewportId, elements, issue }) { /* draw into slot */ },
  // optional: called when no issue is shown
  clear(slot) { slot.replaceChildren(); },
};
```

`elements` are the VIM element indices of the issue (already coloured red and framed in 3D); `issue` has the sentence,
rule, article, element id, and the facts read (`issue.read`: label, found, required, unit, where it came from).
Add the script tag in `BuildingCodeReview/index.html` before `app.js`. No other change is needed.
