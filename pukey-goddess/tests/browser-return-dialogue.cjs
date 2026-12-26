/* v1.5 — "Back to the table" interstitial dialogue: appears in the game scene, can advance/skip, then hands control to the new offer. */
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
  const putExplore = async (mode) => {
    await page.evaluate((mode) => {
      const g = __game, s = window.ShotEngine.defaultSave();
      Object.assign(s, { started: true, level: 8, story: 2, chapterWins: 1, coins: 300, candles: 2, flags: Object.assign(s.flags, { tutorialSeen: true }) });
      g.engine.save = s; g.engine.persist(); g.ui.modal = null; g.ui.lastResult = null;
      g.enterExplore(mode, { resume: true });
    }, mode);
    await wait(450);
  };
  const readCut = () => page.evaluate(() => ({
    scene: __game.ui.scene, modal: __game.ui.modal && __game.ui.modal.kind, busy: __game.ui.busy, phase: __game.engine.run && __game.engine.run.phase,
    tag: document.querySelector('.vn-cut-tag')?.textContent.trim() || '', skip: document.querySelector('#vn-skip')?.textContent.trim() || '',
    speaker: document.querySelector('.vn-speaker')?.textContent.trim() || '', text: document.querySelector('#vn-text')?.textContent.trim() || '',
    progress: document.querySelector('.vn-progress')?.textContent.trim() || '', returnLayer: !!document.querySelector('.vn-layer.is-return'), narrationLayer: !!document.querySelector('.vn-layer.is-narration'),
    speechEmpty: document.querySelector('#speech')?.classList.contains('is-empty'),
  }));

  // 1. After a WIN, the explorer CTA opens a return cutscene over the fresh offer.
  await putExplore('win');
  await page.click('[data-explore-action="continue"]'); await wait(1350);
  const cut = await readCut();
  console.log('return cutscene', cut);
  assert.equal(cut.scene, 'game'); assert.equal(cut.modal, 'vn'); assert.equal(cut.busy, true); assert.equal(cut.phase, 'offer');
  assert.ok(cut.returnLayer); assert.ok(cut.tag.includes('回到酒桌')); assert.ok(cut.skip.includes('直接回酒桌')); assert.equal(cut.speaker, '旁白'); assert.equal(cut.narrationLayer, true); assert.ok(cut.text.length >= 8);
  assert.ok(/^01 \/ 0[3-5]$/.test(cut.progress), 'cutscene has 3-5 lines with progress');
  await page.screenshot({ path: path.join(out, 'return-cutscene-01.png') });
  // Enter advances to the next line after typing is complete.
  await page.keyboard.press('Enter'); await wait(350);
  const second = await readCut();
  console.log('after Enter', { progress: second.progress, speaker: second.speaker, text: second.text.slice(0, 30) });
  assert.ok(/^02 \/ 0[3-5]$/.test(second.progress), 'Enter/click advances the cutscene');
  // Skip button hands over to the actual offer state.
  await page.click('#vn-skip'); await wait(650);
  const after = await page.evaluate(() => ({ modal: __game.ui.modal && __game.ui.modal.kind, busy: __game.ui.busy, phase: __game.engine.run && __game.engine.run.phase, speech: document.querySelector('#speech').textContent.trim(), speechEmpty: document.querySelector('#speech').classList.contains('is-empty'), lock: !!document.querySelector('[data-action="lock"]'), vn: !!document.querySelector('#vn-layer'), actions: document.querySelector('#action-dock').innerText.replace(/\s+/g, ' ').slice(0, 80) }));
  console.log('after skip', after);
  assert.equal(after.modal, null); assert.equal(after.busy, false); assert.equal(after.phase, 'offer'); assert.ok(!after.speechEmpty && after.speech.length > 5); assert.equal(after.vn, false); assert.ok(after.lock);
  await page.screenshot({ path: path.join(out, 'return-after-skip-01.png') });
  // The normal offer flow stays fully usable after the cutscene.
  await page.click('[data-action="lock"]'); await wait(1300);
  assert.equal(await page.evaluate(() => __game.engine.run.phase), 'select');

  // 2. After a LOSS, return from the restroom also gets a cutscene (and can be skipped).
  await putExplore('restroom');
  await page.click('[data-explore-action="continue"]'); await wait(900);
  const lossCut = await readCut();
  console.log('restroom return', { modal: lossCut.modal, tag: lossCut.tag, progress: lossCut.progress, speaker: lossCut.speaker, text: lossCut.text.slice(0, 34) });
  assert.equal(lossCut.modal, 'vn'); assert.ok(lossCut.returnLayer); assert.equal(lossCut.speaker, '旁白'); assert.equal(lossCut.narrationLayer, true); assert.ok(lossCut.text.length >= 4);
  await page.screenshot({ path: path.join(out, 'return-cutscene-restroom-01.png') });
  await page.click('#vn-skip'); await wait(500);
  assert.equal(await page.evaluate(() => __game.ui.modal), null);
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
