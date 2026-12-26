/* v1.2 SFX regression: every UI cue (incl. new round-report cues) must allocate Web Audio nodes without errors. */
const { chromium } = require('../tools/playwright-core');
const assert = require('assert');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  await page.click('#title-primary'); await page.waitForTimeout(400);
  // Dismiss VN/tutorial so the page settles and audio has a real user gesture behind it.
  await page.keyboard.press('Escape'); await page.waitForTimeout(120);
  if (await page.locator('#vn-layer').count()) await page.click('#vn-skip').catch(() => {});
  await page.waitForTimeout(250);
  if (await page.locator('#tutorial-start').count()) await page.click('#tutorial-start').catch(() => {});
  await page.waitForTimeout(350);
  const result = await page.evaluate(async () => {
    const a = __game.audio; a.init(); await a.resume();
    const ctx = a.ctx; if (!ctx) return { error: 'no AudioContext' };
    const origOsc = ctx.createOscillator.bind(ctx), origBuf = ctx.createBufferSource.bind(ctx);
    let osc = 0, buf = 0;
    ctx.createOscillator = function () { osc++; return origOsc(); };
    ctx.createBufferSource = function () { buf++; return origBuf(); };
    const cues = ['hover','hover-card','hover-glass','click','cancel','open','back','card','select','confirm','reveal','swoosh','handoff-you','handoff-femme','round-report','tab','tick','deny','gulp','coin','clink','clink-small','pour','fire','rule','magic','levelup','win','lose','overkill'];
    const before = { osc, buf };
    for (const n of cues) a.sfx(n);
    const after = { osc: osc - before.osc, buf: buf - before.buf };
    // Muting SFX must stop new nodes from being allocated.
    a.setSfx(false); const beforeMute = { osc, buf };
    for (const n of ['click', 'confirm', 'round-report']) a.sfx(n);
    const mutedDelta = { osc: osc - beforeMute.osc, buf: buf - beforeMute.buf };
    a.setSfx(true);
    ctx.createOscillator = origOsc; ctx.createBufferSource = origBuf;
    return { state: ctx.state, sfxOn: a.sfxOn, cues: cues.length, nodesAfter: after, mutedDelta, sampleRate: ctx.sampleRate };
  });
  console.log(result, logs.join('\n') || 'no errors');
  assert.ok(result.nodesAfter && result.nodesAfter.osc >= 28, 'new SFX cues should allocate oscillator nodes');
  assert.ok(result.nodesAfter.buf >= 5, 'noise-based SFX cues should allocate buffer sources');
  assert.deepEqual(result.mutedDelta, { osc: 0, buf: 0 });
  assert.equal(logs.length, 0);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
