/* Fire-resistance rating of wood and steel framed walls, floors and roofs, from the layers in the model,
   by the code's own component additive method (NBC 2020 Division B, Appendix D, Subsection D-2.3.).
   Works in the browser (window.BCFireRating), in Node (require) and in .NET through Jint.

   rate(assembly) -> result
     assembly = { kind: 'wall' | 'floor' | 'roof', name, loadbearing: true | false | null, exterior: true | false | null,
                  layers: [{ name, thickness (mm), function }]   // in model order: wall exterior -> interior, floor top -> bottom
                  spacing: mm (studs or joists; null = not in the model), declared: 'the Fire Rating text in the model' }
     result = { rating (min) | null, status: 'rated' | 'not-covered' | 'unclear', sides: [...], parts, notes, gaps }

   The rating is what the membrane on the fire side, the framing and any extra protection add up to (Sentence D-2.3.4.(1)),
   capped at 90 min (Article D-2.3.1.). Every number below was read from the NBC 2020 PDF, Tables D-2.3.4.-A to -G and D-2.3.5.

   fromVim(buffer, VimFormat) -> [{ id, kind, name, assembly }]  reads Revit compound structures (layers) from a VIM file.
   fromIfc(text)              -> [{ id, kind, name, assembly }]  reads IfcMaterialLayerSet layers from IFC text. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCFireRating = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const CAP = 90;

  // ---------- what a layer is ----------
  const near = (t, v, tol = 0.8) => Math.abs(t - v) <= tol;
  function classify(L) {
    const n = `${L.name || ''} ${L.material || ''}`, t = +L.thickness || 0, fn = String(L.function || '');
    const gyp = /gyp|gwb|drywall|wall ?board|plaster ?board|sheetrock/i.test(n) && !/sheathing|lath/i.test(n);
    if (gyp) {
      const x = /type ?x\b|type ?c\b|fire ?(rated|code|guard)|firecode|\bfc\b|\bx\b/i.test(n);
      const size = near(t, 12.7) ? 12.7 : near(t, 15.9) ? 15.9 : null;
      return { type: x ? 'gypsumX' : 'gypsum', size, t };
    }
    if (/plaster|lath|stucco/i.test(n)) return { type: 'plaster', t };
    if (/resilient|rc ?channel|sound ?channel/i.test(n)) return { type: 'rc', t };
    if (/insul|batt|wool|fib(re|er)glass|glass ?fib|cellulose|foam|roxul|rock ?fib|slag/i.test(n) || /insulation/i.test(fn)) {
      const what = /rock|mineral|slag|roxul|stone ?wool/i.test(n) ? 'rock' : /cellulose/i.test(n) ? (/wet|spray/i.test(n) ? 'cellulose-wet' : 'cellulose') : /glass|fib(re|er)glass/i.test(n) ? 'glass' : 'other';
      return { type: 'insulation', what, t };
    }
    if (/open.?web|owsj/i.test(n)) return { type: 'frame', mat: 'owsj', t };
    if (/truss/i.test(n)) return { type: 'frame', mat: 'truss', t };
    if (/i-?joist|tji/i.test(n)) return { type: 'frame', mat: 'ijoist', t };
    if (/(metal|steel|cfs|light ?gauge).*(stud|joist|framing)|(stud|joist).*(metal|steel)/i.test(n)) return { type: 'frame', mat: 'steel', t };
    if (/stud|lumber|joist|rafter|framing|timber|dimension/i.test(n) && !/sheathing|floor(ing)?\b/i.test(n)) return { type: 'frame', mat: 'wood', t };
    if (/concrete|gypcrete|topping|screed|mortar/i.test(n)) return { type: 'concrete', t };
    if (/plywood/i.test(n)) return { type: 'plywood', t, df: /douglas|\bdf\b|phenolic/i.test(n), tg: /t ?& ?g|tongue/i.test(n) };
    if (/osb|oriented|wafer/i.test(n)) return { type: 'osb', t, tg: /t ?& ?g|tongue/i.test(n) };
    if (/t ?& ?g|tongue|softwood|plank/i.test(n)) return { type: 'boards', t };
    if (/masonry|cmu|block|brick/i.test(n)) return { type: 'masonry', t };
    return { type: 'other', t };
  }

  // ---------- the tables ----------
  // Table D-2.3.4.-A walls: [loadbearing, non-loadbearing]; null = no value in the table. note: 'wood' / 'steel' = applies only to that framing.
  const WALL_MEMBRANE = {
    'ply11': { lb: null, nlb: 10, mw: true, label: '11.0 mm Douglas Fir plywood, phenolic bonded' },
    'ply14': { lb: null, nlb: 15, mw: true, label: '14.0 mm Douglas Fir plywood, phenolic bonded' },
    'x12.7': { lb: 25, lbOnly: 'wood', nlb: 25, label: '12.7 mm Type X gypsum board' },
    'x15.9': { lb: 40, lbOnly: 'wood', nlb: 40, nlbOnly: 'steel', label: '15.9 mm Type X gypsum board' },
    'x12.7x2': { lb: 50, nlb: 80, label: 'Double 12.7 mm Type X gypsum board' }
  };
  // Table D-2.3.4.-E wall framing
  const WALL_FRAME = s => ({ wood: s <= 400 ? { lb: 20, nlb: 20 } : s <= 600 ? { lb: 15, nlb: 15 } : null, steel: s <= 400 ? { lb: 10, nlb: 10 } : s <= 600 ? { lb: 10, nlb: null } : null });

  function membraneSide(layers) {
    // layers on the fire side, outermost first, until the framing
    const g = layers.filter(c => c.type === 'gypsumX' || c.type === 'gypsum');
    const x = g.filter(c => c.type === 'gypsumX');
    return { all: layers, gyp: g, x, rc: layers.some(c => c.type === 'rc'), plaster: layers.some(c => c.type === 'plaster'), ply: layers.filter(c => c.type === 'plywood') };
  }

  function side(asm, fire, rest, core, frame, sp) {
    const parts = [], notes = [], gaps = [];
    const add = (what, min, ref) => parts.push({ what, min, ref });
    const kind = asm.kind, lb = asm.loadbearing;
    const m = membraneSide(fire);
    let mem = null, unclear = false;
    const mat = frame ? frame.mat : null;
    if (!frame) { gaps.push('No framing layer (studs or joists) was found, so Appendix D does not apply (it covers wood and steel framed assemblies only).'); return { parts, notes, gaps, rating: null }; }
    if (m.plaster) gaps.push('Lath and plaster membranes (Table D-2.3.4.-D) are not read yet.');
    // ---- membrane ----
    if (kind === 'wall') {
      const x127 = m.x.filter(c => c.size === 12.7).length, x159 = m.x.filter(c => c.size === 15.9).length;
      let key = x127 >= 2 ? 'x12.7x2' : x159 >= 1 ? 'x15.9' : x127 === 1 ? 'x12.7' : null;
      if (!key) {
        const ply = m.ply.find(p => p.df && (near(p.t, 14, 1) || near(p.t, 11, 1)));
        if (ply) key = near(ply.t, 14, 1) ? 'ply14' : 'ply11';
      }
      if (x159 >= 2) notes.push('Two layers of 15.9 mm Type X are counted as one: Table D-2.3.4.-A has no value for them, and extra layers cannot raise the rating (Sentence D-2.3.3.(3)).');
      if (!key) {
        if (m.gyp.length) gaps.push(`The gypsum board on this side is not marked Type X in the model (${m.gyp.map(g => g.name || 'gypsum').join(', ')}). Appendix D gives no time for regular gypsum board. If it is Type X, say so in the material name.`);
        else gaps.push('No protective membrane that Table D-2.3.4.-A lists was found on this side.');
        return { parts, notes, gaps, rating: null };
      }
      const row = WALL_MEMBRANE[key];
      const pick = isLb => {
        let v = isLb ? row.lb : row.nlb; const only = isLb ? row.lbOnly : row.nlbOnly;
        if (key === 'x15.9' && !isLb && mat !== 'steel') return { v: 40, unclear: true };
        if (v != null && only && only !== (mat === 'steel' ? 'steel' : 'wood')) return { v: null, why: `Table D-2.3.4.-A gives ${row.label} on ${isLb ? 'loadbearing' : 'non-loadbearing'} walls only for ${only}-framed walls.` };
        if (v == null) return { v: null, why: `Table D-2.3.4.-A gives no time for ${row.label} on ${isLb ? 'loadbearing' : 'non-loadbearing'} walls.` };
        return { v };
      };
      const lbs = lb == null ? [true, false] : [!!lb];
      const vals = lbs.map(pick);
      if (lb == null) notes.push('The model does not say whether this wall is loadbearing; the lower of the two results is used.');
      const ok = vals.filter(v => v.v != null).map(v => v.v);
      if (!ok.length) { gaps.push(vals[0].why); return { parts, notes, gaps, rating: null }; }
      if (ok.length < vals.length) {
        // a value exists for one case only: the table is silent for the other
        const missing = vals.find(v => v.v == null);
        if (lb == null) { gaps.push(missing.why); return { parts, notes, gaps, rating: null }; }
      }
      mem = Math.min(...ok);
      if (vals.some(v => v.unclear)) { unclear = true; notes.push('Table D-2.3.4.-A gives 40 min for 15.9 mm Type X on non-loadbearing walls only for steel studs, but 40 min on loadbearing wood walls. We use 40 min for a non-loadbearing wood wall, which is less demanding. A literal reading gives no value: we logged this as a possible gap in the code.'); }
      add(row.label + ' on the fire side', mem, 'Table D-2.3.4.-A');
      if (key.startsWith('ply')) notes.push('Plywood membranes count only where the stud cavities are filled with mineral wool of at least 2 kg/m² (Note (1) to Table D-2.3.4.-A).');
    } else if (kind === 'floor') {
      const x127 = m.x.filter(c => c.size === 12.7).length, x159 = m.x.filter(c => c.size === 15.9).length;
      const rc = m.rc;
      if (x159 >= 2) { mem = 60; add('Double 15.9 mm Type X gypsum board (supports 600 mm o.c. or less)', 60, 'Table D-2.3.4.-B'); if (sp != null && sp > 600) gaps.push('Joists over 600 mm apart.'); }
      else if (x127 >= 2) {
        if (rc || (sp != null && sp <= 400)) { mem = 50; add('Double 12.7 mm Type X gypsum board' + (rc ? ' on resilient channels' : ', joists 400 mm o.c. or less'), 50, 'Table D-2.3.4.-B'); }
        else { mem = 45; add('Double 12.7 mm Type X gypsum board (600 mm o.c.)', 45, 'Table D-2.3.4.-B'); if (sp == null) notes.push('Joist spacing is not in the model: 600 mm assumed (45 min; 50 min at 400 mm or with resilient channels).'); }
      } else if (x159 || x127) {
        const v = x159 ? 40 : 25, label = (x159 ? '15.9' : '12.7') + ' mm Type X gypsum board';
        if (mat === 'owsj' || rc || mat === 'wood' || mat === 'truss') { mem = v; add(label + (rc ? ' on resilient channels' : ''), v, 'Table D-2.3.4.-B'); }
        else { gaps.push(`Table D-2.3.4.-B gives ${label} without resilient channels only for solid wood joists, trusses and open-web steel joists.`); return { parts, notes, gaps, rating: null }; }
      } else {
        gaps.push(m.gyp.length ? `The ceiling gypsum board is not marked Type X in the model (${m.gyp.map(g => g.name || 'gypsum').join(', ')}). Appendix D gives no time for regular gypsum board.` : 'No ceiling membrane that Table D-2.3.4.-B lists was found.');
        return { parts, notes, gaps, rating: null };
      }
    } else if (kind === 'roof') {
      const x = m.x.find(c => c.size === 15.9) || m.x.find(c => c.size === 12.7);
      if (!x) { gaps.push(m.gyp.length ? 'The ceiling gypsum board is not marked Type X in the model. Appendix D gives no time for regular gypsum board.' : 'No ceiling membrane that Table D-2.3.4.-C lists was found.'); return { parts, notes, gaps, rating: null }; }
      mem = x.size === 15.9 ? 40 : 25; add(`${x.size} mm Type X gypsum board`, mem, 'Table D-2.3.4.-C');
    }
    // ---- framing ----
    const spacing = sp != null ? sp : 600;
    if (sp == null) notes.push(`${kind === 'wall' ? 'Stud' : 'Joist'} spacing is not in the model: ${kind === 'roof' && mat === 'wood' ? 400 : 600} mm assumed. Add it (OpenBEP parameter OB_${kind === 'wall' ? 'Wall' : kind === 'floor' ? 'Floor' : 'Roof'}_FramingSpacing) to use the real value.`);
    if (kind === 'wall') {
      const f = WALL_FRAME(spacing)[mat === 'steel' ? 'steel' : 'wood'];
      const v = f ? (lb === false ? f.nlb : f.lb) : null;
      if (v == null) { gaps.push(`Table D-2.3.4.-E gives no time for ${mat === 'steel' ? 'cold-formed-steel' : 'wood'} studs ${spacing} mm apart${lb === false ? ' in non-loadbearing walls' : ''}.`); return { parts, notes, gaps, rating: null }; }
      add(`${mat === 'steel' ? 'Cold-formed-steel' : 'Wood'} studs ${spacing <= 400 ? '400' : '600'} mm o.c. or less`, v, 'Table D-2.3.4.-E');
    } else if (kind === 'floor') {
      if (mat === 'owsj' && spacing > 400) { gaps.push('Open-web steel joists count only with ceiling supports 400 mm o.c. or less.'); return { parts, notes, gaps, rating: null }; }
      if (spacing > 600) { gaps.push('Joists over 600 mm apart are not covered by Table D-2.3.4.-F.'); return { parts, notes, gaps, rating: null }; }
      add('Floor joists or trusses 600 mm o.c. or less', 10, 'Table D-2.3.4.-F');
    } else {
      const s2 = sp != null ? sp : (mat === 'wood' ? 400 : 600);
      if (mat === 'truss' && s2 <= 600) add('Metal-plate-connected wood trusses 600 mm o.c. or less', 5, 'Table D-2.3.4.-F');
      else if (mat === 'owsj') add('Open-web steel joists, ceiling supports 400 mm o.c. or less', 10, 'Table D-2.3.4.-F');
      else if (mat === 'wood' && s2 <= 400) add('Wood roof joists 400 mm o.c. or less', 10, 'Table D-2.3.4.-F');
      else { gaps.push('Table D-2.3.4.-F gives no time for this roof framing and spacing.'); return { parts, notes, gaps, rating: null }; }
    }
    // ---- additional protection, Table D-2.3.4.-G ----
    const ins = core.filter(c => c.type === 'insulation');
    const wood = mat === 'wood';
    if (kind === 'wall' && wood && !m.ply.length && m.gyp.length) {
      if (ins.some(i => i.what === 'rock')) { add('Rock or slag fibre insulation filling the stud spaces (at least 1.22 kg/m²)', 15, 'Table D-2.3.4.-G'); notes.push('Insulation credit assumes the mass per unit area the table asks for; the model does not give it.'); }
      else if (lb === false && ins.some(i => i.what === 'glass')) add('Glass fibre insulation filling the stud spaces (non-loadbearing, at least 0.6 kg/m²)', 5, 'Table D-2.3.4.-G');
      else if (lb !== false && ins.some(i => /cellulose/.test(i.what))) add('Cellulose fibre insulation filling the stud spaces (at least 50 kg/m³)', 10, 'Table D-2.3.4.-G');
    }
    if (kind === 'floor' && ['wood', 'truss', 'ijoist', 'steel'].includes(mat)) {
      if (ins.some(i => i.what === 'rock')) add('Rock or slag fibre insulation filling the joist spaces (at least 1.22 kg/m²)', 5, 'Table D-2.3.4.-G');
      else if (ins.some(i => i.what === 'cellulose-wet')) add('Wet-blown cellulose filling the joist spaces', 5, 'Table D-2.3.4.-G');
      const top = rest.find(c => c.type === 'concrete' && c.t >= 38 - 0.5);
      if (top) add(`Concrete topping ${Math.round(top.t)} mm on the floor (38 mm or more)`, 5, 'Table D-2.3.4.-G');
    }
    // ---- resilient channels on loadbearing walls with one layer, Sentence D-2.3.4.(1) ----
    if (kind === 'wall' && m.rc && lb !== false && m.gyp.length === 1) add('Resilient channels with a single layer of gypsum board on a loadbearing wall', -10, 'Sentence D-2.3.4.(1)');
    // ---- floor and roof upper membrane, Table D-2.3.5. ----
    if (kind === 'floor' && mat !== 'owsj') {
      const sub = rest.find(c => (c.type === 'plywood' && c.t >= 12.5 - 0.3) || (c.type === 'osb' && c.t >= 15.5 - 0.3) || (c.type === 'boards' && c.t >= 17 - 0.3));
      if (!sub) gaps.push('No subfloor of at least 12.5 mm plywood, 15.5 mm OSB or 17 mm tongue-and-groove boards was found above the joists (Table D-2.3.5.).');
    }
    const sum = parts.reduce((s, p) => s + p.min, 0);
    const rating = Math.min(CAP, sum);
    if (sum > CAP) notes.push('Capped at 90 min: the component additive method only gives ratings up to 1.5 h (Article D-2.3.1.).');
    return { parts, notes, gaps, rating, unclear };
  }

  function rate(asm) {
    const C = (asm.layers || []).map(L => Object.assign({ name: L.name || L.material, function: L.function, thickness: L.thickness }, classify(L)));
    // OpenBEP OB_Wall_/OB_Floor_/OB_Ceiling_GypsumType (coded list) says the board is Type X or C when the material name doesn't
    if (/^type ?[xc]$/i.test(String(asm.gypsumType || '').trim())) C.forEach(c => { if (c.type === 'gypsum') c.type = 'gypsumX'; });
    const fi = C.findIndex(c => c.type === 'frame'), li = C.length - 1 - [...C].reverse().findIndex(c => c.type === 'frame');
    const frame = fi >= 0 ? C[fi] : null;
    // insulation shown as its own layer is taken as filling the cavity when it sits next to the framing
    const core = fi >= 0 ? C.slice(Math.max(0, fi - 1), li + 2).filter(c => c.type === 'insulation' || c.type === 'frame') : [];
    if (frame && C.some(c => c.type === 'frame' && c.mat !== frame.mat)) frame.mat = C.filter(c => c.type === 'frame').map(c => c.mat).includes('steel') ? 'steel' : frame.mat;
    const masonry = C.some(c => c.type === 'masonry') || (C.some(c => c.type === 'concrete') && !frame);
    const res = { version: VERSION, kind: asm.kind, name: asm.name, method: 'NBC 2020 Div. B, Appendix D, D-2.3. component additive method', layers: C.map(c => ({ name: c.name, thickness: c.thickness, reads_as: c.type === 'gypsumX' ? `Type X gypsum ${c.size || ''}`.trim() : c.type === 'frame' ? `${c.mat} framing` : c.type === 'insulation' ? `${c.what} insulation` : c.type })), sides: [], notes: [], gaps: [] };
    if (!frame) {
      res.status = 'not-covered';
      res.gaps.push(masonry ? 'Masonry and concrete are rated by other parts of Appendix D (Sections D-1 and D-2.1, D-2.2): not read yet.' : 'No studs or joists in the layers: Appendix D-2.3. covers wood and steel framed assemblies only.');
      res.rating = null; return finish(res, asm);
    }
    const before = C.slice(0, fi), after = C.slice(li + 1);
    let sides;
    if (asm.kind === 'wall') {
      // interior separations are rated from each side (D-2.3.5.(1)); exterior walls from inside only (D-2.3.5.(2))
      sides = asm.exterior ? [{ label: 'fire inside', fire: [...after].reverse(), rest: before }] : [{ label: 'fire on the first side', fire: before, rest: after }, { label: 'fire on the other side', fire: [...after].reverse(), rest: before }];
      if (asm.exterior) res.notes.push('Exterior wall: rated for fire from inside only (Sentence D-2.3.5.(2)). Appendix D then allows only wood studs with one layer of gypsum board, or non-loadbearing steel studs, with sheathing and cladding outside and the cavity filled with mineral fibre insulation.');
    } else sides = [{ label: 'fire below', fire: [...after].reverse(), rest: before }];
    for (const s of sides) {
      const r = side(asm, s.fire, s.rest, core, frame, asm.spacing != null ? +asm.spacing : null);
      res.sides.push({ label: s.label, rating: r.rating, parts: r.parts, notes: r.notes, gaps: r.gaps, unclear: !!r.unclear });
    }
    const rated = res.sides.filter(s => s.rating != null);
    if (rated.length < res.sides.length) { res.rating = null; res.status = 'not-covered'; }
    else { res.rating = Math.min(...rated.map(s => s.rating)); res.status = res.sides.some(s => s.unclear) ? 'unclear' : 'rated'; }
    for (const s of res.sides) { for (const n of s.notes) if (!res.notes.includes(n)) res.notes.push(n); for (const g of s.gaps) if (!res.gaps.includes(g)) res.gaps.push(g); }
    return finish(res, asm);
  }
  function finish(res, asm) {
    const d = asm.declared && String(asm.declared).trim();
    if (d) {
      const m = d.match(/(\d+(?:\.\d+)?)\s*(h|hr|hour|min)/i) || d.match(/^(\d+(?:\.\d+)?)$/);
      const want = m ? (/^h/i.test(m[2] || '') ? +m[1] * 60 : (!m[2] && +m[1] <= 4 ? +m[1] * 60 : +m[1])) : null;
      res.declared = { text: d, min: want };
      if (want != null) res.declared.supported = res.rating != null && res.rating >= want;
    }
    return res;
  }

  // ---------- reading models ----------
  const FT = 304.8;
  async function fromVim(buffer, V) {
    const bf = new V.BFast({ buffer });
    const doc = await V.VimDocument.createFromBfast(bf);
    const all = async (t, c) => (doc[t] && doc[t]['getAll' + c]) ? (await doc[t]['getAll' + c]()) || [] : [];
    const [catName, elCat, elName, ftEl, ftCS, lW, lF, lM, lCS, lO, matName, pEl, pVal, pDesc, dName] = await Promise.all([
      all('category', 'Name'), all('element', 'CategoryIndex'), all('element', 'Name'), all('familyType', 'ElementIndex'), all('familyType', 'CompoundStructureIndex'),
      all('compoundStructureLayer', 'Width'), all('compoundStructureLayer', 'MaterialFunctionAssignment'), all('compoundStructureLayer', 'MaterialIndex'), all('compoundStructureLayer', 'CompoundStructureIndex'), all('compoundStructureLayer', 'OrderIndex'),
      all('material', 'Name'), all('parameter', 'ElementIndex'), all('parameter', 'Value'), all('parameter', 'ParameterDescriptorIndex'), all('parameterDescriptor', 'Name')]);
    const layersOf = new Map();
    for (let i = 0; i < lW.length; i++) { let a = layersOf.get(lCS[i]); if (!a) layersOf.set(lCS[i], a = []); a.push({ o: lO[i], name: matName[lM[i]] || '', function: lF[i], thickness: Math.round(lW[i] * FT * 10) / 10 }); }
    const WANT = /^(Structural|Structural Usage|Fire Rating|Function|OB_(Wall|Floor|Roof)_FramingSpacing|OB_(Wall|Floor|Ceiling)_GypsumType|OB_FramingSpacing|OB_Element_FireResistanceRating_min|OB_(?:Damper_)?FireResistanceRating|OB_LoadBearing)$/;
    const P = new Map();
    for (let i = 0; i < pEl.length; i++) { const nm = dName[pDesc[i]]; if (!WANT.test(nm || '')) continue; let m = P.get(pEl[i]); if (!m) P.set(pEl[i], m = {}); m[nm] = String(pVal[i] ?? ''); }
    const raw = v => { if (v == null) return ''; const k = v.indexOf('|'); return k >= 0 ? v.slice(k + 1) : v; };
    const num = v => { if (v == null) return null; const k = v.indexOf('|'); const x = parseFloat(k >= 0 ? v.slice(0, k) : v); return isFinite(x) ? x : null; };
    const mins = p => { const x = num(p.OB_Element_FireResistanceRating_min); return x > 0 ? x + ' min' : ''; };   // OpenBEP's rating, in minutes
    const typeByName = new Map(); // Revit system families (walls, floors, roofs) carry their type's name
    ftEl.forEach((e, i) => { const cs = ftCS[i]; if (cs != null && cs >= 0 && layersOf.has(cs)) typeByName.set(`${catName[elCat[e]]}|${elName[e]}`, { el: e, cs }); });
    const KIND = { Walls: 'wall', Floors: 'floor', Roofs: 'roof', Ceilings: null };
    const typeEls = new Set(ftEl), out = [];
    elName.forEach((nm, e) => {
      const cat = catName[elCat[e]], kind = KIND[cat]; if (!kind || typeEls.has(e)) return;
      const t = typeByName.get(`${cat}|${nm}`); if (!t) return;
      const ip = P.get(e) || {}, tp = P.get(t.el) || {};
      const usage = raw(ip['Structural Usage']), structural = raw(ip.Structural);
      let lb = null;
      if (ip.OB_LoadBearing != null) lb = /^(1|yes|true)/i.test(raw(ip.OB_LoadBearing) || ip.OB_LoadBearing);
      else if (kind !== 'wall') lb = true;
      else if (/bearing/i.test(usage) && !/non/i.test(usage)) lb = true;
      else if (/^yes$/i.test(structural)) lb = true;
      else if (usage || structural) lb = null; // Revit's default "Non-bearing" is rarely set on purpose: treat as unknown
      // OpenBEP names (one per subject); OB_FramingSpacing and OB_LoadBearing are this site's older names, still read
      const subj = kind === 'wall' ? 'Wall' : kind === 'floor' ? 'Floor' : 'Roof', fsp = 'OB_' + subj + '_FramingSpacing';
      const sp = num(tp[fsp] || ip[fsp] || ip.OB_FramingSpacing || tp.OB_FramingSpacing);
      const gt = 'OB_' + (kind === 'roof' ? 'Ceiling' : subj) + '_GypsumType', gypsumType = raw(tp[gt]) || raw(ip[gt]) || '';
      out.push({ id: e, kind, name: nm, assembly: { kind, name: nm, loadbearing: lb, exterior: kind === 'wall' ? /exterior/i.test(raw(tp.Function)) : null,
        spacing: sp != null ? Math.round(sp * FT) : null, gypsumType, declared: mins(ip) || mins(tp) || raw(tp['Fire Rating']) || raw(ip['OB_' + 'FireResistanceRating']) || raw(ip.OB_Damper_FireResistanceRating) || '',
        layers: layersOf.get(t.cs).sort((a, b) => a.o - b.o).map(({ o, ...L }) => L) } });
    });
    return out;
  }

  function fromIfc(text) {
    const ent = new Map(), re = /#(\d+)\s*=\s*(IFC[A-Z0-9]+)\s*\(([\s\S]*?)\);\s*(?=#|ENDSEC)/g;
    let m; while ((m = re.exec(text))) ent.set(+m[1], [m[2], m[3]]);
    const ids = s => (s.match(/#\d+/g) || []).map(x => +x.slice(1));
    const str = (s, i = 0) => { const a = (s.match(/'((?:[^']|'')*)'/g) || []); return a[i] ? a[i].slice(1, -1).replace(/''/g, "'") : ''; };
    const scale = (() => { const u = text.match(/IFCSIUNIT\(\*,\.LENGTHUNIT\.,(\.[A-Z]+\.|\$),\.METRE\.\)/); return u && u[1] === '.MILLI.' ? 1 : 1000; })();
    const setLayers = id => {
      let e = ent.get(id); if (!e) return null;
      if (e[0] === 'IFCMATERIALLAYERSETUSAGE') { id = ids(e[1])[0]; e = ent.get(id); }
      if (!e || e[0] !== 'IFCMATERIALLAYERSET') return null;
      return ids(e[1].split(')')[0]).map(l => { const L = ent.get(l); if (!L) return null; const a = L[1].split(','); const mat = ent.get(ids(a[0])[0]); return { name: mat ? str(mat[1]) : '', thickness: Math.round(parseFloat(a[1]) * scale * 10) / 10, function: '' }; }).filter(Boolean);
    };
    const byObj = new Map();
    for (const [, [t, a]] of ent) if (t === 'IFCRELASSOCIATESMATERIAL') { const r = ids(a); const mat = r.pop(); const L = setLayers(mat); if (L && L.length) for (const o of r) byObj.set(o, L); }
    for (const [, [t, a]] of ent) if (t === 'IFCRELDEFINESBYTYPE') { const r = ids(a); const ty = r.pop(); if (byObj.has(ty)) for (const o of r) if (!byObj.has(o)) byObj.set(o, byObj.get(ty)); }
    const out = [];
    for (const [id, L] of byObj) {
      const e = ent.get(id); if (!e) continue;
      const kind = /^IFCWALL/.test(e[0]) ? 'wall' : /^IFCSLAB/.test(e[0]) ? (/\.ROOF\./.test(e[1]) ? 'roof' : 'floor') : /^IFCROOF/.test(e[0]) ? 'roof' : null;
      if (!kind) continue;
      out.push({ id, kind, name: str(e[1], 1) || e[0], assembly: { kind, name: str(e[1], 1), loadbearing: null, exterior: null, spacing: null, declared: '', layers: L } });
    }
    return out;
  }

  return { VERSION, CAP, classify, rate, fromVim, fromIfc };
});
