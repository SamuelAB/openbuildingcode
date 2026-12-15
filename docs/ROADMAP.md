# Roadmap: from a list of bugs to a code you can check automatically

**In short:** first we find and publish what is wrong. Then we show what a clear, open code looks like. Later, a designer should be able to press one button and learn which rules their building meets and which it does not.

<div id="rm-map" data-up="../"><p><a href="../codemap.html">Code map: how much of the code is rewritten so far</a></p></div>

## Step 1: The audit site (live now)

This site. It lists the [bugs](../bugs.html), shows [which code applies where](../find.html), [who can read what](../tree.html), how each province [differs from the national code](../diff.html), and [what needs to change](../changes.html). Anyone can add to it through the [Report a bug](../report.html) form.

## Step 2: A code a computer can read (started)

- **Done so far:** [Clear Code](../book.html), our plain-language rewrite of the national Building Code, now covers nearly every Article, from houses (Part 9) to larger buildings, structure, building envelope, mechanical, plumbing and construction sites. Every rule names the article it comes from. The [Code map](../codemap.html) above fills in as we go; the Fire, Plumbing and Energy codes are next. More on how it works in the [Clear Code notes](CLEAR-CODE.md).
- **Next:** one record for every article of the national and provincial codes: its number, where it sits, the terms it defines, the articles and standards it points to, and its edition.
- **What stands in the way:** the national codes are Crown copyright. Until the National Research Council gives permission, we store article numbers, structure and references, and link to the official text.
- **What it gives:** automatic comparisons between editions and between provinces, which turn up new bugs on their own.

## Step 3: A tool that checks a building model

Designers draw buildings as three-dimensional models. The plan is to check an open, shared model format first, so the checker works with any design software, and then add a button inside Revit, the most common one.

We start where rules are measurable and have one right answer:

- Stairs, guards and handrails in houses and small buildings
- Exits: travel distance, number and width of exits, dead-end corridors
- Fire separations and distance to the property line
- Accessible routes: path widths and turning spaces

Each rule is written once for each province's version and tested against worked examples. The result is a report: each article checked, pass or fail, the parts of the building involved, and what could not be checked because the model lacked information.

The hard parts are known. Models often lack what a rule needs, such as the use of a room or the fire rating of a wall, and many rules need judgment. Others have built checkers (Solibri, UpCodes in the United States, Singapore's CORENET X, research at the École de technologie supérieure in Montréal). What Canada lacks is a set of rules that knows which province and city you are in.

## Step 4: An assistant that answers questions

Two separate jobs, kept apart on purpose:

1. **Answering questions.** Ask "which guard height applies to a deck in Laval, permit filed in March 2026?" and get an answer that always names the article and the edition in force at that place and date.
2. **Drafting rules for the checker.** Artificial intelligence writes a first draft of a checking rule from the article. An engineer reviews and tests it before it is used. Research shows these drafts are not reliable enough to use unreviewed.

The assistant never decides pass or fail. Tested rules do. The tool is a first check that saves review time. It does not replace a professional or the building official.

## Step 5: Automatic checks on the code itself

Once the code is structured, a program can read the law the way a spell checker reads a letter: references that lead nowhere, standards that were withdrawn, undefined terms, numbers that conflict between articles, rules no building can trigger. Each hit becomes a bug on this site.
