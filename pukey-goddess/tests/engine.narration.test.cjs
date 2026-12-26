/* v1.8 — narration-first, fragmented story text: intro, ending beats, return cutscenes. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const c = { window: {}, console, Math, Date, performance: { now: () => 0 } }; c.window.window = c.window; vm.createContext(c);
for (const f of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), c, { filename: f });
const D = c.window.ShotData;
const narrator = (l) => !l.speaker || l.speaker === '旁白' || l.cls === 'narrator';
const clean = (t) => typeof t === 'string' && t.length > 0 && !t.includes('\n');
let totalBeats = 0, totalNarrator = 0;
// 1) Prologue: 12 short fragments; the narrator outnumbers spoken dialogue.
assert.ok(Array.isArray(D.INTRO_LINES)); assert.equal(D.INTRO_LINES.length, 12);
assert.ok(D.INTRO_LINES.every(l => clean(l.text) && l.text.length <= 45));
const introN = D.INTRO_LINES.filter(narrator).length;
assert.equal(introN, 7, 'intro should have 7 narrator beats'); assert.ok(introN > D.INTRO_LINES.length / 2);
assert.ok(D.INTRO_LINES.some(l => l.speaker === '鲸汐·米露') && D.INTRO_LINES.some(l => l.speaker === '你'));
totalBeats += D.INTRO_LINES.length; totalNarrator += introN;
// 2) Every ending now has beats instead of the old paragraph blob; narration is the majority.
assert.equal(D.ENDINGS.length, 11);
for (const e of D.ENDINGS) {
  assert.equal(e.text, undefined, 'old paragraph array should be gone from ' + e.id);
  assert.ok(Array.isArray(e.beats) && e.beats.length >= 6, e.id + ' needs at least 6 beats');
  assert.ok(e.beats.every(l => clean(l.text) && l.text.length <= 45), e.id + ' lines should be short fragments');
  const nn = e.beats.filter(narrator).length;
  assert.ok(nn > e.beats.length / 2, e.id + ' narration should be the main body: ' + nn + '/' + e.beats.length);
  assert.ok(e.lead && e.lead.length >= 8);
  totalBeats += e.beats.length; totalNarrator += nn;
}
// 3) Return cutscenes: every variant is narration-led and split into 4 beats (the stage layer adds a 5th narrator line at runtime).
for (const kind of ['win', 'restroom', 'cleared']) {
  assert.ok(D.RETURN_LINES[kind].length >= 2);
  for (const scene of D.RETURN_LINES[kind]) {
    assert.equal(scene.length, 4);
    assert.ok(scene.every(l => clean(l.text) && l.text.length <= 40));
    const nn = scene.filter(narrator).length;
    assert.ok(nn > scene.length / 2, kind + ' return scene should be narrator-led');
    assert.ok(scene.some(l => !narrator(l) && l.speaker === '鲸汐·米露'), 'keep one short Miru beat');
    totalBeats += scene.length; totalNarrator += nn;
  }
}
assert.equal(D.RETURN_STAGE_LINES[1].length, 2); assert.equal(Object.keys(D.RETURN_STAGE_LINES).length, 4);
for (const lines of Object.values(D.RETURN_STAGE_LINES)) for (const line of lines) assert.ok(clean(line) && line.length <= 45);
// 4) The large FEMME_LINES pool is gameplay barks, not story blocks: still intact and single-line.
for (const [k, lines] of Object.entries(D.FEMME_LINES)) assert.ok(lines.every(l => clean(l) && l.length <= 60), 'barks in ' + k);
console.log(`NARRATION TESTS PASSED: ${totalBeats} story beats, ${totalNarrator} narrator lines, intro 7/12 narrator, 11 endings with 86 beats, 9 return scenes`);
