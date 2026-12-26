/* End-to-end interactive smoke with screenshots; uses real UI clicks. */
const { chromium } = require('../tools/playwright-core');
const fs = require('fs');
const path = require('path');

async function main() {
  const outDir = path.resolve(__dirname, '..', 'shots');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=msEdgeSidebarV2'] });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`[console:${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
  const shot = async (name) => { await page.screenshot({ path: path.join(outDir, name + '.png') }); console.log('shot', name); };
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.click('#title-primary');
  await page.waitForTimeout(700);
  await shot('intro-01');
  for (let i = 0; i < 50; i++) {
    if (await page.locator('#tutorial-start').count()) break;
    if (await page.locator('#vn-layer').count()) {
      await page.mouse.click(800, 780);
      await page.waitForTimeout(180);
    }
  }
  await page.waitForTimeout(550);
  await shot('tutorial-01');
  await page.click('#tutorial-start');
  await page.waitForTimeout(800);
  await shot('game-offer-01');
  console.log('after tutorial state', await page.evaluate(() => { const g = window.__game; return g ? { phase: g.engine.run && g.engine.run.phase, offer: g.engine.run && g.engine.run.offer.map(o => [o.drinkId, o.abv]), coins: g.engine.save.coins, hand: g.engine.run && g.engine.run.player.hand.map(c => c.type), modal: g.ui.modal && g.ui.modal.kind } : 'no game'; }));
  await page.click('[data-action="lock"]');
  await page.waitForTimeout(1400);
  await shot('game-select-01');
  console.log('after lock state', await page.evaluate(() => { const g = window.__game; return { phase: g.engine.run.phase, glasses: g.engine.run.glasses.map(x => [x.drinkId, x.abv, x.revealed]), coins: g.engine.save.coins, modal: g.ui.modal && g.ui.modal.kind, hand: g.engine.run.player.hand.map(c => c.type) }; }));
  // Hover the first card and screenshot inspect.
  const handCard = page.locator('.hand-card').first();
  if (await handCard.count()) { await handCard.hover(); await page.waitForTimeout(350); await shot('game-hovercard-01'); }
  // Use first check card if present.
  const checkCard = page.locator('.hand-card[aria-label^="查验"]').first();
  if (await checkCard.count()) {
    await checkCard.click(); await page.waitForTimeout(250);
    await shot('game-targeting-01');
    await page.locator('.glass-choice').nth(0).click(); await page.waitForTimeout(500);
    await shot('game-revealed-01');
  }
  // select glass and confirm.
  await page.locator('.glass-choice').nth(0).click(); await page.waitForTimeout(300);
  await shot('game-selected-01');
  await page.click('[data-action="confirm"]');
  await page.waitForTimeout(1000);
  await shot('game-resolve-mid-01');
  await page.waitForTimeout(2600);
  await shot('game-after-round-01');
  console.log('after round state', await page.evaluate(() => { const g = window.__game; const u = g.ui; return { phase: g.engine.run && g.engine.run.phase, outcome: g.engine.run && g.engine.run.lastResult && g.engine.run.lastResult.outcome, modal: u.modal && u.modal.kind, result: !!u.lastResult, ending: u.endingOpen, story: g.engine.save.story, level: g.engine.save.level, coins: g.engine.save.coins }; }));
  console.log(logs.join('\n') || 'no console output');
  await browser.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
