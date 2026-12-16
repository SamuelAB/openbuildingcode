// Compliance dashboards, as a VIM Flex workflow. Two tabs on the open model:
// 1. OpenBEP plan: how many of the values the project's OpenBEP requirement file asks for are real, per element type,
//    scored with OpenBEP's own evaluator, against the project's target (90-95 % at final90 for the Montreal tests).
// 2. Building code: the Open Building Code check (same engine and rules as openbuildingcode.ca and the Building code
//    check workflow), the zone limits of the project file, and the checker scored against the project's answer key.
// 3. Versions: each version opened (mtl_<b>_V<n>_<date>.vim) leaves a record, kept in the page's storage, so the
//    trend of fill, code and zoning results across versions builds up, with the version that introduced and fixed each failure.
// The plans come bundled in plans.js (tools/build_vimflex.js, from tools/testbuildings/plans/).
import * as DS from "vimflex://shell/components/ds/ds.js";
import * as Widgets from "vimflex://shell/components/widgets.js";

const D = window.OBC_DATA, PLANS = window.OBC_PLANS || [];
const deps = { OBCVim: window.OBCVim, OBCEngine: window.OBCEngine, OBCPresence: window.OBCPresence, OBCQuality: window.OBCQuality, data: D };
const { esc } = OBCViews;
const ruleById = Object.fromEntries(D.subset.rules.map(r => [r.id, r]));
const COLOR = { fail: [220, 60, 60, 255], "missing-info": [235, 170, 40, 255], pass: [70, 180, 100, 255] };
// Flex's Elements table has the family name; the shared reader does not need it, the OpenBEP snapshot does (walls)
OBCFlex.SQL.elFamily = ["Elements", "familyName"];

const layout = Widgets.createLayout(document.body, {
  reserveTitlebar: true,
  content: Widgets.SplitLeftRight({ min: 300, max: 760, initial: "440px", first: { id: "panel", adopt: "#panel" }, second: { id: "stage", viewport: true } }),
});
const panel = DS.createPanel(document.querySelector("#panel"), { title: "Compliance dashboards", subtitle: "no model", fill: true });
const root = document.createElement("div"); root.className = "obc dash"; panel.body.appendChild(root);

let base = null;   // { viewportId, cols, parsed, report, presence, quality, route, name, ms }
let view = { tab: "openbep", plan: null, milestone: null, version: "" };   // version: "" = from the file name, "-" = not a version, else V1...
let dash = null;   // { openbep, code, versions } view models of the current plan
const STORE = "obc-dash-history-v1";
const loadHist = () => { try { return JSON.parse(localStorage.getItem(STORE) || "{}"); } catch { return {}; } };
const saveHist = h => { try { localStorage.setItem(STORE, JSON.stringify(h)); } catch { /* no storage: the trend lasts this session */ } };
let history = loadHist();   // plan id -> [records]
function addRecord(planId, rec) { const list = (history[planId] = (history[planId] || []).filter(r => r.version !== rec.version)); list.push(rec); saveHist(history); }

function guessPlan(name) {
  const n = String(name || "").toLowerCase();
  return (PLANS.find(p => n.includes(p.id.toLowerCase())) || PLANS.find(p => p.keys.some(k => n.includes(k))) || PLANS[0] || {}).id || null;
}

// The model's file name tells the plan and the version (mtl_walkup_V5_2027-06-18.vim). VIM Flex does not always give it
// as the viewport's name, so look in every place it may be, and keep what was seen for obc_dashboard_plan.
async function modelName(vp, q) {
  const seen = [];
  const add = (where, v) => { if (typeof v === "string" && v.trim()) seen.push({ where, value: v.trim() }); };
  for (const k of ["fileName", "filename", "file", "path", "url", "uri", "source", "name", "title", "label"]) { add("viewport." + k, vp[k]); if (vp[k] && typeof vp[k] === "object") for (const j of ["name", "fileName", "path", "url", "uri"]) add(`viewport.${k}.${j}`, vp[k][j]); }
  for (const k of ["model", "vim", "document"]) if (vp[k] && typeof vp[k] === "object") for (const j of ["name", "fileName", "path", "url", "uri", "title"]) add(`viewport.${k}.${j}`, vp[k][j]);
  try {
    const t = await q("SELECT * FROM Vims");
    const names = (t.schema && t.schema.fields ? t.schema.fields.map(f => f.name) : []).concat(["name", "fileName", "filename", "path", "url", "uri", "source", "title"]);
    for (const c of [...new Set(names)]) { const col = t.column(c); if (!col) continue; for (let r = 0; r < Math.min(t.rowCount, 4); r++) { const v = col.get(r); if (typeof v === "string") add("Vims." + c, v); } }
  } catch { /* no Vims table */ }
  const base = v => v.split(/[\\/]/).pop().split("?")[0];
  const pick = seen.find(x => /_V\d+/i.test(base(x.value))) || seen.find(x => /\.vim$/i.test(base(x.value))) || seen.find(x => /^mtl_/i.test(base(x.value))) || seen[0];
  let name = pick ? base(pick.value) : "model";
  if (!/\.vim$/i.test(name)) name += ".vim";
  return { name, seen };
}

async function analyse(vp) {
  const t0 = performance.now();
  const q = sql => VimFlex.data.query(sql, { viewportId: vp.id });
  const { cols } = await OBCFlex.readColumns(q);
  const { name, seen: nameSeen } = await modelName(vp, q);
  const out = await OBCFlex.run(cols, name, deps);
  const route = (cols.catName || []).some(c => /^Ifc/.test(c || "")) ? "ifc" : "native";
  return { viewportId: vp.id, cols, name, nameSeen, route, ...out, ms: Math.round(performance.now() - t0) };
}

function compute() {
  const plan = PLANS.find(p => p.id === view.plan);
  dash = { plan };
  const summary = OBCKey.summarize(base.report, base.parsed, ruleById);
  if (!plan) { dash.code = { summary, key: null, zoning: OBCKey.zoning(null, base.parsed, base.report), project: null, route: base.route, notes: base.notes || [] }; return; }
  const F = plan.requirements, mid = view.milestone || (plan.project.targets || {}).milestone || F.milestones[0].id;
  view.milestone = mid;
  const snap = OBCPlanCheck.snapshot(base.cols, F, { title: base.name.replace(/\.vim$/, "") });
  const result = OBCPlanCheck.evaluate(F, snap, mid);
  dash.snapshot = snap;
  const openbepByMilestone = Object.fromEntries(F.milestones.map(m => [m.id, m.id === mid ? result : OBCPlanCheck.evaluate(F, snap, m.id)]));
  dash.openbep = { plan, project: plan.project, result, notInPlan: OBCPlanCheck.codeParamsNotInPlan(F, mid, base.presence), codeFill: OBCPlanCheck.presenceFill(base.presence) };
  const fromName = OBCTrend.parseName(base.name);
  const pv = (plan.versions || []).find(v => v.id === view.version);
  const ver = view.version === "-" ? null : pv ? { base: plan.id, version: pv.id, n: +pv.id.slice(1), date: pv.date } : fromName && plan.id.toLowerCase() === fromName.base.toLowerCase() ? fromName : null;
  dash.version = ver;
  // a version's own answer key when there is one (it knows what that version fixed or added), else the building's
  const vkey = ver && (plan.versionKeys || {})[ver.version];
  const key = vkey ? { ...vkey, zoning: vkey.zoning || (plan.project.expected || {}).zoning } : plan.project.expected || {};
  dash.code = { summary, project: plan.project, route: base.route, keyFor: vkey ? ver.version : null, codeFill: OBCPlanCheck.presenceFill(base.presence),
    key: OBCKey.score(key, base.report, base.parsed, base.quality, base.route),
    zoning: OBCKey.zoning(plan.project, base.parsed, base.report), notes: base.notes || [], values: OBCKey.projectValues(base.cols, plan.project) };
  if (ver) addRecord(plan.id, OBCTrend.record({ ...ver, file: base.name, route: base.route, checked: new Date().toISOString() }, { openbepByMilestone, code: dash.code, quality: base.quality }));
  const band = (plan.project.targets || {}).openbep_parameters_filled;
  dash.versions = { trend: OBCTrend.trend(history[plan.id] || [], plan.versions || []), milestone: mid, band: band ? band.map(x => x * 100) : null, current: ver && ver.version };
}

function controls() {
  const plan = PLANS.find(p => p.id === view.plan);
  const ms = plan ? plan.requirements.milestones : [];
  return `<div class="controls">
    <label>Plan <select id="plan">${PLANS.map(p => `<option value="${esc(p.id)}"${p.id === view.plan ? " selected" : ""}>${esc(p.title)}</option>`).join("")}</select></label>
    ${plan && (plan.versions || []).length ? `<label>This model is <select id="ver"><option value=""${view.version === "" ? " selected" : ""}>${dash.version && view.version === "" ? esc(dash.version.version) + " (from the file name)" : "from the file name: no version"}</option>${plan.versions.map(v => `<option value="${esc(v.id)}"${v.id === view.version ? " selected" : ""}>${esc(v.id)} · ${esc(v.date)}</option>`).join("")}<option value="-"${view.version === "-" ? " selected" : ""}>not a version</option></select></label>` : ""}
    ${ms.length ? `<label>Milestone <select id="ms">${ms.map(m => `<option value="${esc(m.id)}"${m.id === view.milestone ? " selected" : ""}>${esc(m.name)} (${m.targetPercent} %)</option>`).join("")}</select></label>` : ""}
  </div>
  <div class="tabs" role="tablist">
    <button role="tab" data-tab="openbep" aria-selected="${view.tab === "openbep"}">OpenBEP plan${dash.openbep && dash.openbep.result.overall.percent !== null ? " · " + Math.round(dash.openbep.result.overall.percent * 100) + " %" : ""}</button>
    <button role="tab" data-tab="code" aria-selected="${view.tab === "code"}">Building code · ${base.report.summary.fail || 0} fail</button>
    ${dash.versions ? `<button role="tab" data-tab="versions" aria-selected="${view.tab === "versions"}">Versions · ${dash.versions.trend.checked}/${dash.versions.trend.versions.length}</button>` : ""}
  </div>`;
}

function render() {
  stopTour();
  if (view.tab === "versions" && !dash.versions) view.tab = "code";
  const v = view.tab === "openbep" ? dash.openbep : view.tab === "versions" ? dash.versions : dash.code;
  const body = view.tab === "openbep" && !v ? '<div class="muted">No OpenBEP plan is bundled with this workflow. Run node tools/build_vimflex.js with plans in tools/testbuildings/plans/.</div>'
    : view.tab === "openbep" ? OBCViews.openbep(v) : view.tab === "versions" ? OBCViews.versions(v) : OBCViews.code(v);
  root.innerHTML = controls() + `<div class="muted">${esc(base.name)} · ${base.route === "ifc" ? "VIM made from IFC" : "VIM from Revit"} · read in ${base.ms} ms</div>` + body;
  root.querySelector("#plan")?.addEventListener("change", e => { view.plan = e.target.value; view.milestone = null; refresh(); });
  root.querySelector("#ver")?.addEventListener("change", e => { view.version = e.target.value; refresh(); });
  root.querySelector("#ms")?.addEventListener("change", e => { view.milestone = e.target.value; refresh(); });
  root.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { view.tab = b.dataset.tab; render(); paint(); }));
  root.querySelector("[data-tour]")?.addEventListener("click", () => tour ? stopTour() : startTour());
  root.querySelectorAll("[data-sel]").forEach(el => el.addEventListener("click", () => show((v && v.sel && v.sel[el.dataset.sel]) || [])));
}

// Tour: frame each failing result in turn, a few seconds each, looping until stopped. One stop per failing design part,
// worst rules first; the caption names the rule and the place. A first step towards showing every danger spot in turn.
let tour = null;
function stopTour() { if (tour) { clearTimeout(tour.timer); tour = null; } const b = root.querySelector("[data-tour]"); if (b) b.textContent = `Tour the failures (${base ? base.report.summary.fail || 0 : 0})`; const c = root.querySelector("#tour-caption"); if (c) c.textContent = ""; }
function startTour() {
  const stops = [];
  for (const g of dash.code.summary.rules) for (const r of g.results) if (r.status === "fail") stops.push({ title: g.title, where: r.where, elements: elementsOf([r.element]), checks: r.checks });
  const list = stops.filter(x => x.elements.length); if (!list.length) return;
  tour = { i: 0, list };
  const step = async () => {
    if (!tour) return;
    const x = tour.list[tour.i % tour.list.length];
    const c = root.querySelector("#tour-caption"); if (c) c.textContent = `${(tour.i % tour.list.length) + 1}/${tour.list.length} · ${x.title} · ${x.where}${x.checks.length ? " · " + x.checks.map(k => `${k.fact} ${k.actual}${k.unit ? " " + k.unit : ""}, needs ${k.required}`).join("; ") : ""}`;
    try { await show(x.elements); } catch { /* keep touring */ }
    tour.i++; tour.timer = setTimeout(step, 4000);
  };
  const b = root.querySelector("[data-tour]"); if (b) b.textContent = "Stop the tour";
  step();
}

function elementsOf(ids) { const s = new Set(); for (const id of ids) for (const e of (base.parsed.parts[id] || [])) s.add(e); return [...s]; }

async function show(list) {
  if (!base || !list.length) return;
  const elements = typeof list[0] === "string" ? elementsOf(list) : list;   // code results name design parts; OpenBEP rows name elements
  if (!elements.length) return;
  await VimFlex.scene.selection.setElements({ viewportId: base.viewportId, elements, gesture: "replace" });
  await VimFlex.scene.camera.frameElements(elements, { viewportId: base.viewportId });
}

async function paint() {
  const opts = { viewportId: base.viewportId, group: "obc-dash" };
  await VimFlex.scene.colors.clear(opts);
  const worst = new Map(), rank = { pass: 1, "missing-info": 2, fail: 3 };
  if (view.tab === "openbep" && dash.openbep) {
    const t = dash.openbep.result.milestone.targetPercent;
    for (const e of dash.openbep.result.elements) { const p = e.required ? 100 * e.real / e.required : 100; worst.set(e.element, p >= 100 ? "pass" : p >= t ? "missing-info" : "fail"); }
  } else {
    for (const r of base.report.results) { if (!rank[r.status]) continue; for (const e of (base.parsed.parts[r.element] || [])) if ((rank[worst.get(e)] || 0) < rank[r.status]) worst.set(e, r.status); }
  }
  const buckets = Object.keys(COLOR).map(s => ({ color: COLOR[s], elements: [...worst].filter(([, v]) => v === s).map(([e]) => e) })).filter(b => b.elements.length);
  if (buckets.length) await VimFlex.scene.colors.set(buckets, { ...opts, priority: 10 });
}

function subtitle() {
  const o = dash.openbep && dash.openbep.result.overall;
  panel.setSubtitle(`${o && o.percent !== null ? "OpenBEP " + Math.round(o.percent * 100) + " % · " : ""}code ${base.report.summary.fail || 0} fail${dash.code.key ? ` · key ${dash.code.key.found}/${dash.code.key.total}` : ""}`);
}

async function refresh() { compute(); subtitle(); render(); await paint(); }

const shell = Widgets.createWorkflowShell({
  viewport: layout.viewport, controlBar: true, contextMenu: true,
  onModelLoaded: async (vp) => {
    shell.setStatus("checking…"); root.innerHTML = '<div class="muted">Reading the model and checking it…</div>';
    try {
      base = await analyse(vp);
      view.version = "";
    const named = PLANS.find(p => base.name.toLowerCase().includes(p.id.toLowerCase()));
    if (named) view.plan = named.id; else if (!view.plan || !PLANS.some(p => p.id === view.plan)) view.plan = guessPlan(base.name);
      await refresh();
      shell.setStatus(`checked in ${base.ms} ms`);
    } catch (e) {
      base = null; root.innerHTML = `<div class="muted">The check could not run: ${esc(e.message || e)}</div>`; shell.setStatus("check failed");
    }
  },
  onModelEmpty: () => { base = null; dash = null; root.innerHTML = '<div class="muted">Open a .vim of a test building (mtl_triplex, mtl_walkup) to see its dashboards.</div>'; panel.setSubtitle("no model"); shell.setStatus("no model — open a .vim to begin"); },
});

const need = () => { if (!base || !dash) throw new Error("No model is loaded, or the check has not finished."); return dash; };
const strip = ({ elements, failing, ...x }) => x;
if (VimFlex.mcp?.registerTool) {
  void VimFlex.mcp.registerTool({ name: "obc_dashboard_plan" }, (args = {}) => {
    if (args.plan) { if (!PLANS.some(p => p.id === args.plan)) throw new Error("Unknown plan. Bundled: " + PLANS.map(p => p.id).join(", ")); view.plan = args.plan; view.milestone = null; }
    if (args.milestone) view.milestone = args.milestone;
    if (args.tab) view.tab = args.tab;
    if (base) void refresh();
    if (args.version !== undefined) { view.version = args.version; if (base) void refresh(); }
    return { plan: view.plan, milestone: view.milestone, tab: view.tab, version: dash && dash.version, model: base && { name: base.name, nameSeen: base.nameSeen }, plans: PLANS.map(p => ({ id: p.id, title: p.title, milestones: p.requirements.milestones.map(m => m.id) })) };
  });
  void VimFlex.mcp.registerTool({ name: "obc_openbep_compliance" }, () => {
    const d = need(); if (!d.openbep) throw new Error("No OpenBEP plan is bundled.");
    const r = d.openbep.result;
    return { plan: d.plan.id, version: d.version, milestone: r.milestone, codeCheckParameterFill: d.openbep.codeFill, target: (d.plan.project.targets || {}).openbep_parameters_filled, overall: r.overall,
      types: r.types.map(t => ({ id: t.id, name: t.name, elements: t.n, fill: t.fill, pass: t.pass, real: t.real, required: t.required })),
      gaps: r.gaps.map(g => ({ type: g.type, requirement: g.id, label: g.label, parameter: g.param, column: g.col, inModel: g.hasCol, notCheckable: g.notCheckable, ok: g.ok, empty: g.empty, wrong: g.wrong, values: g.values.slice(0, 10), elements: [...g.failing.wrong, ...g.failing.empty].slice(0, 50) })),
      readByCodeCheckNotInPlan: d.openbep.notInPlan, missingFromModel: r.missingFromModel, notCheckable: r.notCheckable, uncovered: r.uncovered };
  });
  void VimFlex.mcp.registerTool({ name: "obc_code_compliance" }, () => {
    const d = need(), c = d.code;
    return { plan: d.plan && d.plan.id, version: d.version, answerKeyFor: c.keyFor || "building", codeCheckParameterFill: c.codeFill, route: c.route, ruleset: c.project && c.project.ruleset, decision: c.summary.decision, summary: c.summary.summary,
      rules: c.summary.rules.map(g => ({ rule: g.rule, title: g.title, article: g.article, worst: g.worst, counts: g.counts, failing: g.results.filter(x => x.status === "fail").map(x => ({ where: x.where, checks: x.checks })) })),
      blockingFacts: c.summary.blockingFacts, zoning: c.zoning, projectValues: c.values,
      answerKey: c.key && { found: c.key.found, total: c.key.total, code: c.key.code.map(strip), quality: c.key.params.map(strip), unexpected: c.key.unexpected.map(x => ({ rule: x.rule, where: x.where })), offRoute: c.key.offRoute, probes: c.key.probes } };
  });
  void VimFlex.mcp.registerTool({ name: "obc_dashboard_versions" }, (args = {}) => {
    const plan = args.plan || view.plan;
    if (args.clear) { delete history[plan]; saveHist(history); }
    for (const r of args.records || []) if (r && r.version) addRecord(plan, r);
    const p = PLANS.find(x => x.id === plan);
    const t = OBCTrend.trend(history[plan] || [], (p && p.versions) || []);
    if (base && plan === view.plan) void refresh();
    return { plan, checked: t.checked, versions: t.versions.map(x => ({ id: x.id, date: x.date, milestone: x.milestone, planned: x.planned && x.planned.openbep_fill, fill: x.rec && x.rec.fill, code: x.rec && x.rec.code, zoning: x.rec && x.rec.zoning, key: x.rec && x.rec.key, change: x.change, note: x.note })),
      fails: t.fails, quality: t.quality, records: args.withRecords ? history[plan] || [] : undefined };
  });
  void VimFlex.mcp.registerTool({ name: "obc_openbep_snapshot" }, () => {
    const d = need(); if (!d.snapshot) throw new Error("No OpenBEP plan is bundled.");
    return { ...d.snapshot, exported: new Date().toISOString(), elements: d.snapshot.elements.map(({ _ix, ...e }) => e) };
  });
}
