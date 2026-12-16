/* Open compliance engine, version 1.
   Checks design facts against rule files written in the Clear Code format (data/code/*.json)
   and returns an Open Compliance Report (schema/compliance-report.v1.json).
   Pure arithmetic: the same facts and the same rules always give the same report.
   Works in the browser (window.OBCEngine) and in Node (require('./assets/engine.js')). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OBCEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const VERSION = '1.2.0';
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
    const bytes = new TextEncoder().encode(text);
    const subtle = typeof crypto !== 'undefined' && crypto && crypto.subtle;
    // VIM Flex's workflow view (and any page that is not a secure context) has no crypto.subtle: hash in plain JS
    const buf = subtle ? new Uint8Array(await subtle.digest('SHA-256', bytes)) : sha256Bytes(bytes);
    return 'sha256:' + Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // SHA-256 (FIPS 180-4) of a byte array, in plain JS. Only used where crypto.subtle is missing.
  function sha256Bytes(msg) {
    const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const len = msg.length, total = ((len + 9 + 63) >> 6) << 6, m = new Uint8Array(total);
    m.set(msg); m[len] = 0x80;
    const bits = len * 8, dv = new DataView(m.buffer);
    dv.setUint32(total - 8, Math.floor(bits / 0x100000000)); dv.setUint32(total - 4, bits >>> 0);
    const W = new Uint32Array(64), rot = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + W[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10))) >>> 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer); for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]); return out;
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
      source: { code: ruleset.code, provision: provision(rule.source || {}) }
    };
    if (amended) base.source.amended_here = true;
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

  /* check({ place, rulesets: [{ id, code, based_on, url, version, valid_here, amended_articles, doc }], elements, engine })
     doc = the parsed rule file. Returns a Promise of the report. */
  async function check(input) {
    const rulesets = await Promise.all(input.rulesets.map(async rs => ({
      id: rs.id, title: rs.title || rs.doc.edition, based_on: rs.based_on || ((rs.doc.based_on || {}).code || ''),
      valid_here: rs.valid_here || 'unknown', version: rs.version || rs.doc.edition,
      digest: await sha256(canonical(rs.doc)), url: rs.url,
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
    if (summary.fail) decision = { outcome: 'reject', reason: `${summary.fail} rule check${summary.fail > 1 ? 's' : ''} failed.`, blocking: pick('fail') };
    else if (summary['missing-info']) decision = { outcome: 'incomplete', reason: `${summary['missing-info']} rule${summary['missing-info'] > 1 ? 's' : ''} could not be decided because a fact is missing from the design.`, blocking: pick('missing-info') };
    else if (summary['not-automated'] || amendedHits.length || changed.length) {
      const why = [];
      if (summary['not-automated']) why.push(`${summary['not-automated']} rule${summary['not-automated'] > 1 ? 's' : ''} still need a person's judgment (logged as bugs: a rule a computer cannot decide is a rule two inspectors can read differently)`);
      if (amendedHits.length) why.push(`${amendedHits.length} result${amendedHits.length > 1 ? 's' : ''} rest on articles this place changes`);
      if (changed.length && !amendedHits.length) why.push(`no comparison yet between these rules and the code in force here`);
      decision = { outcome: 'refer', reason: why.join('; ') + '.', blocking: [...pick('not-automated'), ...amendedHits] };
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

  return { VERSION, FORMAT, check, canonical, sha256, sha256Bytes, test, applies };
});
