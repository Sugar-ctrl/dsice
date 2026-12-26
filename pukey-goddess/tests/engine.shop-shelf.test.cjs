/* v1.7 — "tonight's shelf": four offers per win, pick at most two, one reroll; only offered souls can be bought. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const c = { window: {}, console, Math, Date, performance: { now: () => 0 } }; c.window.window = c.window; vm.createContext(c);
for (const f of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), c, { filename: f });
const { Engine } = c.window.ShotEngine, D = c.window.ShotData;
function memory() { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; }
function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function setup(coins = 999) {
  const e = new Engine(memory()); e.random = seeded(7331); e.newGame();
  e.save.hub = { mode: 'win', visited: {}, createdAt: Date.now() };
  e.save.coins = coins; e.persist(); return e;
}
let checks = 0;
// 1) Shelf shape + gating: 4 unique, affordable-preferred offers; 2 picks; 1 free reroll; locked / owned never offered.
{
  const e = setup(); const st = e.shopState(), secs = e.shopSections(), all = secs.flatMap(s => s.items);
  assert.equal(st.offers.length, 4); assert.equal(new Set(st.offers).size, 4);
  assert.equal(st.picksLeft, 2); assert.equal(st.shopLimit, 2); assert.equal(st.rerollsLeft, 1); assert.deepEqual(st.bought, []);
  assert.ok(!st.offers.includes('sin-envy') && !st.offers.includes('sin-lust'), 'locked souls must not take a shelf slot');
  for (const cat of ['sin', 'lost', 'virtue']) assert.ok(st.offers.some(k => all.find(i => i.key === k).category === cat), 'shelf should mix ' + cat);
  assert.equal(all.filter(i => i.offered).length, 4);
  for (const it of all) {
    if (it.offered) assert.equal(it.canBuy, it.status === 'available');
    else { assert.equal(it.canBuy, false); if (it.status === 'available') assert.equal(it.shelfReason, '今晚未上架'); }
  }
  const unoffered = all.find(i => i.status === 'available' && !i.offered);
  assert.ok(unoffered, 'there should be unoffered available items');
  const coins0 = e.save.coins; const bad = e.buySoul(unoffered.key);
  assert.equal(bad.ok, false); assert.ok(bad.reason.includes('货架上没有')); assert.equal(e.save.coins, coins0); assert.equal(e.shopState().picksLeft, 2);
  checks++; console.log('shelf shape + off-shelf rejection OK', st.offers);
}
// 2) Only two can be taken tonight; the third offered soul is refused and the state is unchanged.
{
  const e = setup(); const off = e.shopState().offers.slice();
  const r1 = e.buySoul(off[0]); assert.equal(r1.ok, true, r1.reason); assert.equal(e.shopState().picksLeft, 1); assert.equal(e.save.coins, 949);
  const r2 = e.buySoul(off[1]); assert.equal(r2.ok, true, r2.reason); assert.equal(e.shopState().picksLeft, 0); assert.equal(e.save.coins, 899);
  const r3 = e.buySoul(off[2]); assert.equal(r3.ok, false); assert.ok(r3.reason.includes('只能带走 2 件')); assert.equal(e.save.coins, 899);
  const st = e.shopState(); assert.deepEqual(st.bought, off.slice(0, 2)); assert.equal(st.picksLeft, 0);
  const items = e.shopSections().flatMap(s => s.items);
  for (const k of off.slice(0, 2)) assert.equal(items.find(i => i.key === k).boughtTonight, true);
  assert.ok(items.find(i => i.key === off[2]).shelfReason.includes('今晚已选满'));
  assert.equal(items.find(i => i.key === off[2]).canBuy, false);
  checks++; console.log('two-pick cap + third refused OK');
}
// 3) One reroll per night: gets a fresh 4, keeps picks used, second reroll refused.
{
  const e = setup(); const before = e.shopState().offers.slice();
  const r = e.rerollShop(); assert.equal(r.ok, true, r.reason); assert.equal(r.rerollsLeft, 0); assert.equal(r.offers.length, 4);
  for (const k of r.offers) assert.ok(!before.includes(k), 'fresh shelf should differ from the previous one');
  assert.equal(e.shopState().picksLeft, 2);
  const again = e.rerollShop(); assert.equal(again.ok, false); assert.ok(again.reason.includes('已经摇过铃')); assert.deepEqual(e.shopState().offers, r.offers);
  checks++; console.log('one reroll per night OK');
}
// 4) Picks survive reroll; next win resets shelf, picks and reroll.
{
  const e = setup(); const beforeItems = e.shopSections().flatMap(s => s.items);
  const first = e.shopState().offers.find(k => beforeItems.find(i => i.key === k).category !== 'lost');
  e.buySoul(first); assert.equal(e.shopState().picksLeft, 1);
  const rr = e.rerollShop(); assert.equal(rr.ok, true); assert.equal(rr.picksLeft, 1); assert.equal(rr.rerollsLeft, 0);
  assert.equal(e.shopState().bought.includes(first), true);
  assert.equal(e.shopSections().flatMap(s => s.items).find(i => i.key === first).boughtTonight, true);
  e.save.hub = { mode: 'win', visited: {}, createdAt: Date.now() }; e.persist();
  const st = e.shopState(); assert.equal(st.offers.length, 4); assert.equal(st.picksLeft, 2); assert.equal(st.rerollsLeft, 1); assert.deepEqual(st.bought, []);
  checks++; console.log('picks survive reroll, next win resets shelf OK');
}
// 5) Poor wallet: offers remain but canBuy is false, and a buy is refused without spending.
{
  const e = setup(10); const st = e.shopState(); const its = e.shopSections().flatMap(s => s.items);
  assert.equal(st.offers.length, 4); assert.ok(its.filter(i => i.offered).every(i => !i.canBuy && i.status === 'poor'));
  const r = e.buySoul(st.offers[0]); assert.equal(r.ok, false); assert.ok(r.reason.includes('还差')); assert.equal(e.save.coins, 10); assert.equal(e.shopState().picksLeft, 2);
  checks++; console.log('poor wallet gating OK');
}
// 6) Locked/owned/maxed candidates are skipped when rolling; unlocked late sins can appear again.
{
  const e = setup(); e.save.sins = { pride: 4, sloth: 1, lust: 0, wrath: 1, greed: 1, envy: 0, gluttony: 0 }; e.save.lost = 3; e.save.virtues = D.VIRTUES.map(v => v.id); e.persist();
  const pool = e._rollShopOffers(20); assert.ok(pool.length <= 20 && new Set(pool).size === pool.length);
  for (const k of pool) { const it = e._shopCatalogSections().flatMap(s => s.items).find(i => i.key === k); assert.ok(it && !it.owned && !it.locked); }
  e.save.sins = { pride: 1, sloth: 1, lust: 0, wrath: 1, greed: 0, envy: 0, gluttony: 0 };
  const pool2 = e._rollShopOffers(20); assert.ok(!pool2.includes('sin-lust'), 'lust stays gated before the room');
  assert.ok(!pool2.includes('sin-envy'), 'envy needs four other sins before it can be offered');
  e.save.sins.greed = 1;
  const pool3 = e._rollShopOffers(20); assert.ok(pool3.includes('sin-envy'), 'envy becomes offerable after four other sins are unlocked');
  assert.ok(!pool3.includes('sin-lust'), 'lust is still gated before the room');
  checks++; console.log('candidate filtering OK');
}
console.log(`SHOP SHELF TESTS PASSED: ${checks} groups`);
