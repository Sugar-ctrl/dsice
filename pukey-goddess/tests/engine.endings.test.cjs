/* Verify every one of the 11 ending ids is reachable through engine logic, plus gated shop / story branches. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const c = { window: {}, console, Math, Date, performance: { now: () => 0 } }; c.window.window = c.window; vm.createContext(c);
for (const f of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), c, { filename: f });
const { Engine } = c.window.ShotEngine; const D = c.window.ShotData;
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };
const fresh = () => { const e = new Engine(mem()); e.newGame(); return e; };
const shelf = (e, keys, picksLeft = 2) => { e.save.hub.shop = { offers: keys.slice(), picksLeft, rerollsLeft: 0, bought: [] }; return e; };
const got = e => e.save.endings.slice();
const unlocked = [];
// 1 perdition: candles 1, lose a round
{
  const e = fresh(); e.lockOffer(); e.run.player.hand = []; e.run.player.int = 14; e.run.player.max = 15; e.run.femme.int = 0; e.run.femme.max = 40; e.run.femme.rules = [];
  e.run.glasses.forEach((g, i) => { g.abv = i === 0 ? 1 : 5; g.drinkId = i === 0 ? 'hellmouth' : 'hellquila'; });
  e.run.player.hand = []; e.selectGlass(0); const r = e.resolveRound();
  assert.equal(r.outcome, 'loss'); assert.equal(r.endingId, 'perdition'); assert.equal(e.run.phase, 'result'); assert.ok(got(e).includes('perdition')); unlocked.push('perdition');
}
// 2 lussuria + lust gate: first overkill win opens room; unlock lust soul; third night ends
{
  const e = fresh(); e.save.level = 8; e.save.story = 3; e.save.chapterWins = 0; e.save.candles = 3; e.save.coins = 500;
  e.save.hub = { mode: 'win', overkill: true, visited: {} };
  const a = e.enterFemmeRoom(); assert.equal(a.ok, true); assert.equal(a.nights, 1); assert.equal(e.save.flags.lustUnlocked, true); assert.ok(!got(e).includes('lussuria'));
  const items = e.shopSections().flatMap(s => s.items); assert.equal(items.find(i => i.key === 'sin-lust').status, 'available');
  shelf(e, ['sin-lust']);
  assert.equal(e.buySoul('sin-lust').ok, true); assert.equal(e.save.sins.lust, 1);
  for (const n of [2, 3]) { e.save.hub = { mode: 'win', overkill: true, visited: {} }; const rr = e.enterFemmeRoom(); if (n === 2) assert.equal(rr.ending, null); else { assert.equal(rr.ending, 'lussuria'); assert.ok(got(e).includes('lussuria')); unlocked.push('lussuria'); } }
}
// 3 cocytus: all three cursed souls and both keys, open door
{
  const e = fresh(); e.save.keys = { silver: true, gold: true }; e.save.cursed = 3; e.save.story = 3; e.save.chapterWins = 3;
  e.save.hub = { mode: 'restroom', visited: {} }; const a = e.acceptOpenDoor(); assert.equal(a.endingId, 'cocytus'); assert.ok(got(e).includes('cocytus')); assert.equal(e.buyCursedSoul().ok, false); unlocked.push('cocytus');
}
// 4 pandora
{
  const e = fresh(); e.save.paintings = { bar: true, restroom: true, room: true }; const a = e.acceptPandora(); assert.equal(a.endingId, 'pandora'); assert.ok(got(e).includes('pandora')); unlocked.push('pandora');
}
// 5 hell-within
{
  const e = fresh(); const a = e.acceptHellWithin(); assert.equal(a.endingId, 'hell-within'); assert.ok(got(e).includes('hell-within')); unlocked.push('hell-within');
}
// 6 true1 + keys needed
{
  const e = fresh(); assert.equal(e.acceptOpenDoor().ok, false); e.save.keys = { silver: true, gold: true }; e.save.cursed = 0; const a = e.acceptOpenDoor(); assert.equal(a.endingId, 'true1'); assert.ok(got(e).includes('true1')); unlocked.push('true1');
}
// 7 true2 + happy1 via final choice
{
  const e = fresh(); e.save.story = 4; e.save.chapterWins = 3; e.save.hasFragment = true; assert.equal(e.completeMainStory('true2').ok, true); assert.equal(e.save.flags.storyCleared, true); assert.equal(e.save.flags.endlessUnlocked, false); unlocked.push('true2');
  const e2 = fresh(); e2.save.story = 4; e2.save.chapterWins = 3; e2.save.hasFragment = true; assert.equal(e2.completeMainStory('happy1').ok, true); assert.equal(e2.save.flags.endlessUnlocked, true); unlocked.push('happy1');
}
// 8 story-3 advance to 4 requires fragment
{
  const e = fresh(); e.save.story = 3; e.save.chapterWins = 3; assert.equal(e.advanceToStory4().ok, false); e.save.hasFragment = true; assert.equal(e.advanceToStory4().ok, true); assert.equal(e.save.story, 4); assert.equal(e.save.chapterWins, 0);
}
// 9 key claim transitions story 1 -> 2 -> 3 and hand limit
{
  const e = fresh(); e.save.chapterWins = 3; e.save.story = 1; const h0 = e.handLimit(); const a = e.claimMirrorKey(); assert.equal(a.ok, true); assert.equal(a.key, 'silver'); assert.equal(e.save.story, 2); assert.equal(e.save.chapterWins, 0); assert.equal(e.handLimit(), h0 + 1);
  e.save.chapterWins = 3; const b = e.claimMirrorKey(); assert.equal(b.key, 'gold'); assert.equal(e.save.story, 3); assert.equal(e.handLimit(), h0 + 2); assert.equal(e.claimMirrorKey().ok, false);
}
// 10 shop gating (envy I needs 4 other sins; lust I needs first night) + virtues and lost
{
  const e = fresh(); e.save.hub = { mode: 'win', visited: {} }; e.save.coins = 999; e.save.level = 1;
  let items = e.shopSections().flatMap(s => s.items);
  assert.equal(items.find(i => i.key === 'sin-envy').status, 'locked'); assert.equal(items.find(i => i.key === 'sin-lust').status, 'locked');
  // A shelf only allows two picks; use a fresh shelf (next win) for each pair of purchases in this gating check.
  for (const s of ['pride', 'sloth', 'wrath', 'greed']) { shelf(e, ['sin-' + s]); assert.equal(e.buySoul('sin-' + s).ok, true); }
  shelf(e, ['sin-envy', 'lost']);
  items = e.shopSections().flatMap(s => s.items); assert.equal(items.find(i => i.key === 'sin-envy').status, 'available');
  assert.equal(e.buySoul('sin-envy').ok, true); assert.equal(e.buySoul('lost').ok, true); assert.equal(e.save.lost, 1); assert.equal(e.unlockedLevelCount('check'), 2);
  const max0 = e.playerBaseMax(); shelf(e, ['virtue-benevolent']);
  assert.equal(e.buySoul('virtue-benevolent').ok, true); assert.equal(e.playerBaseMax(), max0 + 5); assert.equal(e.buySoul('virtue-benevolent').ok, false);
}
// sanity: ids covered in this file (others already tested in engine.cards)
assert.deepEqual(unlocked.sort(), ['cocytus', 'happy1', 'hell-within', 'lussuria', 'pandora', 'perdition', 'true1', 'true2']);
assert.equal(D.ENDINGS.length, 11);
console.log('ENDING/STORY/SHOP TESTS PASSED:', unlocked.join(', '));
