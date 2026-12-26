/* No-cheat UI playthrough: plays natural bouts, handles discard/rule/result/explore via clicks.
   A simple player heuristic chooses glasses and uses Checks. Good for balance + end-to-end verification. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
async function main() {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('console', m => { if (!m.text().includes('favicon')) logs.push(`[${m.type()}] ${m.text()}`); }); page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  const get = () => page.evaluate(() => { const g = window.__game, e = g.engine, r = e.run, u = g.ui;
    return { scene: u.scene, busy: u.busy, modal: u.modal && u.modal.kind, ending: u.endingOpen, endingId: u.endingId, result: !!u.lastResult,
      phase: r && r.phase, level: e.save.level, xp: e.save.xp, coins: e.save.coins, candles: e.save.candles, story: e.save.story, chapterWins: e.save.chapterWins, wins: e.save.wins, losses: e.save.losses, overkills: e.save.overkills,
      p: r && r.player.int, pmax: r && r.player.max, f: r && r.femme.int, fmax: r && r.femme.max, hand: r && r.player.hand.map(c => ({ uid: c.uid, type: c.type })), glasses: r && r.glasses.map(x => ({ abv: x.abv, revealed: x.revealed })), selected: r && r.selected, mode: r && r.selectionMode,
      pendingDiscard: r && r.pendingDiscardCount, rules: r && r.femme.rules, hub: e.save.hub && e.save.hub.mode, mirrorMode: e.mirrorMode(),
      audio: { playing: g.audio.playing, state: g.audio.ctx && g.audio.ctx.state } }; });
  const wait = (ms) => page.waitForTimeout(ms);
  const waitFor = async (fn, timeout = 7000) => { const t = Date.now(); while (Date.now() - t < timeout) { const s = await get(); if (fn(s)) return s; await wait(120); } throw new Error('waitFor timeout: ' + JSON.stringify(await get())); };
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(350);
  // Seeded RNG for reproducible bot tests only.
  await page.evaluate(() => { let s = 1337; window.__game.engine.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; });
  await page.click('#title-primary'); await wait(500);
  await page.click('#vn-skip').catch(() => {}); await wait(350);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await wait(700);
  console.log('audio after start:', (await get()).audio);
  const history = [];
  let lastPhaseKey = '';
  for (let step = 0; step < 420; step++) {
    let s = await get();
    if (s.ending) {
      history.push(`ending:${s.endingId}`);
      await page.locator('[data-ending-action="close"]').click(); await wait(650);
      continue;
    }
    if (s.modal === 'discard') {
      const need = s.pendingDiscard;
      const n = await page.locator('.discard-card').count();
      for (let i = 0; i < Math.min(need, n); i++) await page.locator('.discard-card').nth(i).click();
      await wait(120); await page.click('#discard-confirm'); await wait(420); continue;
    }
    if (s.modal === 'rule') {
      // The bot keeps the rule 80% of the time; rerolls obvious nonbos if it can afford it.
      const offer = await page.evaluate(() => window.__game.engine.run.ruleOffer.offers.slice());
      const coins = s.coins;
      if (coins > 100) {
        for (let i = 0; i < offer.length; i++) {
          const cur = await page.evaluate(() => window.__game.engine.run.ruleOffer.offers.slice());
          const bad = ['brain-fog', 'demons-decree', 'last-call', "femmes-blessing", 'trick-tax'].includes(cur[i]);
          const rb = page.locator(`[data-reroll="${i}"]`);
          if (bad && !(await rb.isDisabled())) { await rb.click(); await wait(200); }
        }
      }
      await page.click('#rule-accept'); await wait(550); continue;
    }
    if (s.modal && s.modal !== 'gallery' && s.modal !== 'help' && s.modal !== 'settings') { await wait(250); continue; }
    if (s.result) {
      const lr = await page.evaluate(() => window.__game.ui.lastResult && ({ outcome: window.__game.ui.lastResult.outcome, overkill: window.__game.ui.lastResult.overkill, winCoins: window.__game.ui.lastResult.winCoins }));
      history.push(`result:${lr.outcome}${lr.overkill ? '/overkill' : ''} +${lr.winCoins}`);
      if (step % 7 === 0) await page.screenshot({ path: path.join(out, `playthrough-result-${step}.png`) });
      await page.click('[data-result-action="primary"]'); await wait(750); continue;
    }
    if (s.scene === 'title') {
      if (await page.locator('#title-primary').count()) { await page.click('#title-primary'); await wait(650); }
      continue;
    }
    if (s.scene === 'explore') {
      if (s.hub === 'win') {
        // Spend on souls, starting with Greed (overkill / Blessing), then Wrath, Gluttony, virtues.
        for (const key of ['sin-greed', 'sin-wrath', 'sin-gluttony', 'sin-pride', 'sin-sloth', 'lost', 'virtue-benevolent', 'virtue-hopeful']) {
          await page.evaluate(() => { const g = window.__game; if (g.ui.scene === 'explore') g.renderExplore(); });
          // Only interact with the page via UI, not engine functions: open shop if affordable candidate exists.
          if (s.coins < 50) break;
          await page.click('[data-hotspot="shop"]'); await wait(300);
          if (await page.locator('[data-shop-tab="tonight"]').count()) { await page.locator('[data-shop-tab="tonight"]').click(); await wait(120); }
          const btn = page.locator(`[data-buy="${key}"]`);
          if (await btn.count()) {
            await btn.click().catch(() => {}); await wait(350);
            s.coins -= 50;
          }
          if (await page.locator('.shop-card .modal-actions [data-close]').count()) await page.locator('.shop-card .modal-actions [data-close]').click();
          await wait(250);
        }
        s = await get();
        if (s.mirrorMode !== 'idle') {
          await page.locator('[data-explore-action="mirror"]').click(); await wait(400);
          if (await page.locator('#claim-key').count()) { await page.click('#claim-key'); await wait(700); history.push('key:' + (await get()).story); }
          else if (await page.locator('#stage-close').count()) {
            // For this simple bot, stop at the Level III fork and report.
            console.log('Reached Level III fork:', await page.locator('.modal-title').first().innerText());
            break;
          }
        }
      } else {
        // restroom: maybe buy curse then return
        if (s.coins >= 10) { await page.click('[data-hotspot="cursed-mirror"]'); await wait(350); if (await page.locator('#buy-cursed').count()) { await page.click('#buy-cursed'); await wait(400); } if (await page.locator('.modal-actions [data-close]').count()) await page.locator('.modal-actions [data-close]').last().click(); await wait(250); }
      }
      const cont = page.locator('[data-explore-action="continue"]');
      if (await cont.count()) { await cont.click(); await wait(700); } else { history.push('explore-no-continue'); }
      continue;
    }
    if (s.scene === 'game') {
      if (s.busy) { await wait(180); continue; }
      if (s.phase === 'offer') { await page.click('[data-action="lock"]'); await wait(1300); continue; }
      if (s.phase === 'select') {
        // Use a Check when possible and something is still hidden.
        const check = s.hand.find(c => c.type === 'check');
        const hidden = s.glasses.findIndex(g => !g.revealed);
        if (check && hidden >= 0) {
          const chkBtn = page.locator(`.hand-card[data-uid="${check.uid}"]`);
          if (await chkBtn.count() && !(await chkBtn.getAttribute('class') || '').includes('is-unusable')) {
            await chkBtn.click(); await wait(200);
            const gi = (await get()).glasses.findIndex(g => !g.revealed);
            if (gi >= 0) { await page.locator('.glass-choice').nth(gi).click(); await wait(420); }
            continue;
          }
        }
        // choose: prefer revealed glass with the smallest ABV that keeps us alive; otherwise unrevealed leftmost.
        const st = await get(); let pick = -1, best = 999;
        st.glasses.forEach((g, i) => { if (g.revealed && g.abv < best) { best = g.abv; pick = i; } });
        if (pick < 0) pick = 0;
        const glassEl = page.locator('.glass-choice').nth(pick);
        if (!(await glassEl.getAttribute('class') || '').includes('is-selected')) { await glassEl.click(); await wait(220); }
        const confirmBtn = page.locator('[data-action="confirm"]');
        if (await confirmBtn.count() && !(await confirmBtn.isDisabled())) { await confirmBtn.click(); await wait(450); }
        else { await wait(200); }
        continue;
      }
    }
    await wait(200);
  }
  const fin = await get();
  console.log('final:', { level: fin.level, story: fin.story, chapterWins: fin.chapterWins, wins: fin.wins, losses: fin.losses, overkills: fin.overkills, coins: fin.coins, candles: fin.candles, scene: fin.scene, modal: fin.modal });
  console.log('history tail:', history.slice(-25));
  await page.screenshot({ path: path.join(out, 'playthrough-final.png') });
  console.log('saves:', await page.evaluate(() => { const s = window.__game.engine.save; return { level: s.level, story: s.story, chapterWins: s.chapterWins, sins: s.sins, lost: s.lost, virtues: s.virtues.length, keys: s.keys, endings: s.endings }; }));
  console.log('--- logs ---\n' + (logs.join('\n') || 'no console output'));
  await browser.close();
}
main().catch(e => { console.error(e); process.exit(1); });
