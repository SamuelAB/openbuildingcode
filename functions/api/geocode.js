// Cloudflare Pages Function: address suggestions for the zoning lookup (find.html, check.html).
// GET /api/geocode?q=110 Laurier Ave W, Ottawa[&lang=fr]
// Uses the Government of Canada's free geolocation service (Natural Resources Canada, Open Government Licence - Canada):
// https://geogratis.gc.ca/site/eng/geoloc . Runs on our server so the visitor's browser talks only to this site.
const HOST = 'https://www.geolocator.api.geo.ca/geolocation';
const json = (body, status = 200, maxAge = 86400) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'access-control-allow-origin': '*' } });
const KIND = { Street: 'address', Intersection: 'intersection', Geoname: 'place', FSA: 'postal-code', NTS: 'map-sheet' };

export async function onRequestGet({ request, waitUntil }) {
  const u = new URL(request.url);
  const q = (u.searchParams.get('q') || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const lang = u.searchParams.get('lang') === 'fr' ? 'fr' : 'en';
  if (q.length < 3) return json({ results: [] }, 200, 60);
  const cache = caches.default;
  const key = new Request(`https://cache.openbuildingcode.ca/geocode/${lang}?q=${encodeURIComponent(q.toLowerCase())}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  let data;
  try {
    const r = await fetch(`${HOST}/${lang}/locate?q=${encodeURIComponent(q)}`, { headers: { 'user-agent': 'openbuildingcode.ca address lookup (+https://openbuildingcode.ca/about.html)' }, cf: { cacheTtl: 86400 } });
    if (!r.ok) return json({ error: 'geocoder-unavailable', status: r.status }, 502, 0);
    data = await r.json();
  } catch (e) { return json({ error: 'geocoder-unavailable' }, 502, 0); }
  const results = (Array.isArray(data) ? data : []).map(d => {
    const type = String(d.type || '').split('.').pop();
    const c = d.geometry && d.geometry.coordinates;
    if (!c || c.length < 2) return null;
    return { label: d.title, kind: KIND[type] || type.toLowerCase(), exact: d.qualifier === 'LOCATION', lon: +(+c[0]).toFixed(6), lat: +(+c[1]).toFixed(6) };
  }).filter(r => r && r.kind !== 'map-sheet').slice(0, 8);
  const res = json({ source: { name: 'Natural Resources Canada geolocation service', url: 'https://geogratis.gc.ca/site/eng/geoloc', licence: 'Open Government Licence - Canada' }, results });
  waitUntil(cache.put(key, res.clone()));
  return res;
}
