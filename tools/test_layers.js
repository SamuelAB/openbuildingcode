#!/usr/bin/env node
/* The three layers of rules: national text, a place's own values (data/code/overlays), a town's by-law (api/v1/local).
   Checks the engine's localize(), the layer and advisory marks on results, and every overlay and local file present.
   Run: node tools/test_layers.js   (exit 1 on a failure) */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const J = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const engine = require(path.join(ROOT, 'assets/engine.js'));
let bad = 0, done = 0;
const ok = (c, msg) => { done++; if (!c) { bad++; console.error('FAIL', msg); } };
const note = m => console.log('  ' + m);

const doc = J('data/code/nbc2020-part9.json');
const subset = { ...doc, rules: doc.rules.filter(r => Array.isArray(r.applies_to)) };
const FACTS = J('data/code/facts.json').facts;
const art = r => `${(r.source || {}).division || 'B'}:${(r.source || {}).article}`;
const natById = Object.fromEntries(subset.rules.map(r => [r.id, r]));

(async () => {
  // ---- 1. localize(): replace, add, remove, same (on the fixture overlay) ----
  const fx = J('tools/fixtures/overlays/BC.json');
  const before = JSON.stringify(subset);
  const { doc: loc, removed } = engine.localize(subset, [fx]);
  const by = Object.fromEntries(loc.rules.map(r => [r.id, r]));
  ok(JSON.stringify(subset) === before, 'localize must not change its input');
  ok(by['ceiling-heights-suites'].require[0].min === 2100 && by['ceiling-heights-suites'].layer.how === 'replaced', 'replace sets the local value and the layer');
  ok(by['ceiling-heights-suites'].title === natById['ceiling-heights-suites'].title, 'replace keeps the fields it does not set');
  ok(by['ceiling-heights-suites'].source.code === 'TEST 2024' && by['ceiling-heights-suites'].source.article === '9.5.3.1.', 'replace names the local code as the source');
  ok(by['fx-door-leaf'] && by['fx-door-leaf'].layer.how === 'added', 'add brings a rule only the place has');
  ok(!by['stair-spiral'] && removed.length === 1 && removed[0].id === 'stair-spiral' && removed[0].layer.how === 'removed', 'remove drops the rule and reports it');
  ok(loc.rules.filter(r => art(r) === 'B:9.8.2.1.').every(r => r.layer && r.layer.how === 'same'), 'same covers every rule on the Article');
  const hr = loc.rules.filter(r => art(r) === 'B:9.8.7.1.');
  ok(hr.find(r => r.id === 'handrail-sides').layer.how === 'same' && hr.filter(r => r.id !== 'handrail-sides').every(r => !r.layer), 'same with a rules list covers only those rules');
  ok(loc.rules.every(r => !(r.overridden_by || []).includes('stair-spiral')), 'no rule is overridden by a removed rule');
  ok(engine.localize(subset, []).doc.rules.length === subset.rules.length && engine.localize(subset).removed.length === 0, 'no overlay: the national rules, unchanged');
  // a later overlay wins over an earlier one
  const two = engine.localize(subset, [fx, { place: 'CITY', level: 'city', code: 'City 1', rules: [{ op: 'replace', id: 'hallway-width', why: 'city', set: { require: [{ fact: 'hallway_width', min: 1200 }] } }] }]).doc.rules.find(r => r.id === 'hallway-width');
  ok(two.require[0].min === 1200 && two.layer.place === 'CITY', 'overlays apply in order');

  // ---- 2. results: layer, amended_here, advisory ----
  const room = { id: 'r1', kind: 'room', facts: { room: true, group: 'C', secondary_suite: true, ceiling_height: 2000, is_house: true } };
  const run = (rulesets, elements) => engine.check({ place: { id: 'BC', name: 'x', ruleset_stack: 'x' }, rulesets, elements: elements || [room], created: '2026-01-01T00:00:00Z' });
  const amended = ['B:9.5.3.1.', 'B:9.5.4.1.'];
  const nat = await run([{ id: 'n', code: 'NBC 2020', valid_here: 'changed-here', amended_articles: amended, doc: subset }]);
  const here = await run([{ id: 'n', code: 'NBC 2020', valid_here: 'changed-here', amended_articles: amended, doc: loc }]);
  const rn = nat.results.find(r => r.rule === 'ceiling-heights-suites'), rh = here.results.find(r => r.rule === 'ceiling-heights-suites');
  ok(rn.status === 'pass' && rn.source.amended_here === true && !rn.layer, 'national run: 2 000 mm passes the suite rule, marked amended_here');
  ok(rh.status === 'fail' && !rh.source.amended_here && rh.layer && rh.layer.how === 'replaced' && rh.source.code === 'TEST 2024', 'local run: the same room fails at the local value, carries the layer, is not amended_here');
  ok(nat.id !== here.id, 'a different rule text gives a different report fingerprint');
  const lay = { level: 'local', place: 'T', code: 'By-law 1', how: 'added' };
  const localRule = adv => ({ id: 'l', level: 'local', code: 'By-law 1', valid_here: 'yes', doc: { rules: [{ id: 'local-h', title: 'Local height', applies_to: ['room'], require: [{ fact: 'ceiling_height', min: 2400 }], source: { article: 'art. 9' }, layer: lay, ...(adv ? { advisory: 'unconfirmed' } : {}) }] } });
  const okRoom = { id: 'r2', kind: 'room', facts: { room: true, group: 'C', secondary_suite: false, ceiling_height: 2300, is_house: true } };
  const natOnly = { id: 'n', code: 'NBC 2020', valid_here: 'yes', doc: { ...subset, rules: subset.rules.filter(r => r.id === 'ceiling-heights-homes') } };
  const soft = await run([natOnly, localRule(true)], [okRoom]), hard = await run([natOnly, localRule(false)], [okRoom]);
  const sr = soft.results.find(r => r.rule === 'local-h');
  ok(sr.status === 'fail' && sr.advisory === 'unconfirmed' && sr.layer.level === 'local' && sr.source.code === 'By-law 1', 'a local rule result carries its layer, its advisory mark and the by-law as source');
  ok(soft.decision.outcome === 'refer' && soft.decision.blocking.includes('local-h@r2'), `an advisory failure refers, it does not reject (got ${soft.decision.outcome})`);
  ok(hard.decision.outcome === 'reject', 'a confirmed local rule that fails rejects');
  ok(soft.rulesets[1].level === 'local', 'the report names the local rule set as local');

  // ---- 3. every overlay file present ----
  const ovDir = path.join(ROOT, 'data/code/overlays');
  const files = fs.existsSync(ovDir) ? fs.readdirSync(ovDir).filter(f => f.endsWith('.json')) : [];
  if (!files.length) note('no overlay files in data/code/overlays yet: file checks skipped');
  const factNames = (x, out = []) => { if (Array.isArray(x)) x.forEach(y => factNames(y, out)); else if (x && typeof x === 'object') { if (typeof x.fact === 'string') out.push(x.fact); Object.values(x).forEach(y => factNames(y, out)); } return out; };
  const kinds = new Set(Object.keys(J('data/code/facts.json').element_kinds.kinds));
  const overlays = {};
  for (const f of files) {
    let ov; try { ov = J('data/code/overlays/' + f); } catch (e) { ok(false, `${f} does not parse: ${e.message}`); continue; }
    overlays[ov.place] = ov;
    ok(ov.place === f.replace(/\.json$/, ''), `${f}: place must match the file name`);
    ok(ov.code && ov.title && ov.source_url, `${f}: needs code, title and source_url`);
    const ids = new Set(subset.rules.map(r => r.id));
    for (const o of ov.rules || []) {
      ok(['replace', 'add', 'remove'].includes(o.op), `${f}: unknown op ${o.op}`);
      ok(typeof o.why === 'string' && o.why.length > 10, `${f}: ${o.id || (o.rule || {}).id} needs a why sentence`);
      if (o.op === 'add') {
        ok(o.rule && o.rule.id && o.rule.title && Array.isArray(o.rule.applies_to) && (o.rule.source || {}).article, `${f}: added rule ${(o.rule || {}).id} needs id, title, applies_to and source.article`);
        for (const k of (o.rule || {}).applies_to || []) ok(kinds.has(k) || k === 'building', `${f}: ${o.rule.id} applies to unknown part "${k}"`);
        ids.add((o.rule || {}).id);
      } else ok(ids.has(o.id) || files.length > 1, `${f}: ${o.op} names a rule that does not exist: ${o.id}`);
      for (const k of factNames(o.op === 'add' ? o.rule : o.set)) ok(FACTS[k] || (ov.facts || {})[k], `${f}: ${o.id || o.rule.id} uses unknown fact "${k}"`);
    }
    for (const s of [...(ov.same || []), ...(ov.open || [])]) {
      ok(/^[ABC]:\d+(\.\d+)+\.$/.test(s.article), `${f}: bad Article "${s.article}"`);
      for (const id of s.rules || []) ok(ids.has(id) || files.length > 1, `${f}: same/open names a rule that does not exist: ${id}`);
    }
    try { engine.localize(subset, [ov]); } catch (e) { ok(false, `${f}: localize throws: ${e.message}`); }
  }

  // ---- 4. coverage: every (checker rule, changed Article) of a place is replaced, removed, confirmed the same, or listed as open ----
  const applies = p => { try { return J(`api/v1/applies/${p}.json`); } catch (e) { return null; } };
  for (const [place, ov] of Object.entries(overlays)) {
    const a = applies(place); if (!a) { note(`${place}: no place file (an edition or city overlay), coverage not checked`); continue; }
    const rs = (a.rulesets || []).find(r => r.id === 'clear-code/nbc2020-part9') || {};
    const changed = new Set(rs.changed_articles || []);
    // the same order as tools/build_applies.py: the edition the place builds on, then the place itself
    const ed = (/^NBC(\d{4})/.exec(a.ruleset_stack || '') || [])[1];
    const stack = [ed && ed !== '2020' ? overlays['NBC' + ed] : null, ov].filter(Boolean);
    if (!(rs.overlays || []).some(o => o.place === place)) note(`${place}: api/v1/applies/${place}.json does not list this overlay yet; run tools/build_applies.py`);
    const L = engine.localize(subset, stack), gone = new Set(L.removed.map(r => r.id)), open = stack.flatMap(o => o.open || []);
    const left = subset.rules.filter(r => changed.has(art(r)) && !gone.has(r.id)).filter(r => {
      const now = L.doc.rules.find(x => x.id === r.id);
      return !(now && now.layer) && !open.some(o => o.article === art(r) && (!o.rules || o.rules.includes(r.id)));
    });
    ok(!left.length, `${place}: ${left.length} checker rule(s) on a changed Article are neither replaced, removed, same nor open: ${left.map(r => r.id + ' ' + art(r)).join(', ')}`);
    const c = rs.checked_here;
    if (c) ok(c.open === subset.rules.filter(r => changed.has(art(r)) && !gone.has(r.id) && !(L.doc.rules.find(x => x.id === r.id) || {}).layer).length, `${place}: checked_here.open in the place file does not match the overlay; run tools/build_applies.py`);
  }

  // ---- 5. the sample house with mistakes: British Columbia's own values give different failures ----
  if (overlays.BC) {
    const reader = require(path.join(ROOT, 'assets/ifc.js'));
    const f = ['data/examples/sample-house-mistakes.ifc', 'assets/sample-house-mistakes.ifc'].map(p => path.join(ROOT, p)).find(fs.existsSync) || (() => { const hit = []; const walk = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (n === 'node_modules' || n === '.git') continue; if (fs.statSync(p).isDirectory()) walk(p); else if (n === 'sample-house-mistakes.ifc') hit.push(p); } }; walk(path.join(ROOT, 'data')); return hit[0]; })();
    if (!f) note('sample-house-mistakes.ifc not found: British Columbia run skipped');
    else for (const suite of [false, true]) {
      const parsed = reader.read(fs.readFileSync(f, 'utf8'), 'sample-house-mistakes.ifc', { overrides: suite ? { dwelling_units: 2, secondary_suite: true } : {} });
      const a = applies('BC'), rs = a.rulesets.find(r => r.id === 'clear-code/nbc2020-part9');
      const fails = async d => (await engine.check({ place: { id: 'BC', name: 'British Columbia', ruleset_stack: a.ruleset_stack }, rulesets: [{ id: rs.id, code: 'NBC 2020', valid_here: rs.valid_here, amended_articles: rs.changed_articles || [], doc: d }], elements: parsed.elements, created: '2026-01-01T00:00:00Z' })).results.filter(r => r.status === 'fail').map(r => `${r.rule}@${r.element}`).sort().join('|');
      const n = await fails(subset), b = await fails(engine.localize(subset, [overlays.BC]).doc);
      if (suite) ok(n !== b, 'British Columbia: the sample house with a secondary suite must not give the same failures as the national run');
      else note(`British Columbia, one home: failures ${n === b ? 'the same as' : 'differ from'} the national run`);
    }
  } else note('data/code/overlays/BC.json not there yet: British Columbia run skipped');

  // ---- 6. every local rule file present ----
  const locDir = path.join(ROOT, 'api/v1/local');
  const lfiles = fs.existsSync(locDir) ? fs.readdirSync(locDir).filter(f => f.endsWith('.json') && f !== 'index.json') : [];
  if (!lfiles.length) note('no local rule files in api/v1/local yet: file checks skipped');
  const townIds = new Set(J('data/municipalities.json').places.map(p => p.id));
  let lrules = 0, ladv = 0;
  for (const f of lfiles) {
    let d; try { d = J('api/v1/local/' + f); } catch (e) { ok(false, `local ${f} does not parse`); continue; }
    const id = f.replace(/\.json$/, '');
    ok(townIds.has(id), `local ${f}: no such place in data/municipalities.json`);
    ok(d.ruleset && Array.isArray(d.ruleset.rules) && Array.isArray(d.paper || []), `local ${f}: needs ruleset.rules and paper`);
    for (const r of (d.ruleset || {}).rules || []) {
      lrules++; if (r.advisory) ladv++;
      ok(r.id && r.title && Array.isArray(r.applies_to) && r.layer && r.layer.level === 'local', `local ${f}: rule ${r.id} needs id, title, applies_to and a local layer`);
      ok(!natById[r.id], `local ${f}: rule id ${r.id} collides with a national rule`);
      for (const k of factNames(r)) ok(FACTS[k], `local ${f}: ${r.id} uses unknown fact "${k}"`);
    }
  }
  if (lfiles.length) note(`${lfiles.length} local files, ${lrules} rules, ${ladv} advisory`);

  console.log(bad ? `test_layers: ${bad} of ${done} checks FAILED` : `test_layers: ${done} checks passed (${files.length} overlay files, ${lfiles.length} local files)`);
  process.exit(bad ? 1 : 0);
})();
