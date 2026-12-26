/* v1.3 — check must show a glass's category/name; blessing also works on Water (original card detail). */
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
  const setCards = async (cards, extra) => {
    await page.evaluate(({ cards, extra }) => {
      const g = __game, r = g.engine.run;
      Object.assign(r.player, { int: 10, max: 40, hand: cards.map((type, i) => ({ uid: 'ct' + i, type })) });
      Object.assign(r, { selected: [], selectionMode: 'normal', selectionMeta: null, redirectGain: false, limitType: null, pendingDiscardCount: 0, ruleOffer: null, femme: Object.assign(r.femme, { int: 0, max: 60, progress: 0, rules: [] }) });
      g.engine.save.sins.greed = 4; g.engine.save.lost = 0;
      if (extra) Object.assign(r.player, extra);
      r.glasses = [1, 5, -3].map((abv, i) => ({ uid: 'cd' + i, slot: i, drinkId: ['hellmouth', 'hellquila', 'water'][i], originalDrinkId: 'x', baseAbv: abv, abv, originalAbv: abv, revealed: false, boosted: 0, transformed: false, consumer: null, smashed: false }));
      g.renderGame();
    }, { cards, extra: extra || null });
    await wait(180);
  };
  await setCards(['check']);
  const before = await page.locator('.glass-kind').count();
  const beforeAria = await page.locator('.glass-choice').nth(1).getAttribute('aria-label');
  assert.equal(before, 0, 'types hidden before a reveal');
  assert.ok(beforeAria.includes('未知'));
  await page.locator('.hand-card').click(); await wait(180);
  await page.locator('.glass-choice').nth(1).click(); await wait(700);
  const afterCheck = await page.evaluate(() => ({
    kinds: [...document.querySelectorAll('.glass-kind')].map(e => e.textContent.trim()),
    kindVisible: !!document.querySelector('.glass-choice.is-revealed .glass-kind'),
    badge: document.querySelectorAll('.glass-choice')[1].querySelector('.glass-badge').textContent.trim(),
    aria1: document.querySelectorAll('.glass-choice')[1].getAttribute('aria-label'),
    aria2: document.querySelectorAll('.glass-choice')[2].getAttribute('aria-label'),
    revealed: __game.engine.run.glasses.map(g => g.revealed),
    toast: [...document.querySelectorAll('.toast')].map(e => e.textContent.trim()).join(' | '),
    ledgerClear: !document.querySelector('#resolution-layer').children.length,
  }));
  console.log('after check', afterCheck);
  assert.deepEqual(afterCheck.kinds, ['地狱龙舌兰']);
  assert.ok(afterCheck.kindVisible); assert.ok(afterCheck.badge.includes('+5'));
  assert.ok(afterCheck.aria1.includes('地狱龙舌兰') && afterCheck.aria1.includes('5'));
  assert.ok(!afterCheck.aria2.includes('忘川水'), 'only the checked glass is revealed');
  assert.ok(afterCheck.toast.includes('地狱龙舌兰') && afterCheck.toast.includes('+5°'));
  await page.screenshot({ path: path.join(out, 'card-check-revealed-01.png') });

  // Blessing works on Water in the original: −3 × 5 = −15 at Lv.MAX.
  await setCards(['demons-blessing']);
  await page.evaluate(() => { __game.engine.run.player.int = 50; __game.renderGame(); }); await wait(180);
  await page.locator('.hand-card').click(); await wait(180);
  await page.locator('.glass-choice').nth(2).click(); await wait(700);
  const water = await page.evaluate(() => ({ abv: __game.engine.run.glasses[2].abv, hands: __game.engine.run.player.hand.length, kinds: [...document.querySelectorAll('.glass-kind')].map(e => e.textContent.trim()), badge: document.querySelectorAll('.glass-choice')[2].querySelector('.glass-badge').textContent.trim(), speech: document.querySelector('#speech').textContent.trim() }));
  console.log('after water blessing', water);
  assert.equal(water.abv, -15); assert.equal(water.hands, 0); assert.ok(water.kinds.includes('忘川水')); assert.ok(water.badge.includes('-15')); assert.ok(water.speech.includes('忘川水'));
  await page.screenshot({ path: path.join(out, 'card-blessing-water-01.png') });

  // Pukey Kiss enters its own selection mode: other cards are locked and the ledger explains the transfer.
  await setCards(['pukey-kiss', 'double-fist']);
  await page.evaluate(() => { const g = __game, r = g.engine.run; g.engine.save.sins.lust = 1; r.player.int = 36; r.player.max = 40; r.femme.max = 80; r.glasses.forEach(gl => { gl.abv = 1; gl.baseAbv = 1; gl.drinkId = 'hellmouth'; gl.revealed = true; }); g.renderGame(); });
  await wait(180); await page.locator('.hand-card[data-uid="ct0"]').click(); await wait(500);
  const pukeyMode = await page.evaluate(() => ({ mode: __game.engine.run.selectionMode, dock: document.querySelector('#action-dock .cta-main').textContent.trim(), caption: document.querySelector('#zone-caption').textContent.replace(/\s+/g, ' ').trim(), otherLocked: document.querySelector('.hand-card[data-uid="ct1"]').classList.contains('is-unusable') }));
  console.log('pukey mode', pukeyMode);
  assert.equal(pukeyMode.mode, 'pukey'); assert.ok(pukeyMode.dock.includes('转嫁')); assert.ok(pukeyMode.caption.includes('转嫁')); assert.equal(pukeyMode.otherLocked, true);
  await page.locator('.glass-choice').nth(0).click(); await wait(180); await page.click('[data-action="confirm"]'); await wait(1100);
  const pukeyLedger = await page.evaluate(() => ({ text: document.querySelector('#resolution-layer').innerText.replace(/\s+/g, ' '), flag: document.querySelector('.glass-owner-tag.owner-player')?.innerText.replace(/\s+/g, ' ') || '' }));
  console.log('pukey ledger', pukeyLedger);
  assert.ok(pukeyLedger.text.includes('转嫁')); assert.ok(pukeyLedger.flag.includes('转嫁'));
  await page.screenshot({ path: path.join(out, 'round-report-pukey-01.png') });
  await page.waitForFunction(() => { const e = __game.engine; return (e.run && e.run.phase !== 'select' && !__game.ui.busy) || __game.ui.modal || __game.ui.lastResult; }, null, { timeout: 6000 });
  console.log('pukey after', await page.evaluate(() => ({ phase: __game.engine.run && __game.engine.run.phase, modal: __game.ui.modal && __game.ui.modal.kind })));
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
