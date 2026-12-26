/* v1.2: the post-selection "who drank which glass" report and owner flags must be clear and correct. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
const assert = require('assert');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const wait = ms => page.waitForTimeout(ms);
  const startFresh = async () => {
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(350);
    await page.click('#title-primary'); await wait(450);
    for (let i = 0; i < 26; i++) {
      if (await page.locator('#tutorial-start').count()) break;
      if (await page.locator('#vn-layer').count()) { await page.keyboard.press('Enter'); await wait(150); }
    }
    await wait(300);
    if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
    await wait(750);
    await page.click('[data-action="lock"]'); await wait(1250);
  };
  const inspectReport = () => page.evaluate(() => {
    const root = document.querySelector('#resolution-layer'); const report = root && root.querySelector('.resolution-ledger');
    return {
      visible: !!root && root.classList.contains('is-on') && getComputedStyle(root).opacity !== '0',
      text: report ? report.innerText.replace(/\s+/g, ' ') : '',
      drinks: report ? [...report.querySelectorAll('.res-drink')].map(x => x.innerText.replace(/\s+/g, ' ')) : [],
      playerDrinks: report ? report.querySelectorAll('.res-side-player .res-drink:not(.res-none)').length : 0,
      femmeDrinks: report ? report.querySelectorAll('.res-side-femme .res-drink:not(.res-none)').length : 0,
      playerFlags: [...document.querySelectorAll('.glass-owner-tag.owner-player')].map(x => x.innerText.replace(/\s+/g, ' ')),
      femmeFlags: [...document.querySelectorAll('.glass-owner-tag.owner-femme')].map(x => x.innerText.replace(/\s+/g, ' ')),
      unusedFlags: document.querySelectorAll('.glass-owner-tag.owner-none').length,
      ledgerBox: report ? (() => { const r = report.getBoundingClientRect(); const l = report.querySelector('.res-leftover').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), footerBottom: Math.round(l.bottom) }; })() : null,
    };
  });

  // 1) Real click flow: select a glass, confirm, read the report.
  await startFresh();
  await page.evaluate(() => { const g = __game, s = g.engine.save, r = g.engine.run; s.level = 8; s.xp = 12; s.story = 2; r.player.int = 8; r.player.max = 22; r.femme.int = 12; r.femme.max = 30; r.femme.progress = 0; r.glasses = [1, 5, 1].map((abv, i) => ({ uid: 'rp' + i, slot: i, drinkId: abv === 1 ? 'hellmouth' : 'hellquila', originalDrinkId: abv === 1 ? 'hellmouth' : 'hellquila', baseAbv: abv, abv, originalAbv: abv, revealed: false, boosted: 0, transformed: false, consumer: null, smashed: false })); r.player.hand = []; g.renderGame(); });
  await wait(250);
  await page.locator('.glass-choice').nth(0).click(); await wait(200);
  await page.click('[data-action="confirm"]'); await wait(1050);
  const normal = await inspectReport();
  console.log('normal report', normal);
  assert.ok(normal.visible, 'round report should be visible during resolution');
  assert.ok(normal.text.includes('WHO DRANK WHAT') && normal.text.includes('这轮，谁喝了哪杯'), 'report title');
  assert.equal(normal.playerDrinks, 1); assert.equal(normal.femmeDrinks, 1);
  assert.deepEqual(normal.playerFlags, ['你 喝下']); assert.equal(normal.femmeFlags.length, 1); assert.ok(normal.femmeFlags[0].startsWith('米露 '));
  assert.equal(normal.unusedFlags, 0);
  assert.ok(normal.text.includes('留在了桌上'), 'leftover glass is named in the footer');
  assert.ok(normal.ledgerBox && normal.ledgerBox.bottom <= 900 && normal.ledgerBox.footerBottom <= normal.ledgerBox.bottom, 'report fits inside the 900px stage');
  await page.screenshot({ path: path.join(out, 'round-report-normal-01.png') });
  await page.waitForFunction(() => { const e = __game.engine; return (e.run && e.run.phase !== 'select' && !__game.ui.busy) || __game.ui.modal || __game.ui.lastResult; }, null, { timeout: 5000 });
  console.log('after report', await page.evaluate(() => ({ phase: __game.engine.run && __game.engine.run.phase, ledgerChildren: document.querySelector('#resolution-layer').children.length, resolvingClass: document.querySelector('#stage').classList.contains('is-resolving') })));

  // 2) Double-fist: two drinks in the player's card, one for Miru, one unused.
  await startFresh();
  await page.evaluate(() => { const g = __game, s = g.engine.save, r = g.engine.run; s.level = 10; s.xp = 20; s.story = 3; r.player.int = 10; r.player.max = 24; r.femme.int = 30; r.femme.max = 56; r.femme.progress = 0; r.player.hand = [{ uid: 'rp-double', type: 'double-fist' }]; r.glasses = [1, 5, 1].map((abv, i) => ({ uid: 'rd' + i, slot: i, drinkId: abv === 1 ? 'hellmouth' : 'hellquila', originalDrinkId: abv === 1 ? 'hellmouth' : 'hellquila', baseAbv: abv, abv, originalAbv: abv, revealed: false, boosted: 0, transformed: false, consumer: null, smashed: false })); g.renderGame(); });
  await wait(200); await page.locator('.hand-card').click(); await wait(200);
  await page.locator('.glass-choice').nth(0).click(); await page.locator('.glass-choice').nth(2).click(); await wait(150);
  await page.click('[data-action="confirm"]'); await wait(1100);
  const dbl = await inspectReport();
  console.log('double report', { visible: dbl.visible, playerDrinks: dbl.playerDrinks, femmeDrinks: dbl.femmeDrinks, drinks: dbl.drinks, playerFlags: dbl.playerFlags, box: dbl.ledgerBox });
  assert.ok(dbl.visible); assert.equal(dbl.playerDrinks, 2); assert.equal(dbl.femmeDrinks, 1);
  assert.equal(dbl.playerFlags.length, 2); assert.ok(dbl.playerFlags.every(t => t.includes('双杯')));
  assert.ok(dbl.text.includes('第 1 杯') && dbl.text.includes('第 3 杯'));
  assert.ok(dbl.ledgerBox.footerBottom <= dbl.ledgerBox.bottom, 'two-row report must fit');
  await page.screenshot({ path: path.join(out, 'round-report-double-01.png') });
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
