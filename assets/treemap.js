/* Squarified treemap layout, shared by the code map (codemap.html) and the Clear Code book (book.html).
   BCTreemap.squarify(items, x, y, w, h): items need a value v; returns the items with x, y, w, h added. */
(function () {
  function squarify(items, x, y, w, h) {
    const total = items.reduce((s, i) => s + i.v, 0), out = [];
    if (!total || w <= 0 || h <= 0) return out;
    const scale = w * h / total;
    let rest = items.map(i => ({...i, ar: i.v * scale}));
    while (rest.length) {
      const short = Math.min(w, h); let row = [rest[0]], best = worst(row, short);
      for (let k = 1; k < rest.length; k++) { const t = worst([...row, rest[k]], short); if (t > best) break; row.push(rest[k]); best = t; }
      const sum = row.reduce((s, r) => s + r.ar, 0), thick = sum / short;
      let off = 0;
      for (const r of row) { const len = r.ar / thick;
        out.push(w >= h ? {...r, x, y: y + off, w: thick, h: len} : {...r, x: x + off, y, w: len, h: thick}); off += len; }
      if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
      rest = rest.slice(row.length);
    }
    return out;
  }
  function worst(row, short) { const s = row.reduce((a, r) => a + r.ar, 0), mx = Math.max(...row.map(r => r.ar)), mn = Math.min(...row.map(r => r.ar));
    return Math.max(short * short * mx / (s * s), s * s / (short * short * mn)); }

  window.BCTreemap = {squarify};
})();
