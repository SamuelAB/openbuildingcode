/* The building code history of one design: each dated version of the model is checked with the same rules, and the results
   are kept side by side so a page can show what each version fixed, broke or left undecided.
   Used by assets/dashboard.js in the browser (a person's own .vim files) and by tools/build_dashboard.js in Node.
   OBCHistory.check(buffer, { name, date, facts }, deps) -> one version; OBCHistory.join(versions, project) -> the file the page reads.
   deps: { VimFormat, OBCVim, OBCEngine, OBCPresence, OBCFlex, OBCAdvice, FloorPlan, data }
   Nothing personal in the model (file paths, user names) is copied: only rule results, room and part names, and plan outlines. */
(function (root) {
'use strict';
const FORMAT = 'obc-history/1', ORDER = ['fail', 'missing-info', 'not-automated', 'pass'];
const date = s => { const m = /(\d{4})[-_.]?(\d{2})[-_.]?(\d{2})(?!\d)/.exec(s || ''); return m && +m[2] <= 12 && +m[3] <= 31 && +m[1] > 1990 ? m.slice(1).join('-') : null; };
const base = f => String(f || '').replace(/\.vim$/i, '').replace(/[-_ .]*(v(er(sion)?)?[-_ ]?\d+)?[-_ .]*\d{4}[-_.]?\d{2}[-_.]?\d{2}.*$/i, '').replace(/[_]+/g, ' ').trim();

async function columns(buffer, deps) {
  const V = deps.VimFormat, doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer })), cols = {};
  if (!doc) throw new Error('not a .vim file');
  for (const [k, t, c] of deps.OBCVim.COLUMNS) {
    const a = (doc[t] && doc[t]['getAll' + c]) ? (await doc[t]['getAll' + c]()) || [] : [];
    cols[k] = Array.from(a, v => v === null || v === undefined ? (typeof a[0] === 'string' ? '' : -1) : typeof v === 'bigint' ? Number(v) : v);
  }
  return cols;
}
const key = id => { const m = /^vim-(\d+)$/.exec(id); return m ? +m[1] : id; };

// The outside walls on the ground floor, to the centre line of the walls, in the plan's own metres
function footprint(plan, half) {
  const f = plan.floors.filter(f => /^(level|niveau|étage|ground|rez)/i.test(f.name))[0] || plan.floors[0]; if (!f) return null;
  let a = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of f.shapes) if (/^walls$/i.test(s.c)) a = [Math.min(a[0], s.box[0]), Math.min(a[1], s.box[1]), Math.max(a[2], s.box[0] + s.box[2]), Math.max(a[3], s.box[1] + s.box[3])];
  if (!isFinite(a[0])) return null;
  const h = half || 0, r = n => Math.round(n * 100) / 100;
  return { x: r(a[0] + h), y: r(a[1] + h), w: r(a[2] - a[0] - 2 * h), d: r(a[3] - a[1] - 2 * h) };
}
// lot: { x, front, width, depth, wall_half } in the plan's metres; the street is at the bottom of the plan
function lotFacts(foot, lot, area) {
  if (!foot || !lot) return {};
  const r = n => Math.round(n * 100) / 100, out = {}, note = lot.note || 'From the lot on the project sheet';
  if (area) out.lot_coverage = { value: Math.round(1000 * area / (lot.width * lot.depth)) / 10, note };
  if (lot.front !== undefined) { out.setback_front = { value: r(lot.front - (foot.y + foot.d)), note }; out.setback_rear = { value: r(foot.y - (lot.front - lot.depth)), note }; }
  return out;
}

async function check(buffer, meta, deps) {
  const cols = await columns(buffer, deps);
  let plan = null; try { plan = await deps.FloorPlan.build({ read: deps.FloorPlan.reader(buffer), key: 'id' }); } catch (_) { plan = null; }
  plan = plan && !plan.tooBig ? plan : { floors: [], at: {} };
  const foot = footprint(plan, meta.lot && meta.lot.wall_half), facts = lotFacts(foot, meta.lot, meta.lot && meta.lot.building_area);
  const run = await deps.OBCFlex.run(cols, meta.name, { ...deps, facts, labels: deps.data.labels });
  const groupOf = Object.fromEntries([...deps.data.subset.rules, ...deps.data.zoning.rules].map(r => [r.id, r.group]));
  const kinds = new Map(run.parsed.elements.map(e => [e.id, e])), rules = {}, elements = {}, rows = [];
  for (const x of run.report.results) {
    if (x.status === 'not-applicable') continue;
    const e = kinds.get(x.element), k = key(x.element);
    if (!rules[x.rule]) rules[x.rule] = { group: groupOf[x.rule], title: x.title, plain: x.plain, zoning: /zoning/.test(x.ruleset) || undefined, provision: x.source.provision, code: x.source.code, layer: x.layer ? { how: x.layer.how, code: x.layer.code, why: x.layer.why } : undefined, amended: x.source.amended_here };
    if (!elements[k]) { const at = plan.at[k]; elements[k] = { label: e.kind === 'home' ? 'The whole building' : e.label, kind: e.kind, level: at !== undefined ? plan.floors[at].name : e.kind === 'storey' ? e.label : undefined }; }
    const c = (x.checks || []).map(c => [c.fact, c.test, c.required, c.actual, c.unit || '', c.ok ? 1 : 0, c.required_from && c.required_from.fact || undefined]);
    const o = { r: x.rule, e: k, s: x.status }; if (c.length) o.c = c; if (x.missing) o.m = x.missing; if (x.not_automated) o.h = x.not_automated; if (x.site_checks) o.w = x.site_checks;
    rows.push(o);
  }
  const home = run.parsed.elements.find(e => e.kind === 'home');
  return {
    id: meta.id, date: meta.date, story: meta.story, results: rows, rules, elements, foot, counts: run.parsed.counts, project: run.parsed.project,
    facts: home ? home.facts : {}, from: home ? run.parsed.provenance[home.id] || {} : {}, notes: run.notes, warnings: run.parsed.warnings,
    place: run.report.place.id,
    advice: run.advice ? run.advice.items : [],
    floors: plan.floors.map(f => ({ name: f.name, z: Math.round(f.z * 304.8) / 1000, box: f.box.map(n => Math.round(n * 1000) / 1000), rooms: f.rooms.map(r => ({ k: r.k, name: r.name, d: thin(r.d), m2: Math.round(r.m2 * 100) / 100, box: r.box.map(n => Math.round(n * 100) / 100) })), shapes: f.shapes.map(s => ({ k: s.k, c: s.c, t: s.kind, d: thin(s.d), dot: s.dot ? 1 : undefined, box: s.box.map(n => Math.round(n * 100) / 100) })) }))
  };
}
const thin = d => d.replace(/-?\d+\.\d+/g, n => String(Math.round(n * 100) / 100));

// versions, any order -> one file: rules and parts are listed once, results per version
function join(list, project, groups) {
  const vs = list.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id))), rules = {}, elements = {};
  for (const v of vs) { Object.assign(rules, v.rules); Object.assign(elements, v.elements); }
  const used = new Set(Object.values(rules).map(r => r.group));
  return { format: FORMAT, project, groups: (groups || []).filter(g => used.has(g.id)), rules, elements, versions: vs.map(({ rules: _r, elements: _e, ...v }) => v) };
}

/* ---------- reading a history: the questions the page asks */
const id = x => x.r + '@' + x.e;
function index(h) { for (const v of h.versions) { if (v.by) continue; v.by = new Map(v.results.map(x => [id(x), x])); v.sum = {}; for (const s of ORDER) v.sum[s] = 0; for (const x of v.results) v.sum[x.s]++; } return h; }
// what changed from version i-1 to i: { fixed, broke, found, gone } lists of results; found = it could not be checked before
function changes(h, i) {
  const v = h.versions[i], p = h.versions[i - 1], out = { fixed: [], broke: [], found: [], gone: [] }; if (!p) return out;
  for (const [k, x] of v.by) if (x.s === 'fail') { const o = p.by.get(k); if (!o || o.s !== 'fail') (o && o.s === 'pass' ? out.broke : out.found).push(x); }
  for (const [k, o] of p.by) if (o.s === 'fail') { const x = v.by.get(k); if (!x) out.gone.push(o); else if (x.s !== 'fail') out.fixed.push(x); }
  return out;
}
// when a failure started, seen from version i: the index of the first version of the unbroken run of failures
function since(h, key, i) { let a = i; while (a > 0 && (h.versions[a - 1].by.get(key) || {}).s === 'fail') a--; return a; }
const api = { FORMAT, ORDER, date, base, check, join, index, changes, since, id, footprint, lotFacts };
if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCHistory = api;
})(typeof self !== 'undefined' ? self : this);
