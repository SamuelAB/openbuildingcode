# Clear Code: method and style guide

Clear Code is our own edition of the National Building Code of Canada (NBC): shorter, written in plain language, and published as structured data that software can check. It follows the order you design in (which Part applies, occupant load, exits, then building parts) and starts with NBC 2020 Part 9. See it on the [Clear Code page](../code.html).

## Why

The free national code is a 1,500-page PDF ([CA-003](../index.html#CA-003)). To find a guard height you read a Sentence, its exceptions, a table, the table's footnotes and an appendix note. No computer can check a design against it without someone first re-typing every rule by hand. Clear Code does that re-typing once, in the open, with every rule tied to its source.

## The record

Each rule is one JSON object in `data/code/`:

| Field | Meaning |
|---|---|
| `id` | Stable, readable name (`guard-height-home`). It does not change when the NBC renumbers an article between editions. |
| `group` | Topic for display. |
| `title`, `plain` | The rule in one or two plain sentences. |
| `when` | Conditions, all of which must be true. Each tests a fact from `data/code/facts.json` with `is`, `gt`, `min`, `max` or `present`, and can nest `any` / `all`. |
| `require` | What must hold: `min` / `max` on a fact (in mm unless stated), or `manual` for what software cannot check yet. |
| `overridden_by` | More specific rules that win when they apply. Replaces "except as provided in Sentence (3)". |
| `source` | NBC article, Sentences and table. Every rule has one. |
| `issues` | Bugs we logged because the original is unclear. |

Facts (`facts.json`) are the shared vocabulary: what a person types into the checker, or what a Revit/IFC export would supply. "Serves one home" stands for the NBC's "a single dwelling unit or a house with a secondary suite including their common spaces".

## Writing rules

1. **Fidelity first.** Shorter is the goal, but never at the cost of changing what the rule requires. If a plain version would change the meaning, keep the longer one.
2. **Our own words, never the NBC's text.** Numbers and article references are cited; sentences are rewritten from scratch.
3. **One rule per requirement.** Split a Sentence that sets two limits; merge Sentences that say one thing.
4. **Exceptions sit with the rule**, or become a more specific rule named in `overridden_by`.
5. **Fold tables into the rule** ("125 mm to 200 mm").
6. **Do not guess.** If the original can be read two ways, write the most literal reading, and log a bug with the `ambiguity` category. Link it in `issues`.
7. **Say what is not covered.** Each file lists its scope and the articles still to do.

## Shorter by how much

`tools/code_stats.py` counts the words of the original articles covered (titles, Sentences and tables, without page headers) and of our plain sentences. Only the counts are stored. The pilot is about half the length of the original: 3,127 words down to about 1,520.

## Copyright

The NBC is © His Majesty the King in Right of Canada, as represented by the National Research Council of Canada. Its preface reserves all rights and requires written consent for commercial reproduction. Clear Code is non-commercial, does not copy the NBC's text, and cites the source of every rule. Values such as "900 mm" and article numbers are facts. Before expanding beyond the pilot we will ask NRC (Codes@nrc-cnrc.gc.ca) for explicit permission for a structured derivative, which is also fix 2 on the [What needs to change](../changes.html) page.

## Next

1. Review the pilot with a building official and fix what they find.
2. Ask NRC for permission and comments.
3. Extend to the rest of Section 9.8 (ramps, landings, winders, spiral stairs) and Section 9.9 (egress), then NBC 2025.
4. Add provincial variants: the same `id`, with a `jurisdiction` override, fed by the [code diffs](../diff.html).
5. Feed the rules to the IFC/Revit checker in the [roadmap](ROADMAP.md).
