/* v1.7 — actual shop UI: four tonight-only offers, pick two, one reroll, remaining catalogue marked as off-shelf. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs'); const assert = require('assert');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const wait = ms => page.waitForTimeout(ms);
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(350);
  await page.evaluate(() => {
    const g = __game, s = window.ShotEngine.defaultSave();
    Object.assign(s, { started: true, level: 8, story: 2, chapterWins: 1, coins: 300, candles: 2, flags: Object.assign(s.flags, { tutorialSeen: true }) });
    g.engine.save = s; g.engine.persist(); g.enterExplore('win', { resume: true });
  });
  await wait(500);
  const initial = await page.evaluate(() => __game.engine.shopState());
  console.log('initial shelf', initial);
  assert.equal(initial.offers.length, 4); assert.equal(initial.picksLeft, 2); assert.equal(initial.rerollsLeft, 1);
  await page.click('[data-hotspot="shop"]'); await wait(550);
  const opened = await page.evaluate(() => ({ modal: __game.ui.modal && __game.ui.modal.kind, cards: document.querySelectorAll('.shop-tonight-grid .shop-item').length, buy: document.querySelectorAll('[data-buy]').length, shelfText: document.querySelector('.shop-shelf-bar').innerText.replace(/\s+/g, ' ').trim(), activeTab: document.querySelector('.shop-nav-btn.active')?.innerText.replace(/\s+/g, ' ') || '', footer: document.querySelector('.shop-card .modal-actions .modal-note').innerText.replace(/\s+/g, ' ').trim() }));
  console.log('shop opened', opened);
  assert.equal(opened.modal, 'shop'); assert.equal(opened.cards, 4); assert.equal(opened.buy, 4); assert.ok(opened.shelfText.includes('还可选 2 / 2 件')); assert.ok(opened.activeTab.includes('今夜特供')); assert.ok(opened.footer.includes('今晚已选 0 / 2 件'));
  await page.screenshot({ path: path.join(out, 'shop-tonight-01.png') });
  // One free reroll: four new offers, button becomes disabled.
  await page.click('#shop-reroll'); await wait(400);
  const rerolled = await page.evaluate(() => ({ st: __game.engine.shopState(), disabled: document.querySelector('#shop-reroll').disabled, text: document.querySelector('.shop-shelf-bar').innerText.replace(/\s+/g, ' ').trim(), buy: document.querySelectorAll('[data-buy]').length }));
  const newOnes = rerolled.st.offers.filter(k => initial.offers.includes(k));
  console.log('after reroll', { offers: rerolled.st.offers, rerollsLeft: rerolled.st.rerollsLeft, sameAsBefore: newOnes, disabled: rerolled.disabled, buy: rerolled.buy });
  assert.equal(rerolled.st.rerollsLeft, 0); assert.equal(rerolled.disabled, true); assert.equal(newOnes.length, 0); assert.equal(rerolled.st.picksLeft, 2);
  await page.screenshot({ path: path.join(out, 'shop-reroll-01.png') });
  // Pick two: only two purchases are possible; third offered item is marked as sold-out for tonight.
  const firstKey = await page.locator('[data-buy]').first().getAttribute('data-buy');
  await page.locator('[data-buy]').first().click(); await wait(350);
  const afterOne = await page.evaluate(() => ({ st: __game.engine.shopState(), coins: __game.engine.save.coins, buy: document.querySelectorAll('[data-buy]').length, msg: document.querySelector('.shop-msg').textContent.replace(/\s+/g, ' ').trim(), shelf: document.querySelector('.shop-shelf-bar').innerText.replace(/\s+/g, ' ').trim() }));
  console.log('after first pick', { picksLeft: afterOne.st.picksLeft, coins: afterOne.coins, buy: afterOne.buy, shelf: afterOne.shelf, msg: afterOne.msg });
  assert.equal(afterOne.st.picksLeft, 1); assert.equal(afterOne.coins, 250); assert.equal(afterOne.buy, 3); assert.ok(afterOne.st.bought.includes(firstKey)); assert.ok(afterOne.msg.includes('今晚还可选 1 件'));
  await page.locator('[data-buy]').first().click(); await wait(350);
  const afterTwo = await page.evaluate(() => ({ st: __game.engine.shopState(), coins: __game.engine.save.coins, buy: document.querySelectorAll('[data-buy]').length, states: [...document.querySelectorAll('.shop-tonight-grid .shop-state')].map(x => x.innerText.trim()), footer: document.querySelector('.shop-card .modal-actions .modal-note').innerText.replace(/\s+/g, ' ').trim() }));
  console.log('after two picks', { picksLeft: afterTwo.st.picksLeft, coins: afterTwo.coins, buy: afterTwo.buy, states: afterTwo.states });
  assert.equal(afterTwo.st.picksLeft, 0); assert.equal(afterTwo.coins, 200); assert.equal(afterTwo.buy, 0); assert.ok(afterTwo.states.some(t => t.includes('今晚已带走'))); assert.ok(afterTwo.states.some(t => t.includes('今晚已选满 2 件')));
  await page.screenshot({ path: path.join(out, 'shop-tonight-selected-01.png') });
  // Other categories remain browsable but only tonight's offered items could ever have a buy button.
  await page.locator('[data-shop-tab="virtue"]').click(); await wait(300);
  const off = await page.evaluate(() => ({ buy: document.querySelectorAll('[data-buy]').length, offShelf: document.querySelectorAll('.shop-item.offshelf').length, text: document.querySelector('.shop-body').innerText.replace(/\s+/g, ' ').slice(0, 260) }));
  console.log('virtue tab', off);
  assert.equal(off.buy, 0); assert.ok(off.offShelf > 0);
  await page.screenshot({ path: path.join(out, 'shop-offshelf-01.png') });
  await page.click('.shop-card .modal-actions [data-close]'); await wait(300);
  assert.equal(await page.evaluate(() => __game.ui.modal), null);
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
