/* v1.6 — drinking a signature (sin) wine must guarantee its matching Shot Trick on the next draw.
 * Regression for _drawForRound receiving slot indices instead of glass objects. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const c = { window: {}, console, Math, Date, performance: { now: () => 0 } }; c.window.window = c.window; vm.createContext(c);
for (const f of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), c, { filename: f });
const { Engine } = c.window.ShotEngine, D = c.window.ShotData;
function memory() { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; }
function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function setup() {
  const e = new Engine(memory()); e.random = seeded(12345); e.newGame(); e.lockOffer();
  e.save.sins = { pride: 4, sloth: 4, lust: 4, wrath: 4, greed: 4, envy: 4, gluttony: 4 }; e.save.lost = 3;
  e.run.player.hand = []; e.run.player.int = 10; e.run.player.max = 500;
  e.run.femme.int = 0; e.run.femme.max = 999; e.run.femme.rules = []; e.run.femme.progress = 0;
  e.run.selectionMode = 'normal'; e.run.selectionMeta = null; e.run.selected = []; e.run.limitType = null;
  e.run.pendingDiscardCount = 0; e.run.ruleOffer = null; e.run.redirectGain = false; e.run.phase = 'select';
  return e;
}
function putGlasses(e, ids) {
  e.run.glasses = ids.map((id, i) => ({
    uid: 'g' + i, slot: i, drinkId: id, originalDrinkId: id,
    baseAbv: D.DRINKS[id].abv === 'var' ? 5 : D.DRINKS[id].abv, abv: D.DRINKS[id].abv === 'var' ? 5 : D.DRINKS[id].abv,
    originalAbv: 5, revealed: true, boosted: 0, transformed: false, consumer: null, smashed: false,
  }));
}
let checked = 0;
// 1) Each of the 7 sin wines → its matching card is marked guaranteed in the draw summary and present in hand.
for (const sin of D.SIN_ORDER) {
  const e = setup(); const specialId = D.SINS[sin].drink; const expectedCard = D.SINS[sin].card;
  assert.equal(D.DRINKS[specialId].card, expectedCard);
  putGlasses(e, [specialId, 'hellmouth', 'hellquila']);
  assert.equal(e.selectGlass(0).ok, true);
  const res = e.resolveRound(); assert.equal(res.ok, true, res.reason); assert.equal(res.outcome, 'ongoing');
  assert.deepEqual(res.playerIdx, [0]);
  assert.deepEqual(res.drawSummary.added.filter(x => x.guaranteed).map(x => x.type), [expectedCard], `${specialId} must guarantee ${expectedCard}`);
  assert.equal(res.drawSummary.added.length, 2, 'one signature + one random card for one glass');
  const inHand = e.run.player.hand.filter(x => x.type === expectedCard);
  assert.ok(inHand.length >= 1, `${expectedCard} must be added to hand`);
  checked++; console.log(`${specialId} → ${expectedCard} OK`);
}
// 2) Double-Fist with two different sin wines guarantees BOTH matching cards.
{
  const e = setup(); e.save.sins.lust = 1; e.save.sins.greed = 1;
  putGlasses(e, ['asmoretto', 'mammotreau', 'hellmouth']);
  e.run.player.hand = [{ uid: 'dbl', type: 'double-fist' }];
  const r = e.playCard('dbl'); assert.equal(r.ok, true, r.reason); assert.equal(r.needs, 'selection');
  assert.equal(e.selectGlass(0).ok, true); assert.equal(e.selectGlass(1).ok, true);
  const res = e.resolveRound(); assert.equal(res.outcome, 'ongoing');
  const guaranteed = res.drawSummary.added.filter(x => x.guaranteed).map(x => x.type).sort();
  assert.deepEqual(guaranteed, ['demons-blessing', 'pukey-kiss']);
  assert.equal(res.drawSummary.added.length, 4, 'two signature + two random cards');
  checked++; console.log('double-fist two signatures → both guaranteed OK');
}
// 3) A transformed glass is drawn from what it actually is now: original Lucifabsinthe turned into Water gives no Heaven or Hell card.
{
  const e = setup(); putGlasses(e, ['water', 'hellmouth', 'hellquila']);
  e.run.glasses[0].originalDrinkId = 'lucifabsinthe'; e.run.glasses[0].transformed = true;
  // Keep the random pool to the three base cards so this assertion specifically isolates "no guaranteed card".
  e.save.sins = { pride: 0, sloth: 0, lust: 0, wrath: 0, greed: 0, envy: 0, gluttony: 0 }; e.save.lost = 0;
  e.selectGlass(0); const res = e.resolveRound(); assert.equal(res.outcome, 'ongoing');
  assert.deepEqual(res.drawSummary.added.filter(x => x.guaranteed).map(x => x.type), []);
  assert.ok(!res.drawSummary.added.some(x => x.type === 'heaven-or-hell'), 'Water must not grant Lucifabsinthe card');
  checked++; console.log('transformed water → no special card OK');
}
// 4) A plain base wine guarantees nothing: only one random draw per glass.
{
  const e = setup(); putGlasses(e, ['hellmouth', 'hellmouth', 'hellquila']); e.selectGlass(1); const res = e.resolveRound();
  assert.equal(res.outcome, 'ongoing'); assert.equal(res.drawSummary.added.length, 1); assert.ok(res.drawSummary.added.every(x => !x.guaranteed));
  checked++; console.log('plain base wine → one random card, no guaranteed OK');
}
console.log(`DRAW GUARANTEE TESTS PASSED: ${checked} scenarios`);
