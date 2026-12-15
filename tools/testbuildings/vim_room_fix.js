/* Repairs window and door room links in a VIM made by Revit 2027's own VIM export, in place (same file size).
   1. The export writes each room twice: one Room row for the room itself and a second row, with the same UniqueId,
      that the windows' and doors' From/To room point at. The checker then sees every room twice, one copy with the
      windows and one without. This points every From/To room and element room at the first row and empties the
      second row's element, so the checker skips it.
   2. Revit leaves From/To room empty on some windows (a high hopper in a bedroom has neither) although the window
      stands in a room. With <model.vim>.rooms.json (written by revit_export_vim.py) those get the room Revit reports.
   Usage: node tools/testbuildings/vim_room_fix.js <model.vim>   (reads <model.vim>.rooms.json when it is there) */
const fs = require('fs'), path = require('path');
const { bfast } = require(path.join(__dirname, '..', 'ifc', 'vim_room_links.js'));
const int32s = (buf, [b, e]) => { const a = []; for (let o = b; o < e; o += 4) a.push(buf.readInt32LE(o)); return a; };

function fix(vimPath) {
  const buf = fs.readFileSync(vimPath), top = bfast(buf, 0), ents = bfast(buf, top.entities[0]);
  const [sb, se] = top.strings, str = buf.toString('utf8', sb, se).split('\0');
  const table = name => bfast(buf, ents[name][0]);
  const col = (t, prefix) => Object.keys(t).find(k => k.startsWith(prefix));
  const el = table('Vim.Element'), room = table('Vim.Room'), fi = table('Vim.FamilyInstance');
  const uid = int32s(buf, el[col(el, 'string:UniqueId')]).map(i => str[i]);
  const roomElK = col(room, 'index:Vim.Element:Element'), roomEl = int32s(buf, room[roomElK]);
  const fromK = col(fi, 'index:Vim.Room:FromRoom'), toK = col(fi, 'index:Vim.Room:ToRoom'), fiEl = int32s(buf, fi[col(fi, 'index:Vim.Element:Element')]);
  const elRoomK = col(el, 'index:Vim.Room:Room');
  const put = (k, t, row, v) => buf.writeInt32LE(v, t[k][0] + row * 4);
  // 1. duplicate rooms
  const first = new Map(), canon = roomEl.map((e, r) => { const u = e >= 0 ? uid[e] : null; if (!u) return r; if (!first.has(u)) first.set(u, r); return first.get(u); });
  let dup = 0, moved = 0;
  canon.forEach((c, r) => { if (c !== r) { put(roomElK, room, r, -1); dup++; } });
  const remap = (k, t) => { if (!k) return; int32s(buf, t[k]).forEach((r, row) => { if (r >= 0 && canon[r] !== r) { put(k, t, row, canon[r]); moved++; } }); };
  remap(fromK, fi); remap(toK, fi); remap(elRoomK, el);
  // 2. windows and doors Revit left without From/To room
  let filled = 0; const side = vimPath + '.rooms.json';
  if (fs.existsSync(side)) {
    const rev = JSON.parse(fs.readFileSync(side, 'utf8')), roomOfUid = new Map([...first]);
    const from = int32s(buf, fi[fromK]), to = int32s(buf, fi[toK]);
    fiEl.forEach((e, row) => {
      const s = rev[uid[e]]; if (!s || from[row] >= 0 || to[row] >= 0) return;
      const r = roomOfUid.get(s[2]); if (r === undefined) return;
      put(toK, fi, row, r); filled++; console.log(`${uid[e]}: no From/To room in Revit; set To room to row ${r} (the room it stands in)`);
    });
  } else console.log(`No ${path.basename(side)}: windows without a From/To room stay unlinked.`);
  fs.writeFileSync(vimPath, buf);
  console.log(`${dup} duplicate room rows emptied, ${moved} links moved to the first row, ${filled} windows or doors given their room.`);
}
if (require.main === module) { if (!process.argv[2]) { console.log('Usage: node tools/testbuildings/vim_room_fix.js <model.vim>'); process.exitCode = 2; } else fix(process.argv[2]); }
module.exports = { fix };
