const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(350);
  // Give the saved game a realistic explore checkpoint.
  await page.evaluate(() => { const g = __game, e = g.engine, s = window.ShotEngine.defaultSave(); Object.assign(s, { started: true, level: 5, xp: 11, coins: 177, story: 2, chapterWins: 1, candles: 2, flags: Object.assign(s.flags, { tutorialSeen: true }), hub: { mode: 'win', overkill: false, visited: {}, createdAt: Date.now() }, endings: ['perdition'], notes: ['测试纸条'], seenDrinks: ['hellmouth', 'hellquila'], seenCards: ['check', 'double-fist', 'cool-off'], settings: { music: true, sfx: true, volume: .72, track: 0, reduceMotion: false } }); e.save = s; e.run = null; e.persist(); location.reload(); });
  await page.waitForLoadState('networkidle'); await page.waitForTimeout(500);
  console.log('title summary after reload:', await page.locator('#title-save-summary').innerText());
  console.log('primary:', await page.locator('#title-primary').innerText());
  await page.screenshot({ path: path.join(out, 'persist-title-01.png') });
  await page.click('#title-primary'); await page.waitForTimeout(500);
  console.log('resumed scene:', await page.evaluate(() => ({ scene: __game.ui.scene, hub: __game.engine.save.hub && __game.engine.save.hub.mode, exploreTitle: document.querySelector('.explore-title') && document.querySelector('.explore-title').innerText, audio: __game.audio.ctx && __game.audio.ctx.state })));
  // Settings: toggle music off, set reduce motion on, adjust volume via JS input event through the real controls, then reload.
  await page.click('[data-explore-action="title"]'); await page.waitForTimeout(500);
  await page.click('#title-settings'); await page.waitForTimeout(350);
  await page.click('#set-music'); await page.waitForTimeout(150);
  await page.click('#set-motion'); await page.waitForTimeout(150);
  await page.locator('#set-volume').evaluate((el) => { el.value = '45'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(150);
  console.log('settings live:', await page.evaluate(() => ({ settings: __game.engine.save.settings, bodyClass: document.body.className, musicOff: __game.audio.musicOn, volume: __game.audio.volume })));
  await page.locator('.modal-close').click(); await page.waitForTimeout(200);
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(450);
  console.log('settings after reload:', await page.evaluate(() => ({ settings: __game.engine.save.settings, bodyClass: document.body.className, musicOn: __game.audio.musicOn, vol: __game.audio.volume })));
  // Direct file:// open check.
  const page2 = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs2 = []; page2.on('pageerror', e => logs2.push('[pageerror] ' + e.message)); page2.on('console', m => { if (m.type() === 'error') logs2.push('[console.error] ' + m.text()); });
  await page2.goto('file:///D:/DSH/pukey-goddess/index.html', { waitUntil: 'load' }); await page2.waitForTimeout(700);
  console.log('file URL title present:', await page2.locator('.title-logo').count(), 'font:', await page2.evaluate(() => getComputedStyle(document.querySelector('.title-logo')).fontFamily), 'errors:', logs2);
  await page2.screenshot({ path: path.join(out, 'persist-fileurl-01.png') });
  console.log('main page errors:', logs);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
