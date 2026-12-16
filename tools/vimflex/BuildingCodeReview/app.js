// Building code review, as a VIM Flex workflow. One question: does this design meet the building code, and if not,
// where? A verdict, then the failures as plain sentences grouped by topic; click one to frame it, see what was required
// against what the model says, and step through the others (or play them all in a loop). "Can't be decided" lists the
// facts the model does not give, by how many checks each one blocks. "What was checked" says which code, which topics, what is not checked yet. Only the issue you are looking at is coloured.
// Same engine and rules as openbuildingcode.ca. Code lives in tools/vimflex/shared/ (issues.js, reviewviews.js).
//
// 2D hook: the issue detail has an empty <div id="slot-2d" data-element="...">. If a script defines window.OBC2D with
// show(slot, { viewportId, elements, issue }) (and optionally clear(slot)), it is called each time an issue is shown,
// to draw a plan or section of that spot. See README.md.
import * as DS from "vimflex://shell/components/ds/ds.js";
import * as Widgets from "vimflex://shell/components/widgets.js";

const D = window.OBC_DATA, PLANS = window.OBC_PLANS || [], FACTS = window.OBC_FACTS || {};
const esc = OBCReviewViews.esc;
const COLOR = { fail: [220, 60, 60, 255], undecided: [235, 170, 40, 255] };
const PLAY_MS = 4000;

const layout = Widgets.createLayout(document.body, {
  reserveTitlebar: true,
  content: Widgets.SplitLeftRight({ min: 320, max: 760, initial: "460px", first: { id: "panel", adopt: "#panel" }, second: { id: "stage", viewport: true } }),
});
const panel = DS.createPanel(document.querySelector("#panel"), { title: "Building code review", subtitle: "no model", fill: true });
const root = document.createElement("div"); root.className = "obc"; panel.body.appendChild(root);

let base = null, model = null, plan = null;
let st = { tab: "results", filter: "fail", issue: null, fact: null, playing: false };
let timer = null;
const allIssues = () => model ? model.topics.flatMap(t => t.issues) : [];

function compute() {
  const n = base.name.toLowerCase();
  plan = PLANS.find(p => n.includes(p.id.toLowerCase())) || PLANS.find(p => p.keys.some(k => n.includes(k))) || null;
  const zoning = OBCKey.zoning(plan && plan.project, base.parsed, base.report);
  const values = plan ? OBCKey.projectValues(base.cols, plan.project) : null;
  model = OBCIssues.review(base.report, base.parsed, D.subset.rules, D.subset.groups, FACTS, zoning, values);
}

function render() {
  if (!model) return;
  if (st.issue !== null) root.innerHTML = OBCReviewViews.detail(model, st.issue, st);
  else if (st.fact !== null) root.innerHTML = OBCReviewViews.factDetail(model, st.fact, st);
  else if (st.tab === "about") root.innerHTML = OBCReviewViews.tabs(st) + OBCReviewViews.about(OBCIssues.analysis(base.report, base.parsed, D.subset, plan && plan.project));
  else root.innerHTML = OBCReviewViews.tabs(st) + OBCReviewViews.list(model, st) + `<div class="muted">${esc(base.name)}${plan ? " · project " + esc(plan.id) : ""} · ${esc((base.report.rulesets || []).map(r => r.code).filter(Boolean).join(", ") || "NBC 2020 Part 9")} · read in ${base.ms} ms</div>`;
  const on = (sel, f) => root.querySelectorAll(sel).forEach(el => el.addEventListener("click", () => f(el)));
  on("[data-tab]", el => { st.tab = el.dataset.tab; render(); });
  on("[data-filter]", el => { st.filter = el.dataset.filter; render(); });
  on("[data-issue]", el => open(+el.dataset.issue));
  on("[data-fact]", el => { stop(); st.fact = +el.dataset.fact; render(); focus(); });
  on("[data-back]", () => { stop(); st.issue = null; st.fact = null; render(); focus(); });
  on("[data-prev]", () => open(st.issue - 1));
  on("[data-next]", () => open(st.issue + 1));
  on("[data-play]", () => st.playing ? stop(true) : play());
}

function open(i) { const n = allIssues().length; if (!n) return; st.issue = (i + n) % n; st.fact = null; render(); focus(); }
function play() { st.playing = true; if (st.issue === null) st.issue = 0; render(); focus(); timer = setInterval(() => open(st.issue + 1), PLAY_MS); }
function stop(rerender) { if (timer) clearInterval(timer); timer = null; if (st.playing) { st.playing = false; if (rerender) render(); } }

function partsOf(ids) { const s = new Set(); for (const id of ids) for (const e of (base.parsed.parts[id] || [])) s.add(e); return [...s]; }

// Colour and frame only what is being looked at: the open issue (red) or the elements a missing fact blocks (amber).
async function focus() {
  if (!base) return;
  const opts = { viewportId: base.viewportId, group: "obc-review" };
  await VimFlex.scene.colors.clear(opts);
  const slot = root.querySelector("#slot-2d");
  let elements = [], color = null, issue = null;
  if (st.issue !== null) { issue = allIssues()[st.issue]; elements = partsOf([issue.element]); color = COLOR.fail; }
  else if (st.fact !== null) { elements = partsOf(model.undecided[st.fact].elements); color = COLOR.undecided; }
  if (!elements.length) {
    if (window.OBC2D?.clear && slot) window.OBC2D.clear(slot);
    const n = root.querySelector("#frame-note"); if (n && issue) n.textContent = `Nothing in the model to point at for ${issue.where}: the check is about it as a whole.`;
    return;
  }
  await VimFlex.scene.colors.set([{ color, elements }], { ...opts, priority: 10 });
  await VimFlex.scene.selection.setElements({ viewportId: base.viewportId, elements, gesture: "replace" });
  await VimFlex.scene.camera.frameElements(elements, { viewportId: base.viewportId });
  if (slot && issue && window.OBC2D?.show) { try { await window.OBC2D.show(slot, { viewportId: base.viewportId, elements, issue }); } catch (e) { slot.textContent = "2D view failed: " + (e.message || e); } }
}

function subtitle() {
  const s = base.report.summary;
  panel.setSubtitle(`${s.fail || 0} fail · ${s["missing-info"] || 0} can't be decided · ${s.pass || 0} pass`);
}

const shell = Widgets.createWorkflowShell({
  viewport: layout.viewport, controlBar: true, contextMenu: true,
  onModelLoaded: async (vp) => {
    stop(); shell.setStatus("checking…"); root.innerHTML = '<div class="muted">Reading the model and checking it…</div>';
    try {
      base = await OBCLoad.analyse(vp);
      compute(); st = { tab: "results", filter: base.report.summary.fail ? "fail" : "undecided", issue: null, fact: null, playing: false };
      subtitle(); render(); await focus();
      shell.setStatus(`checked in ${base.ms} ms`);
    } catch (e) { base = null; model = null; root.innerHTML = `<div class="muted">The check could not run: ${esc(e.message || e)}</div>`; shell.setStatus("check failed"); }
  },
  onModelEmpty: () => { stop(); base = null; model = null; root.innerHTML = '<div class="muted">Open a .vim to review it against the building code.</div>'; panel.setSubtitle("no model"); shell.setStatus("no model"); },
});

const need = () => { if (!model) throw new Error("No model is loaded, or the check has not finished."); return model; };
if (VimFlex.mcp?.registerTool) {
  void VimFlex.mcp.registerTool({ name: "obc_code_review" }, () => {
    const m = need();
    return { model: base.name, decision: m.decision, summary: m.summary, scope: m.scope,
      issues: m.topics.map(t => ({ topic: t.title, issues: t.issues.map(i => ({ sentence: i.sentence, rule: i.rule, article: i.article, element: i.element, changedHere: i.changedHere })) })),
      undecided: m.undecided.map(u => ({ fact: u.fact, label: u.label, checks: u.checks, where: u.where })), zoning: m.zoning,
      analysis: (({ checked, notInModel, notYet, ...a }) => ({ ...a, checked: checked.map(g => ({ title: g.title, rules: g.rules, fail: g.fail, undecided: g.undecided, pass: g.pass })), notInModel: notInModel.map(g => g.title), notYet: notYet.map(g => g.title) }))(OBCIssues.analysis(base.report, base.parsed, D.subset, plan && plan.project)) };
  });
  void VimFlex.mcp.registerTool({ name: "obc_code_issue" }, (args = {}) => {
    const all = allIssues(need()); const i = Number.isInteger(args.index) ? args.index : all.findIndex(x => x.element === args.element || x.id === args.id);
    if (i < 0 || i >= all.length) throw new Error(`No such issue. There are ${all.length}; pass index 0..${all.length - 1}.`);
    stop(); open(i);
    return { index: i, of: all.length, ...all[i] };
  });
}
