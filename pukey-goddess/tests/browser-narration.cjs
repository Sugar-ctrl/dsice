/* v1.8 — narration-led opening, centered background-less Miru subtitle, and fragmented ending narration. */
const { chromium } = require('../tools/playwright-core');
const path = require('path'); const fs = require('fs'); const assert = require('assert');
(async () => {
  const out = path.resolve(__dirname, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const logs = []; page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack)); page.on('console', m => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const wait = ms => page.waitForTimeout(ms);
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await wait(400);

  // 1) Opening: first and third beats show the new narration/dialogue distinction in the VN box.
  await page.click('#title-primary'); await wait(1150);
  const first = await page.evaluate(() => ({ speaker: document.querySelector('.vn-speaker')?.textContent.trim(), narr: !!document.querySelector('.vn-layer.is-narration'), text: document.querySelector('#vn-text')?.textContent.trim(), progress: document.querySelector('.vn-progress')?.textContent.trim(), dataLen: __game.D.INTRO_LINES.length, dataNarr: __game.D.INTRO_LINES.filter(l => l.speaker === '旁白').length }));
  console.log('opening beat 1', first);
  assert.equal(first.speaker, '旁白'); assert.equal(first.narr, true); assert.ok(first.text.length > 5); assert.equal(first.progress, '01 / 12'); assert.equal(first.dataLen, 12); assert.equal(first.dataNarr, 7);
  await page.screenshot({ path: path.join(out, 'narration-intro-01.png') });
  for (let i = 0; i < 12; i++) {
    if (await page.evaluate(() => document.querySelector('.vn-progress')?.textContent.trim().startsWith('03'))) break;
    await page.keyboard.press('Enter'); await wait(150);
  }
  await wait(1050);
  const third = await page.evaluate(() => ({ speaker: document.querySelector('.vn-speaker')?.textContent.trim(), narr: !!document.querySelector('.vn-layer.is-narration'), text: document.querySelector('#vn-text')?.textContent.trim(), progress: document.querySelector('.vn-progress')?.textContent.trim() }));
  console.log('opening beat 3', third);
  assert.equal(third.speaker, '鲸汐·米露'); assert.equal(third.narr, false); assert.equal(third.progress, '03 / 12'); assert.ok(third.text.startsWith('“欢迎光临'));
  await page.screenshot({ path: path.join(out, 'narration-intro-dialogue-01.png') });
  await page.click('#vn-skip'); await wait(500);
  await page.click('#tutorial-start'); await wait(1050);

  // 2) Game subtitle: horizontally centered, large, no box/background, no pseudo bubble/arrow.
  const bubble = await page.evaluate(() => {
    const el = document.querySelector('#speech'), r = el.getBoundingClientRect(), cs = getComputedStyle(el), before = getComputedStyle(el, '::before'), after = getComputedStyle(el, '::after');
    const hand = document.querySelector('#hand-zone').getBoundingClientRect();
    return { text: el.textContent, rect: { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, cx: r.x + r.width / 2 }, handTop: hand.top, bg: cs.backgroundColor, bgImage: cs.backgroundImage, shadow: cs.boxShadow, border: cs.borderTopWidth, radius: cs.borderTopLeftRadius, font: cs.fontSize, lineHeight: cs.lineHeight, align: cs.textAlign, pointer: cs.pointerEvents, whiteSpace: cs.whiteSpace, animation: cs.animationName, transition: cs.transition, beforeBg: before.backgroundColor, beforeBgImage: before.backgroundImage, afterDisplay: after.display, afterContent: after.content, empty: el.classList.contains('is-empty') };
  });
  console.log('miru subtitle', bubble);
  assert.ok(bubble.text.length > 5); assert.equal(bubble.empty, false);
  assert.ok(Math.abs(bubble.rect.cx - 800) < 2, 'subtitle should sit at the horizontal centre of the stage');
  assert.ok(bubble.rect.y >= 600, 'subtitle moved below the face / bottles; got y=' + bubble.rect.y);
  assert.ok(bubble.rect.bottom < bubble.handTop, 'subtitle clears the hand-card zone');
  assert.equal(bubble.bg, 'rgba(0, 0, 0, 0)'); assert.equal(bubble.bgImage, 'none'); assert.equal(bubble.shadow, 'none'); assert.equal(bubble.border, '0px'); assert.equal(bubble.radius, '0px');
  assert.equal(bubble.beforeBg, 'rgba(0, 0, 0, 0)'); assert.equal(bubble.beforeBgImage, 'none'); assert.equal(bubble.afterDisplay, 'none');
  assert.equal(bubble.font, '34px'); assert.equal(bubble.align, 'center'); assert.equal(bubble.pointer, 'none');
  assert.equal(bubble.animation, 'subtitleFadeIn'); assert.ok(bubble.transition.includes('opacity')); assert.equal(bubble.whiteSpace, 'nowrap');
  await page.screenshot({ path: path.join(out, 'narration-subtitle-center-01.png') });
  // Both fades are real computed opacity changes (fade-out then fade-in).
  const fade = await page.evaluate(async () => {
    const el = document.querySelector('#speech'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const visible = +getComputedStyle(el).opacity;
    el.classList.remove('is-speaking'); el.classList.add('is-empty'); await sleep(140); const outMid = +getComputedStyle(el).opacity; await sleep(650); const outEnd = +getComputedStyle(el).opacity;
    void el.offsetWidth; el.classList.remove('is-empty'); el.classList.add('is-speaking'); await sleep(120); const inMid = +getComputedStyle(el).opacity; await sleep(500); const inEnd = +getComputedStyle(el).opacity;
    return { visible, outMid, outEnd, inMid, inEnd };
  });
  console.log('subtitle fades', fade);
  assert.equal(fade.visible, 1); assert.ok(fade.outMid > 0.1 && fade.outMid < 0.95, 'fade-out mid opacity ' + fade.outMid); assert.equal(fade.outEnd, 0);
  assert.ok(fade.inMid > 0.05 && fade.inMid < 0.95, 'fade-in mid opacity ' + fade.inMid); assert.ok(fade.inEnd > 0.98, 'fade-in completes at 1');

  // 3) All 11 endings use beats, narration is majority, and every layout fits without clipping the action button.
  const endings = await page.evaluate(() => { const g = __game; const out = []; for (const e of g.D.ENDINGS) { g.showEnding(e.id); const root = document.querySelector('.ending-beats'); const beats = [...root.querySelectorAll('.story-beat')]; const cr = document.querySelector('.ending-content').getBoundingClientRect(); const br = document.querySelector('[data-ending-action="close"]').getBoundingClientRect(); out.push({ id: e.id, beats: beats.length, narr: root.querySelectorAll('.story-beat.is-narration').length, who: root.querySelectorAll('.story-beat-who').length, dialogue: root.querySelectorAll('.story-beat.is-dialogue').length, top: cr.top, bottom: cr.bottom, btnBottom: br.bottom, oldLead: !!document.querySelector('.ending-lead') }); } return out; });
  console.log('endings', endings.map(x => `${x.id}:${x.narr}/${x.beats} bottom=${Math.round(x.bottom)}`).join(' | '));
  for (const e of endings) { assert.ok(e.beats >= 6); assert.ok(e.narr > e.dialogue, e.id + ' narration majority'); assert.equal(e.narr + e.dialogue, e.beats); assert.equal(e.who, e.dialogue); assert.equal(e.oldLead, false); assert.ok(e.top >= 0 && e.bottom <= 900, e.id + ' content fits viewport'); assert.ok(e.btnBottom <= 900, e.id + ' action fits viewport'); }
  await page.evaluate(() => __game.showEnding('true2', { after: () => __game.showTitle(true) })); await wait(700);
  await page.screenshot({ path: path.join(out, 'narration-ending-01.png') });
  await page.click('[data-ending-action="close"]'); await wait(500);
  assert.equal(await page.evaluate(() => __game.ui.scene), 'title');
  console.log(logs.join('\n') || 'no errors');
  await browser.close();
  if (logs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
