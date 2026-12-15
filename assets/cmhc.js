/* Load a design from the federal Housing Design Catalogue straight from CMHC's server (check.html).
   Each design's technical package is a zip of 19 to 70 MB on assets.cmhc-schl.gc.ca that holds one or two IFC models
   of 2 to 17 MB. This reads the zip's table of contents with a byte-range request, fetches only the IFC model and
   unpacks it in the browser. Nothing is stored on openbuildingcode.ca: CMHC's terms forbid republishing the designs.
   If the browser or the server refuses byte ranges, it downloads the whole package instead. */
(function (root) {
  'use strict';
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  // "bytes=a-b" is one of the few request headers a browser sends across sites without asking the server first.
  async function range(url, a, b) {
    const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` } });
    if (r.status !== 206) throw new Error('no byte ranges (HTTP ' + r.status + ')');
    return new Uint8Array(await r.arrayBuffer());
  }
  // The size of the package: ask for it, read the length the server announces, and hang up.
  async function sizeOf(url) {
    const ac = new AbortController();
    const r = await fetch(url, { signal: ac.signal });
    const n = Number(r.headers.get('content-length'));
    ac.abort();
    if (!r.ok || !n) throw new Error('size not announced');
    return n;
  }
  // The table of contents at the end of a zip: every file's name, sizes and where it starts.
  function directory(tail, tailStart) {
    let e = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('not a zip file');
    const cdSize = u32(tail, e + 12), cdAt = u32(tail, e + 16);
    return { cdAt, cdSize, have: cdAt >= tailStart ? tail.subarray(cdAt - tailStart, cdAt - tailStart + cdSize) : null };
  }
  function entries(cd) {
    const out = []; const td = new TextDecoder();
    for (let o = 0; o + 46 <= cd.length && u32(cd, o) === 0x02014b50;) {
      const n = u16(cd, o + 28), x = u16(cd, o + 30), c = u16(cd, o + 32);
      out.push({ name: td.decode(cd.subarray(o + 46, o + 46 + n)), method: u16(cd, o + 10), csize: u32(cd, o + 20), size: u32(cd, o + 24), at: u32(cd, o + 42) });
      o += 46 + n + x + c;
    }
    return out;
  }
  async function inflate(bytes, method) {
    if (method === 0) return bytes;
    if (method !== 8) throw new Error('unknown zip compression');
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot unpack zip files. Use a current Chrome, Edge, Firefox or Safari.');
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  const pick = (list, want) => {
    const ifc = list.filter(e => /\.ifc$/i.test(e.name) && !/__MACOSX/.test(e.name));
    if (!ifc.length) throw new Error('The package holds no IFC model.');
    const base = n => n.split('/').pop();
    return (want && ifc.find(e => base(e.name) === want)) || ifc.sort((a, b) => b.size - a.size)[0];
  };
  const text = (bytes) => new TextDecoder('utf-8').decode(bytes);

  // Read one file out of a zip already in memory.
  async function fromBuffer(buf, want) {
    const b = new Uint8Array(buf);
    const d = directory(b.subarray(Math.max(0, b.length - 70000)), Math.max(0, b.length - 70000));
    const e = pick(entries(b.subarray(d.cdAt, d.cdAt + d.cdSize)), want);
    const o = e.at, start = o + 30 + u16(b, o + 26) + u16(b, o + 28);
    return { name: e.name.split('/').pop(), text: text(await inflate(b.subarray(start, start + e.csize), e.method)), bytes: b.length, whole: true };
  }

  /* load(url, { file, progress }) → { name, text, bytes, whole }
     file: the IFC to take when the package holds more than one. progress(text) is called with what is happening. */
  async function load(url, opts) {
    const o = opts || {}, say = o.progress || (() => {});
    try {
      say('Asking CMHC for the package…');
      const size = await sizeOf(url);
      const tailStart = Math.max(0, size - 65536);
      const tail = await range(url, tailStart, size - 1);
      const d = directory(tail, tailStart);
      const cd = d.have || await range(url, d.cdAt, d.cdAt + d.cdSize - 1);
      const e = pick(entries(cd), o.file);
      say(`Fetching the model (${(e.csize / 1048576).toFixed(1)} MB of the ${(size / 1048576).toFixed(0)} MB package)…`);
      const head = await range(url, e.at, e.at + 29);
      const start = e.at + 30 + u16(head, 26) + u16(head, 28);
      const data = await range(url, start, start + e.csize - 1);
      say('Unpacking…');
      return { name: e.name.split('/').pop(), text: text(await inflate(data, e.method)), bytes: data.length + cd.length + tail.length, whole: false };
    } catch (err) {
      if (/cannot unpack|no IFC model/.test(err.message)) throw err;
      say('Downloading the whole package from CMHC…');
      let r;
      try { r = await fetch(url); } catch (e2) { throw new Error('CMHC\'s server did not answer. Open the design\'s page and download the package yourself.'); }
      if (!r.ok) throw new Error('CMHC\'s server answered HTTP ' + r.status + '.');
      return fromBuffer(await r.arrayBuffer(), o.file);
    }
  }
  const api = { load, fromBuffer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OBCCmhc = api;
})(typeof self !== 'undefined' ? self : this);
