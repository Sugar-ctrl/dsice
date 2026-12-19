/* Verify supplied-image hero: loaded assets, visible expression switching with drunkenness, no SVG Femme. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const wait = ms => page.waitForTimeout(ms);
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(500);
  console.log('title image:', await page.evaluate(() => { const el = document.querySelector('#femme-title .hero-img'); return { cls: el && el.className, src: el && el.getAttribute('src'), loaded: el && el.complete && el.naturalWidth > 0, w: el && el.naturalWidth, h: el && el.naturalHeight }; }));
  await page.screenshot({ path: path.join(out, 'ocean-title-01.png') });
  await page.click('#title-collection'); await wait(350);
  await page.locator('[data-gallery-tab="profile"]').click(); await wait(350);
  console.log('profile:', await page.evaluate(() => { const m = document.querySelector('#modal-root'); const t = m.innerText; return { hasName: t.includes('鲸汐·米露'), hasBirthday: t.includes('2023 年 11 月 2 日'), hasMaker: t.includes('DeepSeek + 广大网友'), hasRole: t.includes('首席白米饭品鉴官'), hasTraits: ['元气可爱', '轻微傲娇', '认真温柔', '偶尔偷懒', '偶尔腹黑'].every(x => t.includes(x)), imgOk: !!m.querySelector('.miru-card img') && m.querySelector('.miru-card img').naturalWidth > 0 }; }));
  await page.screenshot({ path: path.join(out, 'ocean-profile-01.png') });
  await page.click('#modal-root [data-close]'); await wait(300);
  await page.click('#title-help'); await wait(350);
  console.log('help profile button:', await page.locator('#modal-root [data-open-profile]').count());
  await page.click('#modal-root [data-open-profile]'); await wait(350);
  console.log('profile opened from help:', await page.evaluate(() => __game.ui.galleryTab));
  await page.click('#modal-root [data-close]'); await wait(300);
  await page.click('#title-primary'); await wait(450);
  await page.click('#vn-skip').catch(() => {}); await wait(300);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await wait(700);
  console.log('no SVG couple:', await page.evaluate(() => document.querySelectorAll('svg.femme-svg').length));
  console.log('game images:', await page.evaluate(() => [...document.querySelectorAll('#femme .hero-img')].map(i => ({ e: i.dataset.expr, ok: i.complete && i.naturalWidth > 0, src: i.getAttribute('src') }))));
  const readVisible = () => page.evaluate(() => { const hero = document.querySelector('#femme'); const vis = [...hero.querySelectorAll('.hero-img')].filter(i => getComputedStyle(i).visibility === 'visible' && Number(getComputedStyle(i).opacity) > 0.5).map(i => i.dataset.expr); return { mood: hero.dataset.mood, visible: vis, wrapClass: hero.parentElement.className }; });
  const stages = [['smug', 0.0], ['grin', 0.48], ['drunk', 0.72], ['cry', 0.9]];
  for (const [label, ratio] of stages) {
    await page.evaluate((ratio) => { const g = __game, r = g.engine.run; r.player.int = 0; r.femme.int = Math.round(r.femme.max * ratio); g.renderGame(); }, ratio);
    await wait(650);
    console.log('stage', label, await readVisible());
    await page.screenshot({ path: path.join(out, 'ocean-mood-' + label + '-01.png') });
  }
  // Player nearly gone, Femme still sober -> she laughs.
  await page.evaluate(() => { const g = __game, r = g.engine.run; r.femme.int = 0; r.player.int = Math.round(r.player.max * 0.8); r.femme.max = 40; r.femme.int = 2; g.renderGame(); });
  await wait(650);
  console.log('stage laugh', await readVisible());
  await page.screenshot({ path: path.join(out, 'ocean-mood-laugh-01.png') });
  console.log('palette:', await page.evaluate(() => ({ accent: getComputedStyle(document.documentElement).getPropertyValue('--pink').trim(), titleMood: document.querySelector('#femme-title').dataset.mood })));
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
