const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots');
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push(e.message)); page.on('console', m => { if (m.type() === 'error') logs.push(m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' }); await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  await page.evaluate(() => { const g = __game, s = window.ShotEngine.defaultSave(); Object.assign(s, { started: true, level: 10, story: 4, chapterWins: 0, candles: 3, flags: Object.assign(s.flags, { tutorialSeen: true }), settings: Object.assign(s.settings, { reduceMotion: true }) }); g.engine.save = s; g.engine.persist(); g.showTitle(true); }); await page.waitForTimeout(200);
  await page.click('#title-primary'); await page.waitForTimeout(450);
  await page.click('[data-action="lock"]'); await page.waitForTimeout(300);
  await page.evaluate(() => { const g = __game, r = g.engine.run; r.player.int = 5; r.player.max = 60; r.player.hand = [{ uid: 'd99', type: 'double-fist' }]; r.femme.int = 90; r.femme.max = 110; r.femme.rules = []; r.femme.progress = 0; r.limitType = null; r.ruleOffer = null; r.pendingDiscardCount = 0; r.selectionMode = 'normal'; r.selected = []; r.glasses = [1, 1, 99].map((abv, i) => ({ uid: 'g' + i, slot: i, drinkId: i === 2 ? 'mammotreau' : 'hellmouth', originalDrinkId: 'x', baseAbv: abv, abv, originalAbv: abv, revealed: true, boosted: i === 2 ? 2 : 0, transformed: false, consumer: null, smashed: false })); g.renderGame(); });
  await page.waitForTimeout(250); await page.locator('.hand-card[data-uid="d99"]').click(); await page.waitForTimeout(150);
  await page.locator('.glass-choice').nth(0).click(); await page.locator('.glass-choice').nth(1).click(); await page.waitForTimeout(150);
  await page.click('[data-action="confirm"]'); await page.waitForTimeout(2200);
  console.log('result:', await page.evaluate(() => { const r = __game.ui.lastResult; return { outcome: r && r.outcome, overkill: r && r.overkill, special: r && r.specialEnding, endings: __game.engine.save.endings }; }));
  await page.screenshot({ path: path.join(out, 'secret-99-result-01.png') });
  await page.click('[data-result-action="primary"]'); await page.waitForTimeout(650);
  console.log('after primary:', await page.evaluate(() => ({ endingOpen: __game.ui.endingOpen, endingId: __game.ui.endingId })));
  await page.screenshot({ path: path.join(out, 'secret-99-ending-01.png') });
  if (await page.locator('[data-ending-action="close"]').count()) { await page.click('[data-ending-action="close"]'); await page.waitForTimeout(550); }
  console.log('after close:', await page.evaluate(() => ({ scene: __game.ui.scene, hub: __game.engine.save.hub && __game.engine.save.hub.mode })));
  console.log(logs.join('\n') || 'no errors'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
