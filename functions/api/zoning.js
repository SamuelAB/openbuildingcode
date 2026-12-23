// Cloudflare Pages Function: zoning at a point, straight from the city's own published zoning map.
// GET /api/zoning?place=ON-ottawa&lat=45.42&lon=-75.69
// For each layer listed for the place in data/zoning/sources.json, asks the city's map service which zone covers the
// point, then adds the rules we have read for that zone (data/zoning/zones/{place}.json). Every value says where it came
// from and how current it is. Facts we could not find are listed under "missing", never guessed.
const json = (body, status = 200, maxAge = 3600) => new Response(JSON.stringify(body, null, 1), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'access-control-allow-origin': '*' } });
const UA = { 'user-agent': 'openbuildingcode.ca zoning lookup (+https://openbuildingcode.ca/about.html)', accept: 'application/json' };
const SKIP = /^(objectid|fid|shape|shape[._].*|globalid.*|st_area.*|st_length.*|geom|geo_shape|geo_point_2d|hexcode|.*_fr|.*_fr2|created_.*|modified_.*|last_edited.*|unique_id|uniqueid|znuid|id)$/i;
// The facts a design needs from zoning, in the order they are shown.
const FACTS = [
  ['zone', 'Zone'],
  ['uses', 'Buildings and uses allowed'],
  ['height_max_m', 'Maximum height', 'm'],
  ['storeys_min', 'Minimum storeys'],
  ['storeys_max', 'Maximum storeys'],
  ['front_setback_min_m', 'Front setback, at least', 'm'],
  ['side_setback_min_m', 'Side setback, at least', 'm'],
  ['flanking_setback_min_m', 'Street-side setback on a corner lot, at least', 'm'],
  ['rear_setback_min_m', 'Rear setback, at least', 'm'],
  ['coverage_min_pct', 'Share of the lot a building must cover, at least', '%'],
  ['coverage_max_pct', 'Share of the lot a building may cover, at most', '%'],
  ['far_max', 'Floor area allowed, as a multiple of the lot area'],
  ['units_min', 'Homes in the building, at least'],
  ['units_max', 'Homes allowed on the lot, at most'],
  ['units_per_ha_max', 'Homes per hectare, at most'],
  ['lot_width_min_m', 'Lot width, at least', 'm'],
  ['lot_area_min_m2', 'Lot area, at least', 'm²'],
];
const pick = (attrs, names) => { for (const n of [].concat(names || [])) { const k = Object.keys(attrs).find(a => a.toLowerCase() === n.toLowerCase()); if (k && attrs[k] !== null && !/^\s*(<?null>?)?\s*$/i.test(String(attrs[k]))) return attrs[k]; } return null; };
const day = ms => (ms && !isNaN(new Date(ms))) ? new Date(ms).toISOString().slice(0, 10) : null;

// trace: with ?debug=1, a list for this one request of what each city service answered, to fix field names
async function getJSON(url, ttl = 3600, trace = null) {
  const r = await fetch(url, { headers: UA, cf: { cacheTtl: ttl, cacheEverything: true } });
  const t = await r.text();
  if (trace) trace.push({ url, status: r.status, body: t.slice(0, 1500) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = JSON.parse(t);
  if (d && d.error) throw new Error(d.error.message || 'service error');
  return d;
}

// ArcGIS: query the layer at the point; if the service only allows map drawing, use "identify" on it instead.
async function arcgis(layer, lat, lon, trace) {
  const base = layer.url.replace(/\/+$/, '');
  const q = `${base}/query?geometry=${lon},${lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json`;
  let feats = null, err = null;
  try { feats = (await getJSON(q, 600, trace)).features?.map(f => f.attributes); } catch (e) { err = e; }
  if (!feats) {
    const m = base.match(/^(.*\/MapServer)\/(\d+)$/);
    if (!m) throw err || new Error('no result');
    const d = 0.0005;
    const id = `${m[1]}/identify?geometry=${lon},${lat}&geometryType=esriGeometryPoint&sr=4326&layers=all:${m[2]}&tolerance=0&mapExtent=${lon - d},${lat - d},${lon + d},${lat + d}&imageDisplay=200,200,96&returnGeometry=false&f=json`;
    feats = (await getJSON(id, 600, trace)).results?.map(r => r.attributes) || [];
  }
  let date = null;
  try {
    const meta = await getJSON(`${base}?f=json`, 86400, trace);
    date = day(meta.editingInfo?.dataLastEditDate || meta.editingInfo?.lastEditDate);
  } catch (e) { /* the date is optional */ }
  return { feats, date };
}

// Opendatasoft portals (Vancouver): records whose shape contains the point.
async function ods(layer, lat, lon, trace) {
  const base = layer.url.replace(/\/+$/, '');
  let feats = null, err;
  for (const g of [].concat(layer.geometry_field || ['geom', 'geo_shape'])) {
    try {
      const d = await getJSON(`${base}/records?limit=5&where=${encodeURIComponent(`intersects(${g}, geom'POINT(${lon} ${lat})')`)}`, 600, trace);
      feats = (d.results || []).map(r => r); break;
    } catch (e) { err = e; }
  }
  if (!feats) throw err;
  let date = null;
  try { const m = await getJSON(base, 86400, trace); date = day(m.metas?.default?.data_processed || m.metas?.default?.modified); } catch (e) { }
  return { feats, date };
}

// Socrata portals (Edmonton): rows whose shape contains the point.
async function socrata(layer, lat, lon, trace) {
  const m = layer.url.match(/^(https:\/\/[^/]+)\/resource\/([\w-]+)/);
  let feats = null, err;
  for (const g of [].concat(layer.geometry_field || ['the_geom', 'geometry', 'multipolygon', 'geometry_multipolygon'])) {
    try {
      const d = await getJSON(`${m[1]}/resource/${m[2]}.json?$limit=5&$where=${encodeURIComponent(`intersects(${g}, 'POINT (${lon} ${lat})')`)}`, 600, trace);
      if (Array.isArray(d)) { feats = d.map(r => Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v !== 'object'))); break; }
    } catch (e) { err = e; }
  }
  if (!feats) throw err || new Error('no result');
  let date = null;
  try { const v = await getJSON(`${m[1]}/api/views/${m[2]}.json`, 86400, trace); date = day((v.rowsUpdatedAt || v.viewLastModified) * 1000); } catch (e) { }
  return { feats, date };
}

function readLayer(layer, a) {
  const z = layer.zone || {};
  const out = { values: {}, details: {} };
  if (z.code) out.code = pick(a, z.code);
  if (z.label) out.label = pick(a, z.label);
  if (z.name) out.name = pick(a, z.name);
  if (z.rules_url) { out.rules_url = pick(a, z.rules_url); if (out.rules_url && z.rules_url_prefix && !/^https?:/.test(out.rules_url)) out.rules_url = z.rules_url_prefix + out.rules_url; }
  for (const v of layer.values || []) {
    let x = pick(a, v.field);
    if (x === null) continue;
    if (v.number) { x = Number(String(x).replace(/[^0-9.\-]/g, '')); if (!isFinite(x) || (v.zero_means_none && x === 0)) continue; }
    out.values[v.key] = x;
  }
  // height and floor area written into the zone label on the map, such as "RM h16.0" or "CM f3.0h20"
  if (layer.label_modifiers && out.label) {
    const MOD = { h: 'height_max_m', f: 'far_max', d: 'units_per_ha_max' };
    for (const tok of String(out.label).split(/\s+/).slice(1)) for (const m of tok.matchAll(/([hfd])(\d+(?:\.\d+)?)/gi)) {
      const k = MOD[m[1].toLowerCase()];
      if (k && out.values[k] === undefined) { out.values[k] = Number(m[2]); out.from_label = true; }
    }
  }
  for (const [k, v] of Object.entries(a)) if (!SKIP.test(k) && v !== null && !/^\s*(<?null>?)?\s*$/i.test(String(v)) && typeof v !== 'object') out.details[k] = v;
  return out;
}

const norm = s => String(s || '').trim().toUpperCase();
function findZone(table, codes) {
  if (!table) return null;
  const zones = table.zones || {};
  for (const c of codes.filter(Boolean)) {
    const n = norm(c);
    if (zones[n]) return [n, zones[n]];
    const base = n.split(/[\s(\[]/)[0];
    if (zones[base]) return [base, zones[base]];
    // longest zone key the code starts with, e.g. "RM h16.0" -> RM, "N3A" -> N3 only when listed as a family
    const k = Object.keys(zones).filter(z => zones[z].family && n.startsWith(z)).sort((a, b) => b.length - a.length)[0];
    if (k) return [k, zones[k]];
  }
  return null;
}

async function picked(cfg, table, u, base) {
  const boroughs = (table && table.boroughs) || {};
  const list = Object.entries(boroughs).map(([id, b]) => ({ id, name: b.name, bylaw: b.bylaw || null, zone_sheet: b.zone_sheet || null, zone_grid: b.zone_grid || null, zone_map: b.zone_map || null }));
  const bid = (u.searchParams.get('borough') || '').slice(0, 60), zone = (u.searchParams.get('zone') || '').trim().slice(0, 20);
  const b = boroughs[bid];
  const pick = { by: cfg.pick_zone.by || 'borough', boroughs: list, find_zone: (table && table.find_zone) || cfg.map || null };
  const out = { ...base, bylaw: cfg.bylaw || null, map: cfg.map || null, layers: [], pick };
  if (!b || !/^[A-Za-z0-9.\-]{1,12}$/.test(zone)) return { ...out, status: 'pick-zone', facts: {}, missing: FACTS.map(f => f[0]), rules: null };
  const facts = { zone: { value: zone, code: zone, name: b.name, from: { kind: 'typed', title: 'Zone number typed from the City map', url: pick.find_zone && pick.find_zone.url, read_on: base.read_at.slice(0, 10) } } };
  const sheet = b.zone_sheet ? b.zone_sheet.replace('{zone}', encodeURIComponent(zone)) : null;
  const z = ((table && table.zones) || {})[bid + ':' + zone];
  const rules = { code: zone, name: b.name, section: null, url: sheet || (b.zone_grid && b.zone_grid.url) || (b.bylaw && b.bylaw.url) || null, read: z ? z.read || table.read : null, notes: [] };
  if (z) {
    const from = { kind: 'zoning-text', title: `${b.bylaw ? b.bylaw.title + ', ' : ''}${z.section || 'zone ' + zone}`, url: z.url || sheet, read_on: z.read || table.read || null };
    for (const [k, v0] of Object.entries(z.facts || {})) {
      const v = typeof v0 === 'object' && !Array.isArray(v0) ? v0 : { value: v0 };
      if (v.value === null || v.value === undefined) continue;
      facts[k] = { value: v.value, ...(v.note ? { note: v.note } : {}), from: { ...from, ...(v.where ? { section: v.where } : {}) } };
    }
    rules.notes.push(...(z.notes || []));
  } else rules.notes.push(`We have not read the rules for zone ${zone} yet. ${sheet ? 'Its zone sheet is linked below.' : 'Read them in the borough by-law linked below.'}`);
  return { ...out, status: 'found', bylaw: b.bylaw ? { title: b.bylaw.title + ' (' + b.name + ')', url: b.bylaw.url || (cfg.bylaw && cfg.bylaw.url) } : cfg.bylaw || null, facts, missing: FACTS.map(f => f[0]).filter(k => !facts[k]), rules, borough: bid };
}

export async function onRequestGet({ request, env, waitUntil }) {
  const u = new URL(request.url);
  const place = (u.searchParams.get('place') || '').slice(0, 60);
  const lat = +u.searchParams.get('lat'), lon = +u.searchParams.get('lon');
  if (!/^[A-Z]{2}(-[a-z0-9-]+)?$/.test(place) || !(lat > 41 && lat < 84) || !(lon > -142 && lon < -52)) return json({ error: 'bad-request', usage: '/api/zoning?place=ON-ottawa&lat=45.4215&lon=-75.6972' }, 400, 0);
  const debug = u.searchParams.get('debug') === '1';
  const trace = debug ? [] : null; // local to this request, so two visitors' lookups can never mix
  const cache = caches.default;
  const key = new Request(`https://cache.openbuildingcode.ca/zoning/v1/${place}/${lat.toFixed(5)},${lon.toFixed(5)}`);
  const hit = !debug && await cache.match(key);
  if (hit) return hit;
  const asset = async p => { try { const r = await env.ASSETS.fetch(new URL(p, u.origin)); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  const sources = await asset('/data/zoning/sources.json');
  const cfg = sources && sources.places && sources.places[place];
  const now = new Date().toISOString();
  const base = { place, lat, lon, read_at: now, about: 'https://openbuildingcode.ca/docs/ZONING.html' };
  // A city with no open zoning data, such as Montréal: the person picks the borough and types the zone number from the
  // city's map (&borough=plateau&zone=0390). We give the borough's by-law and zone sheet, and the rules we have read.
  if (cfg && cfg.pick_zone && cfg.zones) return json(await picked(cfg, await asset(cfg.zones), u, base), 200, 3600);
  if (!cfg || !(cfg.layers || []).length) return json({ ...base, status: 'no-source', bylaw: (cfg && cfg.bylaw) || null, map: (cfg && cfg.map) || null, facts: {}, missing: FACTS.map(f => f[0]), layers: [] }, 200, 86400);

  const layers = await Promise.all((cfg.layers || []).map(async layer => {
    const meta = { id: layer.id, title: layer.title, publisher: layer.publisher, service_url: layer.url, dataset_url: layer.dataset_url || null, licence: layer.licence || null };
    try {
      const { feats, date } = await ({ ods, socrata }[layer.kind] || arcgis)(layer, lat, lon, trace);
      if (!feats.length) return { ...meta, status: 'outside', data_date: date };
      const r = readLayer(layer, feats[0]);
      return { ...meta, status: 'found', data_date: date || (layer.date_field ? day(Date.parse(String(pick(feats[0], layer.date_field) || '').replace(/(\d{4}).*$/, '$1') + ' 12:00 UTC')) : null), role: layer.role || 'zone', ...r, more: feats.length > 1 ? feats.length - 1 : 0 };
    } catch (e) { return { ...meta, status: 'error', error: String(e.message || e).slice(0, 200) }; }
  }));

  // facts: site-specific map values first, then the rules we read for the zone
  const facts = {};
  const src = l => ({ kind: 'city-map', title: l.title, publisher: l.publisher, url: l.dataset_url || l.service_url, data_date: l.data_date || null, read_at: now });
  const zoneLayer = layers.find(l => l.status === 'found' && (l.role === 'zone') && (l.code || l.label));
  if (zoneLayer) facts.zone = { value: zoneLayer.label || zoneLayer.code, code: zoneLayer.code || null, name: zoneLayer.name || null, from: src(zoneLayer) };
  for (const l of layers) if (l.status === 'found') for (const [k, v] of Object.entries(l.values || {})) if (!facts[k]) facts[k] = { value: v, from: src(l) };
  let rules = null;
  if (cfg.zones && zoneLayer) {
    const table = await asset(cfg.zones);
    const m = findZone(table, [zoneLayer.code, zoneLayer.label]);
    if (m) {
      const [code, z] = m;
      rules = { code, name: z.name || null, section: z.section || null, url: z.url || null, read: z.read || table.read || null, notes: z.notes || [] };
      const from = { kind: 'zoning-text', title: `${table.bylaw || 'Zoning by-law'}${z.section ? ', ' + z.section : ''}`, url: z.url || table.url || null, read_on: z.read || table.read || null };
      for (const [k, v0] of Object.entries(z.facts || {})) {
        const v = typeof v0 === 'object' && !Array.isArray(v0) ? v0 : { value: v0 };
        if (v.value === null || v.value === undefined) { if (v.note) rules.notes.push(v.note); continue; }
        if (facts[k]) { if (v.note) facts[k].also = v.note; continue; }
        facts[k] = { value: v.value, ...(v.note ? { note: v.note } : {}), from: { ...from, ...(v.where ? { section: v.where } : {}) } };
      }
    }
  }
  if (zoneLayer && zoneLayer.rules_url && !rules) rules = { url: zoneLayer.rules_url };
  const missing = FACTS.map(f => f[0]).filter(k => !facts[k]);
  const res = json({ ...base, status: zoneLayer ? 'found' : layers.some(l => l.status === 'error') ? 'error' : 'outside', bylaw: cfg.bylaw || null, map: cfg.map || null, facts, missing, rules, layers, ...(debug ? { trace } : {}) });
  if (zoneLayer && !debug) waitUntil(cache.put(key, res.clone()));
  return res;
}
