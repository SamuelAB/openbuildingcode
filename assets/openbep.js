/* OpenBEP parameter register page (openbep.html). Reads data/openbep-register.json, built by
   tools/build_openbep_register.py from data/openbep/needs.json and OpenBEP's own parameter list. */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id);
  const ST = { new: 'New', extend: 'Extend', builtin_to_add: 'Built-in, list it', exists: 'In OpenBEP', builtin: 'Revit built-in' };
  const STL = { new: 'not in OpenBEP yet: a new parameter to add', extend: 'in OpenBEP, but not yet on this element type', builtin_to_add: 'a Revit built-in field OpenBEP should list', exists: 'in OpenBEP', builtin: 'a Revit built-in field OpenBEP lists' };
  const st = s => `<span class="ob-st ${s}" title="${esc(STL[s])}">${esc(ST[s])}</span>`;
  const slug = n => 'p-' + n.replace(/[^A-Za-z0-9_]+/g, '-');
  const wrap = (head, rows) => `<div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const typ = p => esc([p.type_words, p.unit].filter(Boolean).join(', ')) + (p.instance ? `<br><span class="fine">${esc(p.instance === 'type' ? 'per type' : 'per element')}</span>` : '');

  // drawing: element -> classification -> parameters -> check, with the smoke alarm as the worked example
  function flow() {
    const box = (x, y, w, h, t1, t2, t3, hl) => `<rect class="bx${hl ? ' hl' : ''}" x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>` +
      `<text x="${x + 12}" y="${y + 22}" font-weight="600">${esc(t1)}</text>` + (t2 ? `<text class="s" x="${x + 12}" y="${y + 40}">${esc(t2)}</text>` : '') + (t3 || '');
    const code = (x, y, lines) => lines.map((l, i) => `<text class="c" x="${x}" y="${y + i * 17}">${esc(l)}</text>`).join('');
    const ar = (x1, x2, y) => `<path class="ar" d="M${x1} ${y}H${x2 - 6}m-5 -5l5 5l-5 5"/>`;
    $('ob-flow').innerHTML = `<svg viewBox="0 0 960 200" role="img" aria-label="A smoke alarm in the model, classified as a fire alarm device, carries parameters that the checks read">
      ${box(4, 35, 150, 130, 'In the model', 'one element', code(16, 100, ['smoke alarm,', 'hallway ceiling,', 'level 2']))}
      ${ar(154, 190, 100)}
      ${box(190, 35, 220, 130, '1. Classify it', 'so a program finds it', code(202, 100, ['Fire Alarm Devices', 'OpenBEP_FireAlarmDevice_', '  Smoke-Alarm', 'IfcSensor SMOKESENSOR']), true)}
      ${ar(410, 446, 100)}
      ${box(446, 4, 320, 192, '2. Fill its parameters', 'what the checks test', code(458, 70, ['OB_FireAlarm_Listing CAN/ULC-S531', 'OB_FireAlarmDevice_DetectorType Smoke-Photoelectric', 'OB_SmokeAlarm_Interconnected  yes', 'OB_CommunicationDevice_PowerSource  Line-BatteryBackup', 'OB_PowerTransformer_SoundPressureLevel  85', 'OB_FireAlarmDevice_AudibleSignalPattern Temporal-3', 'Elevation from Level  2400']), true)}
      ${ar(766, 802, 100)}
      ${box(802, 35, 154, 130, '3. Checks use it', 'what reads it', code(814, 100, ['house checker', 'escape simulation (planned)', 'smoke simulation (planned)', 'alarm audibility', '(with door OB_Assembly_STC)']))}
    </svg>`;
  }

  fetch('data/openbep-register.json').then(r => r.json()).then(R => {
    const P = Object.fromEntries(R.params.map(p => [p.name, p]));
    const chip = n => { const p = P[n]; return p ? `<a class="ob-p ${p.status}" href="#${slug(n)}" title="${esc(p.label + ': ' + STL[p.status])}">${esc(n)}</a>` : esc(n); };
    const E = Object.fromEntries(R.elements.map(e => [e.id, e]));
    flow();
    $('ob-date').textContent = R.openbep.checked;
    const c = R.counts, need = R.params.length;
    $('ob-counts').innerHTML = [
      [need, 'parameters our checks need', '#all'],
      [(c.exists || 0) + (c.builtin || 0), 'already in OpenBEP', '#all'],
      [c.new || 0, 'new ones to add', '#add-new'],
      [(c.extend || 0) + (c.builtin_to_add || 0), 'to extend or list', '#add-extend'],
      [R.families_to_add.length, 'families to add', '#add-families']
    ].map(([n, t, h]) => `<a href="${h}"><b>${n}</b>${esc(t)}</a>`).join('');

    $('ob-elements').innerHTML = wrap(['Element', 'Revit category', 'Family', 'IFC class', 'Listed to', 'How the site finds it today'], R.elements.map(e =>
      `<tr><td><b>${esc(e.name)}</b></td><td>${esc(e.revit_category)}</td><td>${e.family ? `<code>${esc(e.family)}</code>` : '<span class="fine">any</span>'}${e.family_status === 'new' ? ' <span class="tag new">new family</span>' : ''}${e.family_note ? `<br><span class="fine">${esc(e.family_note)}</span>` : ''}</td><td>${esc(e.ifc)}</td><td>${esc(e.listing || '')}</td><td class="fine">${esc(e.our_reader)}</td></tr>`));

    $('ob-tools').innerHTML = `<p class="ob-legend">Parameter borders: <span class="ob-p exists">in OpenBEP</span> <span class="ob-p extend">exists, extend</span> <span class="ob-p new">new</span></p>` +
      R.tools.map(t => `<section class="ob-tool box" id="tool-${t.id}"><h3><a href="${esc(t.page)}">${esc(t.name)}</a></h3><p class="fine">${esc(t.what)}</p>` +
        wrap(['Element', 'Parameter', 'What for', 'Status', 'Read today'], t.groups.flatMap(g => g.params.map((p, i) =>
          `<tr>${i === 0 ? `<td rowspan="${g.params.length}"><b>${esc((E[g.element] || {}).name || g.element)}</b></td>` : ''}<td>${chip(p.name)}</td><td>${esc(p.use)}</td><td>${st(P[p.name].status)}</td><td>${p.reads ? '<span class="ob-read">yes</span>' : ''}</td></tr>`))) + '</section>').join('');

    const news = R.params.filter(p => p.status === 'new'), exts = R.params.filter(p => p.status === 'extend' || p.status === 'builtin_to_add');
    const TN = Object.fromEntries(R.tools.map(t => [t.id, t.name]));
    const used = p => [...p.used_by.filter(u => u.startsWith('tool:')).map(u => TN[u.slice(5)]), ...(p.used_by.some(u => u.startsWith('goal:')) ? ['Prove it goals: ' + p.used_by.filter(u => u.startsWith('goal:')).map(u => u.slice(5)).join(', ')] : [])].join('; ');
    $('ob-add').innerHTML =
      `<h3 id="add-new">${news.length} new parameters</h3>` +
      `<p class="fine">Grouped by the element they go on.</p>` +
      wrap(['Name', 'Data type and element', 'Why'], news.slice().sort((a, b) => (a.proposed_elements[0] + a.name).localeCompare(b.proposed_elements[0] + b.name)).map(p =>
        `<tr id="${slug(p.name)}"><td><code>${esc(p.name)}</code><br>${esc(p.label)}${p.fr ? `<br><span class="fine">French: <code>${esc(p.fr)}</code></span>` : ''}${p.was && p.was.length ? `<br><span class="fine">was ${esc(p.was.join(', '))}</span>` : ''}</td><td>${typ(p)}<br><b>${esc(p.proposed_elements.join(', '))}</b></td><td>${esc(p.why)}${p.values && p.values.length ? `<br><span class="fine">Values: ${esc(p.values.join(', '))}</span>` : ''}<br><span class="fine">Used by ${esc(used(p) || 'none yet')}</span></td></tr>`)) +
      `<h3 id="add-extend">${exts.length} existing names to give more element types</h3>` +
      wrap(['Name', 'Has today', 'Add', 'Why'], exts.map(p =>
        `<tr id="${slug(p.name)}"><td><code>${esc(p.name)}</code><br>${st(p.status)}</td><td class="fine">${esc(p.elements.join(', ') || 'not listed')}</td><td><b>${esc(p.proposed_elements.join(', '))}</b>${p.values && p.values.length ? `<br><span class="fine">values ${esc(p.values.join(', '))}</span>` : ''}</td><td>${esc(p.why)}</td></tr>`)) +
      `<h3 id="add-families">${R.families_to_add.length} families to add</h3>` +
      wrap(['Family', 'Element', 'Revit category', 'IFC class', 'Listed to'], R.families_to_add.map(f =>
        `<tr><td><code>${esc(f.family)}</code>${f.note ? `<br><span class="fine">${esc(f.note)}</span>` : ''}</td><td>${esc(f.element)}</td><td>${esc(f.category)}</td><td>${esc(f.ifc)}</td><td>${esc(f.listing)}</td></tr>`)) +
      `<h3 id="add-renames">Names used before that change</h3><p>Our tools and other proposals used these names. The house checker will keep reading the old ones until models move to the new ones.</p>` +
      wrap(['Old name', 'Use instead'], R.renames.map(r => `<tr><td><code>${esc(r.from)}</code></td><td>${chip(r.to)}</td></tr>`)) +
      `<h3 id="add-issues">Problems found in OpenBEP's own files</h3>` +
      wrap(['What', 'Suggested fix', 'File'], R.openbep_issues.map(i => `<tr><td>${esc(i.what)}</td><td>${esc(i.fix)}</td><td class="fine"><code>${esc(i.where)}</code></td></tr>`));

    const all = R.params.filter(p => p.status === 'exists' || p.status === 'builtin');
    const row = p => `<tr id="${slug(p.name)}" data-q="${esc((p.name + ' ' + p.label + ' ' + p.elements.join(' ') + ' ' + (p.description || '') + ' ' + p.used_by.join(' ')).toLowerCase())}"><td><code>${esc(p.name)}</code></td><td>${esc(p.label)}${p.description ? `<br><span class="fine">${esc(p.description)}</span>` : ''}</td><td>${typ(p)}</td><td class="fine">${esc(p.elements.join(', '))}</td><td class="fine">${esc(p.ifc || '')}</td><td class="fine">${esc(used(p))}</td><td>${st(p.status)}</td></tr>`;
    $('ob-all').innerHTML = `<p class="fine">The ${all.length} parameters already in OpenBEP that our checks use. The new ones are listed above.</p>` +
      wrap(['Name', 'Meaning', 'Data type', 'On', 'IFC property', 'Used by', 'Status'], all.map(row));
    $('ob-q').addEventListener('input', e => {
      const q = e.target.value.trim().toLowerCase();
      document.querySelectorAll('#ob-all tbody tr').forEach(tr => { tr.hidden = q && !tr.dataset.q.includes(q); });
    });
    if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
  }).catch(e => { $('ob-tools').textContent = 'Could not load the register: ' + e.message; });
})();
