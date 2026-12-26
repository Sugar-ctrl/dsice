/* Faster natural playthrough driver. Does not alter game state; only enables reduce-motion for speed. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs');
async function main() {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`)); page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  const get = () => page.evaluate(() => { const g = window.__game, e = g.engine, r = e.run, u = g.ui; return { scene: u.scene, busy: u.busy, modal: u.modal && u.modal.kind, ending: u.endingOpen, endingId: u.endingId, result: !!u.lastResult, outcome: u.lastResult && u.lastResult.outcome, overkill: u.lastResult && u.lastResult.overkill, phase: r && r.phase, level: e.save.level, xp: e.save.xp, coins: e.save.coins, candles: e.save.candles, story: e.save.story, chapterWins: e.save.chapterWins, wins: e.save.wins, losses: e.save.losses, overkills: e.save.overkills, p: r && r.player.int, pmax: r && r.player.max, f: r && r.femme.int, fmax: r && r.femme.max, hand: r && r.player.hand.map(c => ({ uid: c.uid, type: c.type })), glasses: r && r.glasses.map(x => ({ abv: x.abv, revealed: x.revealed })), selected: r && r.selected, mode: r && r.selectionMode, pendingDiscard: r && r.pendingDiscardCount, rules: r && r.femme.rules, hub: e.save.hub && e.save.hub.mode, mirrorMode: e.mirrorMode(), endingCount: e.save.endings.length }; });
  const wait = ms => page.waitForTimeout(ms);
  const until = async (fn, timeout = 5000) => { const t = Date.now(); while (Date.now() - t < timeout) { const s = await get(); if (fn(s)) return s; await wait(80); } throw new Error('timeout ' + JSON.stringify(await get())); };
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(300);
  await page.evaluate(() => { let s = 20261219; window.__game.engine.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; });
  await page.click('#title-primary'); await wait(350);
  await page.click('#vn-skip').catch(() => {}); await wait(250);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start');
  await until(s => s.scene === 'game' && s.phase === 'offer' && !s.busy);
  // speed up animations for the driver only
  await page.evaluate(() => { window.__game.engine.save.settings.reduceMotion = true; document.body.classList.add('reduce-motion'); window.__game.engine.persist(); });
  let totalSteps = 0, rounds = 0;
  outer: for (let i = 0; i < 650; i++) {
    totalSteps++;
    let s = await get();
    if (s.ending) {
      console.log('ENDING', s.endingId, '|', new Date().toISOString());
      await page.locator('[data-ending-action="close"]').click(); await wait(500); continue;
    }
    if (s.modal === 'discard') {
      const n = s.pendingDiscard;
      const cards = page.locator('.discard-card');
      for (let j = 0; j < n; j++) await cards.nth(j).click();
      await page.click('#discard-confirm'); await wait(150); continue;
    }
    if (s.modal === 'rule') { await page.click('#rule-accept'); await wait(180); continue; }
    if (s.modal === 'vn') { const sk = page.locator('#vn-skip'); if (await sk.count()) await sk.click(); await wait(220); continue; }
    if (s.modal) { await wait(200); continue; }
    if (s.result) {
      console.log('RESULT', s.outcome, s.overkill ? 'OVERKILL' : '', 'wins', s.wins, 'losses', s.losses, 'story', s.story, 'cw', s.chapterWins, 'level', s.level, 'coins', s.coins, 'candles', s.candles, 'p', s.p, s.pmax, 'f', s.f, s.fmax);
      await page.click('[data-result-action="primary"]'); await wait(350); continue;
    }
    if (s.scene === 'title') { await page.click('#title-primary'); await wait(400); continue; }
    if (s.scene === 'explore') {
      if (s.hub === 'win') {
        // purchase: Greed first, then Wrath/Gluttony/Pride, then a virtue if rich. Click only through modals.
        const priorities = ['sin-greed', 'sin-wrath', 'sin-gluttony', 'sin-pride', 'sin-sloth', 'lost', 'virtue-benevolent', 'virtue-hopeful', 'virtue-faithful'];
        if (s.coins >= 50) {
          await page.click('[data-hotspot="shop"]'); await wait(220);
          if (await page.locator('[data-shop-tab="tonight"]').count()) { await page.locator('[data-shop-tab="tonight"]').click(); await wait(150); }
          for (const key of priorities) {
            const btn = page.locator(`[data-buy="${key}"]`);
            if (await btn.count()) { await btn.click(); await wait(250); }
          }
          // New shelf rule (v1.7): pick two; if the preferred picks weren't on tonight's shelf, take any affordable offer it did have.
          for (let n = 0; n < 2 && s.coins >= 50; n++) {
            const any = page.locator('.shop-tonight-grid [data-buy]').first();
            if (await any.count()) { await any.click(); await wait(250); }
          }
          if (await page.locator('.shop-card .modal-actions [data-close]').count()) await page.locator('.shop-card .modal-actions [data-close]').click();
          await wait(250);
        }
        s = await get();
        if (s.mirrorMode !== 'idle') {
          await page.locator('[data-explore-action="mirror"]').click(); await wait(300);
          if (await page.locator('#claim-key').count()) { await page.click('#claim-key'); await wait(450); console.log('KEY → story', (await get()).story); continue; }
          else { console.log('STOP at fork:', await page.locator('.modal-title').first().innerText()); break; }
        }
      }
      const cont = page.locator('[data-explore-action="continue"]');
      if (await cont.count()) { await cont.click(); await until(s2 => s2.scene === 'game' && (s2.modal === 'vn' || (s2.phase === 'offer' && !s2.busy))); } else { console.log('no continue'); break; }
      continue;
    }
    if (s.scene === 'game') {
      if (s.busy) { await wait(80); continue; }
      if (s.phase === 'offer') { await page.click('[data-action="lock"]'); await until(s2 => s2.phase !== 'offer' || s2.modal || s2.result); continue; }
      if (s.phase === 'select') {
        rounds++;
        const hiddenIdx = s.glasses.findIndex(g => !g.revealed);
        const check = s.hand.find(c => c.type === 'check');
        if (check && hiddenIdx >= 0) {
          const chkBtn = page.locator(`.hand-card[data-uid="${check.uid}"]`);
          const cls = (await chkBtn.count()) ? (await chkBtn.getAttribute('class') || '') : '';
          if (await chkBtn.count() && !cls.includes('is-unusable')) {
            await chkBtn.click(); await wait(120);
            const gi = (await get()).glasses.findIndex(g => !g.revealed);
            if (gi >= 0) { await page.locator('.glass-choice').nth(gi).click(); await wait(220); }
            continue;
          }
        }
        // choose: lowest revealed; if unknown, lowest index. Respect current selection-mode by only normal heuristics.
        const cur = await get();
        let pick = -1, best = 999;
        cur.glasses.forEach((g, j) => { if (g.revealed && g.abv < best) { best = g.abv; pick = j; } });
        if (pick < 0) pick = 0;
        const gEl = page.locator('.glass-choice').nth(pick);
        if (!((await gEl.getAttribute('class')) || '').includes('is-selected')) { await gEl.click(); await wait(100); }
        const cb = page.locator('[data-action="confirm"]');
        if (await cb.count() && !(await cb.isDisabled())) { await cb.click(); await until(s2 => (s2.phase !== 'select' && !s2.busy) || s2.modal || s2.result, 7000); await wait(100); }
        continue;
      }
      await wait(100); continue;
    }
    await wait(100);
  }
  const f = await get();
  console.log('DONE', { steps: totalSteps, rounds, scene: f.scene, story: f.story, chapterWins: f.chapterWins, wins: f.wins, losses: f.losses, level: f.level, coins: f.coins, endings: f.endingCount });
  console.log('save', await page.evaluate(() => { const s = window.__game.engine.save; return { level: s.level, xp: s.xp, story: s.story, chapterWins: s.chapterWins, wins: s.wins, losses: s.losses, coins: s.coins, sins: s.sins, lost: s.lost, virtues: s.virtues.length, keys: s.keys, endings: s.endings }; }));
  await page.screenshot({ path: path.join(out, 'playthrough2-final.png') });
  console.log(logs.join('\n') || 'no console output');
  await browser.close();
}
main().catch(e => { console.error(e); process.exit(1); });
