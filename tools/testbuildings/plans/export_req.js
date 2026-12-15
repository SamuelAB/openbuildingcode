const pw = require('/opt/node-tools/node_modules/playwright');
const { pathToFileURL } = require('node:url'); const fs = require('fs'), path = require('path');
(async () => {
  const b = await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ acceptDownloads: true }); const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  const url = pathToFileURL('/home/user/samuelab/openbep/app/bep-builder.html').href;
  for (const slug of ['triplex', 'walkup']) {
    const plan = fs.readFileSync(`plans/mtl_${slug}.openbep.json`, 'utf8');
    await page.goto(url); await page.evaluate(p => { localStorage.clear(); localStorage.setItem('canbim-bep-builder-v4', p); }, plan); await page.reload();
    await page.waitForTimeout(400);
    const name = await page.evaluate(() => (window.S && S.project && S.project.name) || null);
    await page.locator('#steps [data-step="6"]').click(); await page.waitForTimeout(300);
    await page.evaluate(() => { document.querySelectorAll('details').forEach(d => { d.open = true }); });
    for (const [btn, out] of [['#reqBtn', `plans/OpenBEP-requirements-mtl_${slug}.json`], ['#idsRvBtn', `plans/OpenBEP-mtl_${slug}-revit.ids`], ['#idsBtn', `plans/OpenBEP-mtl_${slug}.ids`]]) {
      try { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.locator(btn).first().click()]); await dl.saveAs(out); console.log(slug, btn, 'saved', fs.statSync(out).size); }
      catch (e) { console.log(slug, btn, 'FAILED', e.message.split('\n')[0]); }
    }
    // also re-save the state as the Builder normalised it
    const st = await page.evaluate(() => localStorage.getItem('canbim-bep-builder-v4'));
    fs.writeFileSync(`plans/mtl_${slug}.openbep.json`, JSON.stringify(JSON.parse(st), null, 1));
    console.log(slug, 'project name in builder:', name);
  }
  console.log('page errors:', errs.slice(0, 5));
  await b.close();
})();
