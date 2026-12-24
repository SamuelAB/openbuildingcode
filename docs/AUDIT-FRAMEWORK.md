# Method: how we look for bugs in the building code

**In short:** a building code is a set of instructions a country applies to every building. Like any long set of instructions written by many people over many decades, it has mistakes. We write each mistake down as one "bug", with the evidence, how serious it is and how to fix it, the same way a software team tracks problems in a program.

Anyone can check our work. Every bug links to its source, and anyone can [report a bug](../report.html) we missed.

## 1. What we look at

| Layer | What it is | Examples |
|---|---|---|
| National model codes | Written by a national board of the provinces, territories and federal government (the Canadian Board for Harmonized Construction Codes) and published by the National Research Council. They are models, not law, until a province or territory adopts them. | The national building, fire, plumbing and energy codes. The 2025 editions came out on December 22, 2025. |
| Provincial and territorial codes | The actual law. A province either adopts the national code with changes or publishes its own. | Ontario Building Code, Quebec Construction Code, British Columbia Building Code, the Alberta edition of the national code |
| Cities and regions | By-laws and local rules added on top of the provincial code. | Vancouver Building By-law, British Columbia's energy step levels, Toronto Green Standard, Quebec municipal construction by-laws |
| Mandatory standards | Documents written by private bodies that the codes make mandatory by naming them. Most are sold, not published. | The Canadian Electrical Code, sprinkler and fire alarm standards, material and test standards. See the [full list](../standards.html). |
| The process | How codes are written, costed, adopted and interpreted. | The agreement between governments to harmonize codes, code committees, approvals of alternative designs |

The [code tree](../tree.html) shows all of these layers in one picture.

## 2. The kinds of bugs

| Kind of bug | The question we ask | In software terms |
|---|---|---|
| Access | Can a person read every rule that binds them, for free? | A part you depend on but cannot open |
| Format | Is there a version you can search, link to and feed to a computer, with a clear licence? | No way for other programs to use it |
| Fragmentation | Does the same building get different rules across a border, with no stated reason? | Copies that have drifted apart |
| Lag | How many years pass between a national edition and local enforcement? | Running an old version |
| Layering | Are local rules stacked on top that the main text does not show? | Hidden patches |
| Transition | Can two editions be used legally at the same time, and for how long? | Two versions live at once |
| Ambiguity | Would two competent officials reach different answers on the same facts? | Instructions with no defined result |
| Process | Are changes justified, costed and open to public review? | No review, no tests |
| Divergence | Does a province's text depart from the national one without saying where or why? | A fork with no change log |
| Cost and benefit | Does a rule add cost with no shown gain in safety? | Work with no measured result |
| Stale information | Do official sources contradict each other? | Out-of-date manual |

Kinds we plan to add as we read the text more closely: two rules that cannot both be met, a reference to a standard that was withdrawn or an article that does not exist, a rule that can never apply, and a rule whose result defeats its own purpose (the sprinklers required over a public pool in Granby, Quebec are the example).

## 3. How serious, and how sure

**Severity**

- **High:** affects most projects, or creates legal uncertainty across the country.
- **Medium:** affects one type of building or one province or territory.
- **Low:** narrow or cosmetic.

**How sure we are**

- **Verified:** an official or primary source is linked.
- **Reported:** a credible claim from someone affected that we have not checked ourselves, such as an industry cost estimate.
- **Needs verification:** we believe it is true and are still looking for the source.

Cost figures from builders' associations are always logged as reported, never as fact. In those cases the real bug is usually that no official cost analysis exists.

## 4. Safety comes first

We do not recommend any change without evidence that it does not increase deaths or injuries. Each item on [What needs to change](../changes.html) carries its safety check.

## 5. The steps

1. **Inventory (done).** Which edition each province and territory enforces. See [Find your code](../find.html).
2. **Bugs in the system (done, ongoing).** Access, lag, fragmentation and process. See the [bug list](../bugs.html).
3. **Comparing the texts (done for every province and territory, Vancouver still to come).** Each provincial code is compared with the national model, article by article. See [Compare codes](../diff.html). Each difference is a candidate bug, either justified (climate, earthquakes, language) or not.
4. **Automatic checks (later).** A program reads the structured text and looks for references that lead nowhere, undefined terms and numbers that contradict each other.
5. **Reports from the field (open now).** People who work with the code send real cases through the [Report a bug](../report.html) form.

## 6. Copyright

The national codes belong to the federal Crown, and the mandatory standards belong to the private bodies that sell them. The Federal Court of Appeal confirmed this for the Canadian Electrical Code in *P.S. Knight Co. v. Canadian Standards Association*, 2018 FCA 222. This site cites article numbers and links to official sources. It does not republish code text. Our [Clear Code](../code.html) rewrite is in our own words.
