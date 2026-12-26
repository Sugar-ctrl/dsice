/* v1.4 — selecting / deselecting a discard card must update the existing modal in place, with no remount flicker. */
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
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(400);
  await page.click('#title-primary'); await wait(450);
  for (let i = 0; i < 26; i++) {
    if (await page.locator('#tutorial-start').count()) break;
    if (await page.locator('#vn-layer').count()) { await page.keyboard.press('Enter'); await wait(140); }
  }
  await wait(300);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await wait(850);
  await page.click('[data-action="lock"]'); await wait(1300);
  await page.locator('.glass-choice').nth(0).click(); await wait(200);
  await page.click('[data-action="confirm"]');
  // Wait until the overflow discard dialog appears (after the v1.3 2.8s resolution beat).
  await page.waitForFunction(() => __game.ui.modal && __game.ui.modal.kind === 'discard', null, { timeout: 8000 });
  await wait(550);
  const initial = await page.evaluate(() => {
    const m = document.querySelector('#modal-root .modal-card'); window.__discardRef = m;
    return { cards: m.querySelectorAll('.discard-card').length, need: __game.engine.run.pendingDiscardCount, confirmDisabled: document.querySelector('#discard-confirm').disabled, meter: document.querySelector('#discard-meter').textContent.replace(/\s+/g, ' ').trim(), styleKey: getComputedStyle(m).animationName };
  });
  console.log('discard initial', initial);
  assert.ok(initial.cards >= 3); assert.equal(initial.need, 1); assert.equal(initial.confirmDisabled, true);
  await page.screenshot({ path: path.join(out, 'discard-initial-01.png') });
  const firstCard = page.locator('.discard-card').first();
  await firstCard.click(); await wait(300);
  const afterSelect = await page.evaluate(() => { const m = document.querySelector('#modal-root .modal-card'); return { sameNode: m === window.__discardRef && m.isConnected, selected: m.querySelectorAll('.discard-card.selected').length, pressed: m.querySelector('.discard-card.selected')?.getAttribute('aria-pressed'), confirmDisabled: document.querySelector('#discard-confirm').disabled, meter: document.querySelector('#discard-meter').textContent.replace(/\s+/g, ' ').trim() }; });
  console.log('after select', afterSelect);
  assert.equal(afterSelect.sameNode, true); assert.equal(afterSelect.selected, 1); assert.equal(afterSelect.pressed, 'true'); assert.equal(afterSelect.confirmDisabled, false); assert.ok(afterSelect.meter.includes('已选 1'));
  await page.screenshot({ path: path.join(out, 'discard-selected-01.png') });
  // Cancel the selection: same DOM node and no repeated modal entrance animation.
  await firstCard.click(); await wait(320);
  const afterCancel = await page.evaluate(() => { const m = document.querySelector('#modal-root .modal-card'); return { sameNode: m === window.__discardRef && m.isConnected, selected: m.querySelectorAll('.discard-card.selected').length, pressed: m.querySelector('.discard-card').getAttribute('aria-pressed'), confirmDisabled: document.querySelector('#discard-confirm').disabled, meter: document.querySelector('#discard-meter').textContent.replace(/\s+/g, ' ').trim(), cardAnimations: [...m.querySelectorAll('.discard-card')].map(el => getComputedStyle(el).animationName) }; });
  console.log('after cancel', afterCancel);
  assert.equal(afterCancel.sameNode, true); assert.equal(afterCancel.selected, 0); assert.equal(afterCancel.pressed, 'false'); assert.equal(afterCancel.confirmDisabled, true); assert.ok(afterCancel.meter.includes('已选 0'));
  assert.ok(afterCancel.cardAnimations.every(x => x === 'none'), 'card click must not restart an entrance animation');
  await page.screenshot({ path: path.join(out, 'discard-cancelled-01.png') });
  // Select again and finish: the modal must close normally.
  await firstCard.click(); await wait(180); await page.click('#discard-confirm'); await wait(900);
  const done = await page.evaluate(() => ({ modal: __game.ui.modal && __game.ui.modal.kind, phase: __game.engine.run && __game.engine.run.phase, pending: __game.engine.run && __game.engine.run.pendingDiscardCount, hand: __game.engine.run && __game.engine.run.player.hand.length }));
  console.log('after discard', done);
  assert.notEqual(done.modal, 'discard'); assert.equal(done.pending, 0);
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
