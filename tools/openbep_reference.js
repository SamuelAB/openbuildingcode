#!/usr/bin/env node
// Writes data/openbep/reference.json: what each OpenBEP parameter must look like in a Revit model, so the checker can
// tell a correctly set-up parameter from a look-alike. Reads the OpenBEP shared-parameter files (GUID and data type from
// the shared-parameter .txt, instance or type and categories from the manifest, allowed values, patterns and rejected
// placeholders from the validation rules), then adds the parameters this project proposes (data/openbep-register.json,
// status "new"), with the GUID OpenBEP's gen_sp.py would give them, marked "proposed".
// Run when OpenBEP changes: node tools/openbep_reference.js [path to openbep/shared-parameters]
// Run when only the register's proposals change (no OpenBEP files needed): node tools/openbep_reference.js --proposed-only
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const dir = process.argv.slice(2).find(a => !a.startsWith('--')) || 'Y:/OpenBEP/openbep/shared-parameters';
const V = 'v0.1';
const read = f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '');

// OpenBEP GUIDs: UUID v5 (URL namespace) of urn:canbim:parameter:<first name>, where the first name had the CA_ prefix
function openbepGuid(name) {
  const ns = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');
  const h = crypto.createHash('sha1').update(Buffer.concat([ns, Buffer.from('urn:canbim:parameter:' + (name.startsWith('OB_') ? 'CA_' + name.slice(3) : name), 'utf8')])).digest();
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return [x.slice(0, 8), x.slice(8, 12), x.slice(12, 16), x.slice(16, 20), x.slice(20)].join('-');
}

function csv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [h, ...rest] = rows; return rest.filter(r => r.length > 1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}

const params = {};
const proposedOnly = process.argv.includes('--proposed-only');
if (proposedOnly) {
  // keep OpenBEP's own entries as they are, and rebuild only the proposals from the register
  const old = JSON.parse(fs.readFileSync(path.join(root, 'data/openbep/reference.json'), 'utf8'));
  for (const [n, p] of Object.entries(old.params)) if (p.status !== 'proposed') params[n] = p;
} else {
// shared parameters: GUID and Revit data type
for (const line of read(`OpenBEP_SharedParameters_${V}.txt`).split(/\r?\n/)) {
  const c = line.split('\t'); if (c[0] !== 'PARAM') continue;
  params[c[2]] = { guid: c[1].toLowerCase(), type: c[3], shared: true, status: 'openbep' };
}
// manifest: instance or type, categories, built-ins
for (const r of csv(read(`OpenBEP_Parameters_Manifest_${V}.csv`))) {
  const n = r['Parameter (Revit name)']; if (!n) continue;
  const builtin = /built/i.test(r['Shared or built-in']);
  const p = params[n] || (params[n] = { guid: builtin ? null : (r.GUID || '').toLowerCase() || null, type: r['Data type'], shared: !builtin, status: 'openbep' });
  (p._inst = p._inst || new Set()).add(r['Instance or type']);
  for (const c of String(r['Revit categories'] || '').split(/[;,]/).map(s => s.trim()).filter(Boolean)) (p._cats = p._cats || new Set()).add(c);
}
// validation rules: allowed values, pattern, range, placeholders
for (const [n, v] of Object.entries(JSON.parse(read(`OpenBEP_Validation_Rules_${V}.json`)))) {
  const p = params[n]; if (!p) continue;
  if (v.allowed) p.allowed = v.allowed;
  if (v.unit) p.unit = v.unit;
  if (v.pattern) p.pattern = v.pattern;
  if (v.min != null) p.min = v.min; if (v.max != null) p.max = v.max;
  if (v.placeholders_rejected && v.placeholders_rejected.length) p.placeholders = v.placeholders_rejected;
}
}
// parameters this project proposes to OpenBEP
const reg = JSON.parse(fs.readFileSync(path.join(root, 'data/openbep-register.json'), 'utf8'));
let proposed = 0;
for (const r of reg.params) {
  if (params[r.name] || r.status !== 'new' || !r.name.startsWith('OB_')) continue;
  params[r.name] = { guid: openbepGuid(r.name), type: r.type, shared: true, status: 'proposed', _inst: new Set([r.instance]) };
  if (r.values && r.values.length) params[r.name].allowed = r.values;
  proposed++;
}
// parameters OpenBEP has but the checker wants on more elements (register status "extend") keep OpenBEP's definition
const placeholders = ['TBD', 'N/A', '0', 'Default', '<By Category>'];
for (const p of Object.values(params)) {
  if (p._inst) { p.instance = p._inst.size === 1 ? [...p._inst][0] : null; delete p._inst; }
  if (p._cats) { p.categories = [...p._cats].sort(); delete p._cats; }
  if (!p.placeholders) p.placeholders = placeholders;
}
const out = { about: `OpenBEP parameter list ${V} as a Revit model must carry it, plus the parameters this project proposes (status "proposed": GUIDs derived the way OpenBEP's gen_sp.py derives them, not yet published). Generated by tools/openbep_reference.js.`, version: V, guid_scheme: 'uuid5(NAMESPACE_URL, "urn:canbim:parameter:" + name with OB_ replaced by CA_)', params };
fs.writeFileSync(path.join(root, 'data/openbep/reference.json'), JSON.stringify(out, null, 0).replace(/},"/g, '},\n"') + '\n');
const all = Object.values(params);
console.log(`openbep_reference: ${all.length} parameters (${all.filter(p => p.shared && p.status === 'openbep').length} shared, ${all.filter(p => !p.shared).length} built-in, ${proposed} proposed)`);
if (require.main === module && openbepGuid('OB_BarcodeAssetLabel') !== 'd24e1c2e-c37e-58b2-80df-9757b1599fd2') { console.error('GUID scheme no longer matches OpenBEP'); process.exit(1); }
module.exports = { openbepGuid };
