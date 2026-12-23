// Cloudflare Pages Function: the nearest fire stations to a point, with road distance and driving time.
// GET /api/fire?lat=45.42&lon=-75.69
// Stations: OpenStreetMap (amenity=fire_station), through the Overpass API. Open Database Licence.
// Road distance and time: OSRM routing on OpenStreetMap roads (router.project-osrm.org), car speeds, no traffic.
// Used for the code rules that change when the fire department is slow to arrive (9.10.14.3, 9.10.15.3, 3.2.3.1).
const json = (body, status = 200, maxAge = 604800) => new Response(JSON.stringify(body, null, 1), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'access-control-allow-origin': '*' } });
const UA = { 'user-agent': 'openbuildingcode.ca fire station distance (+https://openbuildingcode.ca/docs/ZONING.html)' };
// public Overpass servers; any one can be down, so try them in turn
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const km = (a, b) => { const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r, x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

// trace: with ?debug=1, a list for this one request of what each outside service answered
async function stations(lat, lon, radius, trace) {
  const q = `[out:json][timeout:20];(node["amenity"="fire_station"](around:${radius},${lat},${lon});way["amenity"="fire_station"](around:${radius},${lat},${lon});relation["amenity"="fire_station"](around:${radius},${lat},${lon}););out center tags 60;`;
  let err;
  for (const host of OVERPASS) {
    try {
      const r = await fetch(host, { signal: AbortSignal.timeout(12000), method: 'POST', headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
      const t = await r.text();
      if (trace) trace.push({ host, status: r.status, body: t.slice(0, 600) });
      if (!r.ok || t[0] !== '{') { err = new Error(`map data server ${new URL(host).host} answered ${r.status}${t[0] === '{' ? '' : ' with an error page'}`); continue; }
      const d = JSON.parse(t);
      if (d.remark && /error/i.test(d.remark) && !d.elements.length) { err = new Error(d.remark); continue; }
      return d.elements.map(e => {
        const p = e.type === 'node' ? { lat: e.lat, lon: e.lon } : e.center;
        const g = e.tags || {};
        if (!p) return null;
        const vol = g['fire_station:type'] || g['operator:type'] || g.volunteer || null;
        return { name: g.name || g['name:en'] || g['name:fr'] || g.operator || 'Fire station', operator: g.operator || null, lat: p.lat, lon: p.lon, crew: /volunteer|yes/i.test(String(vol || '')) ? 'volunteer' : /career|full|professional/i.test(String(vol || '')) ? 'full-time' : null, osm: `https://www.openstreetmap.org/${e.type}/${e.id}` };
      }).filter(Boolean);
    } catch (e) { err = e; }
  }
  throw err || new Error('map data unavailable');
}

async function drive(from, list, trace) {
  const coords = [from, ...list].map(p => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const src = list.map((_, i) => i + 1).join(';');
  const u = `https://router.project-osrm.org/table/v1/driving/${coords}?sources=${src}&destinations=0&annotations=duration,distance`;
  const r = await fetch(u, { headers: UA });
  const t = await r.text();
  if (trace) trace.push({ url: u, status: r.status, body: t.slice(0, 600) });
  if (!r.ok) throw new Error(`routing HTTP ${r.status}`);
  const d = JSON.parse(t);
  if (d.code !== 'Ok') throw new Error(d.message || d.code);
  return list.map((_, i) => ({ s: d.durations[i] && d.durations[i][0], m: d.distances && d.distances[i] && d.distances[i][0] }));
}

// when no OpenStreetMap server answers: our copy of Overture Maps fire stations (data/fire/stations-ca.json)
async function bundled(env, request, here) {
  const r = await env.ASSETS.fetch(new URL('/data/fire/stations-ca.json', request.url));
  const d = await r.json();
  return d.stations.map(([lat, lon, name, vol]) => ({ name, operator: null, lat, lon, crew: vol ? 'volunteer' : null, osm: null, d: km(here, { lat, lon }) }))
    .filter(s => s.d < 200).sort((a, b) => a.d - b.d).slice(0, 12).map(({ d, ...s }) => s);
}

export async function onRequestGet({ request, waitUntil, env }) {
  const u = new URL(request.url);
  const lat = +u.searchParams.get('lat'), lon = +u.searchParams.get('lon');
  if (!(lat > 41 && lat < 84) || !(lon > -142 && lon < -52)) return json({ error: 'bad-request', usage: '/api/fire?lat=45.4215&lon=-75.6972' }, 400, 0);
  const debug = u.searchParams.get('debug') === '1';
  const trace = debug ? [] : null; // local to this request, so two visitors' lookups can never mix
  const cache = caches.default;
  const key = new Request(`https://cache.openbuildingcode.ca/fire/v1/${lat.toFixed(4)},${lon.toFixed(4)}`);
  const hit = !debug && await cache.match(key);
  if (hit) return hit;
  const here = { lat, lon };
  const base = {
    lat, lon, read_at: new Date().toISOString(),
    sources: {
      stations: { title: 'OpenStreetMap fire stations', url: 'https://www.openstreetmap.org/copyright', licence: 'Open Database Licence' },
      roads: { title: 'OSRM routing on OpenStreetMap roads', url: 'https://project-osrm.org/', note: 'Car driving time at road speeds, with no traffic, lights or sirens' }
    }
  };
  let list = [], from = 'openstreetmap';
  try {
    for (const radius of [30000, 80000, 200000]) { list = await stations(lat, lon, radius, trace); if (list.length) break; }
  } catch (e) {
    base.openstreetmap_error = String(e.message || e);
    try { list = await bundled(env, request, here); from = 'overture'; }
    catch (e2) { return json({ ...base, status: 'error', error: base.openstreetmap_error, ...(debug ? { trace } : {}) }, 200, 0); }
  }
  base.stations_from = from;
  if (from === 'overture') base.sources.stations = { title: 'Overture Maps places (fire stations), release 2026-11-18', url: 'https://docs.overturemaps.org/attribution/', licence: 'Community Data License Agreement Permissive 2.0', note: 'Used because no OpenStreetMap server answered. This list misses some stations, so a slow answer may be too pessimistic.' };
  if (!list.length) return json({ ...base, status: 'none', stations: [], ...(debug ? { trace } : {}) }, 200, 86400);
  list.forEach(s => { s.km_straight = +km(here, s).toFixed(2); });
  list.sort((a, b) => a.km_straight - b.km_straight);
  list = list.slice(0, 6);
  let routed = true;
  try {
    const d = await drive(here, list, trace);
    d.forEach((x, i) => { if (x.s != null) { list[i].minutes = +(x.s / 60).toFixed(1); list[i].km_road = +(x.m / 1000).toFixed(1); } });
    list.sort((a, b) => (a.minutes ?? 1e9) - (b.minutes ?? 1e9));
  } catch (e) { routed = false; base.routing_error = String(e.message || e); }
  const n = list[0];
  // the rule's test is time from the call to the first truck arriving; driving is only part of it
  const handling = 64 / 60, turnout = 80 / 60; // NFPA 1710 (2020) targets for a full-time crew: call handling 64 s, turnout 80 s
  let verdict = null;
  if (routed && n.minutes != null) {
    const est = n.minutes + handling + turnout;
    verdict = n.minutes > 10 ? 'slow' : est > 10 ? 'likely-slow' : n.minutes > 6 ? 'depends-on-crew' : 'likely-fast';
    // the backup list misses stations, so it can only prove a station is close, never that none is
    if (from === 'overture' && (verdict === 'slow' || verdict === 'likely-slow')) verdict = 'unsure';
    base.estimate = { full_time_crew_minutes: +est.toFixed(1), parts: { call_handling: handling, crew_turnout: turnout, drive: n.minutes }, basis: 'Call handling 64 s and crew turnout 80 s are the NFPA 1710 targets for full-time crews; volunteer crews first travel to the station, which adds several minutes.' };
  }
  const res = json({ ...base, status: 'found', routed, verdict, nearest: n, stations: list, rules: ['9.10.14.3', '9.10.15.3', '3.2.3.1'], ...(debug ? { trace } : {}) });
  if (!debug && from === 'openstreetmap') waitUntil(cache.put(key, res.clone()));
  return res;
}
