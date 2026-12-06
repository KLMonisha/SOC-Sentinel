const { chromium } = require('playwright');
const path = require('path');
// CHROME_PATH: optional browser executable; by default Playwright uses its own downloaded Chromium.
const EXE = process.env.CHROME_PATH || undefined;
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const SHOTS = path.join(__dirname, 'shots');
async function open(viewport = { width: 1440, height: 900 }) {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const log = { console: [], failed: [], api: [] };
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.console.push(`[${m.type()}] ${m.text().slice(0, 300)}`); });
  page.on('pageerror', e => log.console.push(`[pageerror] ${e.message.slice(0, 300)}`));
  page.on('requestfailed', r => log.failed.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.url().includes('/api/')) log.api.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
  return { browser, context, page, log };
}
module.exports = { open, BASE, SHOTS };
