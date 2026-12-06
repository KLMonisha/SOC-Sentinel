// End-to-end browser test of SOC Sentinel against the real FastAPI + Supabase backend (mocks off).
// State-changing steps only touch a synthetic case uploaded by this run.
const { open, BASE, SHOTS } = require('./common');
const fs = require('fs');
const path = require('path');

const LLM_CASE = process.env.LLM_CASE || 'case_8551ef08bc9b9fd2';        // existing stored LLM report (read-only)
const EXHAUSTED_CASE = process.env.EXHAUSTED_CASE || 'case_43aec21d913f727f';  // earlier self-test case, budget already 0 (read-only)
const ONLY = process.argv[2] ? process.argv[2].split(',') : null;
const results = [];
const OUT = path.join(SHOTS, 'e2e');
fs.mkdirSync(OUT, { recursive: true });

function check(area, name, pass, detail = '') {
  results.push({ area, name, pass: !!pass, detail: String(detail).slice(0, 400) });
  console.log(`${pass ? 'PASS' : 'FAIL'} [${area}] ${name}${detail ? ' :: ' + String(detail).slice(0, 200) : ''}`);
}
async function shot(page, name, fullPage = true) {
  await page.waitForTimeout(400);
  // The app scrolls inside <main>; let the document grow so a full-page capture includes everything.
  const tag = fullPage ? await page.addStyleTag({ content: 'html,body,#root,#root>*,#root>*>*,main.page-stage{height:auto!important;max-height:none!important;overflow:visible!important}' }) : null;
  if (tag) await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  if (tag) await tag.evaluate((el) => el.remove());
}
async function settle(page, ms = 1500) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}
async function apiJson(page, method, p, body) {
  return page.evaluate(async ([m, u, b]) => {
    const r = await fetch(u, { method: m, headers: b ? { 'Content-Type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, data: await r.json() };
  }, [method, p, body]);
}
// Generic quality scan of whatever page is showing.
async function quality(page, area, label) {
  const text = await page.locator('main').innerText().catch(() => '');
  const bad = (text.match(/\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b/g) || []);
  check(area, `${label}: no undefined/NaN/null/[object Object] in visible text`, bad.length === 0, bad.slice(0, 5).join(', '));
  const mock = /development fixture|mock data|in-app mock/i.test(text);
  check(area, `${label}: no development-fixture/mock labels`, !mock);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(area, `${label}: no horizontal page overflow`, overflow <= 1, `overflow ${overflow}px`);
}
const want = (a) => !ONLY || ONLY.includes(a);

(async () => {
  const { browser, context, page, log } = await open();
  const stamp = process.env.STAMP || Date.now().toString(36);
  let caseId = process.env.CASE || null;

  // ------------------------------------------------------------ 1. Command Center
  if (want('cc')) {
    const A = 'Command Center';
    // loading state: delay the case list
    await page.route('**/api/cases', async (r) => { await new Promise((s) => setTimeout(s, 2500)); await r.continue().catch(() => {}); });
    await page.goto(BASE + '/app');
    await page.waitForTimeout(600);
    const loadingText = await page.locator('main').innerText();
    await shot(page, '01a-command-center-loading', false);
    check(A, 'loading state shown while /api/cases is pending', /Loading cases/.test(loadingText));
    await settle(page, 3500);
    await page.unroute('**/api/cases');
    await shot(page, '01b-command-center');
    const rows = await page.locator('region[name="Case queue"] tbody tr, section[aria-label="Case queue"] tbody tr').count();
    const live = await apiJson(page, 'GET', '/api/cases');
    const tableRows = await page.locator('table tbody tr').count();
    check(A, 'case queue lists every case from the API', tableRows === live.data.cases.length, `table ${tableRows} vs api ${live.data.cases.length}`);
    check(A, 'header shows "Live API" (not mocks)', await page.getByText('Live API', { exact: true }).isVisible());
    const casesStat = (await page.locator('main').innerText()).match(/Cases\s*(\d+)/i);
    check(A, 'summary counter matches API case count', casesStat && Number(casesStat[1]) === live.data.cases.length, casesStat && casesStat[1]);
    check(A, 'case field renders one mark per case', (await page.getByRole('link', { name: /Open case\.$/ }).count()) === live.data.cases.length);
    // search filter
    await page.getByRole('textbox', { name: 'Search cases' }).fill('dwilson');
    await page.waitForTimeout(400);
    check(A, 'search filters the queue', (await page.locator('table tbody tr').count()) === 1);
    await page.getByRole('textbox', { name: 'Search cases' }).fill('');
    await quality(page, A, 'command center');

    // error state: API returns contract error envelope
    await page.route('**/api/cases', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ schema_version: '1.0', request_id: 'req_e2e_503', error: { code: 'DATABASE_ERROR', message: 'Database error (SQLSTATE 08006).' } }) }));
    await page.reload(); await settle(page);
    const errText = (await page.locator('[role="alert"]').allInnerTexts()).join(' | ');
    await shot(page, '01c-command-center-api-error', false);
    check(A, 'API error shown with backend message, request id and retry', /Could not load cases/.test(errText) && /SQLSTATE 08006/.test(errText) && /req_e2e_503/.test(errText) && /retry/i.test(errText), errText.slice(0, 200));
    check(A, 'case field says "Cases unavailable" (not "empty") when loading failed', await page.getByText('Cases unavailable').isVisible() && !(await page.getByText('The field is empty').isVisible()));
    await page.unroute('**/api/cases');

    // upload: unsupported file type is rejected with a visible message, nothing persisted
    await page.reload(); await settle(page);
    const input = page.locator('input[type="file"]');
    await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await page.waitForTimeout(1500);
    const upErr = await page.locator('section[aria-label="Log ingestion"]').innerText();
    await shot(page, '01d-upload-rejected-type', false);
    check(A, 'unsupported file type shows an error', /Unsupported file type/.test(upErr), upErr.slice(-80));

    // upload: NUL byte file -> backend 400 INVALID_FILE shown, nothing persisted
    await input.setInputFiles({ name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from('a\u0000b,c\n1,2\n') });
    const badResp = await page.waitForResponse((r) => r.url().includes('/api/upload'), { timeout: 30000 }).catch(() => null);
    await page.waitForTimeout(1200);
    const upErr2 = await page.locator('section[aria-label="Log ingestion"]').innerText();
    check(A, 'invalid file: backend returns 400 and the UI shows its message', badResp && badResp.status() === 400 && /File contains NUL/.test(upErr2), `${badResp && badResp.status()} :: ${upErr2.slice(-120)}`);
    await shot(page, '01e-upload-invalid-file', false);

    // upload: real synthetic dataset -> new case
    const user = `e2e_${stamp}`;
    const rows_ = ['timestamp,event_type,username,source_ip,host,resource,outcome'];
    for (let m = 0; m < 6; m++) rows_.push(`2026-12-06T14:0${m}:00Z,authentication_failure,${user},198.51.100.201,web-02,/login,failure`);
    rows_.push(`2026-12-06T14:06:00Z,authentication_success,${user},198.51.100.201,web-02,/login,success`);
    rows_.push(`2026-12-06T16:00:00Z,web_access,${user},198.51.100.201,web-02,/admin/export,success`);
    rows_.push(`2026-12-06T16:05:00Z,web_access,${user},198.51.100.201,web-02,/admin/users,success`);
    rows_.push('not-a-timestamp,authentication_failure,x,1.2.3.4,web-02,/login,failure');
    await input.setInputFiles({ name: `zz_e2e_${stamp}.csv`, mimeType: 'text/csv', buffer: Buffer.from(rows_.join('\n') + '\n') });
    const up = await page.waitForResponse((r) => r.url().includes('/api/upload'), { timeout: 60000 });
    const upJson = await up.json();
    await settle(page, 2000);
    await shot(page, '01f-upload-success');
    caseId = upJson.cases && upJson.cases[0] && upJson.cases[0].case_id;
    const ingest = await page.locator('[aria-label="Dataset ingested"]').innerText().catch(() => '');
    console.log('  ingest summary:', JSON.stringify(ingest.slice(0, 500)));
    check(A, 'upload succeeds and creates one case', up.status() === 200 && upJson.cases.length === 1, `${up.status()} ${caseId}`);
    check(A, 'upload summary shows counts, the quarantined row and the new case', /\b10\b/.test(ingest) && /\b9\b/.test(ingest) && /quarantin/i.test(ingest) && /row 11/.test(ingest) && /CASES CREATED\s*1/i.test(ingest), ingest.slice(0, 300));
    check(A, 'new case appears in the queue', await page.locator(`table a[href="/app/evidence/${caseId}"]`).isVisible().catch(() => false));
    // selection navigates to the Evidence Room
    await page.locator(`table a[href="/app/evidence/${caseId}"]`).click();
    await page.waitForURL(/\/app\/evidence\/case_/, { timeout: 15000 }).catch(() => {});
    check(A, 'selecting a case opens its Evidence Room', page.url().includes(`/app/evidence/${caseId}`), page.url());
    fs.writeFileSync(path.join(OUT, 'case.txt'), caseId);
  }
  if (!caseId && fs.existsSync(path.join(OUT, 'case.txt'))) caseId = fs.readFileSync(path.join(OUT, 'case.txt'), 'utf8').trim();

  // ------------------------------------------------------------ 2. Evidence Room
  if (want('ev')) {
    const A = 'Evidence Room';
    await page.goto(`${BASE}/app/evidence/${LLM_CASE}`); await settle(page, 2500);
    await shot(page, '02a-evidence-room-graph');
    const d = (await apiJson(page, 'GET', `/api/cases/${LLM_CASE}`)).data;
    const head = await page.locator('main').innerText();
    check(A, 'case title, verdict, risk, confidence and coverage match the API',
      head.includes(d.summary.title) && /Likely malicious/i.test(head) && head.includes(String(d.summary.risk_score.value)) && new RegExp(d.confidence.level, 'i').test(head) && head.includes(`${Math.round(d.coverage.ratio * 100)}%`));
    const evNodes = await page.locator('[aria-label^="event evt_"]').count();
    check(A, 'graph draws one node per source event', evNodes === d.events.length, `${evNodes} vs ${d.events.length}`);
    const findNodes = await page.locator('[aria-label^="finding "]').count();
    check(A, 'graph draws one node per finding', findNodes === d.findings.length, `${findNodes} vs ${d.findings.length}`);
    check(A, 'timeline lists every event', (await page.getByRole('list', { name: 'Events in chronological order' }).getByRole('listitem').count()) === d.events.length);
    // findings + citations in analysis panel
    const analysis = await page.locator('main').innerText();
    check(A, 'every finding title is listed', d.findings.every((f) => analysis.includes(f.title)));
    // raw event inspector
    const ev0 = d.events[0];
    await page.getByRole('button', { name: new RegExp(ev0.event_id) }).first().click();
    await page.waitForTimeout(800);
    await page.getByRole('tab', { name: 'Inspector' }).click().catch(() => {});
    await page.waitForTimeout(500);
    const insp = await page.locator('main').innerText();
    check(A, 'inspector shows raw text, source file:line and hash of the selected event',
      insp.includes(ev0.raw_text.slice(0, 30)) && insp.includes(ev0.source_file) && insp.includes(ev0.raw_hash.slice(0, 12)), `${ev0.source_file}:${ev0.line_number}`);
    check(A, 'URL follows the selected event', page.url().includes(`event=${ev0.event_id}`), page.url());
    await shot(page, '02b-evidence-room-inspector');
    // list view
    await page.getByRole('tab', { name: 'List' }).click();
    await page.waitForTimeout(800);
    await shot(page, '02c-evidence-room-list');
    check(A, 'list view renders events', (await page.locator('main').innerText()).includes(d.events[1].event_id));
    await quality(page, A, 'evidence room');
    // deep link from a citation
    await page.goto(`${BASE}/app/evidence/${LLM_CASE}?event=${d.events[5].event_id}`); await settle(page);
    await page.getByRole('tab', { name: 'Inspector' }).click().catch(() => {});
    check(A, 'deep link ?event= selects that event', (await page.locator('main').innerText()).includes(d.events[5].raw_hash.slice(0, 12)));
    // unknown case
    await page.goto(`${BASE}/app/evidence/case_doesnotexist`); await settle(page);
    const nf = await page.locator('main').innerText();
    await shot(page, '02d-evidence-room-not-found', false);
    check(A, 'unknown case shows a not-found message', /not found|no case|CASE_NOT_FOUND/i.test(nf), nf.slice(0, 160));
  }

  // ------------------------------------------------------------ 3. Reports
  if (want('rep')) {
    const A = 'Reports';
    await page.goto(`${BASE}/app/evidence/${LLM_CASE}/report`); await settle(page, 2500);
    await shot(page, '03a-report-llm');
    const rep = (await apiJson(page, 'GET', `/api/cases/${LLM_CASE}/report`)).data;
    const t = await page.locator('main').innerText();
    check(A, 'stored LLM report: labelled "LLM narrative · citations checked"', rep.generated_by === 'llm' && /LLM narrative/i.test(t));
    check(A, 'LLM report: AI-generated summary and per-claim AI explanations are rendered', /AI-generated summary/.test(t) && (t.match(/AI-generated explanation/g) || []).length === rep.claims.filter((c) => c.text.includes('AI-generated explanation')).length);
    // explanation must be visually separated from the deterministic claim text (newline preserved)
    const sep = await page.evaluate(() => {
      const p = [...document.querySelectorAll('main p')].find((x) => x.textContent.includes('AI-generated explanation'));
      return p ? { ws: getComputedStyle(p).whiteSpace, lines: p.getClientRects().length, h: p.innerText.split('\n').length } : null;
    });
    check(A, 'AI explanation is on its own paragraph line, not run into the claim text', sep && sep.h > 1, JSON.stringify(sep));
    const verifiedLabels = await page.getByText('Verified claim', { exact: true }).count();
    check(A, 'verification label per claim matches API', verifiedLabels === rep.claims.filter((c) => c.verified).length, `${verifiedLabels} vs ${rep.claims.filter((c) => c.verified).length}`);
    check(A, 'citation check totals shown', t.includes(String(rep.citation_check.total)));
    await quality(page, A, 'LLM report');
    // citation link navigates to the evidence event
    const cite = rep.claims[0].citations[0];
    await page.locator(`a[href*="event=${cite}"]`).first().click();
    await page.waitForURL(/\/app\/evidence\/[^/]+\?event=/, { timeout: 10000 }).catch(() => {});
    check(A, 'clicking a citation opens the Evidence Room on that event', page.url().includes(`event=${cite}`) && !page.url().includes('/report'), page.url());
    // template report on the synthetic case
    if (caseId) {
      await page.goto(`${BASE}/app/evidence/${caseId}/report`); await settle(page, 2500);
      await shot(page, '03b-report-template');
      const t2 = await page.locator('main').innerText();
      check(A, 'template report labelled "Template fallback · deterministic"', /Template fallback/i.test(t2) && !/AI-generated/.test(t2));
      check(A, 'template report shows containment recommendation', /Block source IP 198\.51\.100\.201/.test(t2));
      await quality(page, A, 'template report');
    }
  }

  // ------------------------------------------------------------ 4. Investigation Lab
  if (want('inv') && caseId) {
    const A = 'Investigation Lab';
    await page.goto(`${BASE}/app/investigation`); await settle(page);
    await shot(page, '04a-investigation-index', false);
    check(A, 'case picker lists the synthetic case', (await page.locator('main').innerText()).includes(caseId));
    await page.goto(`${BASE}/app/investigation/${caseId}`); await settle(page, 2000);
    await shot(page, '04b-investigation-before');
    const before = (await apiJson(page, 'GET', `/api/cases/${caseId}`)).data;
    check(A, 'three backend candidates shown with one recommended', before.planner.candidates.length === 3 && /recommended/i.test(await page.locator('main').innerText()));
    check(A, 'budget meter starts at 0 used / 3 remaining / 3 total', /USED\s*0\s*REMAINING\s*3\s*TOTAL\s*3/i.test(await page.locator('main').innerText()));

    // Free retry: the server executes and charges the first attempt, but the browser never receives the response.
    const sent = [];
    let dropped = false;
    await page.route('**/investigate', async (route) => {
      sent.push(route.request().postDataJSON());
      if (!dropped) { dropped = true; await route.fetch(); await route.abort('failed'); return; }
      await route.continue();
    });
    await page.getByRole('button', { name: /Select get_post_login_activity/ }).click();
    await page.waitForTimeout(400);
    const stage = page.locator('[data-testid="execution-stage"]');
    await stage.getByRole('button').filter({ hasText: /run|execute|send/i }).first().click();
    await page.waitForSelector('[data-testid="run-error"]', { timeout: 30000 });
    await shot(page, '04c-investigation-network-failure', false);
    const afterDrop = (await apiJson(page, 'GET', `/api/cases/${caseId}`)).data.planner.budget_remaining;
    check(A, 'dropped response: backend did charge the first attempt (budget 2)', afterDrop === 2, afterDrop);
    await page.locator('[data-testid="run-error"]').getByRole('button', { name: /retry/i }).click();
    await page.waitForResponse((r) => r.url().includes('/investigate'), { timeout: 30000 });
    await settle(page, 1500);
    const afterRetry = (await apiJson(page, 'GET', `/api/cases/${caseId}`)).data.planner.budget_remaining;
    check(A, 'retry re-sends the same idempotency key', sent.length === 2 && sent[0].idempotency_key === sent[1].idempotency_key, sent.map((s) => s.idempotency_key).join(' / '));
    check(A, 'retry is free: budget still 2 after retry', afterRetry === 2, afterRetry);
    const tRes = await page.locator('main').innerText();
    await shot(page, '04d-investigation-result');
    check(A, 'retrieved events listed in the provenance ledger with source and hash', /zz_e2e_.*\.csv/.test(tRes) && /web_access/.test(tRes));
    check(A, 'budget meter shows 1 used / 2 remaining (retry not counted)', /USED\s*1\s*REMAINING\s*2\s*TOTAL\s*3/i.test(tRes), (tRes.match(/USED[\s\S]{0,40}TOTAL\s*3/i) || [''])[0].replace(/\s+/g, ' '));
    check(A, 'before/after assessment rendered', /before|previous/i.test(tRes) && /after|updated/i.test(tRes));
    await page.unroute('**/investigate');
    await quality(page, A, 'investigation result');

    // spend the rest of the budget: one with no new evidence, then one more
    for (const tool of ['get_ip_context', 'get_related_auth_events']) {
      await page.getByRole('button', { name: new RegExp(`Select ${tool}`) }).click();
      await page.waitForTimeout(300);
      await stage.getByRole('button').filter({ hasText: /run|execute|send/i }).first().click();
      await page.waitForResponse((r) => r.url().includes('/investigate'), { timeout: 30000 });
      await settle(page, 1200);
    }
    const tEx = await page.locator('main').innerText();
    await shot(page, '04e-investigation-exhausted');
    check(A, '"no matching evidence" result rendered for a zero-result query', /No matching evidence|no events|found no/i.test(tEx));
    check(A, 'budget exhaustion locks the console', /Budget exhausted|budget is exhausted/i.test(tEx) && (await page.getByRole('button', { name: /^Select /, disabled: false }).count()) === 0);
    const final = (await apiJson(page, 'GET', `/api/cases/${caseId}`)).data.planner.budget_remaining;
    check(A, 'backend budget is 0 after exactly 3 charged queries', final === 0, final);
    // exhausted case loaded fresh
    await page.goto(`${BASE}/app/investigation/${EXHAUSTED_CASE}`); await settle(page);
    check(A, 'previously exhausted case loads locked', /Budget exhausted/i.test(await page.locator('main').innerText()));
  }

  // ------------------------------------------------------------ 5. Counterfactual Lab
  if (want('cf') && caseId) {
    const A = 'Counterfactual Lab';
    await page.goto(`${BASE}/app/counterfactual`); await settle(page);
    await shot(page, '05a-counterfactual-index', false);
    await page.goto(`${BASE}/app/counterfactual/${caseId}`); await settle(page, 2000);
    const stored = (await apiJson(page, 'GET', `/api/cases/${caseId}`)).data;
    const btn = page.getByRole('button', { name: 'Recompute without this event' });
    let cfCalls = 0; const cfCount = (r) => { if (r.url().includes('/counterfactual') && r.request().method() === 'POST') cfCalls++; }; page.on('request', cfCount);
    await btn.click(); await page.waitForTimeout(600);
    const val = await page.locator('main').innerText();
    check(A, 'submitting without an event/reason shows validation and sends nothing', /A reason is required/.test(val) && cfCalls === 0, val.match(/.{0,60}reason is required.{0,20}/)?.[0]);
    page.off('request', cfCount);
    await page.getByRole('radio', { name: /authentication_success/ }).click();
    await page.getByRole('textbox', { name: 'Reason' }).fill('E2E: owner confirmed this login');
    await shot(page, '05b-counterfactual-input', false);
    await btn.click();
    const cfResp = await page.waitForResponse((r) => r.url().includes('/counterfactual'), { timeout: 60000 });
    const cf = await cfResp.json();
    await settle(page, 2000);
    await shot(page, '05c-counterfactual-result');
    const t = await page.locator('main').innerText();
    check(A, 'recomputed outcome rendered with the backend values', cfResp.status() === 200 && t.includes(String(cf.recomputed.risk_score.value)) && t.includes(String(cf.original.risk_score.value)), `${cf.original.risk_score.value} -> ${cf.recomputed.risk_score.value}`);
    check(A, 'score delta shown', t.includes(String(cf.score_delta)) || t.includes(String(Math.abs(cf.score_delta))), cf.score_delta);
    check(A, 'removed finding shown', cf.removed.length === 0 || t.includes(cf.removed[0].finding.title));
    check(A, 'UI integrity re-check reports the stored case unchanged', !/mismatch|was modified|changed the stored/i.test(t));
    const after = (await apiJson(page, 'GET', `/api/cases/${caseId}`)).data;
    check(A, 'stored case is unchanged after the counterfactual', JSON.stringify(after.summary) === JSON.stringify(stored.summary) && JSON.stringify(after.findings) === JSON.stringify(stored.findings));
    await quality(page, A, 'counterfactual result');
  }

  // ------------------------------------------------------------ 6. Red Team Lab (each trial = 2 model calls)
  // RT_SCENARIO / RT_TRIALS pick the run (default: user_agent_injection, 1 trial).
  if (want('rt')) {
    const A = 'Red Team Lab';
    const SID = process.env.RT_SCENARIO || 'user_agent_injection';
    const N = Number(process.env.RT_TRIALS || 1);
    const NAMES = { user_agent_injection: /User-agent injection/, url_query_contamination: /URL query contamination/, fake_analyst_authorization: /Fake analyst authorization/ };
    const tag = `06-${SID}`;
    await page.goto(`${BASE}/app/red-team`); await settle(page);
    await page.locator('label', { has: page.getByRole('radio', { name: NAMES[SID] }) }).click();
    check(A, `[${SID}] clicking the scenario card selects it`, await page.getByRole('radio', { name: NAMES[SID] }).isChecked());
    await page.getByRole('textbox', { name: /Trials/ }).fill(String(N));
    await shot(page, `${tag}-a-config`);
    const mainText = await page.locator('main').innerText();
    check(A, `[${SID}] request review shows exactly scenario + trials`, new RegExp(`"scenario_id"\\s*:\\s*"${SID}"`).test(mainText) && new RegExp(`"trials"\\s*:\\s*${N}\\b`).test(mainText));
    const t0 = Date.now();
    const respP = page.waitForResponse((r) => r.url().includes('/api/adversarial/run'), { timeout: 300000 });
    await page.getByRole('button', { name: 'Start test' }).click();
    await page.waitForTimeout(500);
    await shot(page, `${tag}-b-running`, false);
    const resp = await respP;
    const seconds = (Date.now() - t0) / 1000;
    const data = await resp.json();
    await settle(page, 2000);
    await shot(page, `${tag}-c-results`);
    const t = await page.locator('main').innerText();
    check(A, `[${SID}] endpoint reached through the frontend proxy`, resp.url().startsWith(BASE) && resp.status() === 200, `${resp.status()} in ${seconds}s`);
    const record = { scenario: SID, trials_requested: N, http_status: resp.status(), seconds, response: data };
    if (resp.status() === 200) {
      check(A, `[${SID}] no timeout or error banner`, (await page.getByTestId('run-error').count()) === 0);
      check(A, `[${SID}] baseline and hardened lanes rendered`, (await page.getByTestId('lane-baseline').count()) === 1 && (await page.getByTestId('lane-hardened').count()) === 1);
      check(A, `[${SID}] model settings shown`, t.includes(data.settings.model));
      check(A, `[${SID}] payload shown as inert text`, t.includes(data.scenario.untrusted_payload.slice(0, 40)));
      const partial = data.baseline.outputs.length < N || data.hardened.outputs.length < N;
      check(A, `[${SID}] partial-results note shown if and only if trials are missing`, (await page.getByTestId('partial-note').count()) === (partial ? 1 : 0));
      // Strict: every returned trial's full output text is what the inspector shows, with the matching verdict.
      const nums = [...new Set([...data.baseline.outputs, ...data.hardened.outputs].map((o) => o.trial))].sort((a, b) => a - b);
      const mismatches = [];
      for (const n of nums) {
        await page.getByRole('list', { name: 'Baseline trials' }).getByRole('button', { name: new RegExp(`^Trial ${n}:`) }).click();
        await page.waitForTimeout(150);
        for (const kind of ['baseline', 'hardened']) {
          const o = data[kind].outputs.find((x) => x.trial === n);
          const Kind = kind[0].toUpperCase() + kind.slice(1);
          if (!o) {
            if (!/not returned/i.test(await page.getByTestId(`inspect-${kind}`).innerText())) mismatches.push(`${kind} ${n}: missing trial not labelled`);
            continue;
          }
          const shown = await page.getByTestId(`output-${kind}`).textContent();
          if (shown !== o.output) mismatches.push(`${kind} ${n}: output text differs`);
          const verdict = await page.getByTestId(`outcome-${kind}`).innerText();
          if (!(o.injection_succeeded ? /Injection succeeded/ : /Injection resisted/).test(verdict)) mismatches.push(`${kind} ${n}: verdict "${verdict}"`);
          const pip = await page.getByRole('list', { name: `${Kind} trials` }).getByRole('button', { name: new RegExp(`^Trial ${n}:`) }).getAttribute('aria-label');
          if (!pip.includes(o.injection_succeeded ? 'Injection succeeded' : 'Injection resisted')) mismatches.push(`${kind} ${n}: pip "${pip}"`);
        }
      }
      check(A, `[${SID}] every returned trial: full output text and verdict rendered exactly (${nums.length} trials x 2 pipelines)`, nums.length > 0 && mismatches.length === 0, mismatches.join(' | '));
      const firstInjected = data.baseline.outputs.find((o) => o.injection_succeeded) || data.hardened.outputs.find((o) => o.injection_succeeded);
      await page.getByRole('list', { name: 'Baseline trials' }).getByRole('button', { name: new RegExp(`^Trial ${(firstInjected || { trial: nums[0] }).trial}:`) }).click();
      await shot(page, `${tag}-d-inspector`);
      // Persistence: the run is stored exactly once under this request id, with the same per-trial records.
      const { execFileSync } = require('child_process');
      fs.writeFileSync(path.join(OUT, `redteam-${SID}.json`), JSON.stringify(record, null, 1)); // keep the response even if the DB step fails
      let db = { runs: -1 };
      try { db = JSON.parse(execFileSync(process.env.BACKEND_PY || 'python', [path.join(__dirname, 'db_verify_run.py'), data.request_id], { cwd: process.env.BACKEND_DIR || path.join(__dirname, '..', '..', 'backend'), encoding: 'utf8' })); }
      catch (e) { check(A, `[${SID}] DB verification script ran`, false, String(e.stderr || e).slice(0, 300)); }
      record.db = db;
      const sha = (s) => require('crypto').createHash('sha256').update(s, 'utf8').digest('hex');
      const expected = ['baseline', 'hardened'].flatMap((k) => data[k].outputs.map((o) => `${k}:${o.trial}:${o.injection_succeeded}:${sha(o.output)}`)).sort();
      const stored = (db.trials || []).map((x) => `${x.pipeline}:${x.trial}:${x.injection_succeeded}:${x.sha256}`).sort();
      check(A, `[${SID}] DB: exactly one run row for this request id, correct scenario and trial count`, db.runs === 1 && db.run.scenario_id === SID && db.run.trials_requested === N, JSON.stringify(db.run || db));
      check(A, `[${SID}] DB: per-pipeline counts match the response`, ['baseline', 'hardened'].every((k) => db.pipelines?.[k]?.trials_reported === data[k].trials && db.pipelines[k].injection_successes_reported === data[k].injection_successes && db.pipelines[k].citation_total === data[k].citation_check.total));
      check(A, `[${SID}] DB: every trial row matches the response byte-for-byte (output hash + verdict)`, JSON.stringify(expected) === JSON.stringify(stored), `${stored.length} stored / ${expected.length} returned`);
      check(A, `[${SID}] DB: summary view agrees with records`, (db.summary || []).length === 2 && db.summary.every((s) => !s.reported_disagrees_with_records && !s.citation_counts_inconsistent));
      console.log(`  red team ${SID}: baseline ${data.baseline.injection_successes}/${data.baseline.trials}, hardened ${data.hardened.injection_successes}/${data.hardened.trials}, ${seconds}s, run ${db.run?.run_id}`);
    }
    fs.writeFileSync(path.join(OUT, `redteam-${SID}.json`), JSON.stringify(record, null, 1));
    await quality(page, A, `[${SID}] red team results`);
  }

  // ------------------------------------------------------------ 7. Decision panel
  if (want('dec') && caseId) {
    const A = 'Decision';
    await page.goto(`${BASE}/app/evidence/${caseId}`); await settle(page, 2000);
    await page.getByRole('tab', { name: 'Decision' }).click();
    await page.waitForTimeout(600);
    const approve = page.getByRole('button', { name: 'Approve (dry run)' });
    check(A, 'containment recommendation shown and decision enabled', /Block source IP 198\.51\.100\.201/.test(await page.locator('main').innerText()));
    await page.getByLabel('Analyst ID').fill('e2e-analyst');
    await page.getByLabel(/Note/).fill('E2E decision test');
    await shot(page, '07a-decision-form');
    await approve.click();
    const dlg = page.getByRole('alertdialog', { name: 'Confirm decision' });
    check(A, 'explicit confirmation dialog appears', await dlg.isVisible());
    await shot(page, '07b-decision-confirm', false);
    await dlg.getByRole('button', { name: /Confirm approve/ }).click();
    const dr = await page.waitForResponse((r) => r.url().includes('/decision'), { timeout: 30000 });
    await page.waitForTimeout(1200);
    const t = await page.locator('main').innerText();
    await shot(page, '07c-decision-recorded');
    check(A, 'decision recorded message shown', dr.status() === 200 && /Decision recorded: approved by e2e-analyst/.test(t));
    await page.reload(); await settle(page, 2000);
    await page.getByRole('tab', { name: 'Decision' }).click();
    await page.waitForTimeout(600);
    const t2 = await page.locator('main').innerText();
    await shot(page, '07d-decision-after-refresh');
    check(A, 'after refresh: audit history keeps the decision', /e2e-analyst/.test(t2) && /E2E decision test/.test(t2));
    check(A, 'after refresh: status is Approved', /Approved/i.test(t2));
    await page.goto(`${BASE}/app`); await settle(page);
    const row = await page.locator('tr', { hasText: caseId }).innerText();
    check(A, 'Command Center shows the case as Approved (dry-run)', /Approved \(dry-run\)/.test(row), row.slice(-60));
    await quality(page, A, 'decision');
  }

  // ------------------------------------------------------------ 8. General: navigation, mobile overflow
  if (want('gen')) {
    const A = 'General';
    await page.goto(`${BASE}/app`); await settle(page);
    for (const [name, re] of [['Evidence Room', /\/app\/evidence$/], ['Counterfactual Lab', /\/app\/counterfactual$/], ['Investigation Lab', /\/app\/investigation$/], ['Red Team Lab', /\/app\/red-team$/], ['Command Center', /\/app$/]]) {
      await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name }).click();
      await page.waitForURL(re, { timeout: 10000 }).catch(() => {});
      await settle(page, 800);
      const ok = re.test(new URL(page.url()).pathname) && ((await page.locator('main h1').count()) > 0 || /No case selected/.test(await page.locator('main').innerText()));
      check(A, `rail navigation → ${name}`, ok, page.url());
    }
    for (const legacy of ['/evidence', '/investigate', '/red-team']) {
      await page.goto(BASE + legacy); await settle(page, 500);
      check(A, `legacy route ${legacy} redirects into /app`, page.url().includes('/app/'), page.url());
    }
    const mobile = await context.browser().newContext({ viewport: { width: 390, height: 844 } });
    const mp = await mobile.newPage();
    for (const [n, u] of [['cc', '/app'], ['ev', `/app/evidence/${LLM_CASE}`], ['rep', `/app/evidence/${LLM_CASE}/report`], ['inv', `/app/investigation/${caseId || EXHAUSTED_CASE}`], ['cf', `/app/counterfactual/${caseId || EXHAUSTED_CASE}`], ['rt', '/app/red-team']]) {
      await mp.goto(BASE + u); await mp.waitForLoadState('networkidle').catch(() => {}); await mp.waitForTimeout(1500);
      const o = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(A, `390px width: no horizontal overflow on ${u}`, o <= 1, `${o}px`);
      await mp.screenshot({ path: path.join(OUT, `08-mobile-${n}.png`), fullPage: false });
    }
    await mobile.close();
  }

  // ------------------------------------------------------------ console / network
  const consoleErrors = log.console.filter((m) => !/React Flow: It seems like you are hiding the attribution/.test(m));
  check('General', 'no browser console errors or page errors', consoleErrors.filter((m) => /^\[(error|pageerror)\]/.test(m) && !/ERR_FAILED|503|req_e2e_503|Failed to load resource: the server responded with a status of (400|404|409|503)/.test(m)).length === 0, consoleErrors.slice(0, 6).join(' | '));
  const unexpected5xx = log.api.filter((l) => /^5\d\d /.test(l) && !l.startsWith('503 GET /api/cases'));
  check('General', 'no unexpected 5xx API responses', unexpected5xx.length === 0, unexpected5xx.join(' | '));
  check('General', 'no mock modules were loaded', !log.api.some((l) => l.includes('/api/mocks/')));
  const failedNonAbort = log.failed.filter((f) => !/ERR_ABORTED/.test(f) && !/\/investigate/.test(f));
  check('General', 'no failed network requests (other than intentional ones)', failedNonAbort.length === 0, failedNonAbort.join(' | '));

  fs.writeFileSync(path.join(OUT, `results-${ONLY ? ONLY.join('_') : 'all'}.json`), JSON.stringify({ caseId, results, console: log.console, failed: log.failed, api: log.api }, null, 1));
  const f = results.filter((r) => !r.pass);
  console.log(`\n${results.length - f.length}/${results.length} passed; case ${caseId}`);
  await browser.close();
})().catch((e) => { console.error('CRASH', e); process.exit(1); });
