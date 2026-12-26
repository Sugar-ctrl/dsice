/* Broad UI scenario pass: discard, rule offer, win, explore, shop, mirror, coin game, gallery, settings, ending. */
const { chromium } = require('../tools/playwright-core');
const fs = require('fs');
const path = require('path');

async function main() {
  const out = path.resolve(__dirname, '..', 'shots');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => { if (!m.text().startsWith('[vite]')) logs.push(`[console:${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
  const shot = async (name) => { await page.screenshot({ path: path.join(out, name + '.png') }); console.log('shot', name); };
  const state = async () => page.evaluate(() => { const g = window.__game; const r = g.engine.run; return { scene: g.ui.scene, phase: r && r.phase, modal: g.ui.modal && g.ui.modal.kind, result: !!g.ui.lastResult, ending: g.ui.endingOpen, busy: g.ui.busy, story: g.engine.save.story, wins: g.engine.save.wins, chapterWins: g.engine.save.chapterWins, coins: g.engine.save.coins, level: g.engine.save.level, p: r && [r.player.int, r.player.max], f: r && [r.femme.int, r.femme.max], hand: r && r.player.hand.map(c => c.type), rules: r && r.femme.rules, hub: g.engine.save.hub && g.engine.save.hub.mode }; });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.click('#title-primary');
  await page.waitForTimeout(500);
  await page.click('#vn-skip', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await page.waitForTimeout(700);
  console.log('start', await state());

  // --- Round 1: don't use a card; natural overflow -> discard -> next offer. ---
  await page.click('[data-action="lock"]');
  await page.waitForTimeout(1250);
  await page.locator('.glass-choice').nth(0).click();
  await page.waitForTimeout(200);
  await page.click('[data-action="confirm"]');
  await page.waitForTimeout(4200);
  console.log('after R1', await state());
  await shot('scenario-discard-01');
  if (await page.locator('#discard-confirm').count()) {
    await page.locator('.discard-card').first().click();
    await page.waitForTimeout(150);
    await page.click('#discard-confirm');
    await page.waitForTimeout(700);
  }
  console.log('after discard', await state());

  // --- Prepare rule offer trigger and force a rule modal. ---
  for (let i = 0; i < 8 && (await state()).phase !== 'select'; i++) {
    const s = await state();
    if (s.phase === 'offer') { await page.click('[data-action="lock"]'); await page.waitForTimeout(1250); }
    else await page.waitForTimeout(300);
  }
  await page.evaluate(() => {
    const g = window.__game, e = g.engine, r = e.run;
    r.player.int = 10; r.player.max = 60; r.player.hand = [];
    r.femme.int = 0; r.femme.max = 60; r.femme.progress = 2; r.femme.rules = [];
    r.ruleOffer = null; r.pendingDiscardCount = 0; r.selected = []; r.selectionMode = 'normal'; r.selectionMeta = null; r.redirectGain = false;
    r.glasses.forEach((gl, i) => { gl.revealed = true; gl.abv = i === 0 ? 5 : 1; gl.drinks = null; });
    g.renderGame();
  });
  await page.waitForTimeout(300);
  await page.locator('.glass-choice').nth(0).click();
  await page.waitForTimeout(200);
  await page.click('[data-action="confirm"]');
  await page.waitForTimeout(4200);
  console.log('after R2', await state());
  await shot('scenario-rule-01');
  if (await page.locator('[data-reroll]').count()) {
    await page.locator('[data-reroll]').first().click();
    await page.waitForTimeout(400);
    await shot('scenario-rule-reroll-01');
  }
  if (await page.locator('#rule-view-hand').count()) { await page.click('#rule-view-hand'); await page.waitForTimeout(200); await shot('scenario-rule-hand-01'); }
  if (await page.locator('#rule-accept').count()) { await page.click('#rule-accept'); await page.waitForTimeout(650); }
  console.log('after rule accept', await state());
  // Start next offer -> lock -> force win.
  for (let i = 0; i < 6 && (await state()).phase !== 'select'; i++) {
    const s = await state();
    if (s.phase === 'offer') { await page.click('[data-action="lock"]'); await page.waitForTimeout(1250); }
    else await page.waitForTimeout(350);
  }
  await page.evaluate(() => {
    const g = window.__game, e = g.engine, r = e.run;
    r.pendingDiscardCount = 0; r.ruleOffer = null; r.selected = []; r.selectionMode = 'normal'; r.selectionMeta = null; r.redirectGain = false;
    r.player.int = 0; r.player.max = 50; r.player.hand = [];
    r.femme.int = 57; r.femme.max = 60; r.femme.rules = []; r.femme.progress = 0;
    r.glasses.forEach((gl, i) => { gl.revealed = true; gl.abv = 5; gl.drinkId = 'hellquila'; gl.boosted = 0; });
    g.renderGame();
  });
  await page.locator('.glass-choice').nth(0).click();
  await page.waitForTimeout(200);
  await page.click('[data-action="confirm"]');
  await page.waitForTimeout(4200);
  console.log('after forced win', await state());
  await shot('scenario-result-win-01');
  await page.click('[data-result-action="primary"]');
  await page.waitForTimeout(700);
  await shot('scenario-explore-01');
  console.log('explore', await state());

  // --- Shop: add coins for visual test, buy sin & virtue. ---
  await page.evaluate(() => { const g = window.__game; g.addCoinsDebug(300); const hub = g.engine.save.hub; if (hub && hub.mode === 'win') hub.shop = { offers: ['sin-pride', 'sin-greed', 'lost', 'virtue-benevolent'], picksLeft: 2, rerollsLeft: 1, bought: [] }; g.engine.persist(); g.renderExplore(); });
  await page.click('[data-hotspot="shop"]');
  await page.waitForTimeout(500);
  await shot('scenario-shop-tonight-01');
  if (await page.locator('[data-buy="sin-pride"]').count()) { await page.click('[data-buy="sin-pride"]'); await page.waitForTimeout(500); await shot('scenario-shop-bought-01'); }
  await page.locator('[data-shop-tab="virtue"]').click();
  await page.waitForTimeout(350);
  await shot('scenario-shop-virtue-01');
  const vb = page.locator('[data-buy]').first();
  if (await vb.count()) { await vb.click(); await page.waitForTimeout(400); }
  await page.locator('.shop-card .modal-actions [data-close]').click();
  await page.waitForTimeout(350);

  // --- Mirror key (simulate three wins on story 1). ---
  await page.evaluate(() => { const g = window.__game; g.engine.save.chapterWins = 3; g.engine.persist(); g.renderExplore(); });
  await page.click('[data-hotspot="mirror"]');
  await page.waitForTimeout(450);
  await shot('scenario-key-01');
  if (await page.locator('#claim-key').count()) { await page.click('#claim-key'); await page.waitForTimeout(700); await shot('scenario-explore-story2-01'); }
  console.log('after key', await state());
  // Continue -> story 2 bout.
  await page.click('[data-explore-action="continue"]');
  await page.waitForTimeout(500);
  if (await page.locator('#vn-skip').count()) { await shot('scenario-return-cutscene-01'); await page.click('#vn-skip'); await page.waitForTimeout(550); }
  await page.waitForTimeout(450);
  console.log('story2 bout', await state());
  await page.click('[data-action="lock"]');
  await page.waitForTimeout(1250);

  // --- Coin game: inject a Heaven or Hell card and use it through the real UI. ---
  await page.evaluate(() => {
    const g = window.__game, e = g.engine, r = e.run;
    e.save.sins.pride = Math.max(1, e.save.sins.pride || 0);
    r.player.int = 25; r.player.max = 40; r.player.hand = [{ uid: 'coin-test', type: 'heaven-or-hell' }];
    r.limitType = null; r.selectionMode = 'normal'; r.selectionMeta = null; r.selected = []; r.pendingDiscardCount = 0; r.ruleOffer = null;
    r.glasses.forEach((gl, i) => { gl.revealed = true; gl.abv = 1; gl.drinkId = 'hellmouth'; });
    g.renderGame();
  });
  await page.waitForTimeout(300);
  await shot('scenario-coin-before-01');
  await page.locator('.hand-card[data-uid="coin-test"]').click();
  await page.waitForTimeout(350);
  await shot('scenario-coin-target-01');
  await page.locator('.glass-choice').nth(1).click();
  await page.waitForTimeout(600);
  await shot('scenario-coin-modal-01');
  if (await page.locator('#coin-stop').count()) {
    // The spin auto-stops after a while; on slow CI the stop button may already be disabled.
    if (await page.locator('#coin-stop').isEnabled()) await page.click('#coin-stop');
    await page.waitForTimeout(750);
    await shot('scenario-coin-result-01');
    if (await page.locator('#coin-done:not([disabled])').count()) await page.click('#coin-done');
    await page.waitForTimeout(750);
  }
  console.log('after coin', await page.evaluate(() => { const g = window.__game; return { modal: g.ui.modal && g.ui.modal.kind, busy: g.ui.busy, glasses: g.engine.run.glasses.map(x => [x.drinkId, x.abv, x.revealed]) }; }));

  // --- Pause modal. ---
  await page.click('#btn-menu'); await page.waitForTimeout(400); await shot('scenario-pause-01'); await page.click('.modal-close'); await page.waitForTimeout(250);
  // --- Title / gallery / settings / help / ending. ---
  await page.evaluate(() => window.__game.showTitle(true));
  await page.waitForTimeout(450); await shot('scenario-title-save-01');
  await page.click('#title-collection'); await page.waitForTimeout(450); await shot('scenario-gallery-drinks-01');
  await page.locator('[data-gallery-tab="endings"]').click(); await page.waitForTimeout(350); await shot('scenario-gallery-endings-01');
  await page.locator('.modal-card [data-close]').first().click(); await page.waitForTimeout(250);
  await page.click('#title-settings'); await page.waitForTimeout(450); await shot('scenario-settings-01');
  await page.locator('.modal-close').click(); await page.waitForTimeout(200);
  await page.click('#title-help'); await page.waitForTimeout(450); await shot('scenario-help-01');
  await page.locator('.modal-card .modal-actions [data-close]').click(); await page.waitForTimeout(200);
  await page.evaluate(() => window.__game.showEnding('true1', { after: () => window.__game.showTitle(true) }));
  await page.waitForTimeout(600); await shot('scenario-ending-01');
  await page.click('[data-ending-action="close"]'); await page.waitForTimeout(500);
  console.log('final state', await state());
  console.log('--- logs ---\n' + (logs.join('\n') || 'no console output'));
  await browser.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
