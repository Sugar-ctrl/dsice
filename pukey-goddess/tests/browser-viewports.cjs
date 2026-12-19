const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push(e.message));
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, 'viewport-1440x900-title.png') });
  await page.click('#title-primary'); await page.waitForTimeout(450); await page.click('#vn-skip').catch(() => {}); await page.waitForTimeout(300);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await page.waitForTimeout(650);
  await page.screenshot({ path: path.join(out, 'viewport-1440x900-game.png') });
  await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'viewport-1920x1080-game.png') });
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'viewport-1280x800-game.png') });
  // check stage bounds
  console.log(await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { rect: {x:r.x,y:r.y,w:r.width,h:r.height}, vw: innerWidth, vh: innerHeight, scale:getComputedStyle(document.documentElement).getPropertyValue('--stage-scale') }; }));
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
