/* Open compliance engine, version 1.
   Checks design facts against rule files written in the Clear Code format (data/code/*.json)
   and returns an Open Compliance Report (schema/compliance-report.v1.json).
   Pure arithmetic: the same facts and the same rules always give the same report.
   Works in the browser (window.OBCEngine) and in Node (require('./assets/engine.js')). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OBCEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const VERSION = '1.3.0';
  const FORMAT = 'open-compliance-report/1';
  const STATUSES = ['pass', 'fail', 'not-applicable', 'missing-info', 'not-automated'];

  // Canonical JSON: keys sorted at every level, no spaces. Used for digests.
  function canonical(v) {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  async function sha256(text) {
    if (typeof require === 'function' && typeof window === 'undefined') {
      return 'sha256:' + require('crypto').createHash('sha256').update(text, 'utf8').digest('hex');
    }
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return 'sha256:' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  const has = (facts, k) => facts[k] !== undefined && facts[k] !== null && facts[k] !== '';

  // A limit is a number, or a value taken from another fact: { fact, plus?, times? }.
  // Returns { v: number | null, missing: [facts] }.
  function limit(x, facts) {
    if (x === null || typeof x !== 'object') return { v: x, missing: [] };
    if (!has(facts, x.fact)) return { v: null, missing: [x.fact] };
    return { v: facts[x.fact] * (x.times ?? 1) + (x.plus ?? 0), missing: [] };
  }

  // A condition is true, false, or unknown (a fact it needs is missing).
  // Returns { v: true | false | null, missing: [facts] }.
  function test(cond, facts) {
    if (cond.any) {
      const parts = cond.any.map(c => test(c, facts));
      if (parts.some(p => p.v === true)) return { v: true, missing: [] };
      if (parts.every(p => p.v === false)) return { v: false, missing: [] };
      return { v: null, missing: parts.flatMap(p => p.missing) };
    }
    if (cond.all) {
      const parts = cond.all.map(c => test(c, facts));
      if (parts.some(p => p.v === false)) return { v: false, missing: [] };
      if (parts.every(p => p.v === true)) return { v: true, missing: [] };
      return { v: null, missing: parts.flatMap(p => p.missing) };
    }
    if (cond.not) {
      const p = test(cond.not, facts);
      return { v: p.v === null ? null : !p.v, missing: p.missing };
    }
    const k = cond.fact;
    if ('present' in cond) return { v: has(facts, k) === !!cond.present, missing: [] };
    if (!has(facts, k)) return { v: null, missing: [k] };
    const x = facts[k];
    let ok = true;
    if ('is' in cond) ok = ok && (Array.isArray(cond.is) ? cond.is.includes(x) : x === cond.is);
    const lim = {};
    const need = [];
    for (const t of ['gt', 'lt', 'min', 'max']) if (t in cond) { const l = limit(cond[t], facts); lim[t] = l.v; need.push(...l.missing); }
    if (need.length) return { v: null, missing: need };
    if ('gt' in lim) ok = ok && x > lim.gt;
    if ('lt' in lim) ok = ok && x < lim.lt;
    if ('min' in lim) ok = ok && x >= lim.min;
    if ('max' in lim) ok = ok && x <= lim.max;
    return { v: ok, missing: [] };
  }

  // the facts a condition reads, for showing the arithmetic
  function factNames(cond, out = []) {
    for (const c of cond.any || cond.all || (cond.not ? [cond.not] : [])) factNames(c, out);
    if (cond.fact && !out.includes(cond.fact)) out.push(cond.fact);
    return out;
  }
  const firstFact = cond => factNames(cond)[0] || '';
  const factsOf = (cond, facts) => Object.fromEntries(factNames(cond).filter(k => has(facts, k)).map(k => [k, facts[k]]));

  function applies(rule, facts) {
    const parts = (rule.when || []).map(c => test(c, facts));
    if (parts.some(p => p.v === false)) return { v: false, missing: [] };
    if (parts.every(p => p.v === true)) return { v: true, missing: [] };
    return { v: null, missing: [...new Set(parts.flatMap(p => p.missing))] };
  }

  // A rule with applies_to (a list of element kinds, such as ['stair']) is checked only on elements of those kinds.
  const kindOk = (rule, element) => !Array.isArray(rule.applies_to) || rule.applies_to.includes(element.kind);

  function provision(src) {
    const art = src.article || '';
    const s = src.sentences || [];
    return s.length ? s.map(x => art + x).join(', ') : art;
  }

  function checkRule(rule, ruleset, element, byId, amended) {
    const facts = element.facts || {};
    const base = {
      rule: rule.id, ruleset: ruleset.id, element: element.id, title: rule.title, plain: rule.plain,
      source: { code: (rule.source && rule.source.code) || ruleset.code, provision: provision(rule.source || {}) }
    };
    // layer: which level of law this result was tested at (see localize). No layer = the national text.
    if (rule.layer) base.layer = rule.layer;
    if (rule.advisory) base.advisory = rule.advisory;
    if (amended && !rule.layer) base.source.amended_here = true;
    if (rule.issues && rule.issues.length) base.issues = rule.issues.slice();
    if (!kindOk(rule, element)) return { ...base, status: 'not-applicable' };
    const a = applies(rule, facts);
    if (a.v === false) return { ...base, status: 'not-applicable' };
    if (a.v === null) return { ...base, status: 'missing-info', missing: a.missing };
    for (const o of rule.overridden_by || []) {
      const r = byId[o];
      if (r && kindOk(r, element) && applies(r, facts).v === true) return { ...base, status: 'not-applicable', overridden_by: o };
    }
    const checks = [], missing = [], manual = [], site = [];
    for (const q of rule.require || []) {
      // only_if: this requirement counts only when its conditions hold (for example a relaxation that needs a secondary suite)
      if (q.only_if) {
        const t = test({ all: q.only_if }, facts);
        if (t.v === false) continue;
        if (t.v === null && !q.manual) { missing.push(...t.missing); continue; }
      }
      // site: checked when the building is inspected, not when the design is reviewed. It does not hold up the design decision.
      if (q.site) { site.push(q.site); continue; }
      if (q.manual) { manual.push(q.manual); continue; }
      // test: any condition (any / all / not), with the words to show for it
      if (q.test) {
        const t = test(q.test, facts);
        if (t.v === null) { if (q.else_site) site.push(q.else_site); else missing.push(...t.missing); }
        else checks.push({ fact: q.fact || firstFact(q.test), test: 'condition', required: q.say || '', actual: factsOf(q.test, facts), ok: t.v });
        continue;
      }
      const k = q.fact;
      if ('present' in q) { checks.push({ fact: k, test: 'present', required: !!q.present, actual: has(facts, k), ok: has(facts, k) === !!q.present }); continue; }
      // else_site: when the design does not hold this fact, it is confirmed on site instead of holding up the decision
      if (!has(facts, k)) { if (q.else_site) site.push(q.else_site); else missing.push(k); continue; }
      const x = facts[k];
      const unit = q.unit || 'mm';
      let skip = false;
      for (const t of ['min', 'max']) {
        if (!(t in q)) continue;
        const l = limit(q[t], facts);
        if (l.v === null) { missing.push(...l.missing); skip = true; continue; }
        const c = { fact: k, test: t, required: l.v, actual: x, unit, ok: t === 'min' ? x >= l.v : x <= l.v };
        if (typeof q[t] === 'object') c.required_from = q[t];
        checks.push(c);
      }
      if (skip) continue;
      if ('is' in q) checks.push({ fact: k, test: 'equals', required: q.is, actual: x, ok: Array.isArray(q.is) ? q.is.includes(x) : x === q.is });
    }
    const r = { ...base, checks };
    if (missing.length) r.missing = [...new Set(missing)];
    if (manual.length) r.not_automated = manual;
    if (site.length) r.site_checks = site;
    if (checks.some(c => c.ok === false)) r.status = 'fail';
    else if (missing.length) r.status = 'missing-info';
    else if (manual.length) r.status = 'not-automated';
    else r.status = 'pass';
    return r;
  }

  // Which encoded articles a place changes. amendedArticles: Set of 'B:9.8.4.1.' strings (division:article),
  // as listed in rulesets[].changed_articles of api/v1/applies/{place}.json.
  function isAmended(rule, amendedArticles) {
    if (!amendedArticles) return false;
    const src = rule.source || {};
    return !!src.article && amendedArticles.has(`${src.division || 'B'}:${src.article}`);
  }

  /* localize(doc, overlays): the national rule file as it reads in one place.
     An overlay (data/code/overlays/{PLACE}.json) lists what a province, territory or city does to the rules of one rule file:
       rules: [{ op: 'replace', id, why, set: { fields that differ } }   the same rule with the local values
               { op: 'add', why, rule: { a whole rule } }                a rule only this place has
               { op: 'remove', id, why }]                                a national rule this place did not adopt
       same:  [{ article: 'B:9.8.2.1.', rules?: [ids], why }]            the place changed the Article, but not what these rules test
     Overlays apply in order (an edition first, then the province, then a city with its own code).
     Every rule an overlay touches carries layer = { level, place, code, how: 'replaced' | 'added' | 'same', why }.
     Returns { doc, removed: [{ id, title, source, layer }] }. The input is not changed. */
  function localize(doc, overlays) {
    let rules = doc.rules.map(r => ({ ...r }));
    const removed = [];
    for (const ov of overlays || []) {
      const tag = (how, why) => ({ level: ov.level || 'provincial', place: ov.place, code: ov.code, how, ...(why ? { why } : {}) });
      const at = id => rules.findIndex(r => r.id === id);
      for (const o of ov.rules || []) {
        if (o.op === 'add') { rules = rules.filter(r => r.id !== o.rule.id); rules.push({ ...o.rule, source: { code: ov.code, ...(o.rule.source || {}) }, layer: tag('added', o.why) }); continue; }
        const i = at(o.id);
        if (i < 0) continue;
        if (o.op === 'remove') { removed.push({ id: o.id, title: rules[i].title, source: rules[i].source, layer: tag('removed', o.why) }); rules.splice(i, 1); continue; }
        const set = o.set || {};
        rules[i] = { ...rules[i], ...set, source: { ...(rules[i].source || {}), ...(set.source || {}), code: ov.code }, layer: tag('replaced', o.why) };
      }
      for (const s of ov.same || []) {
        for (const r of rules) {
          const src = r.source || {};
          if (`${src.division || 'B'}:${src.article}` !== s.article || (s.rules && !s.rules.includes(r.id))) continue;
          if (r.layer && r.layer.place === ov.place) continue; // already replaced or added by this overlay
          r.layer = tag('same', s.why);
        }
      }
    }
    const gone = new Set(removed.map(r => r.id));
    for (const r of rules) if (r.overridden_by) r.overridden_by = r.overridden_by.filter(id => !gone.has(id));
    return { doc: { ...doc, rules }, removed };
  }

  /* check({ place, rulesets: [{ id, code, based_on, url, version, valid_here, amended_articles, doc }], elements, engine })
     doc = the parsed rule file. Returns a Promise of the report. */
  async function check(input) {
    const rulesets = await Promise.all(input.rulesets.map(async rs => ({
      id: rs.id, title: rs.title || rs.doc.edition, based_on: rs.based_on || ((rs.doc.based_on || {}).code || ''),
      valid_here: rs.valid_here || 'unknown', version: rs.version || rs.doc.edition,
      digest: await sha256(canonical(rs.doc)), url: rs.url,
      ...(rs.overlays ? { overlays: rs.overlays } : {}), ...(rs.level ? { level: rs.level } : {}),
      _doc: rs.doc, _code: rs.code || ((rs.doc.based_on || {}).short || ''), _amended: rs.amended_articles ? new Set(rs.amended_articles) : null
    })));
    const results = [];
    for (const el of input.elements) {
      for (const rs of rulesets) {
        const byId = Object.fromEntries(rs._doc.rules.map(r => [r.id, r]));
        for (const rule of rs._doc.rules) {
          results.push(checkRule(rule, { id: rs.id, code: rs._code }, el, byId, isAmended(rule, rs._amended)));
        }
      }
    }
    const summary = Object.fromEntries(STATUSES.map(s => [s, results.filter(r => r.status === s).length]));
    const pick = s => results.filter(r => r.status === s).map(r => `${r.rule}@${r.element}`);
    const changed = rulesets.filter(r => r.valid_here !== 'yes');
    const amendedHits = results.filter(r => r.source.amended_here && r.status !== 'not-applicable').map(r => `${r.rule}@${r.element}`);
    let decision;
    // an advisory rule (a local by-law known only from a summary no person has confirmed) can fail without rejecting the design
    const hard = results.filter(r => r.status === 'fail' && !r.advisory), soft = results.filter(r => r.status === 'fail' && r.advisory).map(r => `${r.rule}@${r.element}`);
    if (hard.length) decision = { outcome: 'reject', reason: `${hard.length} rule check${hard.length > 1 ? 's' : ''} failed.`, blocking: hard.map(r => `${r.rule}@${r.element}`) };
    else if (summary['missing-info']) decision = { outcome: 'incomplete', reason: `${summary['missing-info']} rule${summary['missing-info'] > 1 ? 's' : ''} could not be decided because a fact is missing from the design.`, blocking: pick('missing-info') };
    else if (summary['not-automated'] || amendedHits.length || changed.length || soft.length) {
      const why = [];
      if (soft.length) why.push(`${soft.length} result${soft.length > 1 ? 's' : ''} fall short of a local rule we know only from an unconfirmed summary`);
      if (summary['not-automated']) why.push(`${summary['not-automated']} rule${summary['not-automated'] > 1 ? 's' : ''} still need a person's judgment (logged as bugs: a rule a computer cannot decide is a rule two inspectors can read differently)`);
      if (amendedHits.length) why.push(`${amendedHits.length} result${amendedHits.length > 1 ? 's' : ''} rest on articles this place changes`);
      if (changed.length && !amendedHits.length) why.push(`no comparison yet between these rules and the code in force here`);
      decision = { outcome: 'refer', reason: why.join('; ') + '.', blocking: [...soft, ...pick('not-automated'), ...amendedHits] };
    } else decision = { outcome: 'approve', reason: 'Every applicable rule passed by arithmetic alone.', blocking: [] };

    const place = { ...input.place };
    const pub = rulesets.map(({ _doc, _code, _amended, ...r }) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)));
    const elements = input.elements;
    const id = await sha256(canonical({ place: { id: place.id, ruleset_stack: place.ruleset_stack }, rulesets: pub.map(r => r.digest), elements }));
    return {
      format: FORMAT, id, created: input.created || new Date().toISOString(),
      engine: input.engine || { name: 'openbuildingcode engine', version: VERSION, url: 'https://openbuildingcode.ca/assets/engine.js' },
      place, rulesets: pub, elements, results, summary, decision
    };
  }

  return { VERSION, FORMAT, check, localize, canonical, sha256, test, applies };
});
