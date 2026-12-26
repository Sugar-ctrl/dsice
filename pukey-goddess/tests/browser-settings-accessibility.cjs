/* v1.7 — 调音台：分轨音量、利落节拍、大字对白、焦点陷阱/恢复、无障碍进度条。 */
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
  // open settings from the title
  await page.click('#title-settings'); await wait(350);
  const controls = await page.evaluate(() => ({ modal: __game.ui.modal && __game.ui.modal.kind, pace: [...document.querySelectorAll('[data-pace]')].map(b => b.dataset.pace), dialog: !!document.querySelector('#set-dialogue'), musVol: !!document.querySelector('#set-music-volume'), sfxVol: !!document.querySelector('#set-sfx-volume'), activeInside: !!document.activeElement.closest('#modal-root') }));
  console.log('settings controls', controls);
  assert.equal(controls.modal, 'settings'); assert.deepEqual(controls.pace, ['normal', 'brisk']); assert.ok(controls.dialog && controls.musVol && controls.sfxVol); assert.equal(controls.activeInside, true);
  // Tab and Shift+Tab must stay inside the dialog.
  for (let i = 0; i < 22; i++) {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('#modal-root')), true, 'Tab escaped the settings dialog at step ' + i);
  }
  await page.keyboard.press('Shift+Tab'); await wait(60);
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('#modal-root')), true, 'Shift+Tab escaped');

  // Brisk pace + large dialogue are mutually independent from reduce-motion and persist.
  await page.click('[data-pace="brisk"]');
  assert.equal(await page.evaluate(() => document.body.classList.contains('pace-brisk')), true);
  await page.click('#set-dialogue');
  assert.equal(await page.evaluate(() => document.body.classList.contains('dialogue-large')), true);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#speech')).fontSize), '39px');
  // Music and SFX volume sliders move independently (and only their own setting).
  const slide = async (id, value) => page.locator(id).evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
  await slide('#set-music-volume', 35); await slide('#set-sfx-volume', 60); await wait(120);
  const volumes = await page.evaluate(() => ({ music: __game.engine.save.settings.musicVolume, sfx: __game.engine.save.settings.sfxVolume, audioMusic: __game.audio.musicVolume, audioSfx: __game.audio.sfxVolume, outM: document.querySelector('#set-music-volume-out').textContent, outS: document.querySelector('#set-sfx-volume-out').textContent, pace: __game.engine.save.settings.pace, dialogue: __game.engine.save.settings.dialogueSize }));
  console.log('after control changes', volumes);
  assert.equal(volumes.music, 0.35); assert.equal(volumes.sfx, 0.60); assert.equal(volumes.audioMusic, 0.35); assert.equal(volumes.audioSfx, 0.60); assert.equal(volumes.outM, '35%'); assert.equal(volumes.outS, '60%'); assert.equal(volumes.pace, 'brisk'); assert.equal(volumes.dialogue, 'large');
  await page.evaluate(() => { const b = document.querySelector('.settings-body'); if (b) b.scrollTop = 0; }); await wait(120);
  await page.screenshot({ path: path.join(out, 'settings-sound-01.png') });
  await page.evaluate(() => { const b = document.querySelector('.settings-body'); if (b) b.scrollTop = 332; }); await wait(120);
  await page.screenshot({ path: path.join(out, 'settings-pace-01.png') });
  // Escape must still close the dialog when a range input has focus, and restore focus to its opener.
  await page.locator('#set-volume').focus(); await page.keyboard.press('Escape'); await wait(250);
  const closed = await page.evaluate(() => ({ modal: __game.ui.modal, focusId: document.activeElement && document.activeElement.id }));
  console.log('after Escape', closed);
  assert.equal(closed.modal, null); assert.equal(closed.focusId, 'title-settings');

  // Persisted after reload.
  await page.reload({ waitUntil: 'networkidle' }); await wait(400);
  const persisted = await page.evaluate(() => ({ pace: __game.engine.save.settings.pace, music: __game.engine.save.settings.musicVolume, sfx: __game.engine.save.settings.sfxVolume, dialogue: __game.engine.save.settings.dialogueSize, bodyPace: document.body.classList.contains('pace-brisk'), bodyDialogue: document.body.classList.contains('dialogue-large') }));
  console.log('persisted', persisted);
  assert.deepEqual(persisted, { pace: 'brisk', music: 0.35, sfx: 0.6, dialogue: 'large', bodyPace: true, bodyDialogue: true });

  // Brisk shortens the lock-in wait (1100ms standard → 638ms in brisk); rules unaffected.
  await page.click('#title-primary'); await wait(350);
  for (let i = 0; i < 30; i++) {
    if (await page.locator('#tutorial-start').count()) break;
    if (await page.locator('#vn-layer').count()) { await page.keyboard.press('Enter'); await wait(120); }
  }
  await wait(250); if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await wait(750);
  const t0 = Date.now(); await page.click('[data-action="lock"]');
  await page.waitForFunction(() => __game.engine.run && __game.engine.run.phase === 'select' && !__game.ui.busy, null, { timeout: 4000 });
  const lockMs = Date.now() - t0;
  console.log('brisk lock-in ms', lockMs);
  assert.ok(lockMs < 1000, 'brisk pace should lock in under 1s, took ' + lockMs);
  // ARIA meter attributes expose status and numbers without relying on color.
  const aria = await page.evaluate(() => { const b = document.querySelector('#player-bar'); return { role: b.getAttribute('role'), min: b.getAttribute('aria-valuemin'), now: b.getAttribute('aria-valuenow'), max: b.getAttribute('aria-valuemax'), label: b.getAttribute('aria-label'), text: b.getAttribute('aria-valuetext') }; });
  console.log('meter aria', aria);
  assert.equal(aria.role, 'progressbar'); assert.equal(aria.label, '你的醉意'); assert.ok(aria.text.includes('醉意') || aria.text.includes('还能再喝') || aria.text.includes('/'));
  await page.screenshot({ path: path.join(out, 'settings-brisk-game-01.png') });
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
