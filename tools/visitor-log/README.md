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
