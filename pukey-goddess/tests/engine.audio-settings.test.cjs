/* v1.7 — split music/SFX buses, settings migration, and the adaptive heat layer. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const c = { window: {}, console, Math, Date, performance: { now: () => 0 }, setTimeout, clearInterval }; c.window.window = c.window; vm.createContext(c);
for (const f of ['data.js', 'engine.js', 'audio.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), c, { filename: f });
const { Engine, defaultSave, mergeSave } = c.window.ShotEngine; const { AudioEngine } = c.window.ShotAudio;
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };
const e = new Engine(mem()); e.newGame();
const s = e.save.settings;
assert.equal(s.pace, 'normal'); assert.equal(s.dialogueSize, 'normal'); assert.equal(s.musicVolume, 1); assert.equal(s.sfxVolume, 1);
// Old save settings get the new defaults merged in.
const old = mergeSave({ settings: { volume: .4, music: false } });
assert.equal(old.settings.musicVolume, 1); assert.equal(old.settings.sfxVolume, 1); assert.equal(old.settings.pace, 'normal'); assert.equal(old.settings.dialogueSize, 'normal'); assert.equal(old.settings.volume, .4);
// Fake GainParams record computed targets, so we can verify the two buses move independently.
const bus = () => ({ gain: { targets: [], value: 1, setTargetAtTime(v, t, tc) { this.targets.push({ v, t, tc }); } } });
const a = new AudioEngine();
a.ctx = { currentTime: 2 }; a.musicBus = bus(); a.sfxBus = bus();
a.setVolume(.5); a.setMusicVolume(.4); a.setSfxVolume(.6); a.setMusic(true); a.setSfx(true);
let lastM = a.musicBus.gain.targets.at(-1).v, lastS = a.sfxBus.gain.targets.at(-1).v;
assert.ok(Math.abs(lastM - .5 * .54 * .4) < 1e-9, 'music bus = master × music weight × split volume');
assert.ok(Math.abs(lastS - .5 * .8 * .6) < 1e-9, 'sfx bus = master × sfx weight × split volume');
a.setMusicVolume(.1); assert.ok(Math.abs(a.musicBus.gain.targets.at(-1).v - .5 * .54 * .1) < 1e-9); assert.equal(a.sfxBus.gain.targets.at(-1).v, lastS, 'music slider must not move SFX');
a.setSfxVolume(.2); assert.ok(Math.abs(a.sfxBus.gain.targets.at(-1).v - .5 * .8 * .2) < 1e-9); assert.ok(Math.abs(a.musicBus.gain.targets.at(-1).v - .5 * .54 * .1) < 1e-9, 'sfx slider must not move music');
a.setMusic(false); assert.equal(a.musicBus.gain.targets.at(-1).v, 0); assert.ok(a.sfxBus.gain.targets.at(-1).v > 0);
a.setSfx(false); assert.equal(a.sfxBus.gain.targets.at(-1).v, 0);
a.setMusicVolume(2); assert.equal(a.musicVolume, 1); a.setSfxVolume(-3); assert.equal(a.sfxVolume, 0);
// Adaptive heat layer: same step, same track, but high heat adds extra percussion answers.
for (const name of ['_kick', '_snare', '_hat', '_rim', '_bass', '_stab', '_lead', '_pad', '_glassy']) a[name] = () => calls.push(name);
const calls = [];
a.heat = 0; a._scheduleStep(14, 0, .1, { mode: 'swing' }); const base = calls.length;
calls.length = 0; a.heat = 1; a._scheduleStep(14, 0, .1, { mode: 'swing' }); const hot = calls.length;
assert.ok(hot > base, `heat should add layer notes (base ${base}, hot ${hot})`);
a.setHeat(4); assert.equal(a.heat, 1); a.setHeat(-1); assert.equal(a.heat, 0);
console.log(`AUDIO SETTINGS TESTS PASSED: split buses, old-save defaults, heat layer (${base} → ${hot} notes)`);
