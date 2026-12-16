// Building code check, as a VIM Flex workflow.
// 1. Are the OpenBEP parameters the checker reads present in the model, and filled?
// 2. Are they set up the way OpenBEP defines them (shared, right GUID, type) and filled with values OpenBEP accepts?
// 3. Where they are, does the design comply with the NBC 2020 Part 9 pilot rules? Same engine and rules as openbuildingcode.ca/check.html.
import * as DS from "vimflex://shell/components/ds/ds.js";
import * as Widgets from "vimflex://shell/components/widgets.js";

const D = window.OBC_DATA;
const deps = { OBCVim: window.OBCVim, OBCEngine: window.OBCEngine, OBCPresence: window.OBCPresence, OBCQuality: window.OBCQuality, data: D };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ruleById = Object.fromEntries([...D.subset.rules, ...(D.zoning ? D.zoning.rules : [])].map(r => [r.id, r]));
const COLOR = { fail: [220, 60, 60, 255], "missing-info": [235, 170, 40, 255], pass: [70, 180, 100, 255] };
const OUTCOME = { approve: "Complies", refer: "Needs a person's review", incomplete: "Missing information", reject: "Does not comply" };

const layout = Widgets.createLayout(document.body, {
  reserveTitlebar: true,
  content: Widgets.SplitLeftRight({ min: 260, max: 640, initial: "360px", first: { id: "panel", adopt: "#panel" }, second: { id: "stage", viewport: true } }),
});
const panel = DS.createPanel(document.querySelector("#panel"), { title: "Building code check", subtitle: "no model", fill: true });
const root = document.createElement("div"); root.className = "obc"; panel.body.appendChild(root);

let state = null;   // { viewportId, parsed, report, presence, quality, ms }

async function analyse(vp) {
  const t0 = performance.now();
  const q = sql => VimFlex.data.query(sql, { viewportId: vp.id });
  const warnings = [];
  try { const v = await q("SELECT count(*) AS n FROM Vims"); const n = v.column("n")?.getNumber(0) ?? 1; if (n > 1) warnings.push(`${n} models are loaded; this check reads them as one building.`); } catch { /* no Vims table: one model */ }
  const { cols } = await OBCFlex.readColumns(q);
  const name = (vp.name || vp.title || "model") + ".vim";
  const out = await OBCFlex.run(cols, name, deps);
  return { viewportId: vp.id, ...out, warnings: [...warnings, ...(out.notes || []), ...(out.parsed.warnings || [])], ms: Math.round(performance.now() - t0) };
}

function elementsOf(resultsOrIds) {
  const set = new Set();
  for (const id of resultsOrIds) for (const e of (state.parsed.parts[id] || [])) set.add(e);
  return [...set];
}

async function paint() {
  const opts = { viewportId: state.viewportId, group: "obc" };
  await VimFlex.scene.colors.clear(opts);
  // worst status wins per element: fail over missing-info over pass
  const worst = new Map(), rank = { pass: 1, "missing-info": 2, fail: 3 };
  for (const r of state.report.results) {
    if (!rank[r.status]) continue;
    for (const e of (state.parsed.parts[r.element] || [])) if ((rank[worst.get(e)] || 0) < rank[r.status]) worst.set(e, r.status);
  }
  const buckets = Object.keys(COLOR).map(s => ({ color: COLOR[s], elements: [...worst].filter(([, v]) => v === s).map(([e]) => e) })).filter(b => b.elements.length);
  if (buckets.length) await VimFlex.scene.colors.set(buckets, { ...opts, priority: 10 });
}

async function show(elements) {
  if (!elements.length || !state) return;
  await VimFlex.scene.selection.setElements({ viewportId: state.viewportId, elements, gesture: "replace" });
  await VimFlex.scene.camera.frameElements(elements, { viewportId: state.viewportId });
}

function render() {
  const { report, presence, parsed, quality } = state;
  const s = report.summary, dec = report.decision;
  const groupRows = presence.map(g => {
    const need = g.params.filter(p => p.reads);
    const ok = need.filter(p => p.state === "filled").length, proj = g.element === "project";
    const rows = g.params.map((p, i) => `<div class="row" data-g="${esc(g.element)}" data-p="${i}">
        <span class="dot s-${p.state}"></span><span>${esc(D.labels[p.name] || p.name)}${p.status === "new" ? '<span class="tag">new in OpenBEP</span>' : ""}</span>
        <span class="muted">${proj ? (p.filled ? "set" : "not set") : g.elements.length ? `${p.filled}/${g.elements.length}` : "-"}</span>
        <span class="sub">${esc(p.name)}${p.use ? " · " + esc(p.use) : ""}${proj ? "" : `${p.empty ? ` · ${p.empty} empty` : ""}${p.absent ? ` · ${p.absent} without it` : ""}`}</span></div>`).join("");
    return `<details${(proj || g.elements.length) && ok < need.length ? " open" : ""}><summary>${esc(D.names[g.element] || g.element)} <span class="muted">${proj ? "one value for the building" : `${g.elements.length} in model`} · ${ok}/${need.length} parameters filled</span></summary>${proj || g.elements.length ? rows : `<div class="muted">No ${esc(g.categories.join(" or "))} elements in this model.</div>`}</details>`;
  }).join("");
  const byRule = {};
  for (const r of report.results) if (r.status === "fail" || r.status === "missing-info" || r.status === "pass") (byRule[r.rule] = byRule[r.rule] || []).push(r);
  const order = { fail: 0, "missing-info": 1, pass: 2 };
  const worst = rs => rs.reduce((a, r) => order[r.status] < order[a] ? r.status : a, "pass");
  const rules = Object.entries(byRule).sort((a, b) => order[worst(a[1])] - order[worst(b[1])] || a[0].localeCompare(b[0])).map(([id, rs]) => {
    const rule = ruleById[id] || {}, w = worst(rs), n = st => rs.filter(r => r.status === st).length;
    const missing = [...new Set(rs.flatMap(r => r.missing || []))];
    const changed = rs.some(r => r.source && r.source.amended_here);
    return `<div class="row" data-rule="${esc(id)}"><span class="dot s-${w}"></span><span>${esc(rule.title || rule.name || id)}${changed ? '<span class="tag">changed here: refer</span>' : ""}</span><span class="muted">${esc((rule.source || {}).article || (rule.group === "zoning" ? "zoning" : ""))}</span>
      <span class="sub">${n("fail") ? n("fail") + " fail · " : ""}${n("missing-info") ? n("missing-info") + " missing a fact · " : ""}${n("pass")} pass${missing.length ? " · needs " + esc(missing.join(", ")) : ""}</span></div>`;
  }).join("");
  const qp = quality ? quality.params.filter(p => p.problems.length) : [];
  const qrows = qp.map((p, i) => p.problems.map((x, j) => `<div class="row" data-q="${i}" data-qk="${j}">
      <span class="dot s-${/^(empty|placeholder)$/.test(x.kind) ? "missing-info" : "fail"}"></span><span>${esc(p.name)}${p.status === "proposed" ? '<span class="tag">proposed for OpenBEP</span>' : ""}</span>
      <span class="muted">${esc(x.title)}${x.elements.length ? " · " + x.elements.length : ""}</span>
      <span class="sub">${esc(x.text)}${x.values.length ? " · found: " + esc(x.values.slice(0, 4).map(v => v.value + (v.count > 1 ? " ×" + v.count : "")).join(", ")) : ""}</span></div>`).join("")).join("");
  const qsec = !quality ? "" : `<h3>2. Are they set up and filled the OpenBEP way?</h3>
    ${quality.limits.length ? `<div class="muted">${quality.limits.map(esc).join("<br>")}</div>` : ""}
    ${qrows || `<div class="muted">${quality.summary.found} OpenBEP parameters found; none is set up wrongly or holds a value OpenBEP rejects.</div>`}`;
  root.innerHTML = `
    <div class="decision ${esc(dec.outcome)}"><b>${esc(OUTCOME[dec.outcome] || dec.outcome)}</b>${esc(dec.reason)}</div>
    <div class="counts">${["fail", "missing-info", "pass", "not-automated", "not-applicable"].map(k => `<span class="chip">${s[k] || 0} ${k.replace("-", " ")}</span>`).join("")}</div>
    <div class="muted">${esc(report.place.name)} · NBC 2020 Part 9 pilot, ${D.subset.rules.length} rules${D.zoning ? ` and ${D.zoning.rules.length} zoning rules` : ""} · ${parsed.elements.length} parts of the design read · ${state.ms} ms. Red fails, amber is missing a fact, green passes.</div>
    ${state.warnings.length ? `<div class="muted">${state.warnings.map(esc).join("<br>")}</div>` : ""}
    <h3>1. OpenBEP parameters in this model</h3>${groupRows}
    ${qsec}
    <h3>${quality ? 3 : 2}. Building code results</h3>${rules || '<div class="muted">No rule could be checked: fill the parameters above first.</div>'}`;
  root.querySelectorAll("[data-p]").forEach(el => el.addEventListener("click", () => {
    const g = presence.find(x => x.element === el.dataset.g), p = g.params[+el.dataset.p];
    show(p.missingAt.length ? p.missingAt : p.foundAt && p.foundAt.length ? p.foundAt : g.elements);
  }));
  root.querySelectorAll("[data-q]").forEach(el => el.addEventListener("click", () => {
    const x = qp[+el.dataset.q].problems[+el.dataset.qk];
    if (x.elements.length) show(x.elements);
  }));
  root.querySelectorAll("[data-rule]").forEach(el => el.addEventListener("click", () => {
    const rs = byRule[el.dataset.rule], bad = rs.filter(r => r.status !== "pass");
    show(elementsOf((bad.length ? bad : rs).map(r => r.element)));
  }));
}

const shell = Widgets.createWorkflowShell({
  viewport: layout.viewport, controlBar: true, contextMenu: true,
  onModelLoaded: async (vp) => {
    shell.setStatus("checking…"); root.innerHTML = '<div class="muted">Reading the model and checking it…</div>';
    try {
      state = await analyse(vp);
      panel.setSubtitle(`${state.report.summary.fail} fail · ${state.report.summary["missing-info"]} missing a fact`);
      render(); await paint();
      shell.setStatus(`checked in ${state.ms} ms`);
    } catch (e) {
      state = null; root.innerHTML = `<div class="muted">The check could not run: ${esc(e.message || e)}</div>`; shell.setStatus("check failed");
    }
  },
  onModelEmpty: () => { state = null; root.innerHTML = '<div class="muted">Open a .vim exported from Revit to check it.</div>'; panel.setSubtitle("no model"); shell.setStatus("no model — open a .vim to begin"); },
});

const need = () => { if (!state) throw new Error("No model is loaded, or the check has not finished."); return state; };
if (VimFlex.mcp?.registerTool) {
  void VimFlex.mcp.registerTool({ name: "obc_check" }, () => {
    const { report } = need();
    return { place: report.place, rulesets: report.rulesets.map(r => ({ id: r.id, version: r.version, digest: r.digest })), decision: report.decision, summary: report.summary,
      results: report.results.filter(r => r.status === "fail" || r.status === "missing-info").map(r => ({ rule: r.rule, element: r.element, status: r.status, missing: r.missing || [], article: (r.source || {}).article })) };
  });
  void VimFlex.mcp.registerTool({ name: "obc_presence" }, () => need().presence.map(g => ({ part: g.element, categories: g.categories, elements: g.elements.length,
    params: g.params.map(({ missingAt, ...p }) => p) })));
  void VimFlex.mcp.registerTool({ name: "obc_param_quality" }, () => {
    const { quality } = need();
    if (!quality) throw new Error("The parameter quality check is not loaded.");
    return { openbepVersion: D.referenceVersion, limits: quality.limits, summary: quality.summary,
      params: quality.params.filter(p => p.problems.length).map(p => ({ ...p, problems: p.problems.map(x => ({ ...x, elementCount: x.elements.length, elements: x.elements.slice(0, 50) })) })) };
  });
}
