/* Check the long story stage modal fits / scrolls and keeps its actions reachable. */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push(e.message)); page.on('console', m => { if (m.type() === 'error') logs.push(m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => { const g = __game, s = window.ShotEngine.defaultSave(); Object.assign(s, { started: true, level: 8, story: 3, chapterWins: 3, candles: 2, keys: { silver: true, gold: true }, hasFragment: true, coins: 500, flags: Object.assign(s.flags, { tutorialSeen: true }) }); g.engine.save = s; g.engine.persist(); g.enterExplore('win', { resume: true }); });
  await page.waitForTimeout(400);
  await page.locator('[data-explore-action="mirror"]').click(); await page.waitForTimeout(600);
  const metrics = await page.evaluate(() => { const card = document.querySelector('#modal-root .modal-card'); const body = card.querySelector('.modal-body'); const actions = card.querySelector('.modal-actions'); const r = card.getBoundingClientRect(), a = actions.getBoundingClientRect(); return { card: [r.top, r.bottom, r.height], viewportH: innerHeight, bodyClient: body.clientHeight, bodyScroll: body.scrollHeight, bodyOverflowY: getComputedStyle(body).overflowY, actions: [a.top, a.bottom], cardScrollH: card.scrollHeight, stageLore: !!card.querySelector('.stage-lore'), minH: getComputedStyle(body).minHeight }; });
  console.log(metrics);
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'story-stage-modal-01.png') });
  // Is the last action (close) visible? Scroll body if needed, then assert.
  const visible = await page.locator('#modal-root .modal-actions [data-close]').isVisible();
  console.log('actions visible:', visible, 'body scrolled to bottom?', await page.evaluate(() => { const b = document.querySelector('#modal-root .modal-body'); b.scrollTop = b.scrollHeight; return b.scrollTop > 0; }));
  await page.waitForTimeout(200); await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'story-stage-modal-scrolled-01.png') });
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
