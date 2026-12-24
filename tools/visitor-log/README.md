# Visitor log

A small Cloudflare Worker that sits in front of openbuildingcode.ca (and openbep.com once its DNS goes through Cloudflare) and records who reads the site, so we can tell people from robots and spot visits from governments, cities, universities and firms.

- `worker.js`: the Worker. It passes every request through unchanged, logs page views to D1, and adds a one-line script to HTML pages. A browser that runs that script is counted as a person.
- `schema.sql`: the D1 tables (`visits`, `names`).
- Report: https://visitor-log.samuelab.workers.dev/ (asks for the key stored in the Worker's `KEY` secret).

What each visit is called:

| Label | Meaning |
|---|---|
| person | the browser ran the site's script and is not remote-controlled |
| unconfirmed | a normal-looking browser string, but the script never ran |
| AI bot | browser string of an AI crawler (GPTBot, ClaudeBot, PerplexityBot, ...) |
| search/other bot | any other robot browser string (Googlebot, curl, scanners, link previews) |
| cloud server | came from a hosting network (AWS, Google Cloud, Azure, ...) without running the script |

Cloudflare setup (account "Default account"): D1 database `visitors`, Worker `visitor-log` with binding `DB`, secret `KEY`, a daily cron that deletes rows older than 180 days, and routes `openbuildingcode.ca/*` and `www.openbuildingcode.ca/*`. Cloudflare Web Analytics (free, no cookies) is also on for both sites; it counts visits but cannot say who.

To change the Worker: edit `worker.js`, then upload it (dashboard: Workers & Pages > visitor-log > Edit code, or `wrangler deploy` with a `wrangler.toml` naming the same D1 database).

## Bug reports from the site

The form on [Report a bug](https://openbuildingcode.ca/report.html) needs no GitHub account. `functions/api/report.js` saves each report in a second D1 database, `reports` (tables in `reports.sql`). Nothing is published by itself.

- Read them at https://visitor-log.samuelab.workers.dev/reports (same key as the visitor report). "Open as a GitHub issue" opens GitHub with the report filled in, without the sender's email; it is public only once you submit it there.
- `.github/workflows/reports.yml` looks once a day at how many reports are waiting and opens a GitHub issue when there are any, so GitHub emails the owner. It sees the count, never the text.
- Limits: 10 reports a day from one address, 300 a day in all. The sender's address is kept as a hash and cleared after a day (by the daily cron, or by the next report).

Cloudflare setup: D1 database `reports`, bound as `REPORTS` on both the Pages project `openbuildingcode` and this Worker. The "are you human" check (Cloudflare Turnstile) turns on when the Pages project has `TURNSTILE_SITE_KEY` and the secret `TURNSTILE_SECRET`.
