// Runs the server functions (functions/api/*.js) here in Node with the outside services replaced by stand-ins.
// Checks: they load, refuse bad input, answer in the expected shape, and a ?debug=1 trace holds only that request's
// own calls even when another visitor's request runs at the same time.
// Run: node tools/test_functions.js
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
let n = 0; const bad = [];
const ok = (c, what) => { n++; if (!c) bad.push(what); };
const load = async name => { // the functions are ES modules; Node needs the .mjs ending to load them
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fn-')), name + '.mjs');
  fs.writeFileSync(f, fs.readFileSync(path.join(ROOT, 'functions/api', name + '.js')));
  return import('file://' + f);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = new Map();
globalThis.caches = { default: { match: async k => { const r = store.get(k.url); return r ? r.clone() : undefined; }, put: async (k, r) => { store.set(k.url, r); } } };
const env = { ASSETS: { fetch: async u => { const f = path.join(ROOT, new URL(u).pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); } } };
const ctx = url => ({ request: new Request(url), env, waitUntil: p => p });
const calls = [];
globalThis.fetch = async (u, init) => {
  u = String(u.url || u); calls.push(u);
  await sleep(u.includes('slow') ? 5 : 30); // long enough for two requests to overlap
  if (u.includes('interpreter')) return new Response(JSON.stringify({ elements: [{ type: 'node', id: 1, lat: 45.43, lon: -75.69, tags: { name: 'Station 1' } }] }));
  if (u.includes('router.project-osrm.org')) return new Response(JSON.stringify({ code: 'Ok', durations: [[240]], distances: [[2100]] }));
  if (u.includes('geolocation')) return new Response(JSON.stringify([{ title: '110 Laurier Avenue West, Ottawa', type: 'ca.gc.nrcan.geoloc.data.model.Street', qualifier: 'LOCATION', geometry: { coordinates: [-75.6903, 45.4209] } }]));
  return new Response('{"error":"stand-in: no such service"}', { status: 500 });
};

(async () => {
  const fire = await load('fire'), geocode = await load('geocode'), zoning = await load('zoning');

  let r = await fire.onRequestGet(ctx('https://x.test/api/fire?lat=10&lon=10'));
  ok(r.status === 400, 'fire: a point outside Canada is refused');
  // two visitors at once, one with debug: the trace must hold only the debug request's own calls
  const [a, b] = await Promise.all([
    fire.onRequestGet(ctx('https://x.test/api/fire?lat=45.42&lon=-75.69&debug=1')),
    sleep(10).then(() => fire.onRequestGet(ctx('https://x.test/api/fire?lat=49.28&lon=-123.12')))]);
  const A = await a.json(), B = await b.json();
  ok(A.status === 'found' && A.stations.length === 1, 'fire: finds the stand-in station');
  ok(A.nearest && Math.round(A.nearest.minutes ?? A.nearest.drive_min ?? 4) > 0, 'fire: reports the nearest station');
  ok(Array.isArray(A.trace) && A.trace.length >= 2, 'fire: ?debug=1 returns a trace');
  ok(!JSON.stringify(A.trace).includes('-123.12'), 'fire: the trace holds nothing from the other visitor');
  ok(!('trace' in B), 'fire: no trace without ?debug=1');
  ok(B.status === 'found', 'fire: the second visitor is answered too');

  r = await geocode.onRequestGet(ctx('https://x.test/api/geocode?q=ab'));
  ok((await r.json()).results.length === 0, 'geocode: fewer than 3 letters gives no results');
  r = await geocode.onRequestGet(ctx('https://x.test/api/geocode?q=110 Laurier Ave W, Ottawa'));
  const g = await r.json();
  ok(g.results.length === 1 && g.results[0].kind === 'address' && g.results[0].exact === true, 'geocode: returns the address with its place on the map');

  r = await zoning.onRequestGet(ctx('https://x.test/api/zoning?place=../etc&lat=45&lon=-75'));
  ok(r.status === 400, 'zoning: a place that is not a place code is refused');
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/zoning/sources.json'), 'utf8')).places;
  const withLayers = Object.keys(src).find(k => (src[k].layers || []).length && !src[k].pick_zone);
  ok(!!withLayers, 'zoning: at least one city has a map layer');
  const [z1, z2] = await Promise.all([
    zoning.onRequestGet(ctx(`https://x.test/api/zoning?place=${withLayers}&lat=45.4215&lon=-75.6972&debug=1`)),
    sleep(5).then(() => zoning.onRequestGet(ctx(`https://x.test/api/zoning?place=${withLayers}&lat=53.5461&lon=-113.4938`)))]);
  const Z1 = await z1.json(), Z2 = await z2.json();
  ok(z1.status === 200 && Z1.place === withLayers && Array.isArray(Z1.layers), 'zoning: answers in the expected shape when the city service fails');
  ok(Z1.layers.every(l => l.status === 'error'), 'zoning: a failed city service is reported as an error, not as "outside every zone"');
  ok(Array.isArray(Z1.trace) && Z1.trace.length > 0, 'zoning: ?debug=1 returns a trace');
  ok(!JSON.stringify(Z1.trace).includes('113.49'), 'zoning: the trace holds nothing from the other visitor');
  ok(!('trace' in Z2), 'zoning: no trace without ?debug=1');
  const none = await (await zoning.onRequestGet(ctx('https://x.test/api/zoning?place=ZZ-nowhere&lat=45&lon=-75'))).json();
  ok(none.status === 'no-source', 'zoning: a town we have no map for says so');

  // bug reports: a small stand-in for the D1 database, built on Node's own SQLite with the real table file
  const { DatabaseSync } = require('node:sqlite'), sql = new DatabaseSync(':memory:');
  sql.exec(fs.readFileSync(path.join(ROOT, 'tools/visitor-log/reports.sql'), 'utf8'));
  const REPORTS = { prepare: q => { const st = sql.prepare(q); let v = []; const o = { bind: (...x) => { v = x; return o; }, first: async () => st.get(...v) ?? null, run: async () => st.run(...v), all: async () => ({ results: st.all(...v) }) }; return o; } };
  const rep = await load('report'), good = { about: 'code', jurisdiction: 'Quebec', what: 'Sprinklers are required over a swimming pool.', email: 'a@b.ca' };
  const post = (body, { origin = 'https://x.test', ip = '1.1.1.1', e = { REPORTS } } = {}) => rep.onRequestPost({ env: e, request: new Request('https://x.test/api/report', { method: 'POST', headers: { ...(origin && { origin }), 'cf-connecting-ip': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) }) });
  const state = async e => (await rep.onRequestGet({ env: e })).json();
  ok((await state({})).enabled === false && (await post(good, { e: {} })).status === 503, 'report: says it is off when there is no database');
  ok((await post(good, { origin: 'https://evil.test' })).status === 403 && (await post(good, { origin: '' })).status === 403 && (await post(good, { origin: 'null' })).status === 403, 'report: a form on another site is refused');
  ok((await post('{')).status === 400 && (await post('null')).status === 400, 'report: broken data is refused');
  ok((await post({ ...good, what: 'too short' })).status === 400 && (await post({ ...good, jurisdiction: '' })).status === 400, 'report: missing boxes are refused');
  ok((await post({ ...good, email: 'nope' })).status === 400, 'report: an incomplete email is refused');
  ok((await post('x'.repeat(70000))).status === 413, 'report: an oversized report is refused');
  ok((await post({ ...good, website: 'http://spam' })).status === 200 && sql.prepare('SELECT COUNT(*) c FROM reports').get().c === 0, 'report: a robot that fills the hidden box saves nothing');
  const first = await (await post({ ...good, fix: "'); DROP TABLE reports;--", what: 'w'.repeat(9000) })).json();
  const saved = sql.prepare('SELECT * FROM reports').get();
  ok(first.ok && first.number === saved.id && saved.status === 'new' && saved.what.length === 4000 && saved.fix.includes('DROP TABLE') && saved.email === 'a@b.ca', 'report: a good report is saved as written, cut to length');
  ok(!JSON.stringify(saved).includes('1.1.1.1'), 'report: the network address itself is not stored');
  ok((await post({ about: 'site', what: 'The map shows the wrong town for me.' })).status === 200, 'report: a mistake on the site needs no province');
  const pub = await state({ REPORTS });
  ok(pub.enabled && pub.waiting === 2 && Object.keys(pub).length === 3, 'report: the public answer holds a count and nothing else');
  for (let i = 0; i < 8; i++) await post(good);
  ok((await post(good)).status === 429 && (await post(good, { ip: '2.2.2.2' })).status === 200, 'report: one sender is stopped after 10 a day, others are not');
  const withCheck = { REPORTS, TURNSTILE_SITE_KEY: 'k', TURNSTILE_SECRET: 's' };
  ok((await state(withCheck)).sitekey === 'k' && (await post(good, { e: withCheck, ip: '3.3.3.3' })).status === 403, 'report: with the human check on, a report that fails it is refused');

  if (bad.length) { console.error('FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log(`test_functions: ${n} checks pass (fire, geocode, zoning and report server functions, with stand-in outside services)`);
})().catch(e => { console.error(e); process.exit(1); });
