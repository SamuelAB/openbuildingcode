/* Put the rooms that windows and doors open into back into a VIM made from an IFC file.
   The VIM IFC converter keeps windows, doors and spaces but drops IfcRelSpaceBoundary, so the checker cannot tell
   which room a window serves. This reads the boundaries from the IFC and writes each window's or door's rooms into
   the VIM's FamilyInstance From room / To room columns, in place (same file size; nothing else changes).
   Needs an IFC exported with space boundaries (Revit: IFC export setup, "Space boundaries: 1st level").
   Usage: node tools/ifc/vim_room_links.js <model.ifc> <model.vim> [out.vim]   (no out: prints what it would write) */
const fs = require('fs');

// BFast: 32-byte header (magic, dataStart, dataEnd, count as int64), then count [begin, end) int64 ranges; buffer 0 holds the names.
function bfast(buf, base) {
  const n = Number(buf.readBigInt64LE(base + 24)), out = {};
  const r = i => [base + Number(buf.readBigInt64LE(base + 32 + i * 16)), base + Number(buf.readBigInt64LE(base + 40 + i * 16))];
  const [nb, ne] = r(0);
  const names = buf.toString('utf8', nb, ne).split('\0');
  for (let i = 1; i < n; i++) out[names[i - 1]] = r(i);
  return out;
}
const int32s = (buf, [b, e]) => { const a = []; for (let o = b; o < e; o += 4) a.push(buf.readInt32LE(o)); return a; };
function strings(buf, top) { const [b, e] = top.strings; return buf.toString('utf8', b, e).split('\0'); }

// IFC STEP: the space boundaries (space, element) and every entity's GlobalId
function ifcLinks(text) {
  const gid = new Map(), opening = new Set(), links = [];
  for (const m of text.matchAll(/^#(\d+)\s*=\s*(IFC[A-Z0-9_]+)\(\s*'([^']{22})'/gm)) {
    gid.set(m[1], m[3]); if (/^IFC(WINDOW|DOOR)(STANDARDCASE)?$/.test(m[2])) opening.add(m[1]);
  }
  for (const m of text.matchAll(/^#\d+\s*=\s*IFCRELSPACEBOUNDARY\w*\(([^;]*)\);/gm)) {
    const f = m[1].split(',').map(s => s.trim());
    // GlobalId, OwnerHistory, Name, Description, RelatingSpace, RelatedBuildingElement, ...
    // only windows and doors: walls and slabs bound every room they touch, which says nothing about what serves the room
    if (/^#\d+$/.test(f[4]) && opening.has(f[5].slice(1))) links.push([gid.get(f[4].slice(1)), gid.get(f[5].slice(1))]);
  }
  return links.filter(([s, e]) => s && e);
}

function main(ifcPath, vimPath, outPath) {
  const links = ifcLinks(fs.readFileSync(ifcPath, 'latin1'));
  if (!links.length) { console.log('No space boundaries in the IFC: export it again with space boundaries turned on.'); return 1; }
  const buf = fs.readFileSync(vimPath);
  const top = bfast(buf, 0), ents = bfast(buf, top.entities[0]), str = strings(buf, top);
  const table = name => bfast(buf, ents[name][0]);
  const col = (t, prefix) => Object.keys(t).find(k => k.startsWith(prefix));
  const el = table('Vim.Element'), room = table('Vim.Room'), fi = table('Vim.FamilyInstance');
  const uid = int32s(buf, el[col(el, 'string:UniqueId')] || []).map(i => str[i]);
  const byGid = new Map(uid.map((u, i) => [u, i]));
  const roomOfEl = new Map(int32s(buf, room[col(room, 'index:Vim.Element:Element')]).map((e, r) => [e, r]));
  const fiEl = int32s(buf, fi[col(fi, 'index:Vim.Element:Element')]);
  const fromK = col(fi, 'index:Vim.Room:FromRoom'), toK = col(fi, 'index:Vim.Room:ToRoom');
  if (!fromK || !toK) { console.log('This VIM has no From/To room columns on family instances.'); return 1; }
  const rooms = new Map(); // family instance row -> room rows
  for (const [sg, eg] of links) {
    const r = roomOfEl.get(byGid.get(sg)), e = byGid.get(eg); if (r === undefined || e === undefined) continue;
    const row = fiEl.indexOf(e); if (row < 0) continue; // walls and slabs are not family instances
    const set = rooms.get(row) || []; if (!set.includes(r)) set.push(r); rooms.set(row, set);
  }
  for (const [row, rs] of rooms) {
    const [a, b = -1] = rs;
    buf.writeInt32LE(a, fi[fromK][0] + row * 4); buf.writeInt32LE(b, fi[toK][0] + row * 4);
    console.log(`element ${fiEl[row]} (${uid[fiEl[row]]}): rooms ${rs.join(', ')}${rs.length > 2 ? ' (more than two; kept the first two)' : ''}`);
  }
  console.log(`${rooms.size} windows or doors linked to rooms from ${links.length} space boundaries.`);
  if (outPath) { fs.writeFileSync(outPath, buf); console.log('wrote ' + outPath); }
  return 0;
}
if (require.main === module) process.exitCode = main(...process.argv.slice(2));
module.exports = { bfast, ifcLinks };
