/* v1.6 — UI check for the fixed signature-wine rule: drink 玛门君度 → guaranteed 恶魔的祝福 appears in hand and toast. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
const assert = require('assert');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const wait = ms => page.waitForTimeout(ms);
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(350);
  await page.click('#title-primary'); await wait(450);
  for (let i = 0; i < 26; i++) {
    if (await page.locator('#tutorial-start').count()) break;
    if (await page.locator('#vn-layer').count()) { await page.keyboard.press('Enter'); await wait(140); }
  }
  await wait(300);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await wait(850);
  await page.click('[data-action="lock"]'); await wait(1300);
  await page.evaluate(() => {
    const g = __game, r = g.engine.run, s = g.engine.save;
    s.sins.greed = 1; s.lost = 0; r.player.hand = []; r.player.int = 0; r.player.max = 80;
    r.femme.int = 0; r.femme.max = 100; r.femme.rules = []; r.femme.progress = 0;
    r.selectionMode = 'normal'; r.selectionMeta = null; r.selected = []; r.limitType = null; r.pendingDiscardCount = 0; r.ruleOffer = null;
    r.glasses = ['mammotreau', 'hellmouth', 'hellquila'].map((id, i) => ({ uid: 'dg' + i, slot: i, drinkId: id, originalDrinkId: id, baseAbv: [5, 1, 5][i], abv: [5, 1, 5][i], originalAbv: [5, 1, 5][i], revealed: false, boosted: 0, transformed: false, consumer: null, smashed: false }));
    g.renderGame();
  });
  await wait(200); await page.locator('.glass-choice').nth(0).click(); await wait(180); await page.click('[data-action="confirm"]');
  await page.waitForFunction(() => { const g = __game; return g.engine.run && g.engine.run.phase === 'offer' && !g.ui.busy && !g.ui.modal; }, null, { timeout: 6500 });
  await wait(200);
  const outData = await page.evaluate(() => ({ guaranteed: __game.engine.run.lastDrawSummary.added.filter(x => x.guaranteed).map(x => x.type), added: __game.engine.run.lastDrawSummary.added.map(x => x.type), hand: __game.engine.run.player.hand.map(x => x.type), handNames: [...document.querySelectorAll('.hand-card')].map(x => x.getAttribute('aria-label')), toasts: [...document.querySelectorAll('.toast')].map(x => x.textContent.replace(/\s+/g, ' ').trim()) }));
  console.log('after drinking 玛门君度', outData);
  assert.deepEqual(outData.guaranteed, ['demons-blessing']); assert.ok(outData.added.includes('demons-blessing')); assert.ok(outData.hand.includes('demons-blessing'));
  assert.ok(outData.toasts.some(t => t.includes('新抽到') && t.includes('恶魔的祝福')), 'draw toast must name the guaranteed card');
  await page.screenshot({ path: path.join(out, 'draw-guarantee-offer-01.png') });
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
