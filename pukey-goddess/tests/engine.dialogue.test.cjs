/* v1.5 — dialogue volume / integrity: every phase and every new event pool has multiple, non-empty lines. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const c = { window: {}, console, Math, Date, performance: { now: () => 0 } }; c.window.window = c.window; vm.createContext(c);
for (const f of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), c, { filename: f });
const D = c.window.ShotData, Engine = c.window.ShotEngine.Engine;
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };
const e = new Engine(mem()); e.newGame();
const keys = ['offer', 'pick', 'playerHigh', 'femmeHigh', 'rule', 'win', 'overkill', 'lose', 'draw', 'ruleNew', 'check', 'checkExtra', 'blessing', 'blessWater', 'double', 'bell', 'smash', 'kiss', 'cool', 'doping', 'resetting', 'coinHeaven', 'coinHell', 'ruleReroll', 'reroll'];
let total = 0;
for (const k of keys) {
  const pool = D.FEMME_LINES[k];
  assert.ok(Array.isArray(pool), 'missing pool ' + k);
  assert.ok(pool.length >= 2, k + ' should have multiple lines');
  for (const line of pool) { assert.equal(typeof line, 'string'); assert.ok(line.trim().length >= 6, 'line too short in ' + k); }
  total += pool.length;
  for (let i = 0; i < 5; i++) assert.ok(pool.includes(e.getDialogue(k)), 'getDialogue must pick from ' + k);
}
assert.ok(total >= 130, 'expanded dialogue volume expected >=130 phase lines, got ' + total);
assert.ok(D.FEMME_LINES.offer.length >= 10 && D.FEMME_LINES.pick.length >= 10, 'offer / pick pools expanded');
assert.ok(D.FEMME_LINES.playerHigh.length >= 6 && D.FEMME_LINES.femmeHigh.length >= 6, 'drunk-state pools expanded');
// Return-to-table cutscenes + stage-aware lines
let returnLines = 0;
for (const kind of ['win', 'restroom', 'cleared']) {
  const variants = D.RETURN_LINES[kind];
  assert.ok(Array.isArray(variants) && variants.length >= 2, kind + ' must have multiple cutscene variants');
  for (const scene of variants) {
    assert.ok(scene.length >= 3 && scene.length <= 5);
    for (const line of scene) { assert.ok(['旁白', '鲸汐·米露', '你'].includes(line.speaker)); assert.ok(line.text.trim().length >= 4); returnLines++; }
    assert.ok(scene.some(l => l.speaker === '鲸汐·米露'));
  }
}
for (const n of [1, 2, 3, 4]) { const arr = D.RETURN_STAGE_LINES[n]; assert.ok(Array.isArray(arr) && arr.length >= 2, 'stage ' + n + ' return lines'); for (const s of arr) assert.ok(s.trim().length >= 8); }
assert.ok(returnLines >= 25, 'return cutscene lines expected >=25, got ' + returnLines);
assert.ok(D.FEMME_LINES.kiss.some(t => t.includes('这一回合的醉意')), 'classic kiss line kept');
assert.ok(D.FEMME_LINES.check.some(t => t.includes('火焰')), 'check pool has fire imagery');
console.log(`DIALOGUE TESTS PASSED: ${keys.length} pools, ${total} phase lines, ${returnLines} return-cutscene lines, 4 stage line sets`);
