/* v1.4 — every offer bottle is an inline SVG model; all 12 drinks have distinct silhouettes and rendering is error-free. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
const assert = require('assert');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(350);
  await page.click('#title-primary'); await page.waitForTimeout(450);
  for (let i = 0; i < 26; i++) {
    if (await page.locator('#tutorial-start').count()) break;
    if (await page.locator('#vn-layer').count()) { await page.keyboard.press('Enter'); await page.waitForTimeout(140); }
  }
  await page.waitForTimeout(300);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await page.waitForTimeout(1200);
  const offerInfo = await page.evaluate(() => ({
    svgs: document.querySelectorAll('.offer-bottle svg.bottle-svg').length,
    oldSpans: document.querySelectorAll('.offer-bottle .bcap, .offer-bottle .bbody').length,
    names: [...document.querySelectorAll('.offer-card')].map(x => x.getAttribute('aria-label')),
    box: [...document.querySelectorAll('.offer-bottle')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }),
  }));
  console.log('offer bottles', offerInfo);
  assert.equal(offerInfo.svgs, 3); assert.equal(offerInfo.oldSpans, 0);
  await page.screenshot({ path: path.join(out, 'bottles-offer-01.png') });
  // Show all 12 bottle models at once for visual QA (a temporary overlay, removed afterwards).
  const gallery = await page.evaluate(() => {
    const D = __game.D; const ids = Object.keys(D.DRINKS);
    const old = document.querySelector('#bottle-qa'); if (old) old.remove();
    const root = document.createElement('div'); root.id = 'bottle-qa';
    root.style.cssText = 'position:fixed;inset:0;z-index:9000;background:radial-gradient(ellipse at 50% 35%,#143a50,#06101a 78%);padding:24px 42px;color:#eafaff;font-family:"Microsoft YaHei",sans-serif;overflow:hidden';
    root.innerHTML = '<div style="font-family:ZCOOL XiaoWei,KaiTi,serif;font-size:26px;letter-spacing:.08em;margin-bottom:4px">酒瓶图鉴 · 12 款独立瓶型</div><div style="font-size:12px;color:#8eb9cc;margin-bottom:12px">按液体配色、瓶型、瓶塞 / 封蜡、纹章与酒签区分 · Art.bottleSVG()</div><div id="bottle-qa-grid" style="display:grid;grid-template-columns:repeat(6,1fr);gap:8px 12px"></div>';
    document.body.appendChild(root); const grid = root.querySelector('#bottle-qa-grid');
    ids.forEach((id, i) => {
      const d = D.DRINKS[id]; const cell = document.createElement('div');
      cell.style.cssText = 'height:372px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;border:1px solid rgba(128,220,255,.14);border-radius:12px;background:rgba(4,18,28,.36);padding-bottom:10px';
      cell.innerHTML = `<div class="offer-bottle qa-bottle" style="width:152px;height:204px;filter:drop-shadow(0 14px 12px rgba(0,0,0,.45))">${window.ShotArt.bottleSVG(d, i)}</div><div style="font-family:ZCOOL XiaoWei,KaiTi,serif;font-size:20px;margin-top:9px">${d.name}</div><div style="font-size:10px;letter-spacing:.12em;color:#83b2c8;margin-top:2px">${d.en} · ${d.abv === 'var' ? '随醉意' : (d.abv > 0 ? '+' : '') + d.abv + '°'}</div>`;
      grid.appendChild(cell);
    });
    return { count: grid.children.length, bodies: [...grid.querySelectorAll('.qa-bottle path[fill^="url("]')].map(x => x.getAttribute('d')).filter((v, i, a) => a.indexOf(v) === i).length };
  });
  console.log('all-bottle QA gallery', gallery);
  assert.equal(gallery.count, 12); assert.ok(gallery.bodies >= 12);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'bottles-all-01.png') });
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
