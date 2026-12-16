// Model data check (OpenBEP), as a VIM Flex workflow. One question: is the data the project's OpenBEP plan asks for
// in the model? One grid, element types by required values; click a square to see the values the model holds for it,
// how many elements hold each, and the elements themselves. The plan tab says what the OpenBEP plan is and asks for. Only the parameter you are looking at is coloured.
// Scored with OpenBEP's own evaluator (openbep-eval.js), so the numbers are the BEP Builder's.
// Code lives in tools/vimflex/shared/ (datacheck.js, dataviews.js, openbepcheck.js); tools/build_vimflex.js copies it here.
import * as DS from "vimflex://shell/components/ds/ds.js";
import * as Widgets from "vimflex://shell/components/widgets.js";

const PLANS = window.OBC_PLANS || [];
const esc = OBCDataViews.esc;
const COLOR = { real: [70, 180, 100, 255], empty: [235, 170, 40, 255], wrong: [220, 60, 60, 255] };
OBCFlex.SQL.elFamily = ["Elements", "familyName"];

const layout = Widgets.createLayout(document.body, {
  reserveTitlebar: true,
  content: Widgets.SplitLeftRight({ min: 320, max: 760, initial: "460px", first: { id: "panel", adopt: "#panel" }, second: { id: "stage", viewport: true } }),
});
const panel = DS.createPanel(document.querySelector("#panel"), { title: "Model data check", subtitle: "OpenBEP · no model", fill: true });
const root = document.createElement("div"); root.className = "obc"; panel.body.appendChild(root);

let base = null;                  // { viewportId, cols, name, ... }
let st = { tab: "results", plan: null, milestone: null, cell: null, bucket: null, filter: "", sort: "state" };
let cur = null;                   // { plan, snap, result, overview }

function compute() {
  const plan = PLANS.find(p => p.id === st.plan);
  if (!plan) { cur = null; return; }
  const F = plan.requirements;
  st.milestone = st.milestone && F.milestones.some(m => m.id === st.milestone) ? st.milestone : (plan.project.targets || {}).milestone || F.milestones[0].id;
  const snap = OBCPlanCheck.snapshot(base.cols, F, { title: base.name.replace(/\.vim$/, "") });
  const result = OBCPlanCheck.evaluate(F, snap, st.milestone);
  cur = { plan, snap, result, overview: OBCDataCheck.overview(result) };
}

function controls() {
  const plan = cur && cur.plan, ms = plan ? plan.requirements.milestones : [];
  return `<div class="controls">
    <label>Plan <select id="plan">${PLANS.map(p => `<option value="${esc(p.id)}"${p.id === st.plan ? " selected" : ""}>${esc(p.title)}</option>`).join("")}</select></label>
    ${ms.length ? `<label>Milestone <select id="ms">${ms.map(m => `<option value="${esc(m.id)}"${m.id === st.milestone ? " selected" : ""}>${esc(m.name)} · target ${m.targetPercent} %</option>`).join("")}</select></label>` : ""}
  </div>`;
}

function detailData() {
  if (!st.cell) return null;
  const [type, ...k] = st.cell.split("|");
  return OBCDataCheck.detail(cur.result, cur.snap, type, k.join("|"));
}

function render() {
  if (!base) return;
  if (!cur) { root.innerHTML = controls() + '<div class="muted">No OpenBEP plan is bundled. Run node tools/build_vimflex.js with plans in tools/testbuildings/plans/.</div>'; wire(); return; }
  const d = detailData();
  const body = d ? OBCDataViews.detail(d, st)
    : st.tab === "plan" ? OBCDataViews.plan(OBCDataCheck.planSummary(cur.plan, cur.result)) : OBCDataViews.overview(cur.overview, st);
  root.innerHTML = (d ? "" : OBCDataViews.tabs(st) + controls()) + body + `<div class="muted">${esc(base.name)} · read in ${base.ms} ms</div>`;
  wire(d);
}

function wire(d) {
  const on = (sel, ev, f) => root.querySelectorAll(sel).forEach(el => el.addEventListener(ev, e => f(el, e)));
  on("#plan", "change", el => { st.plan = el.value; st.milestone = null; st.cell = null; refresh(); });
  on("#ms", "change", el => { st.milestone = el.value; st.cell = null; refresh(); });
  on("[data-tab]", "click", el => { st.tab = el.dataset.tab; render(); });
  on("[data-cell]", "click", el => { st.cell = el.dataset.cell; st.bucket = null; st.filter = ""; render(); paint(); });
  on("[data-back]", "click", () => { st.cell = null; st.bucket = null; render(); paint(); });
  on("[data-sort]", "click", el => { st.sort = el.dataset.sort; render(); });
  on("[data-filter]", "input", el => { st.filter = el.value; const pos = el.selectionStart; render(); const f = root.querySelector("[data-filter]"); f.focus(); f.setSelectionRange(pos, pos); });
  if (!d) return;
  on("[data-bucket]", "click", el => { const b = d.buckets[+el.dataset.bucket]; st.bucket = +el.dataset.bucket; root.querySelectorAll("[data-bucket]").forEach(x => x.classList.toggle("on", x === el)); show(b.elements); });
  on("[data-row]", "click", el => show([+el.dataset.row]));
}

async function show(elements) {
  if (!base || !elements.length) return;
  await VimFlex.scene.selection.setElements({ viewportId: base.viewportId, elements, gesture: "replace" });
  await VimFlex.scene.camera.frameElements(elements, { viewportId: base.viewportId });
}

// Colour only the parameter being looked at: filled green, empty amber, not allowed red. The overview colours nothing.
async function paint() {
  if (!base) return;
  const opts = { viewportId: base.viewportId, group: "obc-data" };
  await VimFlex.scene.colors.clear(opts);
  const d = cur && detailData(); if (!d) return;
  const buckets = Object.keys(COLOR).map(s => ({ color: COLOR[s], elements: d.rows.filter(r => r.state === s).map(r => r.element) })).filter(b => b.elements.length);
  if (buckets.length) await VimFlex.scene.colors.set(buckets, { ...opts, priority: 10 });
}

function subtitle() {
  const o = cur && cur.overview;
  panel.setSubtitle(o && o.design.share !== null ? `OpenBEP · design data ${Math.round(o.design.share * 100)} % · target ${o.milestone.targetPercent} %` : "OpenBEP");
}

async function refresh() { compute(); subtitle(); render(); await paint(); }

const shell = Widgets.createWorkflowShell({
  viewport: layout.viewport, controlBar: true, contextMenu: true,
  onModelLoaded: async (vp) => {
    shell.setStatus("reading…"); root.innerHTML = '<div class="muted">Reading the model…</div>';
    try {
      base = await OBCLoad.analyse(vp);
      const n = base.name.toLowerCase();
      st.plan = (PLANS.find(p => n.includes(p.id.toLowerCase())) || PLANS.find(p => p.keys.some(k => n.includes(k))) || PLANS.find(p => p.id === st.plan) || PLANS[0] || {}).id || null;
      st.cell = null;
      await refresh();
      shell.setStatus(`read in ${base.ms} ms`);
    } catch (e) { base = null; root.innerHTML = `<div class="muted">The model could not be read: ${esc(e.message || e)}</div>`; shell.setStatus("failed"); }
  },
  onModelEmpty: () => { base = null; cur = null; root.innerHTML = '<div class="muted">Open a .vim to check its data against the OpenBEP plan.</div>'; panel.setSubtitle("OpenBEP · no model"); shell.setStatus("no model"); },
});

const need = () => { if (!base || !cur) throw new Error("No model is loaded, or no plan is bundled."); return cur; };
if (VimFlex.mcp?.registerTool) {
  void VimFlex.mcp.registerTool({ name: "obc_data_check" }, (args = {}) => {
    if (args.plan || args.milestone) { if (args.plan) st.plan = args.plan; if (args.milestone) st.milestone = args.milestone; st.cell = null; if (base) { compute(); subtitle(); render(); void paint(); } }
    const o = need().overview;
    return { model: base.name, plan: cur.plan.id, about: (({ types, ...x }) => ({ ...x, types: types.map(t => ({ name: t.name, inModel: t.inModel, design: t.design.map(q => q.label), exportSettings: t.exportSettings.map(q => q.label) })) }))(OBCDataCheck.planSummary(cur.plan, cur.result)), milestone: o.milestone, design: o.design, exportSettings: o.exportSettings, missingFromModel: o.missingFromModel,
      types: o.types.map(t => ({ id: t.id, name: t.name, elements: t.n, design: t.design, exportSettings: t.exportSettings, gaps: t.cells.filter(c => c.share !== null && c.share < 1).map(c => ({ key: c.key, label: c.label, field: c.field, share: c.share, empty: c.empty, wrong: c.wrong })) })) };
  });
  void VimFlex.mcp.registerTool({ name: "obc_data_values" }, (args = {}) => {
    need();
    const t = cur.result.types.find(x => x.id === args.type); if (!t) throw new Error(`No element type ${args.type}. Types: ${cur.result.types.map(x => x.id).join(", ")}`);
    const key = (t.rows.find(r => r.id === args.requirement || r.id + "|" + (r.grp || "") === args.requirement) || {});
    const k = key.id + "|" + (key.grp || "");
    const d = OBCDataCheck.detail(cur.result, cur.snap, t.id, k); if (!d) throw new Error(`No requirement ${args.requirement} on ${t.id}. Requirements: ${t.rows.map(r => r.id).join(", ")}`);
    st.cell = t.id + "|" + k; render(); void paint();
    const { rows, ...rest } = d;
    return { ...rest, buckets: d.buckets.map(b => ({ value: b.value, state: b.state, count: b.elements.length, elements: b.elements.slice(0, 50) })), elements: rows.length };
  });
}
