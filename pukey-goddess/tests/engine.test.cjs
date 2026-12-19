/* Node-based rule-engine smoke tests (no browser needed). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const context = { window: {}, console, Math, Date, performance: { now: () => 0 } };
context.window.window = context.window;
vm.createContext(context);
for (const file of ['data.js', 'engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context, { filename: file });
}
const { Engine } = context.window.ShotEngine;

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function memoryStorage() { const m = new Map(); return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; }

function finishTransition(engine) {
  const run = engine.run;
  if (!run) return;
  if (run.pendingDiscardCount > 0) {
    const playable = run.player.hand.filter((c) => !['demon-liver', 'bad-buzz'].includes(c.type));
    const r = engine.discardOverflow(playable.slice(0, run.pendingDiscardCount).map((c) => c.uid));
    assert.equal(r.ok, true, r.reason);
  }
  if (run.ruleOffer && !run.ruleOffer.accepted) {
    const r = engine.acceptRuleOffer();
    assert.equal(r.ok, true, r.reason);
  }
  if (run.phase === 'transition') {
    const r = engine.beginNextOffer();
    assert.equal(r.ok, true, r.reason || 'beginNextOffer failed');
  }
}

function testBasicFlow() {
  const engine = new Engine(memoryStorage());
  engine.random = seeded(42);
  engine.newGame();
  assert.equal(engine.run.phase, 'offer');
  assert.deepEqual(engine.run.player.hand.map((c) => c.type), ['check', 'double-fist']);
  assert.equal(engine.run.player.max, 15);
  assert.equal(engine.run.femme.max, 6);
  assert.equal(engine.lockOffer().ok, true);
  assert.equal(engine.run.phase, 'select');
  assert.equal(engine.run.glasses.length, 3);
  assert.equal(engine.selectGlass(0).ok, true);
  const result = engine.resolveRound();
  assert.equal(result.ok, true);
  assert.ok(['ongoing', 'win', 'loss', 'draw'].includes(result.outcome));
  console.log('basic flow:', result.outcome, JSON.stringify({p: [result.before.playerInt, result.after.playerInt], f: [result.before.femmeInt, result.after.femmeInt]}));
}

function testFullPlaythrough(seed) {
  const engine = new Engine(memoryStorage());
  engine.random = seeded(seed);
  engine.newGame();
  let steps = 0, bouts = 0, explored = 0, lastOutcome = '';
  while (steps++ < 1200) {
    if (engine.save.flags.storyCleared) break;
    if (engine.save.hub) {
      explored++;
      if (engine.save.hub.mode === 'restroom') {
        const idx = engine.save.cursed;
        if (idx < 3 && engine.save.coins >= 10) engine.buyCursedSoul();
        // clear hub and start next bout
        engine.save.hub = null; engine.startBout();
        continue;
      }
      // win hub: buy affordable useful souls
      const shop = engine.shopSections();
      for (const sec of shop) for (const it of sec.items) {
        if (it.status === 'available' && ['sin', 'lost'].includes(it.category) && engine.save.coins >= 50) engine.buySoul(it.key);
      }
      if (engine.canClaimMirrorKey()) { engine.claimMirrorKey(); continue; }
      if (engine.mirrorMode() === 'stage') {
        if (engine.save.hasFragment) engine.advanceToStory4();
        else if (engine.save.coins > 300 && engine.save.chapterWins >= 3) { /* keep playing */ }
        engine.save.hub = null; engine.startBout(); continue;
      }
      if (engine.mirrorMode() === 'final') {
        const r = engine.completeMainStory(seed % 2 === 0 ? 'happy1' : 'true2');
        lastOutcome = r.ok ? 'main story complete: ' + JSON.stringify(r) : 'complete fail: ' + r.reason;
        break;
      }
      engine.save.hub = null; engine.startBout(); continue;
    }
    if (engine.run.phase === 'result') {
      const r = engine.run.lastResult;
      if (r.outcome === 'win') {
        // continue from result -> hub handled next loop
        if (!engine.save.hub) {
          // After a win triggered by test, hub may exist. If final win completed story? not here.
          engine.save.hub = { mode: 'win', overkill: !!r.overkill, visited: {} };
        }
        engine.run = null; bouts++; continue;
      } else if (r.outcome === 'draw') { engine.startBout(); continue; }
      else { engine.restartAfterPerdition(); continue; }
    }
    if (engine.run.phase === 'offer') {
      if (engine.run.round === 1 && engine.run.freeRerollsRemaining > 0 && engine.save.coins > 150 && engine.getOfferInfo().reward < 8) engine.rerollOffer();
      engine.lockOffer();
      continue;
    }
    if (engine.run.phase === 'select') {
      // Very simple heuristic: pick lowest ABV, maybe use check if available and affordable to find low.
      const run = engine.run;
      const usable = run.player.hand.map((c) => ({ c, u: engine.canUseCard(c) })).filter((x) => x.u.ok);
      const safe = engine.run.player.max - engine.run.player.int - 1;
      // use cool-off if close to dying
      const cool = usable.find((x) => x.c.type === 'cool-off' && x.c.type === run.limitType || false);
      if (cool && safe <= 1) { engine.playCard(cool.c.uid); }
      // target with check/blessing maybe skip for smoke test
      const target = usable.find((x) => x.c.type === 'check');
      if (target) {
        const before = run.player.int;
        engine.applyTargetedCard(target.c.uid, 0);
      }
      const usable2 = engine.run.player.hand.map((c) => ({ c, u: engine.canUseCard(c) })).filter((x) => x.u.ok);
      const dbl = usable2.find((x) => x.c.type === 'double-fist');
      if (dbl && safe >= 2) {
        engine.playCard(dbl.c.uid);
        engine.selectGlass(0); engine.selectGlass(1);
      } else {
        // pick lowest estimated ABV (revealed or lowest glass)
        let pick = 0;
        let best = Infinity;
        engine.run.glasses.forEach((g, i) => { const v = g.revealed ? g.abv : 5; if (v < best) { best = v; pick = i; } });
        engine.selectGlass(pick);
      }
      const r = engine.resolveRound();
      assert.equal(r.ok, true, r.reason || 'resolve failed');
      if (r.outcome === 'ongoing') finishTransition(engine);
      continue;
    }
    if (engine.run.phase === 'transition') { finishTransition(engine); continue; }
    if (engine.run.phase === 'result') continue;
    throw new Error('unexpected phase ' + engine.run.phase);
  }
  console.log('sim', seed, { steps, bouts, explored, level: engine.save.level, story: engine.save.story, wins: engine.save.wins, losses: engine.save.losses, coins: engine.save.coins, endings: engine.save.endings, lastOutcome });
  // This is a robustness / invariant fuzz test: the naive bot need not finish the story,
  // but a long chain of offers, rules, turns, defeats and hub actions must never corrupt state.
  assert.ok(engine.save.coins >= 0, 'coins must never go negative');
  assert.ok(engine.save.level >= 1 && engine.save.level <= 20, 'level must stay in range');
  assert.ok(engine.save.candles >= 0 && engine.save.candles <= engine.candleCap(), 'candles must stay in range');
  assert.ok(steps < 1300, 'loop must terminate');
}

testBasicFlow();
for (let s = 1; s <= 5; s++) testFullPlaythrough(s * 977 + 13);
console.log('engine tests OK');
