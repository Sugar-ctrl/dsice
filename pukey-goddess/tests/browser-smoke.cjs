/* Headless browser visual check with the system Edge + playwright-core. */
const { chromium } = require('../tools/playwright-core');
const fs = require('fs');
const path = require('path');

(async () => {
  const outDir = path.resolve(__dirname, '..', 'shots');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=msEdgeSidebarV2'] });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`[console:${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'title-01.png') });
  console.log('title screenshot done');
  console.log(logs.join('\n') || 'no console output');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
