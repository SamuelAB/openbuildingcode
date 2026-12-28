/* Copied from openbep, vim-flex/ComplianceDashboard/floor-plan.js. Change it there and copy it here. */
// Floor plans cut from the model's own geometry: one per level, every line and fill knows its element.
// Reads the .vim file's bytes through `read([[offset, length], ...]) -> [Uint8Array]`, so the web page (a buffer) and
// VIM Flex (SQL slices) run the same code. Heights and lengths in the file are feet; the plan is in metres, y up.
// FloorPlan.build({ read, key: 'id' | 'index', only: [level names] | null, maxBytes }) -> { floors, names, at, tooBig, units }
// Some converters write level heights in another unit than the geometry; units is then the factor that was applied to them.
(function (root) {
'use strict';
const FT = 0.3048, CUT = 1.2 / FT;                          // a plan is cut 1.2 m above its level
const text = new TextDecoder();
const own = b => b.slice().buffer;                          // aligned copy, so typed arrays can sit on it
const i64 = (b, at) => Number(new DataView(b.buffer, b.byteOffset, b.byteLength).getBigInt64(at, true));
async function dir(read, base) {                            // one BFAST directory: name -> [offset, length]
  const [h] = await read([[base, 32]]), n = i64(h, 24);
  if (!(n > 0 && n < 1e6)) throw new Error('not a BFAST container');
  const [r] = await read([[base + 32, n * 16]]), [a, z] = [i64(r, 0), i64(r, 8)], [t] = await read([[base + a, z - a]]);
  const names = text.decode(t).split('\0'), out = {};
  for (let i = 1; i < n; i++) out[names[i - 1]] = [base + i64(r, i * 16), i64(r, i * 16 + 8) - i64(r, i * 16)];
  return out;
}
const FLAT = /^(floors|roofs|ceilings|rooms|areas|topography|toposolid|site|walls|curtain)/i;   // never drawn as seen from above

async function build({ read, key, only, maxBytes }) {
  const top = await dir(read, 0), g = await dir(read, top.geometry[0]), en = await dir(read, top.entities[0]);
  const G = n => g[Object.keys(g).find(k => k.startsWith('g3d:' + n))] || [0, 0];
  const need = ['vertex:position', 'corner:index', 'mesh:submeshoffset', 'submesh:indexoffset', 'instance:transform', 'instance:mesh', 'instance:flags'].map(G);
  if (need.reduce((s, r) => s + r[1], 0) > (maxBytes || 48e6)) return { tooBig: true, floors: [], names: {}, at: {} };
  const b = await read(need), F = i => new Float32Array(own(b[i])), I = i => new Int32Array(own(b[i]));
  const pos = F(0), idx = I(1), mesh = I(2), sub = I(3), tr = F(4), im = I(5), flags = new Uint16Array(own(b[6]));

  const col = async (table, name, T) => { const d = en[table] && await dir(read, en[table][0]), k = d && Object.keys(d).find(x => x === name); return k ? new T(own((await read([d[k]]))[0])) : new T(0); };
  const strings = text.decode((await read([top.strings]))[0]).split('\0'), S = i => (i >= 0 ? strings[i] || '' : '');
  const node = await col('Vim.Node', 'index:Vim.Element:Element', Int32Array), name = await col('Vim.Element', 'string:Name', Int32Array);
  const cat = await col('Vim.Element', 'index:Vim.Category:Category', Int32Array), catName = await col('Vim.Category', 'string:Name', Int32Array);
  let id = await col('Vim.Element', 'long:Id', BigInt64Array); if (!id.length) id = await col('Vim.Element', 'int:Id', Int32Array);
  const z = await col('Vim.Level', 'double:Elevation', Float64Array), lvEl = await col('Vim.Level', 'index:Vim.Element:Element', Int32Array);
  const keyOf = e => key === 'index' ? e : Number(id[e]);

  const lvOf = await col('Vim.Element', 'index:Vim.Level:Level', Int32Array), units = levelUnits();
  // levels, lowest first, one per height
  let levels = [...z].map((h, i) => ({ name: S(name[lvEl[i]]), z: h * units })).filter(l => l.name && (!only || only.includes(l.name))).sort((a, c) => a.z - c.z);
  levels = levels.filter((l, i) => !i || l.z - levels[i - 1].z > .01);
  const floors = levels.map((l, i) => ({ name: l.name, z: l.z, top: i + 1 < levels.length ? levels[i + 1].z : Infinity, shapes: [], rooms: [] }));

  const names = {};
  for (let n = 0; n < im.length; n++) {
    const m = im[n], e = node[n]; if (m < 0 || e < 0) continue;
    const c = S(catName[cat[e]]), k = keyOf(e); if (flags[n] & 1 && !/^rooms$/i.test(c)) continue;      // rooms are hidden in 3D, and wanted here
    if (S(name[e])) names[k] = S(name[e]);
    const a = sub[mesh[m]], y = m + 1 < mesh.length ? sub[mesh[m + 1]] : idx.length, t = n * 16, P = new Float64Array((y - a) * 3);
    let lo = Infinity, hi = -Infinity;
    for (let i = a, o = 0; i < y; i++, o += 3) {
      const p = idx[i] * 3, u = pos[p], v = pos[p + 1], w = pos[p + 2];
      P[o] = u * tr[t] + v * tr[t + 4] + w * tr[t + 8] + tr[t + 12]; P[o + 1] = u * tr[t + 1] + v * tr[t + 5] + w * tr[t + 9] + tr[t + 13]; P[o + 2] = u * tr[t + 2] + v * tr[t + 6] + w * tr[t + 10] + tr[t + 14];
      if (P[o + 2] < lo) lo = P[o + 2]; if (P[o + 2] > hi) hi = P[o + 2];
    }
    const mid = (lo + hi) / 2, stair = /^stairs|^ramps/i.test(c);
    for (const f of floors) {
      const h = Math.min(f.z + CUT, (f.z + f.top) / 2) + 1e-4, home = mid >= f.z && mid < f.top;
      if (stair) { if (home) { const d = treads(P); if (d) f.shapes.push({ k, c, kind: 'above', d, box: boxOf(P) }); } continue; }
      if (lo < h && hi > h) {
        const loops = slice(P, h); if (!loops.length) continue;
        if (/^rooms$/i.test(c)) { const big = loops.slice().sort((p, q) => Math.abs(area(q)) - Math.abs(area(p)))[0]; f.rooms.push({ k, name: names[k] || '', d: path(loops), m2: Math.abs(loops.reduce((s, l) => s + area(l), 0)), box: boxOf2(big) }); }
        else f.shapes.push({ k, c, kind: 'cut', d: path(loops), box: boxOf2(loops.flat()) });
      } else if (home && !FLAT.test(c)) {                   // not cut, but in this storey: its footprint, dashed when it is over the cut
        const l = hull(P), bx = boxOf2(l); if (l.length > 2) f.shapes.push({ k, c, kind: lo >= h ? 'over' : 'under', d: path([l]), box: bx, dot: bx[2] < .4 && bx[3] < .4 });
      }
    }
    if (n % 2000 === 1999) await new Promise(r => setTimeout(r));
  }
  const keep = floors.filter(f => f.shapes.some(s => s.kind === 'cut') || f.rooms.length), at = {};
  keep.forEach((f, i) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of [...f.shapes, ...f.rooms]) { if (at[s.k] === undefined) at[s.k] = i; x0 = Math.min(x0, s.box[0]); y0 = Math.min(y0, s.box[1]); x1 = Math.max(x1, s.box[0] + s.box[2]); y1 = Math.max(y1, s.box[1] + s.box[3]); }
    f.box = [x0, y0, x1 - x0, y1 - y0]; });
  return { floors: keep, names, at, units };

  // Level heights should be feet, like the geometry. What stands on each level says whether they are: only when feet are
  // clearly wrong and another unit clearly right are the heights converted.
  function levelUnits() {
    const feet = new Map();
    for (let n = 0; n < im.length; n++) { const m = im[n], e = node[n]; if (m < 0 || e < 0 || !(lvOf[e] >= 0) || !/^(walls|rooms|doors|columns|structural columns)$/i.test(S(catName[cat[e]]))) continue;
      const y = m + 1 < mesh.length ? sub[mesh[m + 1]] : idx.length, t = n * 16; let lo = Infinity;
      for (let i = sub[mesh[m]]; i < y; i++) { const p = idx[i] * 3; lo = Math.min(lo, pos[p] * tr[t + 2] + pos[p + 1] * tr[t + 6] + pos[p + 2] * tr[t + 10] + tr[t + 14]); }
      if (lo < Infinity) { if (!feet.has(lvOf[e])) feet.set(lvOf[e], []); feet.get(lvOf[e]).push(lo); } }
    const at = [...feet].map(([l, v]) => [z[l], v.sort((a, b) => a - b)[v.length >> 1]]); if (at.length < 2) return 1;
    const off = s => at.reduce((t, [h, lo]) => t + Math.abs(h * s - lo), 0) / at.length, now = off(1);
    const best = [1 / FT, 1 / 304.8, 1000 / FT].sort((a, b) => off(a) - off(b))[0];          // metres, millimetres, metres divided by 1,000
    return now > 1.5 && off(best) < Math.min(1, now / 4) ? best : 1;
  }
}

/* ---------- geometry. Everything returned is in metres with y flipped, ready for SVG. */
const pt = (x, y) => [x * FT, -y * FT];
const area = l => { let s = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
const path = loops => loops.map(l => 'M' + l.map(p => p[0].toFixed(3) + ' ' + p[1].toFixed(3)).join('L') + (l.open ? '' : 'Z')).join('');
function boxOf2(l) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of l) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [a, b, c - a, d - b]; }
const boxOf = P => { const l = []; for (let i = 0; i < P.length; i += 3) l.push(pt(P[i], P[i + 1])); return boxOf2(l); };

function slice(P, h) {                                      // triangles crossing height h -> joined outlines
  const segs = [];
  for (let i = 0; i < P.length; i += 9) {
    const c = [];
    for (let j = 0; j < 3; j++) { const a = i + j * 3, b = i + (j + 1) % 3 * 3, u = P[a + 2] - h, v = P[b + 2] - h; if (u < 0 !== v < 0) { const t = u / (u - v); c.push(pt(P[a] + (P[b] - P[a]) * t, P[a + 1] + (P[b + 1] - P[a + 1]) * t)); } }
    if (c.length === 2 && Math.hypot(c[0][0] - c[1][0], c[0][1] - c[1][1]) > 1e-5) segs.push(c);
  }
  return join(segs);
}
function join(segs) {
  const q = p => Math.round(p[0] * 2000) + ',' + Math.round(p[1] * 2000), at = new Map(), used = new Uint8Array(segs.length), out = [];
  segs.forEach((s, i) => s.forEach(p => { const k = q(p); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }));
  segs.forEach((s, i) => {
    if (used[i]) return; used[i] = 1; const l = [s[0], s[1]], start = q(s[0]);
    for (;;) { const k = q(l[l.length - 1]); if (k === start) { l.pop(); break; } const n = (at.get(k) || []).find(j => !used[j]); if (n === undefined) { l.open = true; break; } used[n] = 1; l.push(q(segs[n][0]) === k ? segs[n][1] : segs[n][0]); }
    const flat = l.filter((p, j) => { if (l.open && (!j || j === l.length - 1)) return true; const a = l[(j + l.length - 1) % l.length], b = l[(j + 1) % l.length]; return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-6; }); flat.open = l.open;
    if (flat.length > (l.open ? 1 : 2)) out.push(flat);
  });
  return out;
}
function treads(P) {                                        // the outline of every surface that faces up: one shape per step
  const edges = new Map();
  for (let i = 0; i < P.length; i += 9) {
    const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
    const nz = ux * vy - uy * vx, n = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz); if (!(nz > .7 * n)) continue;
    for (let j = 0; j < 3; j++) { const a = i + j * 3, b = i + (j + 1) % 3 * 3, k = [a, b].map(p => [P[p], P[p + 1], P[p + 2]].map(v => Math.round(v * 500)).join()).sort().join(';'); const o = edges.get(k); if (o) o.n++; else edges.set(k, { n: 1, h: Math.round(P[a + 2] * 50), s: [pt(P[a], P[a + 1]), pt(P[b], P[b + 1])] }); }
  }
  const by = new Map(); for (const e of edges.values()) if (e.n === 1) { if (!by.has(e.h)) by.set(e.h, []); by.get(e.h).push(e.s); }
  return path([...by.values()].flatMap(join));
}
function hull(P) {
  const s = new Map(); for (let i = 0; i < P.length; i += 3) { const p = pt(P[i], P[i + 1]); s.set(p[0].toFixed(3) + p[1].toFixed(3), p); }
  const l = [...s.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = a => { const o = []; for (const p of a) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0]) <= 1e-9) o.pop(); o.push(p); } o.pop(); return o; };
  return [...half(l), ...half(l.slice().reverse())];
}
const reader = buffer => async list => list.map(([o, n]) => new Uint8Array(buffer, o, n));   // a .vim already in memory
root.FloorPlan = { build, reader, dir };
if (typeof module !== 'undefined') module.exports = root.FloorPlan;
})(typeof window !== 'undefined' ? window : globalThis);
