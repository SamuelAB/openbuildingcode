# Clear Code: structure and style guide

Clear Code is our proposal for a better building code: the same safety requirements as the National Building Code of Canada, organized in the order people design, written in plain language, illustrated, and published as data that software can check. See it working on the [Clear Code page](../code.html).

This guide is the rulebook for writing it. Anyone can follow it to rewrite another part of the code.

## 1. Why not simply copy the code and improve it?

Copying would be faster, and we would do it if the law allowed it. It does not, yet:

- The national code is © His Majesty the King in Right of Canada, as represented by the National Research Council of Canada. Its preface says all rights are reserved and commercial reproduction needs the Council's written consent.
- Free to read is not free to republish. Republishing the whole text, even reorganized, would need permission.
- Requirements and numbers are not protected: "a guard must be at least 900 mm high" can be said in anyone's words. So Clear Code rewrites every rule from scratch, cites the Article it comes from, and quotes only numbers and Article references.

We have drafted a request asking the National Research Council for a licence to publish a structured, reorganized edition, with the official wording next to ours. Until it is granted, Clear Code stays a rewrite. That is not only a constraint: the rewrite is where most of the improvement comes from. (Not legal advice.)

## 2. Structure: the order you design in

The national code is organized by Part, Section and Article. Clear Code is organized by the decisions a designer makes, in the order of the code analysis on permit drawings (for example the Ontario Association of Architects' Building Code Data Matrix):

| Step | Question | What it decides |
|---|---|---|
| 1. Your site | Where is it, and what does zoning allow? | Which provincial code and edition applies. Zoning is municipal and not part of the building code. |
| 2. What you are building | Use, storeys, footprint, sprinklers | The major occupancy group, and whether Part 9 (houses and small buildings) or Part 3 (large buildings) applies |
| 3. How many people | Bedrooms, or floor area per storey | The occupant load |
| 4. What that decides | Exits, widths, fire separations, alarms | Number of exits, travel distance, widths of exits, stairs, corridors and doors, fire separations, smoke alarms |
| 5. The parts of the building | Stairs, guards, windows, walls, roofs, systems | The component rules, already filtered to the project |

Inside each step: **topic, then rule**. A rule is one requirement and cites its source Article and Sentences, so the official text is one click away.

## 3. Writing rules

1. **One requirement per rule**, in one or two sentences of about 25 words or fewer.
2. **Say who does what**: "A guard must be at least 900 mm high", not "Guards shall be not less than 900 mm high".
3. **Use "must", "may" and "does not need"**. Never "shall", "deemed", "conforming to" or "except as provided in".
4. **Numbers carry their unit** (900 mm, 0.35 m², 45 min) and ranges read "125 mm to 200 mm".
5. **Fold small tables into the sentence.** Keep a table only when it has three or more dimensions, with units in the header.
6. **Define a term once**, in the shared vocabulary, and use it everywhere. "Serves one home" replaces "a single dwelling unit or a house with a secondary suite including their common spaces".
7. **Exceptions become their own rule**, named in `overridden_by`, so the general rule stays short.
8. **Spell out every acronym** on first use on each page.
9. **Never guess.** If the original can be read two ways, write the most literal reading and log a [bug](../bugs.html) with the category *ambiguity*.
10. **Keep the meaning.** Shorter is the goal, never at the cost of changing what is required.

## 4. Illustration rules

Drawings follow architectural drafting practice:

- Text reads horizontally. If it must be vertical, it reads from bottom to top.
- No line crosses text. Move the label instead.
- Sections show cut material as a filled shape. Nothing is drawn over the stair or wall it describes.
- Dimensions use dimension lines with tick marks, and extension lines that stand off the object. The value sits next to the line it measures.
- State the units once ("Dimensions in millimetres") and label each drawing with what it shows.
- One drawing per topic, showing the limits from its rules, with alternative text for screen readers.

## 5. Data format

Rules live in `data/code/nbc2020-part9.json` and, for Part 3, `data/code/nbc2020-part3.json` (same format, plus its own `facts`, `coverage` and data `tables`; built by `tools/build_part3.py`):

| Field | Meaning |
|---|---|
| `id` | Stable, readable name (`guard-height-home`) that survives renumbering between editions |
| `group`, `title`, `plain` | Topic, title and the rule in plain words |
| `when` | Conditions, all true for the rule to apply. Each tests a fact with `is`, `gt`, `min`, `max` or `present`, and can nest `any` and `all` |
| `require` | Limits on facts (`min`, `max`, in millimetres unless stated); `test` for a condition on several facts; `site` for a point confirmed at the site inspection; `only_if` for a limit that counts only in some cases; `manual` for what software cannot decide because of how the code is worded |
| `overridden_by` | More specific rules that win when they apply |
| `applies_to` | The parts of a design the rule is checked on (`stair`, `guard`, `bedroom`, `storey`, `home`, `building`), listed in `facts.json` under `element_kinds`. Without it, the rule is checked on every part |
| `source` | National code Division, Article, Sentences and table |
| `issues` | Bugs logged where the original is unclear |

Facts (`data/code/facts.json`) are the shared vocabulary: what a person enters, or what a building model exported from design software to IFC (the open file format for building models) supplies. The rules file also holds the storyline steps. `data/code/coverage.json` counts the Articles done in each Section of Part 9. The checking engine (`assets/engine.js`) reads the rules and writes a [compliance report](COMPLIANCE-REPORT.md).

`tools/code_stats.py` stores word counts only, never the national code text. Measured on the Articles covered so far, Clear Code is about half the length of the original.

## 6. Order of work

1. **Part 9, in story order.** Done: rooms and spaces (9.5), glass (9.6), windows and doors (9.7), stairs and guards (9.8), exits (9.9) and fire protection (9.10). Next: sound (9.11), plumbing, ventilation, heating and electrical (9.31 to 9.35), energy efficiency (9.36), then the construction Sections (foundations, framing, roofing, cladding, finishes). The [coverage map](../code.html#coverage) shows progress live.
2. **Part 3, large buildings:** done Dec 15, 2026. All 542 Articles of Sections 3.1 to 3.9 are rewritten as 1,742 rules in `data/code/nbc2020-part3.json`, read in the [book](../book.html?part=3). The errors found in the wording of the original are logged as bugs CA-301 onward (see section 7 for the second reading they were given). Still to do: make more Part 3 rules checkable on 3D models, and let the engine treat the building size Articles as alternatives (a building meets one option, not all).
3. **The other national codes:** done Dec 15, 2026. The whole National Fire Code (777 Articles, 1,091 rules), National Plumbing Code (287 Articles, 461 rules) and National Energy Code for Buildings (271 Articles, 504 rules) are rewritten in `data/code/nfc2020.json`, `npc2020.json` and `necb2020.json`, read in the [book](../book.html?part=nfc) and coloured on the [code map](../codemap.html?code=NFC). 144 bugs found in the originals are logged as CA-501 onward (Plumbing), CA-601 onward (Energy) and CA-701 onward (Fire). Built by `tools/build_code_volume.py` from writer batches, each checked against the official text.
4. **Provincial versions:** the same rule `id` with a province override, fed by the [code diffs](../diff.html).
5. **The 2025 national code,** once provinces adopt it.

Each batch is checked against the official text before it is published, and every ambiguity found is logged as a bug.

### Number check, December 24, 2026

`tools/check_numbers.py` takes every number in the plain wording of the National Building Code rewrite (sizes, counts, temperatures, areas) and looks for it in the official Article the rule cites. Of 3,276 numbers in 1,429 rules (counted again on December 25 after the meaning check below), 3,174 are in the cited Article and 86 more are in the same Section, in a table or a neighbouring Article the rule also covers. The last 16 were read by hand: each is a unit conversion (600 mm written as 0.6 m, 1.3 kN as about 130 kg), a rounding (9.52 mm bolts written as 9.5) or an example taken from a table in another Part. No wrong number was found. The counts are in `data/code/number-check.json`.

This check finds a mistyped or invented number. It does not show that a number sits beside the right condition, or that the rewrite left nothing out.

### Meaning check of the house rules, December 25, 2026

All 737 Part 9 rules were then read against the official Article they restate, Sentence by Sentence, twice, by two independent AI readers. The second reader verified every change the first proposed and went back over table values, thresholds ("more than" against "at least"), exceptions and the conditions the automatic checker runs. 155 corrections were made in 148 rules: 42 where a value or statement differed from the code, 46 where the rule covered more or fewer cases than the Article, 33 where an exception that changes the answer was missing, 5 where "must", "may", "and" or "or" was wrong, 19 in the checker's conditions, and 10 that cited the wrong Sentence. Examples: two heat recovery ventilators may never share an exhaust duct (the rule let the maker allow it); make-up air is needed for every exhaust device, not only large fans; Type S mortar was allowed indoors where the table allows only Type N; the points for heat recovery start at 60% efficiency, not 65%.

The rest of the Building Code rewrite (Divisions A and C, and Parts 1 to 8 of Division B, 2,069 rules) was then read once the same way. 72 rules were corrected, a much lower share than in Part 9: Part 3 had already been checked more closely when it was written. Examples: the distance between facing openings of two fire compartments was half what the formula in 3.2.3.14. gives for parallel walls; exit stairs in hospitals and care homes widen to 1 100 mm when they serve more than 1 storey below, not 1; three area limits for low-hazard industrial buildings were given without their 1-storey condition.

Each correction, with the official lines that support it, is in `data/code/meaning-check.json`, along with the questions left open and the Sentences no rule covers yet.

The Fire, Plumbing and Energy code rewrites (2,056 rules) were read once the same way, from plain text only. 20 rules were corrected. Examples: a gas station open to the public may run unattended where the dispensers are card or key activated (the rule required an attendant always); a leaking single-walled underground tank must be replaced or taken out of service, not repaired and retested; a trade-off of building envelope heat loss passes when the proposed total equals the reference total, not only when it is lower. Equations and many table cells could not be read in the plain text, so 64 questions stay open for these three codes.

Both readers are AI models. No code professional has reviewed Clear Code yet, and only such a reader can settle what the code means where its own wording is unclear.

## 7. The second reading of the bugs

While rewriting the four national codes we logged 198 errors in their wording. Those were our own readings, so on December 24, 2026 every one was read again against the official text by a reader whose only job was to prove it wrong. That reader had to open the Article itself, its explanatory Note, the definitions, the general rules of Division A and the Preface, look at the printed page where a table or an equation was involved, and then give one of four answers.

| Answer | Entries | What happened |
|---|---|---|
| Held up | 30 | The entry is right as written. |
| Sharpened | 44 | The finding is real. The entry now names the exact Sentence or makes the stronger point. |
| Corrected | 74 | Part of the entry was wrong or overstated. That part was removed, and many were lowered to low severity. |
| Withdrawn | 50 | The finding failed: the code does say it, the reference is right, or no careful reader could get a different answer. |

The most common reasons an entry failed or shrank: an explanatory Note already answered the question, the Preface rule on "or" between Clauses settled it, a defined term was used, or the entry called a deliberate choice a slip. Entries that criticize a deliberate choice now say so.

Then a second reader argued the other side. It defended each of the withdrawn entries and attacked each of the entries that had held up. It agreed with 48 of the 49 withdrawals and brought one back in a corrected form (CA-313). Of the 36 that had held up, it corrected four and withdrew two (CA-609 and CA-613): the first reader had looked at a low-resolution image of the page and taken "≥" and "≤" for ">" and "<". Any finding that turns on a printed sign is now checked on an enlarged image or in the text layer of the file. The table above shows the final counts.

Each remaining entry shows the result of its second reading on the [bugs page](../bugs.html?kind=wording). Withdrawn entries are not deleted. They sit at the bottom of that page with what we said and why it failed, and in `data/issues.json` under `withdrawn`. `python3 tools/withdraw_bug.py --restore CA-306` puts one back, with the links from the rules that pointed to it.

The 72 problems with the system (adoption dates, access, costs, town by-laws) got the same test on December 24 and 25, 2026, against their sources instead of the code text: 35 held up, 18 were sharpened, 19 were corrected and none was withdrawn. The usual fault was a number that had gone out of date, or a source that said less than we did. One entry was wrong on a fact: Quebec's fire rules adopt the 2020 edition, and it was the regulator's own web page that still said 2010. Each entry says how many of its sources were opened and how many were not.

Limits: the second reader is the same kind of software as the first, not a code official. It could not read standards that are sold separately, or the 1995 guide the Fire Code relies on for high building tests. A second reading lowers the error rate. It does not replace review by a person who enforces the code.
