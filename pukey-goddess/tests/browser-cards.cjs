/* Verify usable card hand fan, inspect, targeting, double-fist flow through the browser. */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const fs = require('fs');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`)); page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  const shot = async (n) => { await page.screenshot({ path: path.join(out, n + '.png') }); console.log('shot', n); };
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(400);
  await page.click('#title-primary'); await page.waitForTimeout(450);
  await page.click('#vn-skip').catch(() => {}); await page.waitForTimeout(350);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await page.waitForTimeout(650);
  await page.click('[data-action="lock"]'); await page.waitForTimeout(1250);
  await page.evaluate(() => {
    const g = window.__game, e = g.engine, r = e.run;
    e.save.lost = 2; e.save.sins.greed = 2; e.save.sins.sloth = 2; e.save.sins.wrath = 2; e.save.sins.gluttony = 2; e.save.sins.pride = 2;
    r.player.int = 28; r.player.max = 45; r.femme.int = 100; r.femme.max = 170; r.femme.progress = 1; r.femme.rules = [];
    r.pendingDiscardCount = 0; r.ruleOffer = null; r.selected = []; r.selectionMode = 'normal'; r.selectionMeta = null; r.limitType = null;
    r.player.hand = [
      { uid: 'a1', type: 'check' }, { uid: 'a2', type: 'demons-blessing' }, { uid: 'a3', type: 'double-fist' },
      { uid: 'a4', type: 'bell-of-confusion' }, { uid: 'a5', type: 'breakthrough' }, { uid: 'a6', type: 'cool-off' },
      { uid: 'a7', type: 'heaven-or-hell' },
    ];
    r.glasses = [1, 5, 1].map((abv, i) => ({ uid: 'g' + i, slot: i, drinkId: abv === 1 ? 'hellmouth' : 'hellquila', originalDrinkId: abv === 1 ? 'hellmouth' : 'hellquila', baseAbv: abv, abv, originalAbv: abv, revealed: false, boosted: 0, transformed: false, consumer: null, smashed: false }));
    g.renderGame();
  });
  await page.waitForTimeout(350); await shot('cards-hand-01');
  await page.locator('.hand-card[data-uid="a3"]').hover(); await page.waitForTimeout(350); await shot('cards-hover-double-01');
  await page.locator('.hand-card[data-uid="a1"]').click(); await page.waitForTimeout(300); await shot('cards-target-check-01');
  await page.locator('.glass-choice').nth(1).click(); await page.waitForTimeout(550); await shot('cards-checked-01');
  await page.locator('.hand-card[data-uid="a2"]').click(); await page.waitForTimeout(250);
  await page.locator('.glass-choice').nth(1).click(); await page.waitForTimeout(600); await shot('cards-blessed-01');
  console.log('after check+blessing', await page.evaluate(() => { const r = window.__game.engine.run; return { hand: r.player.hand.map(c => c.type), glasses: r.glasses.map(g => [g.abv, g.revealed, g.boosted]) }; }));
  await page.locator('.hand-card[data-uid="a3"]').click(); await page.waitForTimeout(350); await shot('cards-double-select-01');
  await page.locator('.glass-choice').nth(0).click(); await page.locator('.glass-choice').nth(2).click(); await page.waitForTimeout(300); await shot('cards-double-ready-01');
  await page.keyboard.press('Enter'); await page.waitForTimeout(2800); await shot('cards-after-resolve-01');
  console.log('after resolve', await page.evaluate(() => { const g = window.__game, r = g.engine.run, u = g.ui, lr = r.lastResult; return { modal: u.modal && u.modal.kind, phase: r.phase, busy: u.busy, res: lr && {outcome: lr.outcome, pIdx: lr.playerIdx, fIdx: lr.femmeIdx, pGain: lr.playerGain, fDelta: lr.femmeDelta, halving: lr.halving}, p: [r.player.int,r.player.max], f:[r.femme.int,r.femme.max], hand: r.player.hand.map(c=>c.type) }; }));
  if (await page.locator('#discard-confirm').count()) {
    const cards = page.locator('.discard-card'); const n = await cards.count();
    for (let i = 0; i < n; i++) await cards.nth(i).click();
    await shot('cards-discard-many-01'); await page.click('#discard-confirm'); await page.waitForTimeout(900);
  }
  console.log('end state', await page.evaluate(() => { const g = window.__game, r = g.engine.run, u = g.ui; return { modal: u.modal && u.modal.kind, phase: r && r.phase, ruleOffer: r && r.ruleOffer }; }));
  console.log(logs.join('\n') || 'no console output'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
