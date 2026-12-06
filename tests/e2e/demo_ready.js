// Read-only readiness probe: loads every page used in the demo, no clicks that change state.
const { open, BASE, SHOTS } = require('./common');
const path = require('path');
const fs = require('fs');
const OUT = path.join(SHOTS, 'demo'); fs.mkdirSync(OUT, { recursive: true });
const MAIN = process.env.MAIN_CASE || 'case_8551ef08bc9b9fd2', INV = process.env.INVESTIGATION_CASE || 'case_bb8093a0e60e743a';
const pages = [
  ['landing', '/', /./],
  ['command-center', '/app', /Command\s*Center/i],
  ['evidence', `/app/evidence/${MAIN}`, /198\.51\.100\.7/],
  ['report', `/app/evidence/${MAIN}/report`, /LLM narrative/i],
  ['investigation', `/app/investigation/${INV}`, /get_ip_context/],
  ['counterfactual', `/app/counterfactual/${MAIN}`, /counterfactual/i],
  ['red-team', '/app/red-team', /Red team/i],
];
(async () => {
  const { browser, page, log } = await open();
  let fail = 0;
  for (const [name, url, expect] of pages) {
    await page.goto(BASE + url); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1500);
    const text = await page.locator('body').innerText();
    const alerts = await page.locator('[role="alert"]').allInnerTexts();
    const ok = expect.test(text) && alerts.length === 0 && !/development fixture|not backend data/i.test(text) && !/\bundefined\b|\bNaN\b/.test(text);
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${url}${alerts.length ? ' alerts: ' + alerts.join(' | ').slice(0, 200) : ''}`);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  }
  const errs = log.console.filter((m) => /^\[(error|pageerror)\]/.test(m));
  const bad = log.api.filter((l) => !/^2\d\d /.test(l));
  console.log(`console errors: ${errs.length} ${errs.slice(0, 3).join(' | ')}`);
  console.log(`non-2xx API: ${bad.length} ${bad.join(' | ')}`);
  console.log(`API calls: ${[...new Set(log.api.map((l) => l.split(' ').slice(1, 3).join(' ').replace(/case_\w+/, '{id}')))].join(', ')}`);
  console.log(fail === 0 && errs.length === 0 && bad.length === 0 ? 'READY' : 'NOT READY');
  await browser.close();
})();
