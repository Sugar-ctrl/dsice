/* v1.9 — player-side impact VFX: warm impact vignette, shockwave rings, flash/shake tiers and near-limit danger pulse. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs'); const assert = require('assert');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const wait = ms => page.waitForTimeout(ms);
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(400);
  await page.click('#title-primary'); await wait(500); await page.click('#vn-skip'); await wait(450);
  await page.click('#tutorial-start'); await wait(900);
  const prepareRound = async (int, max, abv, glassId) => page.evaluate(({ int, max, abv, glassId }) => {
    const g = __game, r = g.engine.run;
    r.player.hand = []; r.player.int = int; r.player.max = max;
    r.femme.int = 0; r.femme.max = 200; r.femme.rules = []; r.femme.progress = 0;
    r.selectionMode = 'normal'; r.selectionMeta = null; r.selected = []; r.limitType = null;
    r.pendingDiscardCount = 0; r.ruleOffer = null; r.redirectGain = false;
    r.glasses = [glassId, glassId, glassId].map((id, i) => ({
      uid: 'g' + i, slot: i, drinkId: id, originalDrinkId: id, baseAbv: abv, abv, originalAbv: abv,
      revealed: true, boosted: 0, transformed: false, consumer: null, smashed: false,
    }));
    g.renderGame();
  }, { int, max, abv, glassId });
  const snapshot = () => page.evaluate(() => {
    const stage = document.querySelector('#stage'), ip = document.querySelector('#player-impact'), flash = document.querySelector('#screen-flash');
    const cs = getComputedStyle(ip), hud = document.querySelector('#player-hud'), dv = document.querySelector('#drunk-vignette');
    return {
      stageClass: stage.className, impactActive: ip.classList.contains('active'), ipOpacity: +getComputedStyle(ip).opacity,
      ipRgb: ip.style.getPropertyValue('--ip-rgb'), ipPeak: ip.style.getPropertyValue('--ip-peak'), ipDuration: ip.style.getPropertyValue('--ip-duration'),
      impactAnim: cs.animationName, impactZ: cs.zIndex, flashAnim: getComputedStyle(flash).animationName, flashClass: flash.classList.contains('flash'),
      impactBg: cs.backgroundImage, impactShadow: cs.boxShadow,
      rings: __game.fx.rings.length, parts: __game.fx.parts.length, dangerText: __game.fx.texts.some(t => t.text.includes('危险线')),
      dangerVignette: dv.classList.contains('player-danger'), dangerHud: hud.classList.contains('is-danger'),
      dangerPlaceholder: dv.className, i: __game.engine.run.player.int, m: __game.engine.run.player.max, busy: __game.ui.busy,
    };
  });

  // Round 1 — a small +1 sip that exactly crosses the 80% danger line: tier-3 impact + persistent danger glow.
  await page.click('[data-action="lock"]'); await wait(1250);
  await prepareRound(63, 80, 1, 'hellmouth'); await wait(150);
  await page.locator('.glass-choice').nth(0).click(); await wait(150); await page.click('[data-action="confirm"]');
  await page.waitForFunction(() => __game.fx.rings.length > 0, null, { timeout: 3500 });
  const dangerHit = await snapshot();
  console.log('danger crossing impact', dangerHit);
  assert.ok(dangerHit.stageClass.includes('shake-hard'), 'danger crossing should shake hard');
  assert.equal(dangerHit.impactActive, true); assert.equal(dangerHit.ipRgb, '255,91,71'); assert.equal(dangerHit.ipPeak, '0.96'); assert.equal(dangerHit.ipDuration, '1500ms'); assert.equal(dangerHit.impactZ, '59'); assert.equal(dangerHit.impactAnim, 'playerImpact');
  assert.equal(dangerHit.flashClass, false, 'player impact is edge-only: no full-screen flash');
  assert.ok(dangerHit.impactBg.includes('radial-gradient') && dangerHit.impactBg.includes('linear-gradient'), 'edge gradients only');
  assert.ok(dangerHit.impactBg.includes('68%'), 'center remains transparent until the outer edge gradient begins');
  assert.ok(dangerHit.impactShadow.includes('inset'), 'stronger inset edge glow');
  assert.ok(dangerHit.rings > 0); assert.ok(dangerHit.parts > 0); assert.equal(dangerHit.dangerText, true);
  assert.equal(dangerHit.dangerVignette, true); assert.equal(dangerHit.dangerHud, true);
  await page.screenshot({ path: path.join(out, 'vfx-player-danger-01.png') });
  await page.waitForFunction(() => __game.engine.run && __game.engine.run.phase === 'offer' && !__game.ui.busy && !__game.ui.modal, null, { timeout: 6500 });
  // Leaving danger range clears the persistent pulse classes (we reset int through the next prepared round).
  await wait(350);

  // Round 2 — 9° hell water in one gulp: tier-3 by gain, warm red flash/shake with no danger crossing.
  await page.click('[data-action="lock"]'); await wait(1250);
  await prepareRound(0, 80, 9, 'hellspirytus'); await wait(150);
  await page.locator('.glass-choice').nth(0).click(); await wait(150); await page.click('[data-action="confirm"]');
  await page.waitForFunction(() => __game.fx.rings.length > 0, null, { timeout: 3500 });
  const heavyHit = await snapshot();
  console.log('heavy drink impact', heavyHit);
  assert.ok(heavyHit.stageClass.includes('shake-hard'), '9° gulp should shake hard');
  assert.equal(heavyHit.impactActive, true); assert.equal(heavyHit.ipRgb, '255,91,71'); assert.equal(heavyHit.ipPeak, '0.96'); assert.equal(heavyHit.ipDuration, '1500ms'); assert.equal(heavyHit.impactAnim, 'playerImpact');
  assert.equal(heavyHit.flashClass, false); assert.ok(heavyHit.rings >= 2, 'heavy impact should emit two rings'); assert.ok(heavyHit.parts >= 26);
  assert.equal(heavyHit.dangerText, false); assert.equal(heavyHit.dangerVignette, false, '0/80 is not in the danger zone');
  await page.screenshot({ path: path.join(out, 'vfx-player-heavy-01.png') });
  await page.waitForFunction(() => __game.engine.run && __game.engine.run.phase === 'offer' && !__game.ui.busy && !__game.ui.modal, null, { timeout: 6500 });
  await wait(250);

  // Round 3 — a 5° tequila: medium-tier feedback (medium shake, amber impact), demonstrated in gameplay.
  await page.click('[data-action="lock"]'); await wait(1250);
  await prepareRound(0, 200, 5, 'hellquila'); await wait(150);
  await page.locator('.glass-choice').nth(0).click(); await wait(150); await page.click('[data-action="confirm"]');
  await page.waitForFunction(() => __game.fx.rings.length > 0, null, { timeout: 3500 });
  const mediumHit = await snapshot();
  console.log('medium drink impact', mediumHit);
  assert.ok(mediumHit.stageClass.includes('shake-medium'), '5° hit should use the medium shake');
  assert.equal(mediumHit.ipRgb, '255,162,94'); assert.equal(mediumHit.ipPeak, '0.84'); assert.equal(mediumHit.ipDuration, '1200ms'); assert.equal(mediumHit.flashClass, false);
  await page.screenshot({ path: path.join(out, 'vfx-player-medium-01.png') });
  await page.waitForFunction(() => __game.engine.run && __game.engine.run.phase === 'offer' && !__game.ui.busy && !__game.ui.modal, null, { timeout: 6500 });

  // Reduced-motion still gets state/text feedback, but no shockwave rings or shake classes.
  await page.evaluate(() => { __game.engine.save.settings.reduceMotion = true; __game.engine.persist(); document.body.classList.add('reduce-motion'); __game.fx.parts.length = 0; __game.fx.rings.length = 0; __game.fx.texts.length = 0; });
  const textsBefore = await page.evaluate(() => __game.fx.texts.length);
  await page.click('[data-action="lock"]'); await wait(250);
  await prepareRound(0, 200, 6, 'hellquila'); await wait(100);
  await page.locator('.glass-choice').nth(0).click(); await wait(90); await page.click('[data-action="confirm"]');
  await page.waitForFunction((n) => __game.fx.texts.length > n, textsBefore, { timeout: 3000 });
  const reducedHit = await snapshot();
  console.log('reduced-motion impact', { stageClass: reducedHit.stageClass, rings: reducedHit.rings, parts: reducedHit.parts, impactActive: reducedHit.impactActive, i: reducedHit.i });
  assert.ok(!reducedHit.stageClass.includes('shake-'), 'reduce-motion should not shake the stage');
  assert.equal(reducedHit.rings, 0);
  assert.equal(reducedHit.impactActive, true); assert.equal(reducedHit.i, 6);

  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
