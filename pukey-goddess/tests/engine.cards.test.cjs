/* Focused rule-engine tests for card effects, temporary cards and rule mutations. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const ctx = { window: {}, console, Math, Date, performance: { now: () => 0 } };
ctx.window.window = ctx.window; vm.createContext(ctx);
for (const file of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), ctx, { filename: file });
const { Engine } = ctx.window.ShotEngine;
function memory() { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; }
function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function fresh(seed = 1) { const e = new Engine(memory()); e.random = seeded(seed); e.newGame(); e.lockOffer(); return e; }
function setGlasses(e, abvs, ids) {
  e.run.glasses = abvs.map((abv, i) => ({ uid: 'g' + i, slot: i, drinkId: ids ? ids[i] : (abv >= 5 ? 'hellquila' : 'hellmouth'), originalDrinkId: ids ? ids[i] : 'x', baseAbv: abv, abv, originalAbv: abv, revealed: true, boosted: 0, transformed: false, consumer: null, smashed: false }));
  e.run.phase = 'select'; e.run.selectionMode = 'normal'; e.run.selectionMeta = null; e.run.selected = []; e.run.limitType = null; e.run.pendingDiscardCount = 0; e.run.ruleOffer = null; e.run.redirectGain = false; e.run.femme.rules = []; e.run.femme.progress = 0;
}
function cards(e, types) { e.run.player.hand = types.map((t, i) => ({ uid: 'c' + i, type: t })); return e.run.player.hand; }
function use(e, uid) { return e.playCard(uid); }
function ok(r, msg) { assert.equal(r.ok, true, msg || r.reason || 'operation failed'); return r; }

// 1. thresholds and levels
{
  const e = fresh(); e.run.player.int = 0; e.run.player.max = 40; e.run.player.hand = [];
  assert.equal(e.cardInfo('check').levelIndex, -1);
  e.run.player.int = 1; assert.equal(e.cardInfo('check').levelIndex, 0);
  e.save.lost = 1; e.run.player.int = 13; assert.equal(e.cardInfo('check').levelIndex, 1);
  e.run.femme.rules = ['brain-fog']; assert.equal(e.cardInfo('check').levelIndex, -1);
  e.run.femme.rules = [];
  e.save.sins.lust = 1; e.run.player.int = 36; assert.equal(e.cardInfo('pukey-kiss').levelIndex, 0);
  e.run.player.int = 35; assert.equal(e.cardInfo('pukey-kiss').levelIndex, -1);
  console.log('1 thresholds OK');
}

// 2. check reveals target glass
{
  const e = fresh(); e.run.player.int = 10; e.run.player.max = 40; setGlasses(e, [1, 5, 1]); cards(e, ['check']);
  ok(e.applyTargetedCard('c0', 1));
  assert.equal(e.run.glasses[1].revealed, true); assert.equal(e.run.player.hand.length, 0);
  console.log('2 check OK');
}

// 3. blessing stacks/multiplies, caps at 99, and also multiplies Water (original behaviour)
{
  const e = fresh(); e.save.sins.greed = 4; e.run.player.int = 50; e.run.player.max = 70; setGlasses(e, [5, 5, -3], ['hellquila', 'hellquila', 'water']); cards(e, ['demons-blessing', 'demons-blessing']);
  let r = ok(e.applyTargetedCard('c0', 0)); assert.equal(r.factor, 5); assert.equal(e.run.glasses[0].abv, 25);
  r = ok(e.applyTargetedCard('c1', 0)); assert.equal(e.run.glasses[0].abv, 99);
  assert.equal(e.run.player.hand.length, 0);
  cards(e, ['demons-blessing']); const water = ok(e.applyTargetedCard('c0', 2)); assert.equal(water.after, -15); assert.equal(e.run.glasses[2].abv, -15); assert.equal(e.run.player.hand.length, 0);
  console.log('3 blessing OK');
}

// 4. double-fist assigns two to player and one to Femme
{
  const e = fresh(); e.run.player.int = 20; e.run.player.max = 40; e.run.femme.max = 30; setGlasses(e, [1, 5, 1]); cards(e, ['double-fist']);
  let r = ok(use(e, 'c0')); assert.equal(r.needs, 'selection'); assert.equal(e.run.selectionMode, 'double');
  ok(e.selectGlass(0)); ok(e.selectGlass(2)); r = ok(e.resolveRound());
  assert.deepEqual(r.playerIdx, [0, 2]); assert.deepEqual(r.femmeIdx, [1]); assert.equal(r.playerGain, 2); assert.equal(r.femmeDelta, 5);
  console.log('4 double-fist OK');
}

// 5. Bell success and failure
{
  const e = fresh(); e.save.sins.sloth = 4; e.run.player.int = 50; e.run.player.max = 70; e.run.femme.max = 30; setGlasses(e, [1, 5, 1]); cards(e, ['bell-of-confusion']);
  let r = ok(use(e, 'c0')); assert.equal(r.needs, 'selection'); ok(e.selectGlass(1)); r = ok(e.resolveRound());
  assert.equal(r.bellSuccess, true); assert.deepEqual(r.playerIdx, [1]); assert.deepEqual(r.femmeIdx.sort(), [0, 2]); assert.equal(r.playerGain, 5); assert.equal(r.femmeDelta, 2);
  const e2 = fresh(); e2.save.sins.sloth = 1; e2.random = () => 0.01; e2.run.player.int = 10; e2.run.player.max = 40; e2.run.femme.max = 30; setGlasses(e2, [1, 5, 1]); cards(e2, ['bell-of-confusion']);
  assert.equal(ok(use(e2, 'c0')).needs, 'selection'); ok(e2.selectGlass(1)); r = ok(e2.resolveRound());
  assert.equal(r.bellFailed, true); assert.equal(r.femmeIdx[0], 0); assert.equal(r.playerGain, 5);
  console.log('5 bell OK');
}

// 6. Breakthrough smashes, player drinks none, Femme takes the weaker remainder, queued checks arrive
{
  const e = fresh(); e.save.sins.wrath = 3; e.run.player.int = 30; e.run.player.max = 50; e.run.femme.max = 40; setGlasses(e, [5, 1, 5]); cards(e, ['breakthrough']);
  let r = ok(use(e, 'c0')); assert.equal(r.needs, 'selection'); assert.equal(r.extraChecks, 1); ok(e.selectGlass(0)); r = ok(e.resolveRound());
  assert.deepEqual(r.playerIdx, []); assert.equal(r.smashedIdx, 0); assert.deepEqual(r.femmeIdx, [1]); assert.equal(r.playerGain, 0); assert.equal(r.femmeDelta, 1);
  assert.ok(e.run.player.hand.some(c => c.type === 'check'));
  console.log('6 breakthrough OK');
  // Lv.1 gives no Check by default; Lv.2 is a 50% chance, Lv.3 is one, Lv.MAX is two.
  const p1 = fresh(); p1.random = () => 0.99; p1.save.sins.wrath = 1; p1.run.player.int = 2; setGlasses(p1, [1, 1, 1]); cards(p1, ['breakthrough']); assert.equal(ok(use(p1, 'c0')).extraChecks, 0);
  const p2 = fresh(); p2.random = () => 0.99; p2.save.sins.wrath = 2; p2.run.player.int = 14; setGlasses(p2, [1, 1, 1]); cards(p2, ['breakthrough']); assert.equal(ok(use(p2, 'c0')).extraChecks, 0);
  const p2b = fresh(); p2b.random = () => 0.01; p2b.save.sins.wrath = 2; p2b.run.player.int = 14; setGlasses(p2b, [1, 1, 1]); cards(p2b, ['breakthrough']); assert.equal(ok(use(p2b, 'c0')).extraChecks, 1);
  const p3 = fresh(); p3.save.sins.wrath = 3; p3.run.player.int = 26; setGlasses(p3, [1, 1, 1]); cards(p3, ['breakthrough']); assert.equal(ok(use(p3, 'c0')).extraChecks, 1);
  const p4 = fresh(); p4.save.sins.wrath = 4; p4.run.player.int = 38; setGlasses(p4, [1, 1, 1]); cards(p4, ['breakthrough']); assert.equal(ok(use(p4, 'c0')).extraChecks, 2);
  console.log('6b breakthrough level table OK');
}

// 7. Cool Off permanently lowers max (even across bouts); only max reaching 0 triggers Self-Pollution
{
  const e = fresh(); setGlasses(e, [1, 1, 1]);
  for (const expected of [12, 9, 6, 3]) {
    e.run.player.int = 30; cards(e, ['cool-off']);
    const r = ok(use(e, 'c0')); assert.equal(r.needs, 'none'); assert.equal(e.run.player.max, expected); assert.equal(e.save.coolOffPenalty, 15 - expected);
  }
  assert.ok(!e.save.endings.includes('self-pollution'), 'three uses alone must not trigger the ending');
  e.startBout(); assert.equal(e.run.player.max, 3, 'reduced max must survive into a new bout');
  e.lockOffer(); setGlasses(e, [1, 1, 1]); e.run.player.int = 30; cards(e, ['cool-off']);
  const r = ok(use(e, 'c0')); assert.equal(r.needs, 'ending'); assert.equal(r.kind, 'self-pollution'); assert.equal(e.run.phase, 'result'); assert.ok(e.save.endings.includes('self-pollution')); assert.equal(e.run.player.max, 0);
  assert.equal(e.save.coolOffPenalty, 0, 'a self-pollution ending starts a fresh limit for the next run');
  // Upgraded Cool Off (−2 at Lv.2) needs more uses; the trigger is max 0, not a fixed count of three.
  const e2 = fresh(); e2.save.lost = 1; e2.run.player.max = 60; e2.run.player.int = 30; setGlasses(e2, [1, 1, 1]);
  for (let i = 0; i < 3; i++) { e2.run.player.int = 30; cards(e2, ['cool-off']); assert.equal(ok(use(e2, 'c0')).needs, 'none'); }
  assert.equal(e2.run.player.max, 54); assert.equal(e2.save.coolOffPenalty, 6);
  console.log('7 cool-off OK');
}

// 8. Doping livers mitigate two following rounds
{
  const e = fresh(); e.save.sins.gluttony = 1; e.run.player.int = 10; e.run.player.max = 50; e.run.femme.max = 50; setGlasses(e, [5, 5, 5]); cards(e, ['doping']); e.run.playerGlassCount = 2;
  let r = ok(use(e, 'c0')); assert.equal(r.createdCount, 2); assert.equal(e.run.player.hand.filter(c => c.type === 'demon-liver').length, 2);
  ok(e.selectGlass(0)); r = ok(e.resolveRound()); assert.equal(r.playerGain, 3, '5 - two livers'); assert.equal(r.outcome, 'ongoing');
  assert.equal(e.run.player.hand.find(c => c.type === 'demon-liver').ttl, 1);
  // start next offer explicitly, keep livers
  ok(e.beginNextOffer()); ok(e.lockOffer()); setGlasses(e, [5, 5, 5]); e.run.player.hand = e.run.player.hand.filter(c => c.type === 'demon-liver');
  ok(e.selectGlass(0)); r = ok(e.resolveRound()); assert.equal(r.playerGain, 3); assert.equal(r.outcome, 'ongoing');
  assert.equal(e.run.player.hand.filter(c => c.type === 'demon-liver').length, 0);
  console.log('8 doping OK');
}

// 9. Heaven or Hell outcome + Double interaction
{
  const e = fresh(); e.save.sins.pride = 1; e.run.player.int = 10; e.run.player.max = 50; setGlasses(e, [1, 1, 1]); cards(e, ['heaven-or-hell']);
  let prep = ok(e.prepareHeavenOrHell('c0', 1)); assert.equal(prep.kind, 'heaven-or-hell'); assert.equal(e.run.player.hand.length, 0);
  let s = ok(e.settleHeavenOrHell(1, true)); assert.equal(s.after, 9); assert.equal(e.run.glasses[1].drinkId, 'hellspirytus');
  cards(e, ['heaven-or-hell']); e.run.player.int = 20; ok(e.prepareHeavenOrHell('c0', 2)); s = ok(e.settleHeavenOrHell(2, false)); assert.equal(s.after, -3); assert.equal(e.run.glasses[2].drinkId, 'water');
  e.run.femme.rules = ['double']; cards(e, ['heaven-or-hell']); ok(e.prepareHeavenOrHell('c0', 0)); s = ok(e.settleHeavenOrHell(0, true)); assert.equal(s.after, 18);
  console.log('9 heaven-or-hell OK');
}

// 10. Pukey Kiss redirects gains, purges hand, keeps Checks by level
{
  const e = fresh(); e.save.sins.lust = 1; e.run.player.int = 36; e.run.player.max = 40; e.run.femme.max = 50; setGlasses(e, [5, 1, 1]); cards(e, ['pukey-kiss', 'double-fist']);
  let r = ok(use(e, 'c0')); assert.equal(r.needs, 'selection'); assert.equal(r.pukey, true); assert.equal(e.run.redirectGain, true);
  assert.equal(e.run.selectionMode, 'pukey'); assert.equal(e.canUseCard(e.run.player.hand.find((c) => c.type === 'double-fist')).ok, false, 'no more cards after Pukey Kiss starts selection');
  ok(e.selectGlass(0)); r = ok(e.resolveRound());
  assert.equal(r.playerGain, 0); assert.equal(r.redirected, 5); assert.equal(r.femmeDelta, 6); assert.equal(r.after.playerInt, 36); assert.equal(r.drawSummary.purged, true); assert.equal(e.run.player.hand.length, 0);
  const e2 = fresh(); e2.save.sins.lust = 4; e2.run.player.int = 39; e2.run.player.max = 40; e2.run.femme.max = 50; setGlasses(e2, [1, 1, 1]); cards(e2, ['pukey-kiss']); ok(use(e2, 'c0')); ok(e2.selectGlass(0)); r = ok(e2.resolveRound());
  assert.equal(r.redirected, 1); assert.equal(e2.run.player.hand.filter(c => c.type === 'check').length, 3);
  console.log('10 pukey kiss OK');
}

// 11. Resetting Shot replaces playable cards and adds Check at high level
{
  const e = fresh(); e.save.sins.envy = 4; e.run.player.int = 40; e.run.player.max = 60; setGlasses(e, [1, 1, 1]); cards(e, ['resetting-shot', 'check', 'demon-liver']);
  e.run.player.hand[2].level = 1; e.run.player.hand[2].ttl = 2;
  let r = ok(use(e, 'c0')); assert.equal(r.kind, 'resetting-shot'); assert.equal(r.addedCheck, true); assert.equal(e.run.player.hand.filter(c => c.type === 'demon-liver').length, 1); assert.equal(e.run.player.hand.filter(c => c.type !== 'demon-liver').length, 2);
  console.log('11 resetting shot OK');
}

// 12. Rules: reward/abv multipliers, astaquila, chaos, hangover, last-call, femme's blessing, limit, tax
{
  const e = fresh(); e.run.femme.rules = ['double']; e.run.offer = e._generateOffer(); const info = e.offerInfo(); assert.ok(info.mult === 2); assert.ok(e.run.offer.some(o => o.abv === 2 && o.drinkId === 'hellmouth') || e.run.offer.some(o => o.abv === 10)); assert.equal(e.coinMult(), 2);
  // accept double rule offers, then hand tax etc
  e.run.phase = 'transition'; e.run.ruleOffer = { offers: ['trick-tax', 'limit'], accepted: false };
  e.run.player.hand = [{ uid: 'x1', type: 'check' }, { uid: 'x2', type: 'double-fist' }]; e.run.player.int = 20;
  assert.equal(e.acceptRuleOffer().ok, true); assert.ok(e.run.femme.rules.includes('trick-tax')); assert.equal(e.ruleActive('trick-tax'), true);
  // replace rules with limit & select only check allowed
  e.run.femme.rules = ['limit']; e.run.phase = 'offer'; e.run.offer = [{ drinkId: 'hellmouth', baseAbv: 1, abv: 1 }, { drinkId: 'hellmouth', baseAbv: 1, abv: 1 }, { drinkId: 'hellmouth', baseAbv: 1, abv: 1 }]; e.lockOffer(); assert.ok(e.run.limitType); const allowed = e.run.limitType; const other = e.run.player.hand.find(c => c.type !== allowed); if (other) { e.run.player.int = 20; assert.equal(e.canUseCard(other).ok, false); }
  // astaquila halving
  const e2 = fresh(); e2.run.phase = 'transition'; e2.run.femme.int = 20; e2.run.femme.max = 80; e2.run.ruleOffer = { offers: ['astaquila'], accepted: false }; ok(e2.acceptRuleOffer()); assert.equal(e2.run.femme.int, 10); assert.equal(e2._baseAbvFor('astaquila'), 10);
  // chaos / hangover transform hand
  const e3 = fresh(); e3.run.phase = 'transition'; e3.run.player.hand = [{ uid: 'h1', type: 'check' }, { uid: 'h2', type: 'check' }, { uid: 'h3', type: 'double-fist' }]; e3.run.ruleOffer = { offers: ['hangover', 'chaos-trick'], accepted: false }; ok(e3.acceptRuleOffer()); assert.ok(e3.run.player.hand.some(c => c.type === 'bad-buzz')); assert.equal(e3.run.player.hand.filter(c => c.type === 'check').length + e3.run.player.hand.filter(c => c.type === 'double-fist').length < 3, true);
  // last call: normal reaching max is reset to max-6
  const e4 = fresh(); setGlasses(e4, [5, 5, 5]); e4.run.femme.rules = ['last-call']; e4.run.femme.int = 18; e4.run.femme.max = 20; e4.run.player.int = 0; e4.run.player.max = 60; e4.run.player.hand = []; e4.selectGlass(0); let rr = ok(e4.resolveRound()); assert.equal(rr.lastCallSaved, true); assert.equal(e4.run.femme.int, 14); assert.equal(rr.outcome, 'ongoing');
  // demons decree reverses femme gains; water would increase
  const e5 = fresh(); setGlasses(e5, [5, 5, 5]); e5.run.femme.rules = ['demons-decree']; e5.run.femme.int = 10; e5.run.femme.max = 30; e5.run.player.int = 0; e5.run.player.max = 60; e5.run.player.hand = []; e5.selectGlass(0); rr = ok(e5.resolveRound()); assert.equal(e5.run.femme.int, 5); assert.equal(rr.femmeDelta, -5);
  // femme's blessing lowers max by 10 when player doesn't outdrink her
  const e6 = fresh(); setGlasses(e6, [1, 5, 5]); e6.run.femme.rules = ["femmes-blessing"]; e6.run.femme.int = 0; e6.run.femme.max = 40; e6.run.player.int = 0; e6.run.player.max = 40; e6.run.player.hand = []; e6.selectGlass(0); rr = ok(e6.resolveRound()); assert.equal(e6.run.player.max, 30); assert.equal(rr.femmeBlessingPenalty, 10);
  console.log('12 rules OK');
}
// 13. The 99° secret ending: leave a boosted glass to Femme and finish with an Overkill.
{
  const e = fresh(); setGlasses(e, [1, 1, 99]); e.run.femme.int = 0; e.run.femme.max = 20; e.run.player.int = 5; e.run.player.max = 60; cards(e, ['double-fist']);
  ok(use(e, 'c0')); ok(e.selectGlass(0)); ok(e.selectGlass(1)); const rr = ok(e.resolveRound());
  assert.equal(rr.outcome, 'win'); assert.equal(rr.overkill, true); assert.equal(rr.specialEnding, 'happy2'); assert.ok(e.save.endings.includes('happy2'));
  console.log('13 99° ending OK');
}
console.log('ALL CARD/RULE TESTS PASSED');
