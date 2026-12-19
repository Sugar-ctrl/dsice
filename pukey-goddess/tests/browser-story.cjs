/* Story branch and defeat UI scenario checks. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
async function main() {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`)); page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  const shot = async n => { await page.screenshot({ path: path.join(out, n + '.png') }); console.log('shot', n); };
  const prep = async (extra) => page.evaluate((extra) => {
    const g = window.__game; const s = window.ShotEngine.defaultSave();
    Object.assign(s, { started: true, level: 8, xp: 2, coins: 420, story: 3, chapterWins: 3, candles: 2, keys: { silver: true, gold: true }, hasFragment: true, flags: Object.assign(s.flags, { tutorialSeen: true }), hub: { mode: 'win', overkill: false, visited: {}, createdAt: Date.now() } }, extra || {});
    g.engine.save = s; g.engine.run = null; g.engine.persist(); g.enterExplore('win', { resume: true });
  }, extra);
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(400);
  await prep({ sins: { pride: 1, sloth: 1, lust: 1, wrath: 2, greed: 2, envy: 0, gluttony: 1 }, virtues: ['benevolent', 'hopeful'], lost: 1, endings: ['perdition', 'self-pollution', 'hell-within', 'lussuria'], notes: ['一条已经收好的纸条。'], paintings: { bar: true, restroom: true, room: true }, nightsWithFemme: 1 });
  await page.waitForTimeout(400); await shot('story-explore-stage3-01');
  await page.click('[data-hotspot="mirror"]'); await page.waitForTimeout(400); await shot('story-stage-modal-01');
  await page.click('#stage-open'); await page.waitForTimeout(650); await shot('story-ending-true1-01');
  console.log('after open door', await page.evaluate(() => ({ endings: __game.engine.save.endings, endingOpen: __game.ui.endingOpen, hub: __game.engine.save.hub && __game.engine.save.hub.mode })));
  await page.click('[data-ending-action="close"]'); await page.waitForTimeout(500);
  await page.click('[data-hotspot="mirror"]'); await page.waitForTimeout(350);
  await page.click('#stage-close'); await page.waitForTimeout(350); await shot('story-stage-close-01');
  await page.click('#stage-swallow'); await page.waitForTimeout(650);
  console.log('after close hell', await page.evaluate(() => ({ story: __game.engine.save.story, chapterWins: __game.engine.save.chapterWins, scene: __game.ui.scene })));
  await shot('story-explore-stage4-01');
  // Set story4 wins=3 -> final glass modal -> confirm -> true ending -> title.
  await page.evaluate(() => { __game.engine.save.chapterWins = 3; __game.engine.persist(); __game.renderExplore(); });
  await page.click('[data-explore-action="mirror"]'); await page.waitForTimeout(400); await shot('story-final-modal-01');
  await page.click('[data-final="true2"]'); await page.waitForTimeout(350); await shot('story-final-confirm-01');
  await page.click('#confirm-yes'); await page.waitForTimeout(750); await shot('story-ending-true2-01');
  console.log('after final true2', await page.evaluate(() => ({ endings: __game.engine.save.endings, cleared: __game.engine.save.flags.storyCleared, scene: __game.ui.scene, endingOpen: __game.ui.endingOpen })));
  await page.click('[data-ending-action="close"]'); await page.waitForTimeout(500);
  console.log('title after ending', await page.evaluate(() => ({ scene: __game.ui.scene, endingOpen: __game.ui.endingOpen })));
  await shot('story-title-cleared-01');
  // Happy ending path via prepared state.
  await prep({ story: 4, chapterWins: 3, endings: ['true2'], flags: { tutorialSeen: true, storyCleared: false, endlessUnlocked: false, lustUnlocked: true } });
  await page.waitForTimeout(350);
  await page.click('[data-explore-action="mirror"]'); await page.waitForTimeout(350);
  await page.click('[data-final="happy1"]'); await page.waitForTimeout(300); await page.click('#confirm-yes'); await page.waitForTimeout(700); await shot('story-ending-happy1-01');
  console.log('after happy1', await page.evaluate(() => ({ endings: __game.engine.save.endings, endless: __game.engine.save.flags.endlessUnlocked, storyCleared: __game.engine.save.flags.storyCleared })));
  await page.click('[data-ending-action="close"]'); await page.waitForTimeout(450);
  // Defeat path: story 2, candles 2 -> lose -> restroom.
  await page.evaluate(() => { const g = __game, e = g.engine, s = window.ShotEngine.defaultSave(); Object.assign(s, { started: true, level: 5, coins: 160, story: 2, chapterWins: 0, candles: 2, flags: Object.assign(s.flags, { tutorialSeen: true }), hub: null }); e.save = s; e.run = null; e.persist(); e.startBout(); g.enterExplore ? null : null; g.ui.scene = 'game'; document.getElementById('title-screen').classList.add('hidden'); document.getElementById('game-screen').classList.remove('hidden'); g.renderGame(); });
  await page.waitForTimeout(300); await page.click('[data-action="lock"]'); await page.waitForTimeout(1250);
  await page.evaluate(() => { const g = __game, r = g.engine.run; r.player.int = 49; r.player.max = 50; r.player.hand = []; r.femme.int = 0; r.femme.max = 30; r.femme.rules = []; r.femme.progress = 0; r.glasses.forEach(gl => { gl.revealed = true; gl.abv = 5; gl.drinkId = 'hellquila'; }); r.limitType = null; r.ruleOffer = null; r.pendingDiscardCount = 0; g.renderGame(); });
  await page.locator('.glass-choice').nth(0).click(); await page.waitForTimeout(150); await page.click('[data-action="confirm"]'); await page.waitForTimeout(2800);
  await shot('story-result-loss-01');
  console.log('after loss', await page.evaluate(() => ({ result: !!__game.ui.lastResult, outcome: __game.ui.lastResult && __game.ui.lastResult.outcome, candles: __game.engine.save.candles, hub: __game.engine.save.hub && __game.engine.save.hub.mode })));
  await page.click('[data-result-action="primary"]'); await page.waitForTimeout(600); await shot('story-explore-restroom-01');
  await page.click('[data-hotspot="cursed-mirror"]'); await page.waitForTimeout(400); await shot('story-cursed-modal-01');
  if (await page.locator('#buy-cursed').count()) { await page.click('#buy-cursed'); await page.waitForTimeout(500); await shot('story-cursed-bought-01'); }
  if (await page.locator('.modal-actions [data-close]').count()) { await page.locator('.modal-actions [data-close]').click(); await page.waitForTimeout(350); }
  // Stairs modal for overkill loss.
  await page.evaluate(() => { __game.engine.save.hub.overkillLoss = true; __game.engine.persist(); __game.renderExplore(); });
  await page.click('[data-hotspot="stairs"]'); await page.waitForTimeout(400); await shot('story-stairs-modal-01');
  if (await page.locator('#stairs-walk').count()) { await page.click('#stairs-walk'); await page.waitForTimeout(650); await shot('story-ending-darling-01'); }
  console.log('after stairs ending', await page.evaluate(() => ({ endingOpen: __game.ui.endingOpen, id: __game.ui.endingId, endings: __game.engine.save.endings })));
  console.log('--- logs ---\n' + (logs.join('\n') || 'no console output'));
  await browser.close();
}
main().catch(e => { console.error(e); process.exit(1); });
