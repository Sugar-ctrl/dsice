const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const shot = async n => { await page.screenshot({ path: path.join(out, n + '.png') }); console.log('shot', n); };
  const wait = ms => page.waitForTimeout(ms);
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' }); await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(300);
  await page.evaluate(() => { const g = __game, s = window.ShotEngine.defaultSave(); Object.assign(s, { started: true, level: 8, coins: 300, story: 3, chapterWins: 0, candles: 2, keys: { silver: true, gold: true }, flags: Object.assign(s.flags, { tutorialSeen: true }), hub: { mode: 'win', overkill: true, visited: {}, createdAt: Date.now() } }); g.engine.save = s; g.engine.persist(); g.enterExplore('win', { resume: true }); });
  await wait(500); await shot('extra-explore-overkill-room-01');
  console.log('room hotspot classes:', await page.locator('[data-hotspot="room"]').getAttribute('class'));
  await page.click('[data-hotspot="room"]'); await wait(400); await shot('extra-room-first-01');
  console.log('room modal:', await page.locator('.modal-title').innerText(), 'lust locked before?', await page.evaluate(() => __game.engine.save.flags.lustUnlocked));
  await page.locator('.modal-actions [data-close]').click(); await wait(350);
  console.log('after first night:', await page.evaluate(() => { const s = __game.engine.save; return { nights: s.nightsWithFemme, lust: s.flags.lustUnlocked, paintings: s.paintings }; }));
  // second night
  await page.evaluate(() => { const g = __game; g.engine.save.hub.overkill = true; g.engine.save.hub.visited = {}; g.engine.persist(); g.renderExplore(); }); await wait(300);
  await page.click('[data-hotspot="room"]'); await wait(350); console.log('second modal:', await page.locator('.modal-title').innerText());
  await page.locator('.modal-actions [data-close]').click(); await wait(300);
  // third night -> ending
  await page.evaluate(() => { const g = __game; g.engine.save.hub.overkill = true; g.engine.save.hub.visited = {}; g.engine.persist(); g.renderExplore(); }); await wait(300);
  await page.click('[data-hotspot="room"]'); await wait(600); await shot('extra-ending-lussuria-01');
  console.log('third night ending open:', await page.evaluate(() => ({ open: __game.ui.endingOpen, id: __game.ui.endingId, nights: __game.engine.save.nightsWithFemme })));
  await page.click('[data-ending-action="close"]'); await wait(500);
  // painting chain (bar + room already seen; simulate restroom via the engine helper, then use the bar painting UI)
  await page.evaluate(() => { __game.engine.viewPainting('restroom'); __game.renderExplore(); }); await wait(250);
  await page.click('[data-hotspot="painting"]'); await wait(400); await shot('extra-painting-prompt-01');
  console.log('pandora button?', await page.locator('#pandora-touch').count());
  if (await page.locator('#pandora-touch').count()) { await page.click('#pandora-touch'); await wait(600); await shot('extra-ending-pandora-01'); console.log('pandora ending:', await page.evaluate(() => ({ open: __game.ui.endingOpen, id: __game.ui.endingId }))); await page.click('[data-ending-action="close"]'); await wait(500); }
  // music button toggle
  console.log('music before', await page.evaluate(() => __game.engine.save.settings.music));
  await page.click('[data-explore-action="music"]'); await wait(200); console.log('music after', await page.evaluate(() => __game.engine.save.settings.music));
  await page.click('[data-explore-action="music"]'); await wait(200);
  // title -> settings -> wipe confirm
  await page.click('[data-explore-action="title"]'); await wait(500);
  await page.click('#title-settings'); await wait(350); await page.click('#set-wipe'); await wait(300); await shot('extra-wipe-confirm-01');
  await page.click('#confirm-yes'); await wait(500);
  console.log('after wipe:', await page.evaluate(() => ({ scene: __game.ui.scene, save: { started: __game.engine.save.started, level: __game.engine.save.level, endings: __game.engine.save.endings }, primary: document.querySelector('#title-primary').innerText })));
  await shot('extra-title-after-wipe-01');
  console.log(logs.join('\n') || 'no errors'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
