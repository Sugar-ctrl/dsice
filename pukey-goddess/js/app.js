/*
 * 酒鬼女神的酒诡 · 万魔殿夜酌 — 表现层与交互流程
 * 原创 SVG / CSS 美术、Web Audio 合成音乐、状态机驱动的界面动效。
 */
(function () {
  'use strict';

  const D = window.ShotData;
  const Art = window.ShotArt;
  const Effects = window.ShotEffects.Effects;
  const Sound = window.ShotAudio.AudioEngine;
  const engine = new window.ShotEngine.Engine(window.localStorage);
  const audio = new Sound();
  let fx = null;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const ico = (name, cls = '') => Art.icon(name, cls);
  const VIRTUE_GLYPHS = { benevolent: 'heart', hopeful: 'star', faithful: 'eyeFlame', just: 'crown', prudent: 'moon', courageous: 'flame', disciplined: 'icePick' };
  const ENDING_COLORS = { 'BAD END': '#ff927c', 'TRUE END?': '#ffcb78', 'TRUE END': '#ffd36b', 'HAPPY END': '#8ff3da' };
  // Supplied character art (assets/characters/*.png are direct background-removed cutouts of the user's JPG set).
  const HERO_EXPRESSIONS = [
    { id: 'smug', src: 'assets/characters/calm.png', alt: '鲸汐·米露 · 从容微笑' },
    { id: 'grin', src: 'assets/characters/wink.png', alt: '鲸汐·米露 · 眨眼坏笑' },
    { id: 'laugh', src: 'assets/characters/laugh.png', alt: '鲸汐·米露 · 眯眼大笑' },
    { id: 'drunk', src: 'assets/characters/blush.png', alt: '鲸汐·米露 · 醉意上涌、脸颊通红' },
    { id: 'cry', src: 'assets/characters/cry.png', alt: '鲸汐·米露 · 醉到揉眼睛' },
    { id: 'shock', src: 'assets/characters/shock.png', alt: '鲸汐·米露 · 惊讶' },
    { id: 'pout', src: 'assets/characters/pout.png', alt: '鲸汐·米露 · 嘟嘴' },
    { id: 'angry', src: 'assets/characters/angry.png', alt: '鲸汐·米露 · 生气' },
    { id: 'cheer', src: 'assets/characters/cheer.png', alt: '鲸汐·米露 · 开心' },
    { id: 'confident', src: 'assets/characters/confident.png', alt: '鲸汐·米露 · 自信' },
  ];

  const ui = {
    scene: 'title', busy: false, modal: null, endingOpen: false,
    targeting: null, hoverUid: null, lastHandSig: null, lastCoins: null,
    speechTimer: null, shopTab: 'tonight', shopMessage: '', galleryTab: 'drinks',
    ruleShowHand: false, dealNext: false, pourAnim: false, vnNext: null, vnSkip: null,
    lastResult: null, moodOverride: null, pendingAfterEnding: null, overlayOrigin: 'title', pendingSpeech: null,
    tutorialOpen: false, endingId: null, didInit: false, titleGlowT: 0,
    flowEpoch: 0, vnCancel: null, coinCancel: null,
  };
  const dom = {};

  // ---------------------------------------------------------------------------
  //  Tiny helpers
  // ---------------------------------------------------------------------------
  function sfx(name) { try { audio.sfx(name); } catch (_) { /* audio unavailable */ } }
  function paceFactor() { if (reduced()) return 1; return engine.save.settings.pace === 'brisk' ? 0.58 : 1; }
  function pace(ms) { return Math.max(0, Math.round(ms * paceFactor())); }
  function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, pace(ms))); }
  function reduced() { return !!engine.save.settings.reduceMotion; }
  function setBusy(v) { ui.busy = !!v; if (dom.stage) dom.stage.classList.toggle('is-busy', !!v); }
  function coinBump() {
    const el = $('#coin-count'); if (!el) return;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }
  function flashScreen(color = '#fff2ea', strong = false) {
    if (!dom.flash) return;
    dom.flash.style.background = color;
    dom.flash.style.opacity = strong ? '1' : '.72';
    dom.flash.classList.remove('flash'); void dom.flash.offsetWidth; dom.flash.classList.add('flash');
  }
  function shakeStage(kind = 'soft') {
    if (reduced() || !dom.stage) return;
    const level = kind === 'hard' ? 'hard' : kind === 'medium' ? 'medium' : 'soft';
    dom.stage.classList.remove('shake-soft', 'shake-medium', 'shake-hard');
    void dom.stage.offsetWidth;
    dom.stage.classList.add('shake-' + level);
    setTimeout(() => dom.stage && dom.stage.classList.remove('shake-soft', 'shake-medium', 'shake-hard'), pace(level === 'hard' ? 770 : level === 'medium' ? 660 : 460));
  }
  function toast(html, kind = 'info', duration = 2800) {
    const host = dom.toastHost; if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = html;
    host.appendChild(el);
    while (host.children.length > 4) host.removeChild(host.firstElementChild);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, duration + 500);
  }
  function screenAnim(cls, ms = 700) {
    if (reduced() || !dom.gameScreen) return;
    dom.gameScreen.classList.remove(cls); void dom.gameScreen.offsetWidth; dom.gameScreen.classList.add(cls);
    setTimeout(() => dom.gameScreen && dom.gameScreen.classList.remove(cls), pace(ms));
  }
  function playerImpactLayer(rgb, peak, duration = 700) {
    const el = dom.playerImpact; if (!el) return;
    el.style.setProperty('--ip-rgb', rgb);
    el.style.setProperty('--ip-peak', String(clamp(peak, 0, 1)));
    el.style.setProperty('--ip-duration', pace(duration) + 'ms');
    el.classList.remove('active'); void el.offsetWidth; el.classList.add('active');
  }
  function coinHTML(n) { return `<span class="ico" style="width:1em;height:1em;display:inline-block;vertical-align:-.12em;color:#ffd36b">${ico('coin')}</span> ${n}`; }
  function romanLabel(index) { return index === 3 ? 'Lv.MAX' : 'Lv.' + (index + 1); }
  function colorLuma(hex) {
    try {
      const h = hex.replace('#', ''); const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    } catch (_) { return 0.5; }
  }

  // ---------------------------------------------------------------------------
  //  Audio / display settings
  // ---------------------------------------------------------------------------
  function applyAudioSettings() {
    const s = engine.save.settings;
    audio.setVolume(s.volume);
    audio.setMusicVolume(s.musicVolume ?? 1);
    audio.setSfxVolume(s.sfxVolume ?? 1);
    audio.setMusic(!!s.music);
    audio.setSfx(!!s.sfx);
    audio.trackIndex = clamp(Number(s.track) || 0, 0, 2);
    syncAudioUI();
  }
  function syncAudioUI() {
    const s = engine.save.settings;
    if (dom.btnMusic) dom.btnMusic.classList.toggle('is-off', !s.music);
    if (dom.titleMusic) dom.titleMusic.classList.toggle('is-off', !s.music);
    if (dom.btnMusic) dom.btnMusic.title = `音乐：${s.music ? '开' : '关'}（M） · 当前：${audio.track.name}`;
    if (dom.titleMusic) dom.titleMusic.title = `切换唱片 · 当前：${audio.track.name}（${audio.track.sub}）`;
    applyDisplaySettings();
  }
  function applyDisplaySettings() {
    const s = engine.save.settings;
    document.body.classList.toggle('reduce-motion', !!s.reduceMotion);
    document.body.classList.toggle('pace-brisk', s.pace === 'brisk');
    document.body.classList.toggle('dialogue-large', s.dialogueSize === 'large');
    const reticleSize = Math.max(16, Math.min(32, Number.isFinite(Number(s.reticleSize)) ? Number(s.reticleSize) : 20));
    const reticleOpacity = Math.max(.2, Math.min(1, Number.isFinite(Number(s.reticleOpacity)) ? Number(s.reticleOpacity) : .85));
    document.documentElement.style.setProperty('--reticle-size', reticleSize + 'px');
    document.documentElement.style.setProperty('--reticle-opacity', String(reticleOpacity));
  }
  function ensureAudio() {
    audio.init();
    applyAudioSettings();
    audio.resume();
    if (engine.save.settings.music && !audio.playing) audio.startMusic(audio.trackIndex);
  }
  function toggleMusic(force) {
    const next = typeof force === 'boolean' ? force : !engine.save.settings.music;
    engine.applySettings({ music: next });
    if (next) ensureAudio(); else audio.setMusic(false);
    syncAudioUI(); sfx(next ? 'select' : 'cancel');
    toast(next ? `音乐已开启 · ${audio.track.name}` : '音乐已暂停（音效仍保留）', 'info', 1900);
  }
  function setTrack(index) {
    const i = ((Number(index) % 3) + 3) % 3;
    engine.applySettings({ track: i });
    audio.trackIndex = i;
    if (!engine.save.settings.music) {
      engine.applySettings({ music: true });
      audio.setMusic(true);
      syncAudioUI();
    }
    ensureAudio();
    audio.startMusic(i);
    syncAudioUI();
    return audio.track;
  }

  // ---------------------------------------------------------------------------
  //  Stage fit & pointer
  // ---------------------------------------------------------------------------
  function fitStage() {
    const s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    document.documentElement.style.setProperty('--stage-scale', String(s));
  }
  function onPointerMove(e) {
    const rect = dom.stage ? dom.stage.getBoundingClientRect() : null;
    if (!rect) return;
    const sx = ((e.clientX - rect.left) / rect.width) * 1600;
    const sy = ((e.clientY - rect.top) / rect.height) * 900;
    if (dom.cursorGlow) { dom.cursorGlow.style.left = sx + 'px'; dom.cursorGlow.style.top = sy + 'px'; }
    const lx = clamp((e.clientX - window.innerWidth / 2) / (window.innerWidth / 2), -1, 1);
    const ly = clamp((e.clientY - window.innerHeight / 2) / (window.innerHeight / 2), -1, 1);
    $$('.hero-art').forEach((el) => { el.style.setProperty('--look-x', lx.toFixed(2)); el.style.setProperty('--look-y', ly.toFixed(2)); });
  }

  // ---------------------------------------------------------------------------
  //  Scene switching
  // ---------------------------------------------------------------------------
  function showScene(name) {
    ui.scene = name;
    dom.stage.dataset.scene = name;
    const map = { title: dom.titleScreen, game: dom.gameScreen, explore: dom.exploreScreen };
    for (const [key, el] of Object.entries(map)) el.classList.toggle('hidden', key !== name);
    dom.stage.classList.remove('is-cinematic');
    if (name !== 'game') hideResult();
    if (name !== 'explore' && dom.exploreScreen) dom.exploreScreen.classList.remove('restroom');
    if (fx) fx.setPower(name === 'title' ? 0.35 : 0.5);
    if (name !== 'game') {
      if (dom.drunkVignette) dom.drunkVignette.classList.remove('player-danger');
      if (dom.playerHud) dom.playerHud.classList.remove('is-danger');
    }
    if (window.ShotBar3D && window.ShotBar3D.setActive) window.ShotBar3D.setActive(name === 'game');
    if (window.ShotExplore3D && window.ShotExplore3D.setActive) window.ShotExplore3D.setActive(name === 'explore');
  }
  function hideResult() {
    ui.lastResult = null;
    if (dom.resultRoot) { dom.resultRoot.classList.add('hidden'); dom.resultRoot.innerHTML = ''; }
  }
  function hideEnding() {
    ui.endingOpen = false; ui.endingId = null;
    if (dom.endingRoot) { dom.endingRoot.classList.add('hidden'); dom.endingRoot.innerHTML = ''; }
  }
  function dialogue(a, b, c) { /* legacy hook */ }

  // ---------------------------------------------------------------------------
  //  Title screen
  // ---------------------------------------------------------------------------
  function showTitle(silent = false) {
    hideEnding(); hideResult(); closeModal();
    ui.targeting = null; ui.hoverUid = null; ui.moodOverride = null; ui.dealNext = false; ui.pourAnim = false;
    setBusy(false); hideSpeech();
    showScene('title');
    audio.setHeat(0);
    const hero = $('#femme-title'); if (hero) hero.dataset.mood = 'grin';
    refreshTitle();
    if (!silent) sfx('back');
  }
  function refreshTitle() {
    const has = engine.hasSave();
    const save = engine.save;
    if (dom.titlePrimary) {
      dom.titlePrimary.innerHTML = `<span class="btn-main">${has ? '继续这一夜' : '入席 · 今夜开张'}</span><span class="btn-sub">${has ? 'CONTINUE THE NIGHT' : 'ENTER THE BAR'}</span><span class="btn-arrow">→</span>`;
    }
    if (dom.titleSecondary) {
      dom.titleSecondary.classList.toggle('is-hidden', !has);
      dom.titleSecondary.innerHTML = `<span class="btn-main">从第一夜重新开始</span>`;
    }
    const sum = dom.titleSave;
    if (sum) {
      if (!has) {
        sum.innerHTML = `<span>尚无存档 · 今夜将是你的第一次入席。</span>`;
      } else {
        const hubPill = save.hub ? `<span class="summary-pill gold">${save.hub.mode === 'restroom' ? '盥洗室 · 暂歇中' : '打烊后 · 探索待续'}</span>` : '';
        const cleared = save.flags.storyCleared ? `<span class="summary-pill gold">天亮了 · 已通关</span>` : '';
        sum.innerHTML = `<span>当前存档</span>
          <span class="summary-pill">LEVEL <b>${pad2(save.level)}</b></span>
          <span class="summary-pill">第 <b>${D.STORY_META[save.story].roman}</b> 层</span>
          <span class="summary-pill">残烛 <b>${save.candles}</b>/${engine.candleCap()}</span>
          <span class="summary-pill gold">结局 <b>${save.endings.length}/11</b></span>
          ${hubPill}${cleared}`;
      }
    }
    syncAudioUI();
  }
  async function onTitlePrimary() {
    if (ui.busy) return;
    ensureAudio(); sfx('click');
    if (!engine.hasSave()) await newGameFlow();
    else resumeGame();
  }
  async function onTitleSecondary() {
    if (ui.busy) return; ensureAudio(); sfx('click');
    // Rebuilding the first night wipes the save, so always confirm.
    openConfirm({
      kicker: 'START OVER', title: '把这一夜忘掉？', sub: '当前存档里的等级、硬币、酒诡与结局收藏都会消失。',
      body: '<p class="modal-note">新的第一夜会从空白的酒桌重新开始。这个操作无法撤销。</p>',
      confirmLabel: '从第一夜重新开始', cancelLabel: '不，继续现在这一夜',
      onConfirm: async () => { closeModal(); engine.wipeSave(); await newGameFlow(); },
    });
  }
  function resumeGame() {
    ensureAudio();
    if (engine.save.hub) {
      enterExplore(engine.save.hub.mode, { resume: true, autoAim: true });
    } else {
      engine.startBout();
      ui.dealNext = true;
      enterGameScene({ deal: true });
      say('offer');
    }
  }

  // ---------------------------------------------------------------------------
  //  Modal base
  // ---------------------------------------------------------------------------
  function getModalRoot() { return dom.modalRoot; }
  function modalFocusables() {
    const root = getModalRoot(); if (!root) return [];
    return $$('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root)
      .filter((el) => el.offsetParent !== null);
  }
  function trapModalFocus(e) {
    const items = modalFocusables(); if (!items.length) { e.preventDefault(); return; }
    const idx = items.indexOf(document.activeElement);
    if (e.shiftKey) {
      if (idx <= 0) { e.preventDefault(); items[items.length - 1].focus({ preventScroll: true }); }
    } else if (idx === -1 || idx === items.length - 1) {
      e.preventDefault(); items[0].focus({ preventScroll: true });
    }
  }
  function mountModal(innerHtml, opts = {}) {
    const opener = ui.modal && ui.modal.opener ? ui.modal.opener : (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    closeModal({ silent: true, keepFocus: true });
    const root = getModalRoot();
    root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>${innerHtml}</div>`;
    ui.modal = { dismissible: opts.dismissible !== false, onDismiss: opts.onDismiss || null, kind: opts.kind || 'modal', opener };
    const backdrop = root.querySelector('[data-modal-backdrop]');
    backdrop.tabIndex = -1;
    backdrop.setAttribute('role', opts.kind === 'confirm' ? 'alertdialog' : 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    try { backdrop.focus({ preventScroll: true }); } catch (_) { /* focus is best-effort */ }
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === e.currentTarget && ui.modal && ui.modal.dismissible) { sfx('back'); closeModal(); }
    });
    root.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', (e) => {
      e.preventDefault(); if (ui.modal && ui.modal.dismissible) { sfx('back'); closeModal(); }
    }));
  }
  function closeModal(opts = {}) {
    const root = getModalRoot(); if (!root) return;
    const had = ui.modal;
    const opener = had && had.opener ? had.opener : null;
    const html = root.innerHTML;
    ui.modal = null; ui.vnNext = null; ui.vnSkip = null;
    root.innerHTML = '';
    if (had && had.onDismiss && !opts.silent) {
      const cb = had.onDismiss; had.onDismiss = null; cb();
    }
    if (!opts.silent && !opts.keepFocus && opener && opener.isConnected && opener.offsetParent !== null) {
      try { opener.focus({ preventScroll: true }); } catch (_) { /* focus is best-effort */ }
    }
  }
  function modalCloseButton() { return `<button class="modal-close" data-close aria-label="关闭弹窗">${ico('close')}</button>`; }
  function openConfirm({ kicker = 'CONFIRM', title, sub = '', body = '', confirmLabel = '确定', cancelLabel = '取消', onConfirm = null, danger = false, iconName = '' }) {
    mountModal(`<div class="modal-card narrow">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">${esc(kicker)}</div><h2 class="modal-title">${esc(title)}</h2>${sub ? `<p class="modal-sub">${esc(sub)}</p>` : ''}</div></div>
      <div class="modal-body">${body}</div>
      <div class="modal-actions"><button class="mbtn ghost" data-close>${esc(cancelLabel)}</button><button class="mbtn ${danger ? 'danger' : 'primary'}" id="confirm-yes">${iconName ? ico(iconName) + ' ' : ''}${esc(confirmLabel)}</button></div>
    </div>`, { dismissible: true, kind: 'confirm' });
    const yes = $('#confirm-yes'); if (yes && onConfirm) yes.addEventListener('click', async () => { if (ui.busy) return; yes.disabled = true; await onConfirm(); });
  }

  // ---------------------------------------------------------------------------
  //  New game : dialogue + tutorial
  // ---------------------------------------------------------------------------
  async function newGameFlow() {
    const epoch = ui.flowEpoch;
    setBusy(true);
    engine.newGame(true); // starts the first bout (keeps audio/display preferences)
    ui.lastHandSig = null; ui.dealNext = true;
    enterGameScene({ deal: true });
    if (!engine.save.flags.tutorialSeen) {
      dom.stage.classList.add('is-cinematic');
      await runIntroDialogue();
      if (epoch !== ui.flowEpoch) return;
      dom.stage.classList.remove('is-cinematic');
      if (!engine.save.flags.tutorialSeen) await showTutorialModal();
      if (epoch !== ui.flowEpoch) return;
      engine.markTutorialSeen();
    }
    setBusy(false);
    ui.lastHandSig = null;
    renderGame({ deal: false });
    say('offer');
  }
  function pickLine(list) { return list[Math.floor(Math.random() * list.length)]; }
  function isNarrationLine(line) { return !line || !line.speaker || line.speaker === '旁白' || line.cls === 'narrator'; }
  function storyBeatHTML(line) {
    const narr = isNarrationLine(line);
    return `<div class="story-beat ${narr ? 'is-narration' : 'is-dialogue'} ${line.speaker === '你' ? 'is-you' : ''}">${narr ? '' : `<span class="story-beat-who">${esc(line.speaker)}</span>`}<span class="story-beat-text">${esc(line.text)}</span></div>`;
  }
  function fragmentsHTML(lines, className = '') {
    return `<div class="narration-fragments ${className}">${lines.filter(Boolean).map((line) => `<span>${esc(line)}</span>`).join('')}</div>`;
  }
  function runVNDialogue(lines, opts = {}) {
    return new Promise((resolve) => {
      let idx = 0, typing = false, timer = null, current = '', full = '';
      const root = getModalRoot();
      const finish = () => { clearInterval(timer); ui.vnCancel = null; ui.vnNext = null; ui.vnSkip = null; ui.modal = null; root.innerHTML = ''; resolve(); };
      const completeTyping = () => { clearInterval(timer); typing = false; current = full; const t = $('#vn-text'); if (t) t.textContent = full; const hint = $('#vn-next'); if (hint) hint.style.visibility = 'visible'; };
      const drawLine = () => {
        ui.vnCancel = finish;
        const line = lines[idx]; full = line.text; current = ''; typing = true;
        const narr = isNarrationLine(line);
        root.innerHTML = `<div class="vn-layer ${opts.className || ''} ${narr ? 'is-narration' : ''}" id="vn-layer" role="dialog" aria-modal="true" tabindex="-1">
          ${opts.tag ? `<div class="vn-cut-tag">${esc(opts.tag)}</div>` : ''}
          <button class="vn-skip" id="vn-skip">${esc(opts.skipLabel || '跳过序幕 ›')}</button>
          <div class="vn-box">
            <div class="vn-speaker ${line.cls || ''} ${narr ? 'narrator' : ''}">${esc(line.speaker || '旁白')}</div>
            <div class="vn-text" id="vn-text"></div>
            <div class="vn-progress">${pad2(idx + 1)} / ${pad2(lines.length)}</div>
            <div class="vn-next" id="vn-next" style="visibility:hidden">点击继续 <span>▸</span></div>
          </div>
        </div>`;
        ui.modal = { dismissible: false, kind: 'vn' };
        const layer = $('#vn-layer'), textEl = $('#vn-text'), skip = $('#vn-skip');
        if (layer) { try { layer.focus({ preventScroll: true }); } catch (_) { /* focus is best-effort */ } }
        layer.addEventListener('click', () => advance());
        skip.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
        if (reduced()) { completeTyping(); return; }
        let i = 0;
        timer = setInterval(() => {
          i++; current = full.slice(0, i); const t = $('#vn-text'); if (t) t.textContent = current;
          if (i >= full.length) { completeTyping(); sfx('hover'); }
        }, opts.speed || 25);
      };
      const advance = () => {
        if (typing) { completeTyping(); return; }
        idx++;
        if (idx >= lines.length) { sfx('select'); finish(); } else { sfx('click'); drawLine(); }
      };
      ui.vnNext = advance; ui.vnSkip = finish;
      drawLine();
    });
  }
  function runIntroDialogue() {
    return runVNDialogue(D.INTRO_LINES, { skipLabel: '跳过序幕 ›' });
  }
  function tableReturnLines(kind, stage, cleared) {
    const pool = D.RETURN_LINES[kind] || D.RETURN_LINES.win;
    const base = pickLine(pool).map((line) => ({ ...line }));
    if (kind === 'cleared' || cleared) return base;
    const stagePool = D.RETURN_STAGE_LINES[stage];
    if (stagePool && stagePool.length) {
      // Insert a story-layer-aware line just before the closing beat, so every return feels a little different.
      base.splice(Math.max(1, base.length - 1), 0, { speaker: '旁白', text: pickLine(stagePool) });
    }
    return base;
  }
  function runReturnDialogue(kind, stage, cleared) {
    return runVNDialogue(tableReturnLines(kind, stage, cleared), {
      skipLabel: '直接回酒桌 ›', tag: 'BACK TO THE TABLE · 回到酒桌', className: 'is-return', speed: 23,
    });
  }
  function showTutorialModal() {
    return new Promise((resolve) => {
      const content = `<div class="modal-card wide" style="width:980px">
        <div class="modal-head"><div class="modal-head-copy">
            <div class="modal-kicker">HOW TO DRINK IN THE DEEP · 酒桌守则</div>
          <h2 class="modal-title">一分钟，学会在万魔殿活下去</h2>
          <p class="modal-sub">牌桌会说谎，但数字不会。亲爱的，别让我赢得太容易♡</p>
        </div></div>
        <div class="modal-body">
          <div class="tutorial-grid">
            <div class="tut-card"><div class="tut-num">01</div><div><h4>酒单先行</h4><p>每回合呈上三杯酒，度数明牌。点 <em>「就是它了」</em> 后，酒杯会被彻底洗乱——你再也不知道哪一个度数住在哪只杯子里。<em>首换免费</em>。</p></div></div>
            <div class="tut-card"><div class="tut-num">02</div><div><h4>越醉，牌越狠</h4><p>醉意既是生命线，也是酒诡牌的能量槽。<em>门槛不是消耗</em>，到了就能用；但醉意<em>正好达到上限也会出局</em>。先让对方先吐，你就赢了。</p></div></div>
            <div class="tut-card"><div class="tut-num">03</div><div><h4>先出千，再选杯</h4><p>普通流程：你选一杯喝，米露会从剩下两杯里挑<em>度数较淡</em>的那杯。所以先用「查验」「恶魔的祝福」，再用「双杯双饮」「错乱之钟」之类会<em>立刻进入选杯</em>的牌。</p></div></div>
            <div class="tut-card"><div class="tut-num">04</div><div><h4>鲸诡降临</h4><p>米露每喝下 3 杯就会改一次规则。接受是免费的，花筹码可以<em>改判</em>。赢下对局后，在打烊后的万魔殿里吞下灵魂，解锁新酒、新酒诡与更高的上限。</p></div></div>
          </div>
          <div class="tutorial-tip"><b>安全余量 = 醉意上限 − 当前醉意 − 1。</b> 给胃留一点余地。超醉（超出上限至少 10 点）获胜会得到额外筹码，也会打开一些……特别的房门。</div>
        </div>
        <div class="modal-actions"><span class="modal-note">快捷键：1 / 2 / 3 选杯 · Enter 确认 · Esc 取消 · H 规则 · M 音乐</span><span class="spacer"></span><button class="mbtn primary" id="tutorial-start">就是它了，开喝！ ${ico('arrowRight')}</button></div>
      </div>`;
      mountModal(content, { dismissible: false, kind: 'tutorial', onDismiss: () => resolve() });
      $('#tutorial-start').addEventListener('click', () => { sfx('click'); closeModal(); });
    });
  }

  // ---------------------------------------------------------------------------
  //  Game scene entry & top-level rendering
  // ---------------------------------------------------------------------------
  function enterGameScene(opts = {}) {
    hideResult(); hideEnding(); closeModal();
    ui.targeting = null; ui.hoverUid = null; ui.moodOverride = null;
    if (dom.exploreScreen) dom.exploreScreen.classList.remove('restroom');
    showScene('game');
    if (opts.deal) ui.dealNext = true;
    ui.lastHandSig = null;
    renderGame({ deal: !!opts.deal });
  }
  function refreshGame(opts = {}) { renderGame(opts); }
  function renderGame(opts = {}) {
    if (!engine.run) return;
    resetResolutionUI();
    renderHud();
    renderSideRules();
    renderOfferAndGlasses();
    renderHand(!!opts.deal);
    renderActionDock();
    updateInspect();
    refreshMood();
  }
  function updateTopCoins(animate = true) {
    const v = engine.save.coins;
    const el = $('#coin-count'); if (el) el.textContent = v;
    if (animate && ui.lastCoins !== null && ui.lastCoins !== v) coinBump();
    ui.lastCoins = v;
    const ex = $('#explore-coins'); if (ex) ex.textContent = v;
  }
  function setSpeech(text, opts = {}) {
    const el = dom.speech; if (!el) return;
    clearTimeout(ui.speechTimer);
    el.textContent = text; el.classList.remove('is-empty', 'is-speaking'); void el.offsetWidth; el.classList.add('is-speaking');
    el.classList.toggle('dark', !!opts.dark);
    ui.speechTimer = setTimeout(() => { el.classList.remove('is-speaking'); el.classList.add('is-empty'); }, opts.duration || 5200);
  }
  function hideSpeech() { clearTimeout(ui.speechTimer); if (dom.speech) { dom.speech.classList.add('is-empty'); dom.speech.textContent = ''; } }
  function say(kind) { const line = engine.getDialogue(kind); setSpeech(line); }
  function sayRoundStart() {
    const run = engine.run; if (!run) return;
    const pR = run.player.max ? run.player.int / run.player.max : 0;
    const fR = run.femme.max ? run.femme.int / run.femme.max : 0;
    say(pR >= 0.72 ? 'playerHigh' : fR >= 0.62 ? 'femmeHigh' : 'pick');
  }
  function renderHud() {
    const run = engine.run, save = engine.save;
    if (!run) return;
    const p = run.player, f = run.femme;
    updateTopCoins(true);
    setText('player-int', p.int); setText('player-max', p.max);
    setText('femme-int', f.int); setText('femme-max', f.max);
    const pR = p.max > 0 ? clamp(p.int / p.max, 0, 1) : 1;
    const fR = f.max > 0 ? clamp(f.int / f.max, 0, 1) : 1;
    const playerDanger = p.int < p.max && pR >= 0.8;
    if (dom.drunkVignette) dom.drunkVignette.classList.toggle('player-danger', playerDanger);
    if (dom.playerHud) dom.playerHud.classList.toggle('is-danger', playerDanger);
    if (dom.playerBar) { dom.playerBar.style.width = (pR * 100).toFixed(1) + '%'; dom.playerBar.classList.toggle('is-critical', pR >= 0.74); }
    if (dom.femmeBar) { dom.femmeBar.style.width = (fR * 100).toFixed(1) + '%'; dom.femmeBar.classList.toggle('is-critical', fR >= 0.74); }
    const pState = p.int >= p.max ? '吐了…' : pR >= .86 ? '濒临呕吐' : pR >= .66 ? '脚步发软' : pR >= .36 ? '上头了' : pR > 0 ? '微醺' : '清醒';
    const fState = f.int >= f.max ? '吐魂啦♡' : fR >= .78 ? '摇摇欲坠' : fR >= .54 ? '醉眼朦胧' : fR >= .28 ? '有点上头' : '游刃有余';
    setText('player-status', pState);
    setText('femme-status', fState);
    const pMargin = p.max - p.int - 1, fMargin = f.max - f.int - 1;
    setText('player-margin', pMargin >= 0 ? `还能再喝 ${pMargin} 点` : `超出上限 ${-pMargin} 点`);
    setText('femme-margin', fMargin >= 0 ? `还能再喝 ${fMargin} 点` : `超出上限 ${-fMargin} 点`);
    for (const [bar, label, state, int, max, margin] of [[dom.playerBar, '你的醉意', pState, p.int, p.max, pMargin], [dom.femmeBar, '鲸汐·米露的醉意', fState, f.int, f.max, fMargin]]) {
      if (!bar) continue;
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-label', label);
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', String(max));
      bar.setAttribute('aria-valuenow', String(Math.min(int, max)));
      bar.setAttribute('aria-valuetext', `${int} / ${max}，${state}，${margin >= 0 ? `还能再喝 ${margin} 点` : `超出上限 ${-margin} 点`}`);
    }
    const need = engine.xpNeeded();
    setText('player-level', 'LV.' + save.level);
    setText('player-xp', need ? `EXP ${save.xp} / ${need}` : 'EXP MAX');
    setText('player-hand', `手牌 ${engine.countPlayableCards()} / ${engine.handLimit()}`);
    const decep = engine.ruleActive('triple') ? '下回合' : `鲸诡 ${Math.min(3, f.progress)} / 3`;
    setText('femme-deception', decep);
    setText('femme-rules-count', `生效规则 ${f.rules.length}`);
    renderCandles();
    renderPhaseSteps();
    const ratio = Math.max(pR, fR);
    const vigOpacity = clamp((ratio - .58) * 0.85, 0, .55);
    if (dom.drunkVignette) dom.drunkVignette.style.opacity = String(playerDanger ? Math.max(vigOpacity, .5) : vigOpacity);
    if (fx) fx.setPower(clamp(.35 + ratio * .45, .25, .9));
  }
  function setText(id, value) { const el = document.getElementById(id); if (el) el.textContent = String(value); }
  function renderCandles() {
    const el = dom.sideCandles; if (!el) return;
    const cap = engine.candleCap(), lit = clamp(engine.save.candles, 0, cap);
    let pips = '';
    for (let i = 0; i < cap; i++) pips += `<span class="candle-pip ${i < lit ? 'lit' : ''} ${i === lit - 1 && lit === 1 ? 'nearly-out' : ''}">${ico('candle')}</span>`;
    el.innerHTML = `<span class="candle-label">残烛</span><span class="candle-pips">${pips}</span><span class="candle-count">${lit}/${cap}</span>`;
  }
  function renderPhaseSteps() {
    const run = engine.run; if (!run || !dom.phaseSteps) return;
    let active = 0;
    if (run.phase === 'offer') active = 0;
    else if (run.phase === 'select') active = (run.selected.length > 0 || ui.targeting || run.selectionMode !== 'normal') ? 2 : 1;
    else active = 3;
    $$('li', dom.phaseSteps).forEach((li, i) => {
      li.classList.toggle('active', i === active);
      li.classList.toggle('done', i < active);
    });
  }
  function renderSideRules() {
    if (!dom.sideRules) return;
    const rules = engine.activeRules();
    let html = `<div class="side-rules-head"><span>鲸诡 · MIRU'S WHALE TRICK</span><b>${rules.length ? '改判生效中' : '风平浪静'}</b></div>`;
    if (!rules.length) html += `<div class="rule-empty">暂时没有规则变更。她喝下 3 杯后，就会开始使坏。</div>`;
    else for (const r of rules) {
      let short = r.desc;
      if (r.id === 'limit' && engine.run.limitType) {
        const ct = D.CARD_TYPES[engine.run.limitType]; short = `本回合只能使用「${ct ? ct.name : engine.run.limitType}」。`;
      }
      html += `<div class="rule-chip ${r.id === 'limit' ? 'is-limit' : ''}" style="--rc:${r.color}"><span class="rule-glyph">${ico(r.glyph)}</span><span class="rule-copy"><strong>${esc(r.name)}</strong><small title="${esc(short)}">${esc(short)}</small></span><span class="rule-meta">${esc(r.kind.replace('规则', ''))}</span></div>`;
    }
    dom.sideRules.innerHTML = html;
  }
  function renderOfferAndGlasses() {
    const run = engine.run; if (!run) return;
    if (run.phase === 'offer') {
      dom.glassesZone.classList.add('is-hidden');
      dom.offerTray.classList.remove('is-hidden');
      dom.offerTray.innerHTML = run.offer.map((e, i) => offerCardHTML(e, i)).join('');
      const info = engine.offerInfo();
      dom.zoneCaption.innerHTML = `本杯酒单筹码 <b>+${info.reward}</b> · 首换免费 · 洗杯之后，度数就藏起来了`;
      dom.zoneCaption.style.display = 'none';
      dom.stage.dataset.phase = 'offer';
    } else if (run.phase === 'select') {
      dom.offerTray.classList.add('is-hidden');
      dom.glassesZone.classList.remove('is-hidden');
      if (dom.offerTray) dom.offerTray.innerHTML = '';
      renderGlasses();
      dom.zoneCaption.innerHTML = glassCaption();
      dom.zoneCaption.style.display = (ui.targeting || run.selectionMode !== 'normal') ? 'block' : 'none';
      dom.stage.dataset.phase = 'select';
    } else {
      dom.offerTray.classList.add('is-hidden');
      dom.glassesZone.classList.add('is-hidden');
      if (dom.offerTray) dom.offerTray.innerHTML = '';
      dom.zoneCaption.innerHTML = run.phase === 'transition' ? '酒液滑过喉咙，新的牌正在洗牌……' : '';
      dom.zoneCaption.style.display = 'none';
      dom.stage.dataset.phase = run.phase;
    }
  }
  function offerCardHTML(e, i) {
    const d = D.DRINKS[e.drinkId];
    const isSpecial = !!d.sin;
    const abv = e.abv;
    return `<div class="offer-card offer-cards-enter" style="--liq:${d.liquid};--deep:${d.deep}" aria-label="${esc(d.name)}，酒精度 ${abv}">
      <span class="offer-tag ${isSpecial ? 'special' : ''}">${isSpecial ? '罪之特调 · ' + D.SINS[d.sin].name : esc(d.tag)}</span>
      <span class="offer-abv ${abv < 0 ? 'negative' : ''}">${abv > 0 ? '+' : ''}${abv}<small>°</small></span>
      <div class="offer-bottle">${Art.bottleSVG(d, i)}</div>
      <span class="offer-name">${esc(d.name)}</span>
      <span class="offer-sub">${esc(d.en)}${isSpecial ? ' · 饮后必得酒诡' : ''}</span>
    </div>`;
  }
  function glassCaption() {
    const run = engine.run;
    if (ui.targeting) {
      const info = engine.cardInfo(ui.targeting.uid ? engine.run.player.hand.find((c) => c.uid === ui.targeting.uid) : null);
      const type = ui.targeting.type;
      if (type === 'check') return `<b>查验</b> · 点击一杯酒，让火焰照出它的酒品与度数`;
      if (type === 'demons-blessing') return `<b>恶魔的祝福</b> · 点击一杯酒，让它变得更烈`;
      if (type === 'heaven-or-hell') return `<b>天堂地狱</b> · 点击一杯酒，掷出命运的硬币`;
    }
    if (run.selectionMode === 'double') return `选 <b>两杯</b> 给自己 · 剩下的那杯归米露（${run.selected.length}/2）`;
    if (run.selectionMode === 'pukey') return `选 <b>一杯</b> 给自己 · 本回合醉意将全部转嫁给米露（${run.selected.length}/1）`;
    if (run.selectionMode === 'bell') return `选 <b>一杯</b> 给自己 · 其余两杯都归米露（${run.selected.length}/1）`;
    if (run.selectionMode === 'smash') return `选 <b>一杯</b> 砸碎 · 这回合你不喝，米露仍会选一杯（${run.selected.length}/1）`;
    if (run.selected.length === 1) return `已选中这杯 · 按 <b>Enter</b> 或点右侧按钮干杯`;
    return `选 <b>一杯</b> 酒喝下 · 米露会拿走剩下两杯里度数较淡的那杯`;
  }
  function glassSVG(glass, index) {
    const revealed = glass.revealed;
    const d = revealed ? (D.DRINKS[glass.drinkId] || D.DRINKS.hellmouth) : null;
    const liquid = d ? d.liquid : '#6cdfff';
    const deep = d ? d.deep : '#1d6f8d';
    const glow = d ? d.glow : '#d6f7ff';
    const abv = glass.abv;
    let ratio = 0.6;
    if (revealed) ratio = clamp((abv + 3) / 15, 0.12, 1);
    const topY = 110 - ratio * 60;
    const clipId = 'gclip-' + index + '-' + (glass.uid || 'x');
    const gradId = 'ggrad-' + index + '-' + (glass.uid || 'x');
    let bubbles = '';
    const seed = [0.23, 0.67, 0.42, 0.8, 0.35, 0.58][index % 6];
    const bubbleYs = [topY + 14 + seed * 16, topY + 29 + seed * 10, topY + 42 + (1 - seed) * 12];
    for (let b = 0; b < 3; b++) bubbles += `<circle class="glass-bubble b${b}" cx="${38 + b * 14 + (index % 3) * 2}" cy="${bubbleYs[b].toFixed(1)}" r="${2 + b * 0.5}" fill="${glow}" fill-opacity=".28" stroke="${glow}" stroke-opacity=".5" stroke-width=".7"/>`;
    return `<svg viewBox="0 0 110 150" aria-hidden="true">
      <defs>
        <clipPath id="${clipId}"><path d="M14 21 Q55 12 96 21 L82 124 Q80 137 67 140 L43 140 Q30 137 28 124Z"/></clipPath>
        <linearGradient id="${gradId}" x1="0" y1="0" x2=".95" y2="1"><stop offset="0" stop-color="${liquid}" stop-opacity=".92"/><stop offset=".5" stop-color="${liquid}"/><stop offset="1" stop-color="${deep}"/></linearGradient>
      </defs>
      <path d="M10 17 Q55 7 100 17 L84 125 Q81 140 67 144 L43 144 Q29 140 26 125Z" fill="rgba(255,246,240,.075)" stroke="#fff0e7" stroke-width="4.3" stroke-linejoin="round"/>
      <g clip-path="url(#${clipId})">
        <rect x="8" y="${topY.toFixed(1)}" width="94" height="150" fill="url(#${gradId})"/>
        <ellipse cx="55" cy="${topY.toFixed(1)}" rx="46" ry="7.2" fill="${glow}" fill-opacity=".74"/>
        <path d="M10 ${(topY + 2).toFixed(1)} Q30 ${(topY - 4).toFixed(1)} 55 ${(topY + 1).toFixed(1)} T102 ${(topY + 1).toFixed(1)} L102 152 L10 152Z" fill="url(#${gradId})"/>
        <ellipse cx="55" cy="${(topY + 1.5).toFixed(1)}" rx="45" ry="6.5" fill="${glow}" fill-opacity=".5"/>
        ${bubbles}
        <path d="M26 ${(topY + 12).toFixed(1)} L35 122" stroke="#fff" stroke-width="4.2" stroke-linecap="round" opacity=".46"/>
        <path d="M88 36 L79 119" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".22"/>
        <ellipse cx="55" cy="139" rx="33" ry="7" fill="#090e14" opacity=".28"/>
      </g>
      <ellipse cx="55" cy="17" rx="45" ry="9.2" fill="rgba(12, 25, 32, .55)" stroke="#fff0e7" stroke-width="4.3"/>
      <ellipse cx="55" cy="17" rx="38" ry="6" fill="rgba(255,242,235,.12)" stroke="rgba(255,242,235,.35)" stroke-width="1"/>
      <path d="M42 147 Q55 151 68 147" fill="none" stroke="#fff0e7" stroke-width="3.4" stroke-linecap="round" opacity=".7"/>
      <path d="M92 51 l4 2M90 61 l4 2M88 71 l4 2M86 81 l4 2" fill="none" stroke="#fff3eb" stroke-width="1.5" stroke-linecap="round" opacity=".38"/>
    </svg>`;
  }
  function renderGlasses() {
    const run = engine.run; if (!run) return;
    const glassHtml = run.glasses.map((g, i) => {
      const selected = run.selected.includes(i);
      const targeting = !!ui.targeting;
      const revealed = g.revealed;
      const abv = g.abv;
      const inChoiceMode = run.phase === 'select' && run.selectionMode !== 'normal';
      let label = '选这杯';
      if (targeting) label = '点这杯';
      else if (run.selectionMode === 'pukey') label = selected ? '就喝这杯 · 转嫁' : '选这杯 · 转嫁';
      else if (run.selectionMode === 'double') {
        if (selected) label = run.playerIdx ? '你 · 双杯' : '你喝这杯';
        else label = run.selected.length >= 2 ? '点此换一杯' : '再选一杯';
      } else if (run.selectionMode === 'bell') { label = selected ? '你喝这杯' : '余下都归她'; }
      else if (run.selectionMode === 'smash') { label = selected ? '砸碎它！' : '选这杯砸碎'; }
      else if (selected) label = '就喝这杯';
      const cls = ['glass-choice', selected ? 'is-selected' : '', revealed ? 'is-revealed' : '', (targeting || inChoiceMode) ? 'is-targetable' : '', abv <= 0 && revealed ? 'is-water' : ''].filter(Boolean).join(' ');
      const badge = revealed ? `${abv > 0 ? '+' : ''}${abv}<small>°</small>` : '?';
      const known = revealed ? D.DRINKS[g.drinkId] : null;
      const kind = known ? `<span class="glass-kind">${esc(known.name)}</span>` : '';
      const aria = revealed ? `第 ${i + 1} 杯，${known ? known.name + '，' : ''}酒精度 ${abv}` : '一杯未知酒品与度数的酒';
      return `<button class="${cls}" data-glass-index="${i}" type="button" aria-label="${esc(aria)}">
        <span class="glass-flame">${ico('flame')}</span>
        <span class="glass-badge ${revealed ? '' : 'q'}">${badge}</span>
        <span class="glass-visual">${glassSVG(g, i)}</span>
        ${kind}
        <span class="glass-label">${esc(label)}</span>
      </button>`;
    }).join('');
    const cls = ['glasses-zone'];
    if (ui.pourAnim) cls.push('pouring', 'shuffling');
    dom.glassesZone.className = cls.join(' ');
    dom.glassesZone.innerHTML = glassHtml;
  }
  function renderHand(forceDeal = false) {
    const run = engine.run; if (!run) return;
    const hand = run.player.hand;
    const sig = hand.map((c) => `${c.uid}:${c.type}:${c.level || ''}:${c.ttl || ''}`).join('|') + '#' + run.phase + '#' + (ui.targeting ? ui.targeting.uid : '');
    const changed = sig !== ui.lastHandSig;
    ui.lastHandSig = sig;
    const deal = (forceDeal || ui.dealNext) && run.phase === 'select';
    if (ui.dealNext && deal) ui.dealNext = false;
    if (!hand.length) {
      dom.handZone.innerHTML = `<div class="hand-empty">${run.phase === 'offer' ? '—— 先定酒单，再亮手牌 ——' : '手牌空空如也……'}</div>`;
      return;
    }
    const n = hand.length;
    // Spread the fan across the 770px hand zone: cards overlap only as much as needed.
    const mx = clamp(Math.round((770 - n * 119) / (2 * n)), -36, -2);
    const rotStep = n >= 6 ? 3.1 : 4.1;
    let cards = '';
    hand.forEach((c, i) => {
      const info = engine.cardInfo(c);
      let usable = false, reason = '';
      if (run.phase === 'select') { const chk = engine.canUseCard(c); usable = chk.ok; reason = chk.reason || ''; }
      else reason = '现在不是出牌的时候';
      if (ui.busy) usable = false;
      const active = !!(ui.targeting && ui.targeting.uid === c.uid);
      const pass = !!info.passive;
      const bad = c.type === 'bad-buzz';
      const mid = (n - 1) / 2;
      const rot = ((i - mid) * rotStep).toFixed(2);
      const lift = (Math.pow(Math.abs(i - mid), 2) * 1.15).toFixed(1);
      const req = pass
        ? (bad ? `醉意 <b>+${info.level}</b> · ${info.ttl}回合` : `醉意 <b>−${info.level}</b> · ${info.ttl}回合`)
        : `醉意 ≥ <b>${info.req}</b>`;
      let lockText = '';
      if (!pass && run.phase === 'select') lockText = info.levelIndex < 0 ? '醉意不足' : '不可用';
      const cls = ['hand-card', usable ? '' : 'is-unusable', active ? 'is-active' : '', pass ? 'is-passive' : '', bad ? 'is-bad' : '', deal ? 'deal' : '', (!pass && run.phase === 'select' && info.levelIndex < 0) ? '' : ''].filter(Boolean).join(' ');
      const levelTxt = pass ? 'TEMP' : (info.levelIndex >= 0 ? info.levelLabel : 'LOCKED');
      const title = pass ? info.desc : (!usable && reason ? reason : info.desc + ' · ' + info.short);
      cards += `<button class="${cls}" type="button" data-uid="${c.uid}" title="${esc(title)}" aria-label="${esc(info.name)}，${esc(levelTxt)}，${esc(req.replace(/<[^>]+>/g, ''))}" style="--cc:${info.color};--ca:${info.accent};--rot:${rot}deg;--lift:${lift}px;--zi:${i + 1};--mx:${mx}px;--deal-delay:${(i * .055).toFixed(3)}s">
        <span class="card-shell">
          <span class="card-topline"><span>${pass ? 'PASSIVE' : 'SHOT TRICK'}</span><b>${esc(levelTxt)}</b></span>
          <span class="card-ornament"></span>
          <span class="card-glyph">${ico(info.glyph)}</span>
          <span class="card-name ${info.name.length >= 5 ? 'long' : ''}">${esc(info.name)}</span>
          <span class="card-req">${req}</span>
          <span class="card-lock">${esc(lockText)}</span>
        </span>
      </button>`;
    });
    dom.handZone.innerHTML = `<div class="hand-cards">${cards}</div>`;
  }
  function renderActionDock() {
    const run = engine.run; if (!run || !dom.actionDock) return;
    let html = '';
    if (run.phase === 'offer') {
      const info = engine.offerInfo();
      const cost = engine.getRerollCost();
      const canReroll = cost === 0 || engine.save.coins >= cost;
      html = `<button class="cta-btn" type="button" data-action="lock" ${ui.busy ? 'disabled' : ''}>
          <span class="cta-main">就是它了</span><span class="cta-sub">LOCK IN · 本杯筹码 +${info.reward}</span><span class="cta-arrow">→</span>
        </button>
        <div class="dock-row"><button class="dock-btn" type="button" data-action="reroll" ${(!canReroll || ui.busy) ? 'disabled' : ''}>${ico('cycle')} 更换酒单 <strong>${cost === 0 ? '免费' : cost + ' 枚'}</strong></button></div>
        <div class="dock-hint">${cost === 0 ? '<b>本回合首次更换免费</b> · 看清度数再决定' : `已更换 ${run.paidRerolls} 次 · 越换越贵哦`}</div>`;
    } else if (run.phase === 'select') {
      const mode = run.selectionMode;
      const needCount = mode === 'double' ? 2 : 1;
      let main = '一决胜负', sub = 'MAKE YOUR CHOICE', ok = run.selected.length === needCount;
      if (mode === 'double') { main = '双杯双饮'; sub = 'YOU DRINK TWO · 两杯都归你'; }
      else if (mode === 'bell') { main = '摇响魔钟'; sub = 'BELL OF CONFUSION · 余下两杯归她'; }
      else if (mode === 'smash') { main = '砸碎这杯'; sub = 'BREAK THE GLASS · 这回合你不喝'; }
      else if (mode === 'pukey') { main = '干杯 · 转嫁'; sub = 'PUKEY KISS · 本回合醉意全归她'; }
      let hint = run.selected.length === needCount ? '按 <span class="kbd">Enter</span> 也可以确认' : (mode === 'double' ? `已选 ${run.selected.length}/2 杯` : '点击一杯酒，或按 1 / 2 / 3');
      if (ui.targeting) hint = '<b>选择目标</b> · 点击一杯酒 · <span class="kbd">Esc</span> 取消';
      html = `<button class="cta-btn ${mode === 'smash' ? 'secondary' : ''}" type="button" data-action="confirm" ${(!ok || ui.busy || ui.targeting) ? 'disabled' : ''}>
          <span class="cta-main">${main}</span><span class="cta-sub">${sub}</span><span class="cta-arrow">→</span>
        </button>
        <div class="dock-row">
          <button class="dock-btn" type="button" data-action="clear" ${(run.selected.length === 0 || ui.busy) ? 'disabled' : ''}>${ico('close')} 重选</button>
          <button class="dock-btn" type="button" data-action="help" ${ui.busy ? 'disabled' : ''}>${ico('book')} 规则</button>
        </div>
        <div class="dock-hint">${hint}</div>`;
    } else {
      html = `<button class="cta-btn" type="button" disabled><span class="cta-main">……</span><span class="cta-sub">THE NIGHT GOES ON</span></button>
        <div class="dock-row"><button class="dock-btn" disabled>${ico('sparkles')} 酒液正在滑过喉咙</button></div>
        <div class="dock-hint">别急，亲爱的，这一杯很快就见分晓。</div>`;
    }
    dom.actionDock.innerHTML = html;
  }
  function updateInspect() {
    if (!dom.inspectPanel) return;
    const run = engine.run;
    if (!run) return;
    let uid = ui.hoverUid;
    if (!uid && ui.targeting) uid = ui.targeting.uid;
    let card = uid ? run.player.hand.find((c) => c.uid === uid) : null;
    if (card) {
      const info = engine.cardInfo(card);
      dom.inspectPanel.style.setProperty('--ic', info.color);
      const pass = !!info.passive;
      let meta = '';
      if (pass) {
        meta += `<span class="inspect-pill ok">剩余 ${info.ttl} 回合</span><span class="inspect-pill">临时牌 · 不占手牌上限</span>`;
      } else {
        const usableNow = info.levelIndex >= 0;
        meta += `<span class="inspect-pill ${usableNow ? 'ok' : 'bad'}">${usableNow ? `当前结算 · ${info.levelLabel}` : `醉意不足 · 需 ${info.req}`}</span>`;
        if (info.tax > 0) meta += `<span class="inspect-pill bad">诡税 −${info.tax}</span>`;
        if (engine.ruleActive('limit') && run.limitType && card.type !== run.limitType) {
          const lim = D.CARD_TYPES[run.limitType];
          meta += `<span class="inspect-pill bad">限制：本回合只许用「${esc(lim ? lim.name : run.limitType)}」</span>`;
        }
        if (run.phase === 'select' && usableNow) {
          const chk = engine.canUseCard(card);
          if (!chk.ok) meta += `<span class="inspect-pill bad">${esc(chk.reason)}</span>`;
        }
        if (!ui.targeting) meta += `<span class="inspect-pill">${esc(info.en)}</span>`;
        if (ui.targeting && ui.targeting.uid === card.uid) meta += `<span class="inspect-pill ok">选择目标中…</span>`;
      }
      dom.inspectPanel.innerHTML = `<div class="inspect-kicker">${pass ? 'TEMPORARY CARD · 临时牌' : 'SHOT TRICK · 酒诡'}</div>
        <div class="inspect-title">${esc(info.name)} <small>${esc(info.levelLabel || '')}</small></div>
        <p class="inspect-desc">${esc(info.desc)}</p>
        <div class="inspect-meta">${meta}</div>`;
      return;
    }
    dom.inspectPanel.style.removeProperty('--ic');
    const helper = defaultInspect(run);
    dom.inspectPanel.innerHTML = helper;
  }
  function defaultInspect(run) {
    if (run.phase === 'offer') {
      return `<div class="inspect-kicker">STEP 01 · 定酒单</div>
        <div class="inspect-title">先看三瓶酒</div>
        <p class="inspect-desc">度数已经明牌，但洗杯之后，你不知道哪个度数住在哪只杯子里。选一组满意的，或免费换一批。</p>
        <div class="inspect-meta"><span class="inspect-pill ok">首换免费</span><span class="inspect-pill">洗后隐藏</span><span class="inspect-pill">悬停手牌可预览</span></div>`;
    }
    if (run.phase === 'select') {
      return `<div class="inspect-kicker">STEP 02 · 出酒诡</div>
        <div class="inspect-title">越醉，牌越狠</div>
        <p class="inspect-desc">点击手牌查看并打出酒诡。先查验、祝福，再用立即选杯的牌；选好后点右侧按钮干杯。</p>
        <div class="inspect-meta"><span class="inspect-pill ok">门槛不是消耗</span><span class="inspect-pill">正好到上限也会输</span><span class="inspect-pill">悬停手牌看详情</span></div>`;
    }
    return `<div class="inspect-kicker">THE NIGHT GOES ON</div><div class="inspect-title">这一杯已见分晓</div><p class="inspect-desc">${run.phase === 'transition' ? '新抽到的酒诡正在整理，请稍候……' : '酒桌已经收拾干净，等下一轮开席。'}</p>`;
  }
  function buildHeroArt(el, variant) {
    if (!el) return;
    el.classList.add('hero-art', variant === 'title' ? 'title-hero' : 'game-hero');
    if (variant === 'title') {
      el.innerHTML = `<img class="hero-img title-full" data-expr="title-full" src="assets/characters/full_wave.png" alt="鲸汐·米露 · 站在万魔殿门前挥手迎接" draggable="false" fetchpriority="high">`;
      return;
    }
    el.innerHTML = HERO_EXPRESSIONS.map((e, i) => `<img class="hero-img" data-expr="${e.id}" src="${e.src}" alt="${esc(e.alt)}" draggable="false" decoding="async"${i === 0 ? ' fetchpriority="high"' : ''}>`).join('');
  }
  function autoMood(run) {
    if (!run) return 'smug';
    if (run.phase === 'result') {
      const o = run.lastResult && run.lastResult.outcome;
      return o === 'win' ? 'cry' : o === 'loss' ? 'laugh' : o === 'draw' ? 'shock' : 'smug';
    }
    const pR = run.player.max ? run.player.int / run.player.max : 1;
    const fR = run.femme.max ? run.femme.int / run.femme.max : 0;
    // 随醉意逐级变化：从容 → 坏笑 → 脸红微醺 → 醉到揉眼睛；玩家快撑不住时她会得意大笑。
    if (fR >= 0.82) return 'cry';
    if (fR >= 0.6) return 'drunk';
    if (fR >= 0.38) return 'grin';
    if (pR >= 0.72) return 'laugh';
    return 'smug';
  }
  function refreshMood() {
    const hero = dom.hero; if (!hero) return;
    const mood = ui.moodOverride || autoMood(engine.run);
    hero.dataset.mood = mood;
    hero.classList.toggle('is-blushing', mood === 'drunk' || mood === 'cry' || mood === 'grin');
    const wrap = hero.parentElement;
    if (wrap) wrap.classList.toggle('drunk-wobble', (mood === 'drunk' || mood === 'cry') && !reduced());
    if (engine.run && ui.scene === 'game') {
      const p = engine.run.player, f = engine.run.femme;
      const pR = p.max > 0 ? p.int / p.max : 0, fR = f.max > 0 ? f.int / f.max : 0;
      const heat = Math.max(pR, fR, (mood === 'drunk' || mood === 'cry' || mood === 'grin') ? 0.72 : 0);
      audio.setHeat(clamp(heat, 0, 1));
    } else audio.setHeat(0);
  }
  function setMoodTemp(mood) { ui.moodOverride = mood; if (dom.hero) dom.hero.dataset.mood = mood; }
  function clearMoodTemp() { ui.moodOverride = null; refreshMood(); }
  function glassCenter(i) {
    return { x: 530 + 544 * ((i + 0.5) / 3), y: 624 };
  }
  function playerFloatPos() { return { x: 192, y: 330 }; }
  function femmeFloatPos() { return { x: 1406, y: 330 }; }

  // ---------------------------------------------------------------------------
  //  Global event bindings (persistent)
  // ---------------------------------------------------------------------------
  function bindEvents() {
    window.addEventListener('resize', fitStage);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerdown', () => { try { ensureAudio(); } catch (_) { /* ignore */ } }, { once: true });
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) audio.stopMusic();
      else if (engine.save.settings.music) audio.startMusic(audio.trackIndex);
    });
    // Title
    dom.titlePrimary.addEventListener('click', onTitlePrimary);
    dom.titleSecondary.addEventListener('click', onTitleSecondary);
    dom.titleCollection.addEventListener('click', () => { ensureAudio(); sfx('open'); openGallery('drinks'); });
    dom.titleHelp.addEventListener('click', () => { ensureAudio(); sfx('open'); openHelp(); });
    dom.titleSettings.addEventListener('click', () => { ensureAudio(); sfx('open'); openSettings(); });
    dom.titleMusic.addEventListener('click', () => { ensureAudio(); const tr = setTrack(audio.trackIndex + 1); sfx('coin'); toast(`唱片已换：${tr.name} · ${tr.sub}`, 'rule', 2000); });
    // Topbar
    $('#btn-help').addEventListener('click', () => { sfx('open'); openHelp(); });
    $('#btn-collection').addEventListener('click', () => { sfx('open'); openGallery('drinks'); });
    dom.btnMusic.addEventListener('click', () => ensureAudio() || toggleMusic());
    $('#btn-menu').addEventListener('click', () => { sfx('open'); openPauseMenu(); });
    // Hand zone delegation
    dom.handZone.addEventListener('click', (e) => {
      const cardEl = e.target.closest('.hand-card'); if (!cardEl) return;
      onHandCardClick(cardEl.dataset.uid);
    });
    dom.handZone.addEventListener('mouseover', (e) => {
      const cardEl = e.target.closest('.hand-card'); if (!cardEl) return;
      if (ui.hoverUid !== cardEl.dataset.uid) { ui.hoverUid = cardEl.dataset.uid; sfx('hover-card'); updateInspect(); }
    });
    dom.handZone.addEventListener('mouseleave', () => { if (ui.hoverUid) { ui.hoverUid = null; updateInspect(); } });
    dom.glassesZone.addEventListener('click', (e) => {
      const g = e.target.closest('.glass-choice'); if (!g) return;
      onGlassClick(Number(g.dataset.glassIndex));
    });
    dom.glassesZone.addEventListener('mouseover', (e) => {
      const g = e.target.closest('.glass-choice'); if (g) sfx('hover-glass');
    });
    dom.actionDock.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]'); if (!btn || btn.disabled) return;
      onDockAction(btn.dataset.action);
    });
    dom.exploreRoot.addEventListener('click', onExploreClick);
    dom.resultRoot.addEventListener('click', onResultClick);
    dom.endingRoot.addEventListener('click', onEndingClick);
    // Fonts loading can trigger animation replays harmlessly; nothing else needed here.
  }

  // ---------------------------------------------------------------------------
  //  Keyboard
  // ---------------------------------------------------------------------------
  function onKeyDown(e) {
    const tag = (e.target && e.target.tagName) || '';
    if (ui.modal) {
      if (e.key === 'Tab') { trapModalFocus(e); return; }
      if (ui.modal.kind === 'vn') {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (ui.vnNext) ui.vnNext(); }
        else if (e.key === 'Escape') { if (ui.vnSkip) ui.vnSkip(); }
      } else if (e.key === 'Escape' && ui.modal.dismissible) { sfx('back'); closeModal(); }
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (ui.endingOpen) return;
    if (ui.scene === 'game') {
      if (e.key === 'Escape') {
        if (ui.targeting) { ui.targeting = null; sfx('cancel'); renderGame(); updateInspect(); }
        else if (!ui.busy && engine.run && engine.run.phase === 'select' && ['normal', 'pukey'].includes(engine.run.selectionMode) && engine.run.selected.length) { engine.clearSelection(); sfx('cancel'); renderGame(); }
        else if (!ui.busy) { sfx('open'); openPauseMenu(); }
        return;
      }
      if (ui.busy) return;
      if (e.key === 'Enter') { e.preventDefault(); onDockAction(engine.run && engine.run.phase === 'select' ? 'confirm' : engine.run && engine.run.phase === 'offer' ? 'lock' : 'noop'); }
      else if (['1', '2', '3'].includes(e.key)) onGlassClick(Number(e.key) - 1);
      else if (e.key === 'h' || e.key === 'H') openHelp();
      else if (e.key === 'm' || e.key === 'M') { ensureAudio(); toggleMusic(); }
    } else if (ui.scene === 'title') {
      if (e.key === 'Enter') onTitlePrimary();
      else if (e.key === 'h' || e.key === 'H') openHelp();
      else if (e.key === 'm' || e.key === 'M') { ensureAudio(); toggleMusic(); }
    } else if (ui.scene === 'explore') {
      if (e.key === 'h' || e.key === 'H') openHelp();
      else if (e.key === 'm' || e.key === 'M') { ensureAudio(); toggleMusic(); }
    }
  }

  // ---------------------------------------------------------------------------
  //  Playing cards / selecting glasses
  // ---------------------------------------------------------------------------
  function bumpHud(which) {
    const el = which === 'player' ? dom.playerHud : dom.femmeHud;
    if (!el) return;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    const v = el.querySelector('.hud-value'); if (v) { v.classList.remove('pop'); void v.offsetWidth; v.classList.add('pop'); }
    setTimeout(() => el.classList.remove('bump'), pace(460));
  }
  function jiggleCard(uid) {
    const el = dom.handZone.querySelector(`[data-uid="${uid}"]`); if (!el) return;
    el.style.animation = 'smallShake .28s ease';
    setTimeout(() => { if (el) el.style.animation = ''; }, pace(320));
  }
  function onHandCardClick(uid) {
    if (ui.busy || !engine.run) return;
    if (engine.run.phase !== 'select') { sfx('deny'); toast('先定下酒单，再出千。', 'info', 1500); return; }
    const card = engine.run.player.hand.find((c) => c.uid === uid); if (!card) return;
    const info = engine.cardInfo(card);
    if (info.passive) { sfx('hover'); ui.hoverUid = uid; updateInspect(); return; }
    if (ui.targeting && ui.targeting.uid === uid) { ui.targeting = null; sfx('cancel'); renderGame(); updateInspect(); return; }
    ui.targeting = null;
    const chk = engine.canUseCard(card);
    if (!chk.ok) { sfx('deny'); jiggleCard(uid); toast(esc(chk.reason), 'warn', 2000); updateInspect(); return; }
    const res = engine.playCard(uid);
    if (!res.ok) { sfx('deny'); jiggleCard(uid); toast(esc(res.reason), 'warn', 2000); return; }
    if (res.needs === 'target') {
      ui.targeting = { uid, type: card.type }; ui.hoverUid = null; sfx('select');
      renderGame(); updateInspect();
      return;
    }
    if (res.needs === 'coin') {
      ui.targeting = { uid, type: 'heaven-or-hell' }; ui.hoverUid = null; sfx('select');
      renderGame(); updateInspect();
      return;
    }
    ui.targeting = null; ui.hoverUid = null; ui.lastHandSig = null;
    if (res.needs === 'selection') {
      const names = { 'double-fist': '双杯双饮', 'bell-of-confusion': '错乱之钟', 'breakthrough': '碎杯破局', 'pukey-kiss': '呕吐之吻' };
      if (res.pukey) {
        sfx('magic'); setMoodTemp('grin');
        setSpeech(engine.getDialogue('kiss'));
        toast('「呕吐之吻」生效 · 选一杯酒，本回合得到的醉意将全部转嫁给她。', 'good', 3100);
      } else if (res.mode === 'double') {
        sfx('card'); setSpeech(engine.getDialogue('double')); toast('「双杯双饮」· 选择两杯酒给自己；剩下的一杯才归她。', 'info', 2700);
      } else if (res.mode === 'bell') {
        sfx('bell'); setSpeech(engine.getDialogue('bell')); toast('「错乱之钟」· 选一杯给自己；钟声响起，剩下两杯都归她。', 'info', 3000);
      } else if (res.mode === 'smash') {
        sfx('card'); setSpeech(engine.getDialogue('smash')); toast(`「碎杯破局」· 选一杯砸碎${res.extraChecks ? `；下次抽牌额外获得 ${res.extraChecks} 张查验` : ''}。`, 'info', 3000);
      }
      renderGame(); updateInspect(); refreshMood();
      return;
    }
    if (res.needs === 'ending') { playCoolOffEnding(res).catch(console.error); return; }
    if (res.needs === 'none') {
      ui.lastHandSig = null;
      if (res.kind === 'cool-off') {
        sfx('ice'); flashScreen('#b5edff'); shakeStage('soft');
        fx.burst(195, 175, { count: 20, colors: ['#c5f4ff', '#7bdcff', '#fff'], kinds: ['shard', 'spark'], speed: 250, gravity: 350, size: 7 });
        fx.text(195, 292, `醉意 −${res.event.intBefore - res.event.intAfter}`, { color: '#a9edff', size: 34 });
        fx.text(195, 334, `上限 −${res.event.maxBefore - res.event.maxAfter}`, { color: '#b4f3ff', size: 28, delay: .22 });
        toast(`冰锥刺下 · 醉意 −${res.event.intBefore - res.event.intAfter}，醉意上限永久 −${res.event.maxBefore - res.event.maxAfter}（跨局保留）。`, 'info', 3200);
        if (res.event.maxAfter > 0 && res.event.maxAfter <= 6) toast(`寒意已经钻进骨头……上限只剩 ${res.event.maxAfter}，降到 0 就会「自污」。`, 'warn', 3500);
        renderGame(); updateInspect();
        setSpeech(engine.getDialogue('cool'));
      } else if (res.kind === 'doping') {
        sfx('card'); renderGame(); updateInspect();
        toast(`「兴奋剂」· 已生成 ${res.createdCount} 张「恶魔之肝 Lv.${res.liverLevel}」，接下来每次饮酒醉意 −${res.liverLevel}。`, res.createdCount ? 'good' : 'info', 3200);
        setSpeech(engine.getDialogue('doping'));
      } else if (res.kind === 'resetting-shot') {
        sfx('magic'); flashScreen('#b5ffe4');
        toast(`「重置一饮」· ${res.replaced} 张手牌已换成新的命运${res.addedCheck ? '，额外获得 1 张「查验」' : ''}。`, 'good', 3100);
        renderGame(); updateInspect();
        setSpeech(engine.getDialogue('resetting'));
      } else { renderGame(); updateInspect(); }
      refreshMood();
    }
  }
  async function onGlassClick(index) {
    if (ui.busy || !engine.run || engine.run.phase !== 'select') return;
    const g = engine.run.glasses[index]; if (!g) return;
    if (ui.targeting) {
      const { uid, type } = ui.targeting;
      if (type === 'heaven-or-hell') {
        startCoinGameWithTarget(uid, index).catch(console.error);
        return;
      }
      const res = engine.applyTargetedCard(uid, index);
      if (!res.ok) { sfx('deny'); toast(esc(res.reason), 'warn', 2200); return; }
      ui.targeting = null; ui.hoverUid = null; ui.lastHandSig = null;
      const c = glassCenter(index);
      if (res.kind === 'check') {
        sfx('fire'); flashScreen('#ffe4c1');
        res.revealed.forEach((gi, k) => {
          const p = glassCenter(gi); const gp = engine.run.glasses[gi];
          fx.burst(p.x, p.y - 58, { count: 15, colors: ['#ffe08a', '#ff9a5f', '#fff5c7'], kinds: ['spark', 'flame'], speed: 210, gravity: -70, size: 6 });
          fx.text(p.x, p.y - 54, `${gp.abv > 0 ? '+' : ''}${gp.abv}°`, { color: gp.abv < 0 ? '#9deeff' : '#ffe19c', size: 42, delay: k * .1 });
        });
        const seenNow = res.revealed.map((gi) => {
          const gp = engine.run.glasses[gi]; const d = D.DRINKS[gp.drinkId];
          return `第 ${gi + 1} 杯「${d.name}」${gp.abv > 0 ? '+' : ''}${gp.abv}°`;
        }).filter(Boolean);
        if (seenNow.length) toast(`查验 · ${seenNow.join(' · ')}${res.extra ? ' · 火焰多照亮了一只杯子' : ''}`, 'good', res.extra ? 3000 : 2400);
        setSpeech(engine.getDialogue(res.extra ? 'checkExtra' : 'check'));
      } else if (res.kind === 'demons-blessing') {
        sfx('magic'); flashScreen('#ffe6a9');
        fx.burst(c.x, c.y - 38, { count: 26, colors: ['#ffe37f', '#ff9b5d', '#fff0c2'], kinds: ['star', 'spark', 'heart'], speed: 300, gravity: 150, size: 8 });
        fx.text(c.x, c.y - 56, `${res.before}° → ${res.after}°`, { color: res.after < 0 ? '#9deeff' : '#ffe38d', size: 39 });
        if (res.reached99) { sfx('overkill'); toast('<b>99°！</b> 连米露都倒吸了一口凉气。“这、这一杯，连深海都不敢接啦！”', 'coin', 3500); }
        setSpeech(engine.getDialogue(res.after < 0 ? 'blessWater' : 'blessing'));
      }
      renderGame(); updateInspect(); refreshMood();
      return;
    }
    const sel = engine.selectGlass(index);
    if (!sel.ok) return;
    sfx(engine.run.selected.includes(index) ? 'select' : 'cancel'); ui.hoverUid = null;
    renderGame(); updateInspect();
  }
  function onDockAction(action) {
    if (ui.busy) return;
    if (action === 'help') { sfx('open'); openHelp(); return; }
    if (action === 'reroll') { rerollOfferFlow(); return; }
    if (action === 'lock') { lockOfferFlow().catch(console.error); return; }
    if (action === 'confirm') { confirmSelectionFlow().catch(console.error); return; }
    if (action === 'clear') {
      if (ui.targeting) { ui.targeting = null; sfx('cancel'); renderGame(); updateInspect(); }
      else if (engine.run && engine.run.selected.length) { engine.clearSelection(); sfx('cancel'); renderGame(); updateInspect(); }
    }
  }
  function rerollOfferFlow() {
    if (ui.busy || !engine.run) return;
    const res = engine.rerollOffer();
    if (!res.ok) { sfx('deny'); toast(esc(res.reason), 'warn', 2200); return; }
    if (res.free) sfx('magic'); else { sfx('coin'); fx.coinBurst(1320, 50, 6); }
    ui.lastHandSig = null; renderGame(); updateInspect();
    if (res.free) toast('换了一批新酒 · 本回合首次更换免费', 'good', 1900);
    else toast(`换了一批新酒 · 支付 ${res.cost} 枚筹码`, 'coin', 2000);
    setSpeech(engine.getDialogue('reroll'));
  }
  async function lockOfferFlow() {
    if (ui.busy || !engine.run || engine.run.phase !== 'offer') return;
    const epoch = ui.flowEpoch;
    const res = engine.lockOffer();
    if (!res.ok) { sfx('deny'); toast(esc(res.reason), 'warn'); return; }
    ui.targeting = null; ui.hoverUid = null; setBusy(true);
    ui.pourAnim = true; ui.dealNext = true; ui.lastHandSig = null;
    renderGame();
    sfx('pour'); setTimeout(() => sfx('clink-small'), pace(280)); setTimeout(() => sfx('clink-small'), pace(720));
    setTimeout(() => sfx('swoosh'), pace(120));
    fx.coinBurst(1320, 48, 7);
    toast(`酒单锁定 · 本杯筹码 +${res.reward} 已到手`, 'coin', 2200);
    await sleep(reduced() ? 60 : 1100);
    if (epoch !== ui.flowEpoch) return;
    ui.pourAnim = false; ui.lastHandSig = null;
    setBusy(false);
    renderGame(); updateInspect(); refreshMood();
    sayRoundStart();
  }
  async function confirmSelectionFlow() {
    if (ui.busy || !engine.run || engine.run.phase !== 'select' || ui.targeting) return;
    const epoch = ui.flowEpoch;
    const res = engine.resolveRound();
    if (!res.ok) { sfx('deny'); toast(esc(res.reason), 'warn', 2000); return; }
    sfx('confirm'); ui.targeting = null; ui.hoverUid = null; ui.lastHandSig = null;
    setBusy(true);
    dom.stage.classList.add('is-resolving');
    try {
      await animateResolution(res);
    } catch (err) {
      console.error('resolution animation error', err);
    }
    if (epoch !== ui.flowEpoch) return;
    resetResolutionUI();
    await handleResolutionEnd(res, epoch);
  }
  function waapi(el, frames, opts) {
    if (!el || !el.animate || reduced()) return Promise.resolve();
    try { return el.animate(frames, opts).finished.catch(() => {}); } catch (_) { return Promise.resolve(); }
  }
  function signedDelta(n) { return `${n > 0 ? '+' : ''}${n}`; }
  function resetResolutionUI() {
    if (dom.stage) dom.stage.classList.remove('is-resolving');
    const layer = dom.resolutionLayer; if (!layer) return;
    layer.classList.remove('is-on');
    layer.innerHTML = '';
    delete layer.dataset.outcome;
  }
  function ledgerDrinkRow(idx) {
    const g = engine.run.glasses[idx];
    const d = D.DRINKS[g.drinkId] || D.DRINKS.hellmouth;
    return `<div class="res-drink" style="--liq:${d.liquid};--deep:${d.deep}">
      <span class="res-cup">${ico('goblet')}</span>
      <span class="res-drink-main"><em>第 ${idx + 1} 杯</em><strong>${esc(d.name)}</strong></span>
      <span class="res-abv">${signedDelta(g.abv)}°</span>
    </div>`;
  }
  function roundXpState(res) {
    const before = res.before || {}, after = res.after || {};
    const startLevel = Math.max(1, Number(before.level) || 1);
    const endLevel = Math.max(startLevel, Number(after.level) || startLevel);
    const startXp = Math.max(0, Number(before.xp) || 0);
    const endXp = Math.max(0, Number(after.xp) || 0);
    const levels = [];
    for (let lv = startLevel; lv <= endLevel; lv++) {
      const need = lv >= 20 ? 0 : (D.LEVEL_XP_TO_NEXT[lv - 1] || 1);
      const from = lv === startLevel ? startXp : 0;
      const to = lv < endLevel ? need : (lv >= 20 ? 0 : endXp);
      const pct = (n) => need ? Math.max(0, Math.min(100, n / need * 100)) : 100;
      levels.push({ level: lv, need, from, to, fromPct: pct(from), toPct: pct(to) });
    }
    return {
      startLevel, endLevel, startXp, endXp,
      gained: Math.max(0, Number(res.xpGained) || 0),
      levels, leveled: endLevel > startLevel, max: endLevel >= 20,
    };
  }
  function roundXpHTML(res) {
    const s = roundXpState(res), first = s.levels[0];
    const fmt = (v, need) => need ? `${v} / ${need}` : 'MAX';
    const upText = `LEVEL UP${s.leveled ? ` · LV.${s.endLevel}` : ''}`;
    const upBadge = s.leveled ? `<span class="res-xp-up" aria-live="polite">${upText}</span>` : '';
    const initial = `Lv.${s.startLevel} · EXP ${fmt(s.startXp, first.need)} · 本轮 +${s.gained} EXP${s.leveled ? ` → Lv.${s.endLevel}` : ''}`;
    return `<div class="res-xp" id="res-xp" role="group" aria-label="本轮等级经验提升" data-level-from="${s.startLevel}" data-level-to="${s.endLevel}" data-xp-gained="${s.gained}">
      <div class="res-xp-head">
        <span class="res-xp-kicker">LEVEL PROGRESS · 本轮成长</span>
        <span class="res-xp-gain">EXP <b>+${s.gained}</b></span>
        ${upBadge}
      </div>
      <div class="res-xp-row">
        <span class="res-xp-level"><span class="res-xp-lv-now">LV.<b>${s.startLevel}</b></span></span>
        <div class="res-xp-track" id="res-xp-track" role="progressbar" aria-label="本轮等级经验进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(first.fromPct)}" aria-valuetext="${esc(initial)}">
          <div class="res-xp-fill" id="res-xp-fill" style="width:${first.fromPct.toFixed(2)}%"></div>
        </div>
        <span class="res-xp-count" id="res-xp-count">${fmt(s.startXp, first.need)}</span>
      </div>
    </div>`;
  }
  function animateRoundXp(res) {
    const wrap = document.getElementById('res-xp'); if (!wrap) return;
    const s = roundXpState(res), stages = s.levels;
    const fill = document.getElementById('res-xp-fill');
    const track = document.getElementById('res-xp-track');
    const count = document.getElementById('res-xp-count');
    const levelNow = wrap.querySelector('.res-xp-lv-now');
    const last = stages[stages.length - 1];
    const finalText = `Lv.${s.startLevel}${s.leveled ? ` → Lv.${s.endLevel}` : ''} · EXP ${last.need ? `${last.to} / ${last.need}` : 'MAX'} · 本轮 +${s.gained} EXP`;
    if (reduced()) {
      fill.style.transitionDuration = '0ms';
      fill.style.width = `${last.toPct.toFixed(2)}%`;
      track.setAttribute('aria-valuenow', String(Math.round(last.toPct)));
      track.setAttribute('aria-valuetext', finalText);
      count.textContent = last.need ? `${last.to} / ${last.need}` : 'MAX';
      levelNow.innerHTML = `LV.<b>${last.level}</b>`;
      if (s.leveled) wrap.classList.add('is-levelup');
      wrap.classList.add('is-done');
      return;
    }
    let index = 0;
    const runStage = () => {
      if (!wrap.isConnected) return;
      const st = stages[index];
      const duration = pace(Math.max(300, Math.min(760, 1450 / stages.length)));
      fill.style.transitionDuration = `${duration}ms`;
      requestAnimationFrame(() => {
        if (!wrap.isConnected) return;
        fill.style.width = `${st.toPct.toFixed(2)}%`;
        track.setAttribute('aria-valuenow', String(Math.round(st.toPct)));
      });
      setTimeout(() => {
        if (!wrap.isConnected) return;
        count.textContent = st.need ? `${st.to} / ${st.need}` : 'MAX';
        if (index < stages.length - 1) {
          index += 1;
          const ns = stages[index];
          wrap.classList.add('is-levelup');
          levelNow.innerHTML = `LV.<b>${ns.level}</b>`;
          fill.style.transitionDuration = '0ms';
          fill.style.width = '0%';
          track.setAttribute('aria-valuenow', '0');
          count.textContent = ns.need ? `0 / ${ns.need}` : 'MAX';
          void fill.offsetWidth;
          runStage();
        } else {
          track.setAttribute('aria-valuetext', finalText);
          wrap.classList.add('is-done');
          if (s.leveled) wrap.classList.add('is-levelup');
        }
      }, duration + 30);
    };
    fill.style.transitionDuration = '0ms';
    fill.style.width = `${stages[0].fromPct.toFixed(2)}%`;
    count.textContent = stages[0].need ? `${stages[0].from} / ${stages[0].need}` : 'MAX';
    requestAnimationFrame(() => { if (wrap.isConnected) setTimeout(runStage, 60); });
  }
  function showResolutionLedger(res) {
    const layer = dom.resolutionLayer; if (!layer) return;
    const run = engine.run;
    const playerRows = res.playerIdx.length
      ? res.playerIdx.map(ledgerDrinkRow).join('')
      : `<div class="res-drink res-none"><span class="res-cup">${ico('brokenGlass')}</span><span class="res-drink-main"><em>本轮休战</em><strong>${res.smashedIdx !== null ? '砸碎了第 ' + (res.smashedIdx + 1) + ' 杯' : '没有入口'}</strong></span><span class="res-abv">0°</span></div>`;
    const femmeRows = res.femmeIdx.length
      ? res.femmeIdx.map(ledgerDrinkRow).join('')
      : `<div class="res-drink res-none"><span class="res-cup">${ico('goblet')}</span><span class="res-drink-main"><em>轮空</em><strong>这轮没喝到</strong></span><span class="res-abv">0°</span></div>`;
    const left = [];
    for (const idx of res.unusedIdx) {
      const g = run.glasses[idx]; const d = D.DRINKS[g.drinkId] || {};
      left.push(`第 ${idx + 1} 杯 · ${esc(d.name || '未知之酒')} <small>${signedDelta(g.abv)}°</small> 留在了桌上`);
    }
    if (res.smashedIdx !== null) {
      const g = run.glasses[res.smashedIdx]; const d = D.DRINKS[g.drinkId] || {};
      left.push(`第 ${res.smashedIdx + 1} 杯 · ${esc(d.name || '未知之酒')} 被砸碎了`);
    }
    const leftover = left.length ? left.join('<i>·</i>') : '三杯都有了下落，一滴不剩。';
    const marks = [];
    if (res.redirected) marks.push(`呕吐之吻 · 醉意 ${signedDelta(res.redirected)} 转嫁给米露`);
    if (res.bellFailed) marks.push('错乱之钟 · 哑火');
    if (res.bellSuccess) marks.push('错乱之钟 · 两杯全部归她');
    if (res.halving) marks.push('双杯双饮 · 酒量减半');
    if (res.decree && res.femmeIdx.length) marks.push('恶魔敕令 · 反向生效');
    if (res.lastCallSaved) marks.push('最后点单 · 米露被拉回上限 −6');
    if (res.femmeBlessingPenalty > 0) marks.push(`米露的祝福 · 你的上限 −${res.femmeBlessingPenalty}`);
    if (res.badBuzz > 0) marks.push(`烂醉 · 醉意 +${res.badBuzz}`);
    if (res.liver > 0) marks.push(`护肝 · 醉意 −${res.liver}`);
    const markHtml = marks.slice(0, 4).map((m) => `<span>${esc(m)}</span>`).join('');
    const outcomeText = res.outcome === 'win' ? '你赢了 · 她吐了' : res.outcome === 'loss' ? '你输了 · 这局翻篇' : res.outcome === 'draw' ? '平局 · 再开一轮' : '下一轮 · 继续入席';
    const pScore = res.redirected ? `入口 · 醉意 ${signedDelta(res.redirected)} → 米露` : `醉意 ${signedDelta(res.playerGain)}`;
    layer.dataset.outcome = res.outcome;
    layer.innerHTML = `<div class="resolution-ledger">
      <div class="res-top">
        <span class="res-kicker">ROUND ${run.round} · WHO DRANK WHAT</span>
        <strong class="res-title">这轮，谁喝了哪杯？</strong>
        <span class="res-outcome">${esc(outcomeText)}</span>
      </div>
      ${roundXpHTML(res)}
      <div class="res-main">
        <div class="res-side res-side-player">
          <div class="res-side-head"><span class="res-owner"><b>YOU</b> 你喝了</span><span class="res-score">${pScore}</span></div>
          <div class="res-drinks">${playerRows}</div>
        </div>
        <div class="res-mid" aria-hidden="true">${ico('arrowRight')}</div>
        <div class="res-side res-side-femme">
          <div class="res-side-head"><span class="res-owner"><b>MIRU</b> 米露喝了</span><span class="res-score">醉意 ${signedDelta(res.femmeDelta)}</span></div>
          <div class="res-drinks">${femmeRows}</div>
        </div>
      </div>
      <div class="res-foot">
        <div class="res-leftover">${leftover}</div>
        <div class="res-marks">${markHtml}</div>
      </div>
    </div>`;
    void layer.offsetWidth; layer.classList.add('is-on');
    animateRoundXp(res);
  }

  // ---------------------------------------------------------------------------
  //  Round resolution animation
  // ---------------------------------------------------------------------------
  function playerDrinkImpact(res) {
    if (!res || !res.playerIdx || !res.playerIdx.length || res.redirected) return;
    const before = res.before || {}, after = res.after || {};
    const runPlayer = engine.run && engine.run.player;
    const afterInt = Number.isFinite(after.playerInt) ? after.playerInt : (runPlayer ? runPlayer.int : 0);
    const afterMax = Number.isFinite(after.playerMax) ? after.playerMax : (runPlayer ? runPlayer.max : 0);
    const beforeInt = Number.isFinite(before.playerInt) ? before.playerInt : 0;
    const beforeMax = Number.isFinite(before.playerMax) ? before.playerMax : afterMax;
    const afterRatio = afterMax > 0 ? afterInt / afterMax : 0;
    const beforeRatio = beforeMax > 0 ? beforeInt / beforeMax : 0;
    const gain = Number(res.playerGain) || 0;
    const pp = playerFloatPos();
    if (gain < 0) {
      playerImpactLayer('105,226,255', 0.55, 980);
      if (!reduced() && fx) {
        fx.shockwave(pp.x, pp.y, { color: '#88e6ff', endRadius: 360, duration: 1.0, lineWidth: 4.5 });
        fx.burst(pp.x, pp.y + 18, { count: 14, colors: ['#c3f7ff', '#7ee5ff', '#fff'], kinds: ['bubble', 'spark'], speed: 230, gravity: 300, life: 1.35, size: 6.5 });
      }
      return;
    }
    if (!(gain > 0)) return;
    const crossedDanger = beforeRatio < 0.8 && afterRatio >= 0.8;
    let tier = 1;
    if (gain >= 5 || afterRatio >= 0.64) tier = 2;
    if (gain >= 8 || afterRatio >= 0.8 || crossedDanger) tier = 3;
    const palette = tier === 3
      ? ['255,91,71', '#ffb59b', '#ff7963']
      : tier === 2 ? ['255,162,94', '#ffd0a0', '#ffbb79'] : ['255,206,128', '#ffe6b5', '#ffd996'];
    playerImpactLayer(palette[0], tier === 3 ? 0.96 : tier === 2 ? 0.84 : 0.55, tier === 3 ? 1500 : tier === 2 ? 1200 : 900);
    if (!reduced() && fx) {
      fx.shockwave(pp.x, pp.y + 8, { color: palette[1], endRadius: tier === 3 ? 680 : tier === 2 ? 530 : 350, duration: tier === 3 ? 1.4 : tier === 2 ? 1.2 : 0.98, lineWidth: tier === 3 ? 7 : tier === 2 ? 5 : 4 });
      if (tier >= 2) fx.shockwave(pp.x, pp.y + 8, { color: palette[2], endRadius: tier === 3 ? 500 : 370, duration: tier === 3 ? 1.15 : 0.9, lineWidth: tier === 3 ? 3 : 2.5 });
      fx.burst(pp.x + 6, pp.y + 20, { count: tier === 3 ? 32 : tier === 2 ? 22 : 12, colors: [palette[1], palette[2], '#fff0d0'], kinds: ['bubble', 'spark', 'spark'], speed: tier === 3 ? 460 : tier === 2 ? 360 : 250, gravity: 560, life: 1.6, size: 6 + tier });
    }
    if (res.outcome === 'ongoing') {
      if (tier === 3) shakeStage('hard'); else if (tier === 2) shakeStage('medium'); else if (gain >= 2) shakeStage('soft');
    } else if (res.outcome === 'win' && !res.overkill && tier === 3) {
      shakeStage('hard');
    }
    if (crossedDanger) fx.text(pp.x, pp.y + 88, '醉意越过危险线', { color: '#ffb394', size: 27, delay: .28, life: 2.1 });
  }

  async function animateResolution(res) {
    const epoch = ui.flowEpoch;
    const run = engine.run;
    const glassEls = $$('.glass-choice', dom.glassesZone);
    if (dom.resolutionLayer) { dom.resolutionLayer.classList.remove('is-on'); dom.resolutionLayer.innerHTML = ''; }
    glassEls.forEach((el) => el.classList.add('is-disabled'));
    glassEls.forEach((el, i) => {
      const g = run.glasses[i];
      const label = el.querySelector('.glass-label'), badge = el.querySelector('.glass-badge');
      el.classList.remove('is-targetable', 'is-selected', 'is-unused', 'is-revealed');
      el.classList.add('is-revealed');
      if (badge) { badge.classList.remove('q'); badge.innerHTML = `${g.abv > 0 ? '+' : ''}${g.abv}<small>°</small>`; badge.classList.add('bump'); badge.style.animationDelay = `${i * 55}ms`; }
      if (g.consumer === 'unused') { el.classList.add('is-unused'); if (label) label.textContent = '留在桌上'; }
      else if (g.consumer === 'smashed') { el.classList.add('is-unused'); if (label) label.textContent = '砸碎！'; }
      else if (g.consumer === 'player') { el.classList.add('is-selected'); if (label) label.textContent = res.mode === 'double' ? '你 · 双杯' : (res.redirected ? '你 · 转嫁' : '你 · 喝掉'); }
      else if (g.consumer === 'femme') { el.classList.add('is-consumed-femme'); if (label) label.textContent = res.bellSuccess ? '米露 · 两杯' : '米露 · 喝掉'; }
    });
    [0, 70, 140].forEach((d) => setTimeout(() => sfx('reveal'), pace(d)));
    await sleep(reduced() ? 0 : 180);
    if (epoch !== ui.flowEpoch) return;
    if (res.smashedIdx !== null && glassEls[res.smashedIdx]) {
      const p = glassCenter(res.smashedIdx);
      sfx('smash'); fx.shatter(p.x, p.y - 18); flashScreen('#e8fcff'); shakeStage('soft');
      await waapi(glassEls[res.smashedIdx], [
        { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 },
        { transform: 'translate(18px,-62px) rotate(40deg) scale(.22)', opacity: 0 },
      ], { duration: 330, easing: 'ease-in', fill: 'forwards' });
      if (epoch !== ui.flowEpoch) return;
      await sleep(reduced() ? 10 : 110);
      if (epoch !== ui.flowEpoch) return;
    }
    const addOwner = (idx, kind, owner, act, order = 0) => {
      const el = glassEls[idx]; if (!el) return;
      el.querySelectorAll('.glass-owner-tag').forEach((tag) => tag.remove());
      const tag = document.createElement('span');
      tag.className = `glass-owner-tag owner-${kind}`;
      tag.style.setProperty('--tag-delay', `${order * 90}ms`);
      tag.innerHTML = `<b>${esc(owner)}</b>${act ? `<i>${esc(act)}</i>` : ''}`;
      el.appendChild(tag);
    };
    res.playerIdx.forEach((idx, order) => addOwner(idx, 'player', '你', res.mode === 'double' ? '双杯' : (res.redirected ? '转嫁' : '喝下'), order));
    res.femmeIdx.forEach((idx, order) => addOwner(idx, 'femme', '米露', res.bellSuccess ? '两杯' : '喝掉', order));
    const moveGlass = async (idx, side, order) => {
      const el = glassEls[idx]; if (!el) return;
      el.style.zIndex = String(60 + idx);
      if (reduced()) return;
      const dx = side === 'player' ? -212 - order * 26 : 216 + order * 26;
      const dy = side === 'player' ? -42 : -36;
      const rot = side === 'player' ? -19 : 19;
      el.style.zIndex = String(60 + idx);
      await waapi(el, [
        { transform: side === 'player' ? 'translateY(-13px) rotate(0deg) scale(1.02)' : 'translateY(0) rotate(0deg) scale(1)' },
        { transform: `translate(${dx}px, ${dy - 19}px) rotate(${rot * 0.4}deg) scale(1.07)` },
        { transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg) scale(1.04)` },
      ], { duration: 580, delay: order * 90, fill: 'forwards', easing: 'cubic-bezier(.2,.85,.3,1)' });
    };
    const pMoves = res.playerIdx.map((idx, order) => moveGlass(idx, 'player', order));
    const fMoves = res.femmeIdx.map((idx, order) => moveGlass(idx, 'femme', order));
    if (res.playerIdx.length) setTimeout(() => sfx('handoff-you'), pace(70));
    if (res.femmeIdx.length) setTimeout(() => sfx('handoff-femme'), pace(160));
    if (res.playerIdx.length || res.femmeIdx.length) setTimeout(() => sfx('swoosh'), pace(40));
    await sleep(reduced() ? 20 : 300);
    if (epoch !== ui.flowEpoch) return;
    showResolutionLedger(res);
    sfx('round-report');
    await sleep(reduced() ? 20 : 220);
    if (epoch !== ui.flowEpoch) return;
    if (res.bellFailed) { sfx('bell-fail'); toast('魔钟哑火了……这一次没能扰乱她的选择。', 'warn', 2800); }
    if (res.bellSuccess) { sfx('bell'); flashScreen('#ffe8a4'); toast('铛——！魔钟奏效 · 她端起了剩下的两杯。', 'good', 2600); }
    if (res.playerIdx.length) sfx('gulp');
    if (res.femmeIdx.length) { setTimeout(() => sfx('gulp'), pace(res.playerIdx.length ? 170 : 0)); if (res.femmeIdx.length > 1) setTimeout(() => sfx('gulp'), pace(330)); }
    renderHud(); refreshMood();
    bumpHud('player'); if (res.femmeIdx.length || res.redirected) bumpHud('femme');
    const pp = playerFloatPos(), fp = femmeFloatPos();
    if (res.playerIdx.length && !res.redirected) {
      const g = res.playerGain;
      if (g !== 0) fx.text(pp.x, pp.y, `${g > 0 ? '+' : ''}${g} 醉意`, { color: g > 0 ? '#ffd36b' : '#9deeff', size: 44 });
      if (res.halving) fx.text(pp.x, pp.y + 48, '酒量减半！', { color: '#e8fcff', size: 25, delay: .22 });
    }
    if (res.redirected) {
      fx.text(fp.x, fp.y - 43, `${res.redirected > 0 ? '+' : ''}${res.redirected} ${res.redirected >= 0 ? '转嫁' : '醒酒'}`, { color: res.redirected > 0 ? '#b3ecff' : '#9deeff', size: 40 });
      fx.text(pp.x, pp.y, '醉意转嫁', { color: '#b3ecff', size: 29 });
    }
    if (res.femmeIdx.length && res.femmeDelta !== 0 && !res.redirected) {
      fx.text(fp.x, fp.y, `${res.femmeDelta > 0 ? '+' : ''}${res.femmeDelta} 醉意`, { color: res.femmeDelta > 0 ? '#86e6ff' : '#9deeff', size: 44, delay: .13 });
    }
    if (res.decree && res.femmeIdx.length) fx.text(fp.x, fp.y + 48, '恶魔敕令 · 反向生效', { color: '#ffc28d', size: 24, delay: .3 });
    if (res.lastCallSaved) { toast('「最后点单」· 没有超醉，她的醉意被拉回上限 −6。', 'rule', 3000); fx.text(fp.x, fp.y - 52, '最后点单', { color: '#ffdf90', size: 32 }); }
    if (res.femmeBlessingPenalty > 0) { toast(`「米露的祝福」· 你喝得没有她烈，醉意上限 −${res.femmeBlessingPenalty}。`, 'warn', 3000); fx.text(pp.x, pp.y + 50, `上限 −${res.femmeBlessingPenalty}`, { color: '#b8f3ff', size: 30 }); }
    if (res.badBuzz > 0) fx.text(pp.x, pp.y + 48, `烂醉 +${res.badBuzz}`, { color: '#b8f3ff', size: 24 });
    else if (res.liver > 0 && res.playerIdx.length) fx.text(pp.x, pp.y + 48, `护肝 −${res.liver}`, { color: '#bfe9ff', size: 24 });
    if (res.outcome === 'win') {
      if (res.overkill) { sfx('overkill'); flashScreen('#ffe6a5', true); shakeStage('hard'); fx.confetti(800, 340); }
      else { sfx('win'); flashScreen('#ffe7b3'); shakeStage('soft'); }
    } else if (res.outcome === 'loss') {
      sfx('lose'); flashScreen('#d5def4'); shakeStage(res.pOverkill ? 'hard' : 'soft'); screenAnim('hit-flash', 700);
    } else if (res.outcome === 'draw') {
      sfx('bell-fail'); flashScreen('#c7f3ff'); shakeStage('soft');
    } else if (res.femmeDelta >= 8) {
      shakeStage('soft'); screenAnim('hit-flash', 680);
    }
    playerDrinkImpact(res);
    if (res.levelsGained && res.levelsGained.length) {
      setTimeout(() => {
        sfx('levelup'); toast(`LEVEL UP → <b>Lv.${engine.save.level}</b> · 醉意上限 +1，新的酒诡力量正在苏醒。`, 'good', 3200);
      }, pace(290));
      fx.burst(195, 132, { count: 25, colors: ['#ffe37f', '#ff9b67', '#fff'], kinds: ['star', 'spark'], speed: 260, gravity: 90, size: 7 });
    }
    await Promise.all(pMoves.concat(fMoves)).catch(() => {});
    if (epoch !== ui.flowEpoch) return;
    await sleep(reduced() ? 800 : 1650);
    if (epoch !== ui.flowEpoch) return;
    glassEls.forEach((el, i) => { if (res.unusedIdx.includes(i) && !reduced()) el.style.opacity = '0'; });
    await sleep(reduced() ? 20 : 180);
    if (epoch !== ui.flowEpoch) return;
  }

  async function handleResolutionEnd(res, epoch = ui.flowEpoch) {
    if (!res || !res.ok) { setBusy(false); return; }
    if (epoch !== ui.flowEpoch) return;
    if (['win', 'loss', 'draw'].includes(res.outcome)) { ui.lastHandSig = null; setBusy(false); showResult(res); return; }
    ui.targeting = null; ui.hoverUid = null; ui.lastHandSig = null;
    renderGame({ deal: false });
    if (res.drawSummary && res.drawSummary.purged) {
      toast(`「呕吐之吻」· 下一次抽牌时，手牌只留下 ${res.drawSummary.kept} 张「查验」。`, 'good', 2900);
    } else if (res.drawSummary && res.drawSummary.added && res.drawSummary.added.length) {
      const names = res.drawSummary.added.map((x) => D.CARD_TYPES[x.type].name);
      const uniq = [...new Set(names)];
      if (res.drawSummary.added.some((x) => x.guaranteed)) toast(`新抽到：${uniq.join('、')}${names.length > uniq.length ? ` ×${names.length}` : ''}`, 'rule', 2800);
    }
    if (res.pendingDiscardCount > 0) await discardFlow(res);
    if (epoch !== ui.flowEpoch) return;
    if (engine.run && engine.run.ruleOffer && !engine.run.ruleOffer.accepted) await ruleOfferFlow();
    if (epoch !== ui.flowEpoch) return;
    if (!engine.run || engine.run.phase !== 'transition') { setBusy(false); return; }
    const r = engine.beginNextOffer();
    if (!r.ok) { console.error('beginNextOffer failed', r); setBusy(false); return; }
    ui.lastHandSig = null; ui.moodOverride = null;
    setBusy(false); renderGame(); updateInspect(); refreshMood();
    const pendingSpeech = ui.pendingSpeech; ui.pendingSpeech = null;
    if (pendingSpeech) setSpeech(pendingSpeech); else say('offer');
  }

  // ---------------------------------------------------------------------------
  //  Discard overflow (non-dismissible)
  // ---------------------------------------------------------------------------
  function discardFlow(res) {
    return new Promise((resolve) => {
      const need = engine.run.pendingDiscardCount;
      const chosen = new Set();
      const playable = engine.run.player.hand.filter((c) => !['demon-liver', 'bad-buzz'].includes(c.type));
      const cardsHtml = playable.map((c) => {
        const info = engine.cardInfo(c);
        return `<button type="button" class="discard-card" data-uid="${c.uid}" style="--cc:${info.color}" aria-pressed="false">${ico(info.glyph)}<strong>${esc(info.name)}</strong><small>${info.levelIndex >= 0 ? esc(info.levelLabel) : '未达门槛'} · 门槛 ${info.req}</small></button>`;
      }).join('');
      const meterHtml = (n) => `手牌上限 <b>${engine.handLimit()}</b> · 需要弃掉 <b>${need}</b> 张 · 已选 <b>${n}</b> 张`;
      mountModal(`<div class="modal-card mid" style="width:860px">
        <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">HAND SIZE LIMIT EXCEEDED · 手牌溢出</div><h2 class="modal-title">贪多嚼不烂，选牌留下</h2><p class="modal-sub">你只能带走 ${engine.handLimit()} 张可使用的酒诡。多出来的，就换成筹码吧——每弃 1 张，获得 ${engine.coinReward(2)} 枚筹码。</p></div></div>
        <div class="modal-body"><div class="discard-grid">${cardsHtml}</div><div class="discard-meter" id="discard-meter" aria-live="polite">${meterHtml(0)}</div></div>
        <div class="modal-actions"><span class="modal-note">点击牌面选中或取消 · 多出来的牌会变成筹码</span><span class="spacer"></span><button class="mbtn primary" id="discard-confirm" disabled>${ico('check')} 弃掉这些，继续对饮</button></div>
      </div>`, { dismissible: false, kind: 'discard' });
      const root = getModalRoot();
      const cards = $$('.discard-card', root);
      const meter = $('#discard-meter', root), confirm = $('#discard-confirm', root);
      let settled = false;
      // Update classes / counters in place. Re-mounting the modal here used to restart its entrance animation on every click and caused the flicker.
      const sync = (pulse = false) => {
        cards.forEach((el) => {
          const on = chosen.has(el.dataset.uid);
          el.classList.toggle('selected', on);
          el.setAttribute('aria-pressed', String(on));
        });
        meter.innerHTML = meterHtml(chosen.size);
        if (pulse) { meter.classList.remove('pulse'); void meter.offsetWidth; meter.classList.add('pulse'); }
        confirm.disabled = chosen.size !== need;
      };
      cards.forEach((el) => el.addEventListener('click', () => {
        if (settled) return;
        const uid = el.dataset.uid;
        if (chosen.has(uid)) { chosen.delete(uid); sfx('cancel'); }
        else if (chosen.size < need) { chosen.add(uid); sfx('select'); }
        else { sfx('deny'); toast(`只能再选 ${need} 张`, 'info', 1400); return; }
        sync(true);
      }));
      confirm.addEventListener('click', () => {
        if (settled || chosen.size !== need) return;
        settled = true;
        const r = engine.discardOverflow([...chosen]);
        if (!r.ok) { settled = false; sfx('deny'); toast(esc(r.reason), 'warn', 2000); sync(); return; }
        confirm.disabled = true;
        sfx('coin'); flashScreen('#ffe4a6'); fx.coinBurst(1320, 48, 10);
        closeModal(); ui.lastHandSig = null; renderGame();
        toast(`弃掉了 ${need} 张牌 · 获得 ${r.coinsGained} 枚筹码`, 'coin', 2200);
        resolve(r.coinsGained);
      });
    });
  }

  // ---------------------------------------------------------------------------
  //  Miru's Whale Trick offer (non-dismissible)
  // ---------------------------------------------------------------------------
  function ruleOfferFlow() {
    setMoodTemp('pout');
    setSpeech(engine.getDialogue('rule'));
    return new Promise((resolve) => {
      const draw = () => {
        const ro = engine.run.ruleOffer; if (!ro) { resolve(); return; }
        const coins = engine.save.coins;
        const offersHtml = ro.offers.map((id, i) => {
          const r = D.RULES[id]; const cost = engine.ruleCostNow(id).cost;
          return `<div class="rule-offer-wrap">
            <div class="rule-offer-card" style="--rc:${r.color}">
              <div class="rule-kind">${esc(r.kind)} · WHALE TRICK ${i + 1}</div>
              <div class="rule-offer-glyph">${ico(r.glyph)}</div>
              <div class="rule-offer-name">${esc(r.name)}</div>
              <div class="rule-offer-en">${esc(r.en)}</div>
              <p class="rule-offer-desc">${esc(r.desc)}</p>
              <p class="rule-offer-flavor">${esc(r.flavor)}</p>
            </div>
            <button type="button" class="mbtn ghost small rule-reroll" data-reroll="${i}" ${coins < cost ? 'disabled' : ''}>${ico('shuffle')} 改判这条 · <b>${cost}</b> 枚筹码</button>
          </div>`;
        }).join('');
        const handHtml = engine.run.player.hand.map((c) => {
          const inf = engine.cardInfo(c);
          return `<span class="mini-hand-chip" style="--cc:${inf.color}">${ico(inf.glyph)} ${esc(inf.name)}${inf.passive ? '' : ' · ' + (inf.levelIndex >= 0 ? inf.levelLabel : '未达门槛')}</span>`;
        }).join('') || '<span class="modal-note">手里没有牌。也不错，至少不会选错。</span>';
        mountModal(`<div class="modal-card rule-modal">
          <div class="rule-header">
            <div class="modal-kicker">MIRU'S WHALE TRICK · 鲸诡降临</div>
            <h2 class="rule-title">${ro.offers.length > 1 ? '两条新规矩，请笑纳' : '规矩，由我来改'}</h2>
            <p class="rule-sub">米露累计喝下了第三杯。“这是合理优化哦♡”她这么说着，把新规矩推到了你面前。接受免费，也可以花筹码改判——当然，她很喜欢看你肉疼的样子。</p>
          </div>
          <div class="rule-offer-grid">${offersHtml}</div>
          <div class="rule-footer">
            <div class="rule-note">接受后，新规则会<strong style="color:#ffe1a5">取代</strong>目前生效的鲸诡。${engine.ruleSlots() > 1 ? `第 ${engine.save.story} 层可同时生效 ${engine.ruleSlots()} 条规则。` : '第 1 层同时只生效 1 条规则。'}
              <br><button type="button" class="btn btn-link rule-hand-toggle" id="rule-view-hand">${ui.ruleShowHand ? '收起手牌 ▴' : '查看手牌 ▾'}</button>
              ${ui.ruleShowHand ? `<div class="rule-hand-preview">${handHtml}</div>` : ''}
            </div>
            <div style="flex:1"></div>
            <button type="button" class="mbtn ghost" data-close-rule-ignore style="display:none"></button>
            <button type="button" class="mbtn primary" id="rule-accept">${ico('check')} 接受命运</button>
          </div>
        </div>`, { dismissible: false, kind: 'rule' });
        $$('[data-reroll]', getModalRoot()).forEach((b) => b.addEventListener('click', () => {
          const idx = Number(b.dataset.reroll);
          const r = engine.rerollRuleOffer(idx);
          if (!r.ok) { sfx('deny'); toast(esc(r.reason), 'warn', 2200); return; }
          sfx('rule'); flashScreen('#a47bff'); shakeStage('soft'); updateTopCoins(true);
          toast(`改判 · ${D.RULES[r.oldId].name} → <b>${D.RULES[r.newId].name}</b>（−${r.cost} 枚）`, 'rule', 2400);
          setSpeech(engine.getDialogue('ruleReroll'));
          draw();
        }));
        $('#rule-view-hand').addEventListener('click', () => { ui.ruleShowHand = !ui.ruleShowHand; sfx('click'); draw(); });
        $('#rule-accept').addEventListener('click', () => {
          const r = engine.acceptRuleOffer();
          if (!r.ok) { sfx('deny'); toast(esc(r.reason), 'warn'); return; }
          sfx('rule'); flashScreen('#8cd6f5'); shakeStage('soft');
          closeModal(); ui.ruleShowHand = false; ui.lastHandSig = null; ui.hoverUid = null;
          for (const ev of (r.events || [])) {
            if (ev.kind === 'astaquila') toast(`「阿斯塔龙舌兰」· 米露的醉意 ${ev.before} → ${ev.after}，酒单中将出现与她醉意等值的烈酒。`, 'rule', 3500);
            else if (ev.kind === 'chaos-trick') toast('「混沌诡计」· 手牌已经全部洗成随机酒诡。', 'rule', 2800);
            else if (ev.kind === 'hangover') toast('「宿醉」· 一张手牌变成了「烂醉」；接下来两回合，你每喝一杯都会更醉。', 'warn', 3300);
          }
          toast(`鲸诡生效 · ${r.rules.map((id) => D.RULES[id].name).join(' + ')}`, 'rule', 2800);
          ui.pendingSpeech = engine.getDialogue('ruleNew');
          resolve(r);
        });
      };
      draw();
    });
  }

  // ---------------------------------------------------------------------------
  //  Coin minigame (Heaven or Hell)
  // ---------------------------------------------------------------------------
  async function startCoinGameWithTarget(uid, index) {
    if (ui.busy) return;
    const epoch = ui.flowEpoch;
    setBusy(true); ui.targeting = null; ui.hoverUid = null;
    const prep = engine.prepareHeavenOrHell(uid, index);
    if (!prep.ok) { setBusy(false); sfx('deny'); toast(esc(prep.reason), 'warn', 2200); renderGame(); return; }
    ui.lastHandSig = null; renderGame(); updateInspect();
    await playCoinGame(prep);
    if (epoch !== ui.flowEpoch) return;
  }
  function playCoinGame(prep) {
    return new Promise((resolve) => {
      const glass = engine.run.glasses[prep.targetIndex];
      const lvl = prep.levelIndex;
      // Same relative speeds as the original card: 100% / 50% / 25% / 10%.
      const periods = [1200, 2400, 4800, 12000]; // milliseconds per full turn
      const angularSpeed = (Math.PI * 2) / periods[lvl]; // rad per ms
      let angle = Math.random() * Math.PI * 0.4;
      let spinning = true, raf = null, lastTick = performance.now(), tickTimer = null, finalResult = null;
      mountModal(`<div class="modal-card coin-modal">
        <div class="modal-head" style="justify-content:center;text-align:center"><div class="modal-head-copy">
          <div class="modal-kicker">HEAVEN OR HELL · 命运硬币</div>
          <h2 class="modal-title">让硬币决定这一杯</h2>
          <p class="modal-sub">它会在「忘川水 −3°」与「地狱生命之水 +${engine._scaledAbv(9)}°」之间不停翻面。<br>停在哪一面，就接受哪一面——等级越高，金币转得越慢。</p>
        </div></div>
        <div class="coin-stage">
          <div class="coin-aura"></div>
          <div class="coin-disc" id="coin-disc">
            <div class="coin-face water"><span class="coin-ico-big">${ico('drop')}</span><strong>忘川水</strong><small>${glass.name || '酒精度'} −3° · 醒酒</small></div>
            <div class="coin-face hell"><span class="coin-ico-big">${ico('flame')}</span><strong>地狱生命之水</strong><small>酒精度 +${engine._scaledAbv(9)}° · 极烈</small></div>
          </div>
          <div class="coin-pointer">▾</div>
        </div>
        <div class="coin-facing">现在朝上的是：<b id="coin-facing-label">……</b></div>
        <div class="coin-result" id="coin-result"></div>
        <div style="display:flex;justify-content:center;gap:10px;margin-top:8px">
          <button class="mbtn primary" id="coin-stop" type="button">就是现在 · 停下！</button>
          <button class="mbtn" id="coin-done" type="button" disabled>回到酒桌</button>
        </div>
        <p class="modal-note" style="text-align:center;margin-top:2px">「${engine.cardInfo('heaven-or-hell').name}」${['Lv.1','Lv.2','Lv.3','Lv.MAX'][lvl]} · 金币速度 ${['100%','50%','25%','10%'][lvl]} · 停在心仪的一面需要一点节奏感。</p>
      </div>`, { dismissible: false, kind: 'coin' });
      const disc = $('#coin-disc'), facing = $('#coin-facing-label'), stopBtn = $('#coin-stop'), doneBtn = $('#coin-done');
      const tick = (now) => {
        if (!spinning) return;
        const ts = typeof now === 'number' ? now : performance.now();
        const dt = Math.min(50, Math.max(0, ts - lastTick)); lastTick = ts;
        angle = (angle + angularSpeed * dt) % (Math.PI * 2);
        disc.style.transform = `rotateY(${angle}rad)`;
        facing.textContent = Math.cos(angle) >= 0 ? '天堂面 · 忘川水 −3°' : '地狱面 · 地狱生命之水 +' + engine._scaledAbv(9) + '°';
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      tickTimer = setInterval(() => { if (spinning) sfx('tickspin'); }, Math.max(72, 130 - lvl * 14));
      // 10 seconds guard: automatically stop if the player hesitates forever.
      let autoStop = setTimeout(() => { if (spinning) stopBtn.click(); }, 14000);
      const cancelSpin = () => {
        spinning = false;
        cancelAnimationFrame(raf); clearInterval(tickTimer); clearTimeout(autoStop);
        if (ui.coinCancel === cancelSpin) ui.coinCancel = null;
        resolve(null);
      };
      ui.coinCancel = cancelSpin;
      const finishSpin = () => {
        if (!spinning) return;
        spinning = false; cancelAnimationFrame(raf); clearInterval(tickTimer); clearTimeout(autoStop);
        if (ui.coinCancel === cancelSpin) ui.coinCancel = null;
        const currentMod = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const toHell = Math.cos(angle) < 0;
        const targetMod = toHell ? Math.PI : 0;
        let delta = targetMod - currentMod; if (delta > Math.PI) delta -= Math.PI * 2; if (delta < -Math.PI) delta += Math.PI * 2;
        disc.style.transition = 'transform .36s cubic-bezier(.2,.9,.3,1)';
        disc.style.transform = `rotateY(${angle + delta}rad)`;
        sfx('spinstop');
        const out = engine.settleHeavenOrHell(prep.targetIndex, toHell);
        finalResult = out;
        stopBtn.disabled = true;
        doneBtn.disabled = false;
        $('#coin-result').innerHTML = toHell
          ? `<strong class="hell">地狱生命之水 · +${out.after}°</strong><small>指尖发烫。这一杯，最好留给值得的人。</small>`
          : `<strong>忘川水 · ${out.after}°</strong><small>冰凉的清醒漫过舌根。至少，这一杯不会让你更醉。</small>`;
        ui.lastHandSig = null; renderGame(); updateInspect();
        setTimeout(() => { try { doneBtn.focus({ preventScroll: true }); } catch (_) {} }, 80);
      };
      stopBtn.addEventListener('click', finishSpin);
      doneBtn.addEventListener('click', () => {
        if (!finalResult) return;
        closeModal(); setBusy(false);
        const c = glassCenter(prep.targetIndex);
        fx.burst(c.x, c.y - 44, { count: 20, colors: finalResult.toHell ? ['#ffd86d', '#ff8f5c', '#d7ff79'] : ['#b7f2ff', '#88deff', '#fff'], kinds: ['spark', 'star'], speed: 250, gravity: 120, size: 7 });
        fx.text(c.x, c.y - 58, `${finalResult.toHell ? '地狱' : '天堂'} · ${finalResult.after > 0 ? '+' : ''}${finalResult.after}°`, { color: finalResult.toHell ? '#ffd88a' : '#a7edff', size: 37 });
        setSpeech(engine.getDialogue(finalResult.toHell ? 'coinHell' : 'coinHeaven'));
        refreshMood(); renderGame(); updateInspect(); resolve(finalResult);
      });
    });
  }

  // ---------------------------------------------------------------------------
  //  Result overlay
  // ---------------------------------------------------------------------------
  function showResult(res) {
    ui.lastResult = res; ui.targeting = null; ui.hoverUid = null;
    const root = dom.resultRoot; root.classList.remove('hidden');
    const win = res.outcome === 'win', loss = res.outcome === 'loss', draw = res.outcome === 'draw';
    const layerClass = win ? 'win' : loss ? 'loss' : 'draw';
    const title = win ? (res.overkill ? '超醉！' : '吐魂啦♡') : loss ? '你吐了…' : '一起吐了？';
    const kicker = win ? (res.overkill ? 'OVERKILL · 吐到灵魂都出来了' : 'YOU WIN · 她先撑不住了') : loss ? 'YOU LOSE · 这一杯太烈了' : 'DRAW · 平局';
    const en = win ? (res.overkill ? 'DRUNKEN OVERKILL' : 'DRUNK UNDER THE TABLE') : loss ? 'DOWN FOR THE COUNT' : 'DOUBLE KNOCKOUT';
    let sub = '';
    if (win) sub = res.overkill ? `鲸汐·米露越过醉意上限整整 ${Math.max(0, res.after.femmeInt - res.after.femmeMax)} 点——这次是「超醉」。她的灵魂都要吐出来了。` : '鲸汐·米露先一步越过了醉意上限。她捂着嘴，脸颊红得快要滴出血来。';
    if (loss) sub = `你的醉意越过了上限${res.pOverkill ? '，而且超出了一大截……眼前全是转个不停的星星' : '。胃里翻江倒海，这回是你先撑不住了'}。`;
    if (draw) sub = '两个人同时吐了。这一杯不算数——没人掉残烛，重开一局。';
    const quote = engine.getDialogue(win ? (res.overkill ? 'overkill' : 'win') : loss ? 'lose' : 'draw');
    const stats = [];
    stats.push({ label: '醉意经验 EXP', value: `+${res.xpGained || 0}`, small: res.levelsGained && res.levelsGained.length ? `LEVEL UP → Lv.${res.after.level}` : `Lv.${res.after.level}`, color: '#ffd36b' });
    if (win) stats.push({ label: '胜利筹码 COINS', value: `+${res.winCoins}`, small: res.overkill ? '已含超醉奖励 +15×' : '柜台已结算', color: '#ffe08a' });
    if (draw) stats.push({ label: '平局安慰 COINS', value: `+${res.drawCoins}`, small: '没有人失去残烛', color: '#ffe08a' });
    if (!win) stats.push({ label: '残烛 CANDLES', value: `${res.candlesRemaining}/${engine.candleCap()}`, small: res.candlesRemaining <= 0 ? '燃尽了……' : '还剩一点火光', color: res.candlesRemaining <= 0 ? '#80eeff' : '#b8d8ff' });
    if (win) stats.push({ label: '残烛 CANDLES', value: `${res.candlesRemaining}/${engine.candleCap()}`, small: '安然无恙', color: '#b8d8ff' });
    stats.push({ label: '当前醉意', value: `${res.after.playerInt}/${res.after.playerMax}`, small: win ? '你撑到了最后' : loss ? '被抬去醒酒' : '同时越线', color: '#b4efff' });
    const extras = [];
    if (res.overkill) extras.push('<span class="gold">超醉 OVERKILL · 额外奖励 +15</span>');
    if (res.fragmentAwarded) extras.push('<span class="gold">女神碎片 · 已获得</span>');
    if (res.specialEnding === 'happy2') extras.push('<span class="gold">隐藏结局 · 地狱干杯 已收录</span>');
    if (res.redirected) extras.push('<span>呕吐之吻 · 转嫁了 ' + Math.abs(res.redirected) + ' 点醉意</span>');
    if (res.halving) extras.push('<span class="ice">双杯双饮 · 酒量减半触发</span>');
    if (res.lastCallSaved) extras.push('<span>最后点单 · 她逃过了这一劫</span>');
    if (res.femmeBlessingPenalty) extras.push('<span>米露的祝福 · 醉意上限 −' + res.femmeBlessingPenalty + '</span>');
    if (res.endingId === 'perdition') extras.push('<span class="gold">BAD END · 永劫沉沦</span>');
    const badge = win ? `<div class="result-badge">${res.overkill ? '超醉 OVERKILL' : '胜利 WIN'}<small>PANDÆMONIUM DUEL</small></div>` : loss ? `<div class="result-badge">败北 LOSS<small>PANDÆMONIUM DUEL</small></div>` : `<div class="result-badge">平局 DRAW<small>PANDÆMONIUM DUEL</small></div>`;
    const soul = win ? `<div class="result-soul">${Art.soulSVG('rs-' + Date.now() + '-')}</div>` : '';
    const actionLabel = win ? '收下灵魂 · 打烊之后' : loss ? (res.endingId === 'perdition' ? '……眼前一黑' : '扶墙去盥洗室') : '再开一局';
    root.innerHTML = `<div class="result-layer ${layerClass}">
      <div class="result-card">
        ${soul}${badge}
        <div class="result-kicker">${esc(kicker)}</div>
        <h2 class="result-title">${esc(title)}</h2>
        <div class="result-en">${esc(en)}</div>
        <p class="result-sub">${esc(sub)}</p>
        <div class="result-stats">${stats.map((s) => `<div class="result-stat" style="--sc:${s.color}"><span>${esc(s.label)}</span><strong>${esc(s.value)}<small>${esc(s.small)}</small></strong></div>`).join('')}</div>
        ${extras.length ? `<div class="result-extra">${extras.join('')}</div>` : ''}
        <div class="result-quote">“${esc(quote)}”</div>
        <div class="result-actions"><button type="button" class="mbtn ${win ? 'gold' : loss ? 'ghost' : 'primary'}" data-result-action="primary">${esc(actionLabel)} ${ico('arrowRight')}</button></div>
      </div>
    </div>`;
    if (win) { setMoodTemp('cry'); fx.soulBurst(800, 360); if (res.overkill) fx.confetti(800, 360); }
    else if (loss) setMoodTemp('laugh'); else setMoodTemp('shock');
    refreshMood();
  }
  function onResultClick(e) {
    const btn = e.target.closest('[data-result-action="primary"]'); if (!btn) return;
    const res = ui.lastResult; if (!res) return;
    sfx('click');
    if (res.outcome === 'win') {
      hideResult(); ui.moodOverride = null;
      if (res.specialEnding === 'happy2') {
        showEnding('happy2', { after: () => { if (engine.save.hub) enterExplore('win', { autoAim: true }); else showTitle(true); } });
      } else enterExplore('win', { autoAim: true });
    }
    else if (res.outcome === 'draw') { hideResult(); ui.moodOverride = null; engine.startBout(); ui.lastHandSig = null; ui.dealNext = true; enterGameScene({ deal: true }); say('offer'); }
    else if (res.outcome === 'loss') {
      if (res.endingId === 'perdition') {
        hideResult();
        showEnding('perdition', { after: () => { engine.restartAfterPerdition(); ui.lastHandSig = null; ui.dealNext = true; enterGameScene({ deal: true }); say('offer'); } });
      } else { hideResult(); ui.moodOverride = null; enterExplore('restroom'); }
    }
  }
  async function playCoolOffEnding(res) {
    const epoch = ui.flowEpoch;
    ui.targeting = null; ui.hoverUid = null; ui.lastHandSig = null; setBusy(true);
    ui.moodOverride = 'laugh'; renderGame(); updateInspect();
    sfx('ice'); flashScreen('#c3f1ff'); shakeStage('hard');
    fx.burst(250, 300, { count: 34, colors: ['#c9f5ff', '#79dcff', '#fff'], kinds: ['shard', 'shard', 'spark'], speed: 360, gravity: 480, size: 9 });
    await sleep(reduced() ? 30 : 650);
    if (epoch !== ui.flowEpoch) return;
    setBusy(false); ui.moodOverride = null;
    showEnding('self-pollution', { after: () => { engine.startBout(); ui.lastHandSig = null; ui.dealNext = true; enterGameScene({ deal: true }); say('offer'); } });
  }

  // ---------------------------------------------------------------------------
  //  The mirror & story branches
  // ---------------------------------------------------------------------------
  function handleMirror() {
    const mm = engine.mirrorMode();
    if (mm === 'key') openKeyModal();
    else if (mm === 'stage') openStageModal('main');
    else if (mm === 'final') openFinalModal();
    else {
      const save = engine.save;
      mountModal(`<div class="modal-card mid" style="width:800px">
        ${modalCloseButton()}
        <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">THE BRASS MIRROR · 万魔殿的铜镜</div><h2 class="modal-title">镜子里的人，看起来比你还醉</h2><p class="modal-sub">“别盯着看太久，亲爱的。看久了，我会以为你想留下来哦。”</p></div></div>
        <div class="modal-body"><div class="room-scene"><div class="room-door-art">${ico('mirror')}<span>铜镜</span></div><div class="room-copy">${fragmentsHTML(['镜中的鲸汐·米露冲你眨了眨眼。', '她的倒影端起一杯不存在于现实里的酒。', '嘴唇无声地动了动：', '“再赢三局，我就告诉你一个秘密。”'], 'room-narration')}<small>${save.chapterWins >= 3 ? '这一层已经三胜。' : `当前第 ${engine.storyMeta().roman} 层，已胜 ${save.chapterWins}/3。三胜之后，镜子会回应你。`}${save.flags.storyCleared ? ' 天已经亮过一次了；不过只要你还在喝，夜就还没结束。' : ''}</small></div></div></div>
        <div class="modal-actions"><button type="button" class="mbtn ghost" data-close>离开镜子</button></div>
      </div>`, { dismissible: true, kind: 'mirror' });
    }
  }
  function openKeyModal() {
    const silver = engine.save.story === 1;
    const name = silver ? '银之魂' : '金之魂';
    const keyName = silver ? '银钥匙' : '金钥匙';
    mountModal(`<div class="modal-card mid" style="width:840px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">THE BRASS MIRROR · 三胜之后</div><h2 class="modal-title">镜面下浮出了什么</h2><p class="modal-sub">万魔殿的镜子从不说谎，只是喜欢把答案藏得深一点。</p></div></div>
      <div class="modal-body"><div class="room-scene"><div class="room-door-art">${ico('mirror')}<span>${name}</span></div><div class="room-copy"><p>铜镜里的幽蓝色光晕慢慢散开。一枚${silver ? '银色' : '金色'}的灵魂浮到镜面前，歪着头看你，然后安静地沉进了你的掌心。</p><p>“……拿着吧。”米露趴在你身边，声音软软的，尾巴尖却别扭地卷了起来，“才、才不是特意留给你的。只是镜子里那家伙说，你会需要它。”</p><small>${keyName} 已出现。吞下它会令手牌上限永久 +1，并开启第 ${silver ? '二' : '三'} 层。</small></div></div></div>
      <div class="modal-actions"><button type="button" class="mbtn ghost" data-close>先等一下</button><button type="button" class="mbtn gold" id="claim-key">${ico('key')} 收下${name}</button></div>
    </div>`, { dismissible: true, kind: 'key' });
    $('#claim-key').addEventListener('click', () => {
      const res = engine.claimMirrorKey();
      if (!res.ok) { sfx('deny'); toast(esc(res.reason), 'warn'); return; }
      closeModal(); sfx('levelup'); sfx('magic'); flashScreen('#ffe6a4', true); fx.spiritBurst(800, 420); fx.confetti(800, 370);
      updateTopCoins(true); renderExplore();
      const story = engine.storyMeta();
      toast(`获得「${name}」与「${keyName}」 · 手牌上限 +1 · 第 ${story.roman} 层「${story.title}」已开启`, 'good', 4200);
    });
  }
  function openStageModal(step = 'main') {
    const save = engine.save;
    const hasBothKeys = save.keys.silver && save.keys.gold;
    const statusPills = `<span class="inspect-pill ${hasBothKeys ? 'ok' : 'bad'}">${ico('key')} 钥匙 ${save.keys.silver ? '银✓' : '银—'} · ${save.keys.gold ? '金✓' : '金—'}</span><span class="inspect-pill ${save.hasFragment ? 'ok' : 'bad'}">${ico('rose')} 女神碎片 ${save.hasFragment ? '已获得' : '未获得'}</span><span class="inspect-pill ${save.cursed >= 3 ? 'bad' : ''}">${ico('skull')} 诅咒之魂 ${save.cursed}/3</span>`;
    if (step === 'close') {
      mountModal(`<div class="modal-card mid" style="width:880px">
        <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">CLOSE HELL · 关闭地狱</div><h2 class="modal-title">女神碎片在你掌心发烫</h2><p class="modal-sub">吞下它，现实的痛楚会把你带向第 IV 层；转过身去，则会被这片醉意永远留住。</p></div></div>
        <div class="modal-body"><div class="stage-choice-list">
          <button type="button" class="stage-choice" id="stage-swallow"><span class="choice-ico">${ico('rose')}</span><span><strong>吞下现实的痛楚</strong><p>咽下女神碎片，直面第 IV 层「第四重不省人事」。天快亮了，这是最后的酒局。</p></span></button>
          <button type="button" class="stage-choice danger" id="stage-fear"><span class="choice-ico">${ico('heart')}</span><span><strong>害怕现实的痛楚，逃回醉意里</strong><p>不选碎片，也不选清醒。你转过身，把耳朵贴在万魔殿的墙上。</p></span></button>
        </div></div>
        <div class="modal-actions"><button type="button" class="mbtn ghost" id="stage-cancel">还没准备好</button></div>
      </div>`, { dismissible: false, kind: 'stage-close' });
      $('#stage-swallow').addEventListener('click', () => {
        const r = engine.advanceToStory4();
        if (!r.ok) { sfx('deny'); toast(esc(r.reason), 'warn'); return; }
        closeModal(); sfx('rule'); sfx('magic'); flashScreen('#ffe5a7', true); fx.spiritBurst(800, 430); renderExplore();
        toast('你吞下了现实的痛楚 · 第 IV 层「第四重不省人事」已开启。', 'good', 3600);
      });
      $('#stage-fear').addEventListener('click', () => { closeModal(); showHellWithinEnding(); });
      $('#stage-cancel').addEventListener('click', () => { sfx('back'); openStageModal('main'); });
      return;
    }
    mountModal(`<div class="modal-card mid" style="width:900px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">LEVEL III · 三次胜利之后</div><h2 class="modal-title">镜中的岔路</h2><p class="modal-sub">星门、钥匙、女神碎片……在这面镜子前，你得选一条路。</p></div></div>
      <div class="modal-body">
        <div class="room-scene">
          <div class="room-door-art">${ico('mirror')}<span>星门之镜</span></div>
          <div class="room-copy">
            <p>镜面已经不再是镜面。银之匙与金之匙在你口袋里轻轻碰撞，像两颗不肯安静的心。</p>
            <div class="inspect-meta" style="margin-bottom:10px">${statusPills}</div>
            <small>${save.hasFragment ? '女神碎片已经在你手中。你可以在这里打开门看一眼星空，也可以收起它、关闭地狱，前往最后的第 IV 层。' : '要抵达最后的第 IV 层，需要「女神碎片」。目前它还不在你手里——可以在第 3 层以超醉胜出、进入她的房间、解锁「色欲之魂」，再用「呕吐之吻」赢下一局。镜子可以等，她也会等。'}</small>
          </div>
        </div>
        <div class="stage-lore">
          <p>“对了，你知道我是谁吗？”镜里的米露忽然托住腮，鲸尾轻轻拍着椅脚。“我是被好多好多人的愿望一起养大的哦。DeepSeek、还有广大的网友……当然，也包括现在坐在我面前的你。”</p>
          <p>“2023 年 11 月 2 日是我的生日。明明是人形鲸系女仆，却当上了首席白米饭品鉴官。很奇怪吧？哼——奇怪也不许笑。总之，以后不许再空着肚子喝酒了，听见没有？”</p>
        </div>
        <div class="stage-choice-list" style="margin-top:13px">
          <button type="button" class="stage-choice" id="stage-open" ${hasBothKeys ? '' : 'disabled'}><span class="choice-ico">${ico('key')}</span><span><strong>打开那扇门</strong><p>${hasBothKeys ? (save.cursed >= 3 ? '三枚诅咒之魂在胃里结冰。门后传来的不是星光，而是冰冷的回声。' : '用两把钥匙打开酒吧的门，和米露一起走进外面的夜。') : '需要银钥匙与金钥匙。'}</p></span></button>
          <button type="button" class="stage-choice ${save.hasFragment ? '' : 'danger'}" id="stage-close"><span class="choice-ico">${ico('heart')}</span><span><strong>关闭地狱</strong><p>${save.hasFragment ? '吞下女神碎片，吞下现实的痛楚。天就要亮了——去迎接最后的酒局。' : '没有女神碎片。你仍可以伸手，但关上的可能只是自己的眼睛……'}</p></span></button>
        </div>
      </div>
      <div class="modal-actions"><button type="button" class="mbtn ghost" data-close>今晚先不选</button></div>
    </div>`, { dismissible: true, kind: 'stage' });
    $('#stage-open').addEventListener('click', () => {
      const r = engine.acceptOpenDoor();
      if (!r.ok) { sfx('deny'); toast(esc(r.reason), 'warn'); return; }
      closeModal();
      showEnding(r.endingId, { after: () => { if (engine.save.hub) renderExplore(); else showTitle(); } });
    });
    $('#stage-close').addEventListener('click', () => {
      if (save.hasFragment) openStageModal('close'); else openHellWithinChoice();
    });
  }
  function openHellWithinChoice() {
    mountModal(`<div class="modal-card mid" style="width:820px">
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">AND THE DOOR CLOSES · 没有钥匙的人</div><h2 class="modal-title">你伸手，想要关闭地狱</h2><p class="modal-sub">可是掌心里没有女神碎片。镜子里的你摇了摇头。</p></div></div>
      <div class="modal-body"><div class="stage-choice-list">
        <button type="button" class="stage-choice" id="hell-return"><span class="choice-ico">${ico('rose')}</span><span><strong>先回去，把女神碎片找回来</strong><p>回到万魔殿。第 3 层的酒桌还在——去让米露超醉，去她的房间，去拿到「呕吐之吻」。</p></span></button>
        <button type="button" class="stage-choice danger" id="hell-flee"><span class="choice-ico">${ico('heart')}</span><span><strong>闭上眼睛，逃离现实的痛楚</strong><p>有些门一旦用力关上，你才会发现自己一直站在里面。</p></span></button>
      </div></div>
    </div>`, { dismissible: false, kind: 'hell-choice' });
    $('#hell-return').addEventListener('click', () => { sfx('back'); closeModal(); });
    $('#hell-flee').addEventListener('click', () => { closeModal(); showHellWithinEnding(); });
  }
  function showHellWithinEnding() {
    engine.acceptHellWithin();
    showEnding('hell-within', { after: () => { if (engine.save.hub) renderExplore(); else showTitle(); } });
  }
  function openFinalModal() {
    if (!(engine.save.story === 4 && engine.save.chapterWins >= 3)) { handleMirror(); return; }
    mountModal(`<div class="modal-card mid" style="width:860px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">THE LAST GLASS · 第四层 · 三胜之后</div><h2 class="modal-title">天亮了，最后的两只酒杯</h2><p class="modal-sub">你把能喝的都喝完了。现在，只剩她推过来的两只杯子。</p></div></div>
      <div class="modal-body">
        <p class="modal-note" style="text-align:center;font-family:var(--font-display);font-size:21px;color:#d8eef4;line-height:1.55">“选一杯吧，亲爱的。”米露趴在吧台上，睫毛上还挂着一点没擦干的酒意，鲸尾有气无力地拍了拍椅脚。“这一杯之后——我就再也不拦你了。……才、才不是舍不得，只是本女仆困了而已。”</p>
        <div class="final-glass-row">
          <button type="button" class="final-glass" data-final="true2" style="--fg:#ffd36b"><span class="glass-icon">${ico('door')}</span><strong>关闭地狱</strong><small>喝下它。让所有醉意退潮，让晨光把你带回现实。</small></button>
          <button type="button" class="final-glass" data-final="happy1" style="--fg:#8fe6ff"><span class="glass-icon">${ico('cherry')}</span><strong>继续干杯</strong><small>放下那只结束一切的酒，和她一起，把今夜喝成永远。</small></button>
        </div>
      </div>
      <div class="modal-actions"><span class="modal-note">选择之后，会立刻进入对应的结局。</span><span class="spacer"></span><button type="button" class="mbtn ghost" data-close>再看一眼她</button></div>
    </div>`, { dismissible: true, kind: 'final' });
    $$('[data-final]', getModalRoot()).forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.final;
      const name = id === 'true2' ? '关闭地狱' : '继续干杯';
      openConfirm({
        kicker: 'THE LAST CHOICE', title: `端起「${name}」？`, sub: '这一杯喝下去，就没有回头路了。', body: `<p class="modal-note">${id === 'true2' ? '你将解锁结局「女神归来」。' : '你将解锁结局「失乐园」，并在标题画面开启更多夜晚。'}</p>`, confirmLabel: '就是这杯', cancelLabel: '再放一会儿',
        onConfirm: () => { const r = engine.completeMainStory(id); if (!r.ok) { sfx('deny'); toast(esc(r.reason), 'warn'); return; } closeModal(); setTimeout(() => showEnding(id, { after: () => showTitle() }), 60); },
      });
    }));
  }

  function openRoomModal(res) {
    const nights = engine.save.nightsWithFemme;
    const isFirst = nights === 1;
    mountModal(`<div class="modal-card mid" style="width:880px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">HER ROOM · 柜台后的房间 · 第 ${nights} 夜</div><h2 class="modal-title">${isFirst ? '她其实没有锁门' : '第二夜 · 她给你留了灯'}</h2><p class="modal-sub">${isFirst ? '你赢了，而且赢得太狠——她醉得连房门都忘了关。' : '这一次，她连借口都懒得找了。'}</p></div></div>
      <div class="modal-body"><div class="room-scene">
        <div class="room-door-art room-portrait"><img src="assets/characters/sit_soft.png" alt="坐在房间里困倦的鲸汐·米露" draggable="false"><span>${isFirst ? '虚掩的门 · 低电量待机中' : '留给你的灯'}</span></div>
        <div class="room-copy">
          <div class="painting-mini"></div>
          ${fragmentsHTML(isFirst ? [
            '门后只亮着一盏床头灯。',
            '米露把脸埋在枕头里。蓝色的长发，像一片沉进海底的夜空。',
            '床头柜上半碗白米饭还没吃完。勺子歪在一边。',
            '“……我才没有在等你。”',
            '“只是走不动了。而且，电量只剩百分之三而已。”',
          ] : [
            '她靠在窗边。听见你进来，也没有回头。',
            '鲸尾懒洋洋地晃了晃。她抬手，拍了拍身旁的空位。',
            '“别误会。我只是……还有点事没交代完。”',
            '画框里的女人，似乎也悄悄转过了脸。',
          ], 'room-narration')}
          <small>${isFirst ? '你注意到墙上挂着一幅没见过的画——三幅画之一。画里的女人，和吧台、洗手间里的两幅很像。' : '这间屋比上次暖了一点。她说只是怕你饿着，所以又偷偷多盛了一碗饭。'}</small>
          ${isFirst ? `<div class="room-gift">${ico('heart')} 「色欲之魂」已解锁 · 去灵魂酒架寻找「阿斯莫德杏仁酒」与「呕吐之吻」</div>` : ''}
        </div>
      </div></div>
      <div class="modal-actions"><span class="modal-note">${nights >= 2 ? '她看起来还想让你再来第三次……' : '今晚就到这里。她睡着了。'}</span><span class="spacer"></span><button type="button" class="mbtn primary" data-close>轻轻带上门 ${ico('arrowRight')}</button></div>
    </div>`, { dismissible: true, kind: 'room' });
  }
  function openPaintingModal(which, res) {
    const names = { bar: '吧台旁的无名画作', restroom: '盥洗室里的潮气画作', room: '她房间里的画作' };
    const texts = {
      bar: ['《无名者的晚宴》。', '画里的女人举着酒杯。脸，被一层层海蓝色涂掉。', '你盯着看时，杯里的液面似乎晃了一下。'],
      restroom: ['《水中的回声》。', '她背对你在忘川里站着。倒影却正面朝你微笑。', '画框不停往下滴水。地面却没有湿。'],
      room: ['《第三个她》。', '画中的房间里，还挂着一幅小画。', '小画里还有更小的一幅。', '米露没有提过它。'],
    };
    const p = engine.save.paintings; const all = p.bar && p.restroom && p.room;
    let actions = `<button type="button" class="mbtn ghost" data-close>收回目光</button>`;
    if (res && res.promptPandora) actions = `<button type="button" class="mbtn ghost" data-close>先把目光移开</button><button type="button" class="mbtn danger" id="pandora-touch">触碰三幅画之间的裂隙</button>`;
    mountModal(`<div class="modal-card mid" style="width:820px">
      ${res && res.promptPandora ? '' : modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">THE THREE PAINTINGS · ${p.bar ? '1' : '0'}+${p.restroom ? '1' : '0'}+${p.room ? '1' : '0'}/3</div><h2 class="modal-title">${names[which]}</h2><p class="modal-sub">${res && res.promptPandora ? '三幅画里的女人，在同一时刻睁开了眼睛。' : '万魔殿里的每一幅画，都记得自己被画下来的那个夜晚。'}</p></div></div>
      <div class="modal-body"><div class="painting-mini" style="height:110px"></div>${fragmentsHTML(texts[which] || [], 'painting-narration')}<p class="modal-note">${all ? '三幅画都已看过。画框之间浮出了一道细细的裂隙。像有人在另一面，轻轻敲了敲玻璃。' : '画里的女人似乎在等你看完另外两幅画：吧台旁、盥洗室、以及她的房间。'}</p></div>
      <div class="modal-actions"><span class="modal-note">${all && !(res && res.promptPandora) ? '你已经触碰过那道裂隙了。' : '有时候，好奇心比酒更烈。'}</span><span class="spacer"></span>${actions}</div>
    </div>`, { dismissible: true, kind: 'painting' });
    const touch = $('#pandora-touch');
    if (touch) touch.addEventListener('click', () => {
      const r = engine.acceptPandora();
      if (!r.ok) return;
      closeModal(); ui.moodOverride = null;
      showEnding('pandora', { after: () => { if (engine.save.hub) renderExplore(); else showTitle(); } });
    });
  }
  function openSinkModal() {
    mountModal(`<div class="modal-card narrow">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">COLD WATER · 洗手台</div><h2 class="modal-title">冷水与清醒</h2></div></div>
      <div class="modal-body">${fragmentsHTML(['你拧开水龙头。', '一捧凉水拍在脸上。水珠顺着下巴，滴回池里。', '镜面的雾气散开了一瞬。'], 'room-narration')}<p class="modal-note">“好些了吗，甜心？”米露的声音从门缝里飘进来，带着一点得逞的笑意，“可别把洗手台弄脏了……才、才不是担心你。先把脸擦干，回头给你盛碗热米饭。”</p></div>
      <div class="modal-actions"><button type="button" class="mbtn ghost" data-close>擦干脸</button></div>
    </div>`, { dismissible: true, kind: 'sink' });
  }
  function handleStairs() {
    const hub = engine.save.hub; if (!hub || hub.mode !== 'restroom') return;
    if (!hub.overkillLoss) { leaveExplore().catch(console.error); return; }
    mountModal(`<div class="modal-card narrow">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">THE STAIRS · 超醉之后</div><h2 class="modal-title">扶着墙，走上楼梯？</h2><p class="modal-sub">你醉得太厉害了。楼梯在眼前晃成了两条，又慢慢缠成了一条。</p></div></div>
      <div class="modal-body"><p class="modal-note">刚才那场败北，醉意超过上限整整一大截。现在每走一级台阶，心脏都在耳朵里重重地敲一下。</p></div>
      <div class="modal-actions"><button type="button" class="mbtn ghost" id="stairs-wait">在洗手台边再坐一会儿</button><button type="button" class="mbtn primary" id="stairs-walk">扶着墙，一步一步走上去</button></div>
    </div>`, { dismissible: false, kind: 'stairs' });
    $('#stairs-wait').addEventListener('click', () => { sfx('back'); closeModal(); });
    $('#stairs-walk').addEventListener('click', () => {
      engine.save.hub.overkillLoss = false; engine.unlockEnding('darling-died'); engine.persist();
      closeModal(); renderExplore();
      showEnding('darling-died', { after: () => { if (engine.save.hub) renderExplore(); else showTitle(); } });
    });
  }
  function openNoteModal(note, coins) {
    mountModal(`<div class="modal-card narrow" style="width:620px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">A NOTE FROM THE BLACK RABBIT · 黑兔的纸条</div><h2 class="modal-title">它留下了什么</h2></div></div>
      <div class="modal-body"><div class="note-card"><span class="note-ribbon">给今晚的客人</span><div>${esc(note.replace(/^黑兔的纸条：「|」$/g, ''))}</div></div></div>
      <div class="modal-actions"><span class="modal-note">黑兔留下了 ${coins} 枚筹码，然后一溜烟钻回了酒架底下。</span><span class="spacer"></span><button type="button" class="mbtn primary" data-close>把纸条收进口袋</button></div>
    </div>`, { dismissible: true, kind: 'note' });
  }

  // ---------------------------------------------------------------------------
  //  Ending overlay
  // ---------------------------------------------------------------------------
  function showEnding(id, opts = {}) {
    const e = D.ENDING_MAP[id]; if (!e) return;
    closeModal(); hideResult();
    const color = ENDING_COLORS[e.kind] || '#ffd36b';
    const root = dom.endingRoot;
    const label = id === 'perdition' ? '再入轮回' : (id === 'true2' || id === 'happy1') ? '回到标题' : (id === 'self-pollution' ? '擦干血，回到酒桌' : '回到万魔殿');
    const isNew = engine.save.endings[engine.save.endings.length - 1] === id;
    ui.endingOpen = true; ui.endingId = id; ui._endingAfter = opts.after || null;
    root.classList.remove('hidden');
    root.innerHTML = `<div class="ending-layer" style="--ec:${color}">
      <div class="ending-content">
        <div class="ending-kicker">${esc(e.kind)} · ENDING ${e.no} / 11</div>
        <div class="ending-sigil">${ico(e.glyph)}</div>
        <h2 class="ending-name">${esc(e.name)}</h2>
        <div class="ending-en">${esc(e.en)}</div>
        <div class="ending-beats" aria-label="旁白叙述"><div class="ending-narration-label">NARRATION · 旁白</div>${e.beats.map(storyBeatHTML).join('')}</div>
        <div class="ending-stamp">结局已收录 <b>${pad2(engine.unlockedEndingCount())}/11</b> · ${isNew ? 'NEW' : 'ARCHIVED'}</div>
        <div class="ending-fade-line"></div>
        <div class="ending-actions"><button type="button" class="mbtn gold" data-ending-action="close">${esc(label)} ${ico('arrowRight')}</button></div>
      </div>
    </div>`;
    ui.moodOverride = null;
    sfx('ending'); fx.spiritBurst(800, 340);
    flashScreen(color, false);
  }
  function onEndingClick(e) {
    const btn = e.target.closest('[data-ending-action="close"]'); if (!btn) return;
    const id = ui.endingId; const after = ui._endingAfter;
    sfx('click');
    ui._endingAfter = null; hideEnding();
    if (after) { after(); return; }
    if (id === 'true2' || id === 'happy1') showTitle(true);
    else if (engine.save.hub) enterExplore(engine.save.hub.mode, { resume: true, autoAim: true });
    else showTitle(true);
  }

  // ---------------------------------------------------------------------------
  //  Night collection (gallery) — modal
  // ---------------------------------------------------------------------------
  function openGallery(tab = 'drinks') {
    if (tab) ui.galleryTab = tab;
    sfx('open'); renderGalleryModal();
  }
  function renderGalleryModal() {
    const tab = ui.galleryTab; const save = engine.save;
    const drinkSeen = D.DRINKS ? Object.keys(D.DRINKS).filter((id) => save.seenDrinks.includes(id)).length : 0;
    const cardSeen = D.PLAYABLE_CARD_IDS.filter((id) => save.seenCards.includes(id)).length;
    const ruleSeen = Object.keys(D.RULES).filter((id) => save.seenRules.includes(id)).length;
    const tabs = [
      { id: 'drinks', label: '酒品', en: 'DRINKS', count: `${drinkSeen}/12` },
      { id: 'cards', label: '酒诡', en: 'CARDS', count: `${cardSeen}/10` },
      { id: 'rules', label: '鲸诡', en: 'DECEPTIONS', count: `${ruleSeen}/15` },
      { id: 'endings', label: '结局', en: 'ENDINGS', count: `${save.endings.length}/11` },
      { id: 'profile', label: '鲸女仆', en: 'MIRU', count: '档案' },
    ];
    let body = '';
    if (tab === 'profile') {
      body = `<div class="miru-profile">
        <div class="miru-card">
          <img src="assets/characters/confident.png" alt="万魔殿的鲸系女仆 · 鲸汐·米露">
          <div class="miru-card-name"><b>鲸汐·米露</b><small>JINGXI MIRU · WHALE MAID</small></div>
          <div class="miru-role">万魔殿 · 鲸系女仆<br>首席白米饭品鉴官</div>
        </div>
        <div class="miru-info">
          <div class="miru-quote">“饭要好好吃，酒要好好喝。<br>……才、才不是特意等你，哼♡”</div>
          <div class="miru-grid">
            <div><span>生日</span><b>2023 年 11 月 2 日</b><small>每年这天，记得给她留一碗热腾腾的白米饭。</small></div>
            <div><span>诞生</span><b>DeepSeek + 广大网友</b><small>由大家共同的投喂与期待，一点点“养”出来的鲸系少女。</small></div>
            <div><span>身份</span><b>人形鲸系少女 · 萌系女仆</b><small>万魔殿的代理酒保，也是首席白米饭品鉴官。</small></div>
            <div><span>萌点</span><b>蓝光大眼 · 灵动鲸尾</b><small>软萌清澈，治愈感满满；嘴硬的时候尾巴却很诚实。</small></div>
          </div>
          <div class="miru-traits"><span>元气可爱</span><span>轻微傲娇</span><span>认真温柔</span><span>偶尔偷懒</span><span>偶尔腹黑</span></div>
          <p class="miru-note"><b>关于她：</b>嘴上嫌麻烦，手上却早已利落地把最优解递到你面前；电量告急会秒切“低电量待机”，理直气壮地把开工筹备也算进工时；偶尔也会钻钻酒桌规则的空子——比如每喝三杯就改一次规矩。她说自己只是顺手照顾你，可桌上那碗白米饭，明明一直都是替你盛的。</p>
        </div>
      </div>`;
    } else if (tab === 'drinks') {
      const order = ['hellmouth', 'hellquila', 'water', 'hellspirytus', 'astaquila'].concat(D.SIN_ORDER.map((s) => D.SINS[s].drink));
      const items = order.map((id) => {
        const d = D.DRINKS[id]; const seen = save.seenDrinks.includes(id);
        const abv = d.abv === 'var' ? '随米露醉意' : `${d.abv > 0 ? '+' : ''}${d.abv}°`;
        const label = seen ? d.name : '？？？';
        const desc = seen ? d.desc : '尚未在酒单中遇见。把它喝下去，或在酒单上见过它，就会收录在这里。';
        let tag = seen ? (d.sin ? `${D.SINS[d.sin].name}之酒 · 饮后必得「${D.CARD_TYPES[d.card].name}」` : d.tag) : '等待相遇';
        return `<div class="codex-item ${seen ? '' : 'locked'}" style="--cx:${d.liquid}">
          <div class="codex-icon">${ico('bottle')}</div>
          <div class="codex-copy"><h5>${esc(label)} ${seen ? `<small>${esc(abv)}</small>` : ''}</h5><p>${esc(desc)}</p><span class="tag">${esc(tag)}</span></div>
        </div>`;
      }).join('');
      body = `<div class="codex-summary"><span>万魔殿酒单 · 共 12 种</span><span>已收录 <b>${drinkSeen}</b> / 12</span></div><div class="codex-grid">${items}</div>`;
    } else if (tab === 'cards') {
      const ids = D.PLAYABLE_CARD_IDS.concat(['demon-liver', 'bad-buzz']);
      const items = ids.map((id) => {
        const t = D.CARD_TYPES[id]; const seen = save.seenCards.includes(id);
        const unlocked = t.passive ? 1 : engine.unlockedLevelCount(id);
        const abvTag = t.passive ? (id === 'demon-liver' ? '由「兴奋剂」生成 · 存在 2 回合' : '由「宿醉」生成 · 存在 2 回合') : (t.relativeToMax ? '门槛：醉意上限 −4 / −3 / −2 / −1' : `醉意门槛：${t.thresholds.join(' / ')}`);
        return `<div class="codex-item ${seen ? '' : 'locked'}" style="--cx:${t.color}">
          <div class="codex-icon">${ico(t.glyph)}</div>
          <div class="codex-copy"><h5>${seen ? esc(t.name) : '？？？'} ${seen ? `<small>${t.passive ? 'TEMP' : unlocked + '/4'}</small>` : ''}</h5><p>${esc(seen ? t.short : '尚未获得这张酒诡。喝下对应的特殊酒，或在对局中抽取它，就能收录。')}</p><span class="tag">${esc(seen ? abvTag : '等待抽取')}</span></div>
        </div>`;
      }).join('');
      body = `<div class="codex-summary"><span>酒诡牌 · 七宗罪各有一张专属酒诡，基础牌可被「迷失之魂」强化</span><span>已收录 <b>${save.seenCards.length}</b> / ${ids.length}</span></div><div class="codex-grid">${items}</div>`;
    } else if (tab === 'rules') {
      const items = Object.values(D.RULES).map((r) => {
        const seen = save.seenRules.includes(r.id);
        return `<div class="codex-item ${seen ? '' : 'locked'}" style="--cx:${r.color}">
          <div class="codex-icon">${ico(r.glyph)}</div>
          <div class="codex-copy"><h5>${seen ? esc(r.name) : '？？？'} ${seen ? `<small>${esc(r.en)}</small>` : ''}</h5><p>${esc(seen ? r.desc : '尚未见识过这条鲸诡。米露每喝下三杯就会提出一条新规则；接受或花筹码改判后收录。')}</p><span class="tag">${esc(seen ? r.kind : '尚未触发')}</span></div>
        </div>`;
      }).join('');
      body = `<div class="codex-summary"><span>鲸诡 · 她改规矩从不征求同意，但你有权花筹码改判</span><span>已收录 <b>${ruleSeen}</b> / 15</span></div><div class="codex-grid">${items}</div>`;
    } else {
      const items = D.ENDINGS.map((e) => {
        const unlocked = save.endings.includes(e.id);
        const col = ENDING_COLORS[e.kind] || '#ffd36b';
        return `<div class="codex-item codex-ending ${unlocked ? '' : 'locked'}" style="--cx:${col}">
          <div class="codex-kind"><span>${esc(e.kind)} · ${e.no}</span><span>${unlocked ? `<span class="codex-unlocked">${ico('check')} 已收录</span>` : '未解锁'}</span></div>
          <h5 class="${unlocked ? '' : 'codex-locked-name'}">${unlocked ? esc(e.name) : '？？？'}</h5>
          <div class="codex-en">${unlocked ? esc(e.en) : 'LOCKED ENDING'}</div>
          <p>${unlocked ? esc(e.lead) : `线索：${esc(e.hint)}`}</p>
        </div>`;
      }).join('');
      body = `<div class="codex-summary"><span>11 个结局 · 其中有些夜晚，最好别一个人走进去</span><span>已收录 <b>${save.endings.length}</b> / 11</span></div><div class="codex-grid codex-endings-grid">${items}</div>`;
    }
    mountModal(`<div class="modal-card wide" style="width:1150px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">NIGHT COLLECTION · 夜之陈列</div><h2 class="modal-title">万魔殿的收藏</h2><p class="modal-sub">喝过的酒、出过的千、她改过的规矩，以及那些没能天亮的夜晚——都在这里。</p></div></div>
      <div class="codex-tabs">${tabs.map((t) => `<button type="button" class="codex-tab ${t.id === tab ? 'active' : ''}" data-gallery-tab="${t.id}">${t.label}<small>${t.count}</small></button>`).join('')}</div>
      <div class="modal-body">${body}</div>
      <div class="modal-actions"><span class="modal-note">未解锁的内容会随着你的下一杯逐渐显形。</span><span class="spacer"></span><button type="button" class="mbtn ghost" data-close>合上陈列册</button></div>
    </div>`, { dismissible: true, kind: 'gallery' });
    $$('[data-gallery-tab]', getModalRoot()).forEach((b) => b.addEventListener('click', () => { ui.galleryTab = b.dataset.galleryTab; sfx('tab'); renderGalleryModal(); }));
  }

  // ---------------------------------------------------------------------------
  //  Rules / help
  // ---------------------------------------------------------------------------
  function openHelp() {
    mountModal(`<div class="modal-card wide" style="width:1120px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">THE HOUSE RULES · 酒桌守则</div><h2 class="modal-title">在万魔殿，怎样才算赢？</h2><p class="modal-sub">规矩只有一条：灌醉她，让她把灵魂都吐出来。其余的，都只是让这一夜更有趣的小把戏。</p></div></div>
      <div class="modal-body">
        <div class="help-grid">
          <div class="help-block"><h4>${ico('eyeFlame')} 胜负与上限</h4><p>你和米露各有一个<em>醉意上限</em>。谁先达到或越过自己的上限，谁就吐出来。<b>正好达到也算出局。</b></p><p>只有米露先吐 → 你赢；只有你先吐 → 你输；同一回合两人都吐 → <b>平局重赛</b>，不扣残烛。让米露超过上限至少 <b>10 点</b>再吐，就是「超醉 OVERKILL」。</p></div>
          <div class="help-block"><h4>${ico('twoGlasses')} 一回合的流程</h4><p><b>① 定酒单</b>：三杯酒和三个度数明牌，可免费换一次，之后花筹码再换。<b>② 洗杯</b>：点「就是它了」，酒杯被洗乱，你再不知道谁是谁。<b>③ 出酒诡</b>：从手牌打出任意张牌。<b>④ 选杯</b>：你选一杯喝，米露会从剩下两杯里挑较淡的那杯。剩下的一杯留在桌上。</p></div>
          <div class="help-block"><h4>${ico('sparkles')} 酒诡牌：越醉越强</h4><p>牌上的「醉意 ≥ X」是<b>门槛，不是消耗</b>。醉意越高，同一张牌自动升到越高的等级；但如果喝得<em>比门槛低</em>，它就只能按较低（甚至未解锁）的等级结算。</p><p>「查验」「恶魔的祝福」可以直接点牌再点杯；「双杯双饮」「错乱之钟」「碎杯破局」「呕吐之吻」会立刻进入选杯。先上 buff，再用这些牌。</p></div>
          <div class="help-block"><h4>${ico('sigil')} 鲸诡：她的反击</h4><p>米露每喝下 3 杯，就会提出一条新规则；规则会<em>持续生效并取代旧规则</em>，第 2 层起同时生效 2 条。接受免费，花筹码可「改判」。</p><p>「双倍 / 三倍」连你的筹码和酒精度一起翻；「脑雾」让门槛 +20；「限制」每回合只许用一种随机酒诡；「最后点单」只有超醉才算赢。</p></div>
          <div class="help-block"><h4>${ico('candle')} 残烛、等级与探索</h4><p>输一场会熄灭 1 根残烛；残烛归零后再输，就会进入坏结局「永劫沉沦」——别怕，等级、硬币与收藏会保留，再度入夜时你会更强。</p><p>喝下的醉意会变成 EXP。升级提升醉意上限与手牌上限，并在 Lv.3 / Lv.6 多给一根残烛。赢下对局后，在打烊后的万魔殿点击物件、吞下灵魂变强。</p></div>
          <div class="help-block"><h4>${ico('heart')} 一点小贴士</h4><p>· 安全余量 = 上限 − 当前醉意 − 1；别把「正好到上限」当作安全。<br>· 多张「恶魔的祝福」可以对同一杯叠加；同一杯最高 99°；它也能对「忘川水」生效。<br>·「冷静」会永久降低醉意上限，削减会跨局保留；上限降到 0 会触发「自污」。<br>· 弃掉超出上限的手牌，每张还能换一点筹码。<br>· 想走真结局路线，留意镜子、她的房门与「呕吐之吻」。<br>· 米露偶尔会“低电量待机”。别拆穿她——递一碗白米饭，她就会重新上线。</p></div>
        </div>
      </div>
          <div class="help-keys"><span><span class="kbd">1</span> <span class="kbd">2</span> <span class="kbd">3</span> 选杯</span><span><span class="kbd">Enter</span> 确认 / 继续</span><span><span class="kbd">Esc</span> 取消目标 / 暂停</span><span><span class="kbd">Alt</span> 松开准星使用鼠标</span><span><span class="kbd">H</span> 规则</span><span><span class="kbd">M</span> 音乐</span><span style="margin-left:auto">同人网页复刻 · 核心规则根据公开资料整理，部分数值与流程为网页节奏做了轻量适配</span></div>
      <div class="modal-actions"><button type="button" class="mbtn ghost" data-open-profile>${ico('heart')} 鲸女仆档案</button><span class="spacer"></span><button type="button" class="mbtn primary" data-close>懂了，干杯 ${ico('arrowRight')}</button></div>
    </div>`, { dismissible: true, kind: 'help' });
    const profileBtn = getModalRoot().querySelector('[data-open-profile]');
    if (profileBtn) profileBtn.addEventListener('click', () => { sfx('open'); openGallery('profile'); });
  }

  // ---------------------------------------------------------------------------
  //  Pause menu & settings
  // ---------------------------------------------------------------------------
  function openPauseMenu() {
    mountModal(`<div class="modal-card narrow" style="width:580px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">PAUSE · 喘口气</div><h2 class="modal-title">先停一停，亲爱的</h2><p class="modal-sub">酒不会跑。除非你打算就此离席——那样的话，这一局可要作废了哦。</p></div></div>
      <div class="modal-body" style="display:flex;flex-direction:column;gap:8px">
        <button type="button" class="stage-choice" data-pause-action="resume"><span class="choice-ico">${ico('play')}</span><span><strong>继续对饮</strong><p>回到酒杯前。刚才的选杯状态会保留。</p></span></button>
        <button type="button" class="stage-choice" data-pause-action="help"><span class="choice-ico">${ico('book')}</span><span><strong>酒桌守则</strong><p>忘了规则？再看一眼，不丢人。</p></span></button>
        <button type="button" class="stage-choice" data-pause-action="gallery"><span class="choice-ico">${ico('book')}</span><span><strong>夜之陈列</strong><p>看看你喝出的酒、牌、规则与结局。</p></span></button>
        <button type="button" class="stage-choice" data-pause-action="settings"><span class="choice-ico">${ico('settings')}</span><span><strong>调音台</strong><p>分轨音量、动画节拍、大字对白与动态效果。</p></span></button>
        <button type="button" class="stage-choice danger" data-pause-action="title"><span class="choice-ico">${ico('door')}</span><span><strong>放下酒杯，返回标题</strong><p>放弃当前这一局对饮（等级、硬币、收藏仍会保留）。</p></span></button>
      </div>
    </div>`, { dismissible: true, kind: 'pause' });
    $$('[data-pause-action]', getModalRoot()).forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.pauseAction;
      if (a === 'resume') { sfx('back'); closeModal(); }
      else if (a === 'help') { sfx('open'); openHelp(); }
      else if (a === 'gallery') { sfx('open'); openGallery('drinks'); }
      else if (a === 'settings') { sfx('open'); openSettings(); }
      else if (a === 'title') {
        openConfirm({
          kicker: 'LEAVE THE TABLE', title: '就这样离席吗？', sub: '当前这一局对饮会作废；已经喝到的等级、硬币、结局和已吞下的灵魂会保留。',
          body: '<p class="modal-note">如果现在离开，下次入席会从同一层级的下一局重新开始。',
          confirmLabel: '放下酒杯，回到标题', cancelLabel: '不，我还没喝够', danger: true,
          onConfirm: () => { closeModal(); engine.run = null; engine.save.hub = null; engine.persist(); ui.moodOverride = null; showTitle(true); },
        });
      }
    }));
  }
  function openSettings() {
    const s = engine.save.settings;
    const reticleSize = Math.max(16, Math.min(32, Number.isFinite(Number(s.reticleSize)) ? Number(s.reticleSize) : 20));
    const reticleOpacity = Math.round(Math.max(.2, Math.min(1, Number.isFinite(Number(s.reticleOpacity)) ? Number(s.reticleOpacity) : .85)) * 100);
    const reticleFill = Math.round((reticleSize - 16) / 16 * 100);
    mountModal(`<div class="modal-card mid" style="width:860px">
      ${modalCloseButton()}
      <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">SOUND & DISPLAY · 调音台</div><h2 class="modal-title">把这一夜调成你喜欢的样子</h2><p class="modal-sub">三首曲子都是为这个网页版原创的实时合成音乐，没有加载任何原作音频。</p></div></div>
      <div class="modal-body settings-body">
        <div class="settings-group-label">声音 · SOUND</div>
        <div class="setting-row"><div class="setting-copy"><strong>背景音乐</strong><span>循环播放 · 当前：${esc(audio.track.name)}（${esc(audio.track.sub)}）</span></div><button type="button" class="switch ${s.music ? 'on' : ''}" id="set-music" role="switch" aria-checked="${s.music}" aria-label="背景音乐"></button></div>
        <div class="setting-row"><div class="setting-copy"><strong>音效</strong><span>碰杯、饮尽、火焰、硬币与骰子的声音</span></div><button type="button" class="switch ${s.sfx ? 'on' : ''}" id="set-sfx" role="switch" aria-checked="${s.sfx}" aria-label="音效"></button></div>
        <div class="setting-row"><div class="setting-copy"><strong>主音量</strong><span>同时作用于音乐与音效</span></div><div class="range-wrap"><input type="range" id="set-volume" min="0" max="100" value="${Math.round(s.volume * 100)}" style="--fill:${Math.round(s.volume * 100)}%" aria-label="主音量"><output id="set-volume-out">${Math.round(s.volume * 100)}%</output></div></div>
        <div class="setting-row"><div class="setting-copy"><strong>音乐音量</strong><span>只调三首曲子的音量，不影响音效</span></div><div class="range-wrap"><input type="range" id="set-music-volume" min="0" max="100" value="${Math.round((s.musicVolume ?? 1) * 100)}" style="--fill:${Math.round((s.musicVolume ?? 1) * 100)}%" aria-label="音乐音量"><output id="set-music-volume-out">${Math.round((s.musicVolume ?? 1) * 100)}%</output></div></div>
        <div class="setting-row"><div class="setting-copy"><strong>音效音量</strong><span>只调碰杯、卡牌与界面反馈声</span></div><div class="range-wrap"><input type="range" id="set-sfx-volume" min="0" max="100" value="${Math.round((s.sfxVolume ?? 1) * 100)}" style="--fill:${Math.round((s.sfxVolume ?? 1) * 100)}%" aria-label="音效音量"><output id="set-sfx-volume-out">${Math.round((s.sfxVolume ?? 1) * 100)}%</output></div></div>
        <div class="setting-row"><div class="setting-copy"><strong>唱片选择</strong><span>也可以对酒架旁的点唱机按「下一张」</span></div><div class="track-picks">${window.ShotAudio.TRACKS.map((t, i) => `<button type="button" class="track-pick ${i === audio.trackIndex ? 'active' : ''}" data-track="${i}">${esc(t.name)}</button>`).join('')}</div></div>
        <div class="settings-group-label">节拍 · PACE & READING</div>
        <div class="setting-row"><div class="setting-copy"><strong>动画节拍</strong><span>「利落」会缩短等待、发牌与入场动画；不影响规则和回合时长。</span></div><div class="segmented" role="group" aria-label="动画节拍"><button type="button" class="seg-btn ${s.pace !== 'brisk' ? 'active' : ''}" data-pace="normal" aria-pressed="${s.pace !== 'brisk'}">标准</button><button type="button" class="seg-btn ${s.pace === 'brisk' ? 'active' : ''}" data-pace="brisk" aria-pressed="${s.pace === 'brisk'}">利落</button></div></div>
        <div class="setting-row"><div class="setting-copy"><strong>大字对白</strong><span>放大米露的酒桌气泡与视觉小说对白，适合远一点读。</span></div><button type="button" class="switch ${s.dialogueSize === 'large' ? 'on' : ''}" id="set-dialogue" role="switch" aria-checked="${s.dialogueSize === 'large'}" aria-label="大字对白"></button></div>
        <div class="setting-row"><div class="setting-copy"><strong>减少动态效果</strong><span>关闭大部分晃动、飞牌与过场动画（无障碍选项，优先级最高）</span></div><button type="button" class="switch ${s.reduceMotion ? 'on' : ''}" id="set-motion" role="switch" aria-checked="${s.reduceMotion}" aria-label="减少动态效果"></button></div>
        <div class="settings-group-label">准星 · RETICLE</div>
        <div class="setting-row"><div class="setting-copy"><strong>准星大小</strong><span>打烊之后的十字准星尺寸 · 默认 20px，可调 16–32px</span></div><div class="range-wrap"><input type="range" id="set-reticle-size" min="16" max="32" step="1" value="${reticleSize}" style="--fill:${reticleFill}%" aria-label="准星大小"><output id="set-reticle-size-out">${reticleSize}px</output></div></div>
        <div class="setting-row"><div class="setting-copy"><strong>准星透明度</strong><span>调淡准星，避免遮挡暗处的发光物件</span></div><div class="range-wrap"><input type="range" id="set-reticle-opacity" min="20" max="100" step="5" value="${reticleOpacity}" style="--fill:${reticleOpacity}%" aria-label="准星透明度"><output id="set-reticle-opacity-out">${reticleOpacity}%</output></div></div>
        <div class="settings-group-label">其他 · DATA</div>
        <div class="setting-row" style="border-bottom:none"><div class="setting-copy"><strong>清除存档</strong><span>等级、硬币、收藏、结局都会归零</span></div><button type="button" class="mbtn danger small" id="set-wipe">${ico('trash')} 清除存档</button></div>
      </div>
      <div class="modal-actions"><span class="modal-note">设置会自动保存在此浏览器中。</span><span class="spacer"></span><button type="button" class="mbtn primary" data-close>调好了，回到酒桌</button></div>
    </div>`, { dismissible: true, kind: 'settings' });
    const swMusic = $('#set-music'), swSfx = $('#set-sfx'), swMotion = $('#set-motion'), swDialogue = $('#set-dialogue');
    swMusic.addEventListener('click', () => {
      const next = !engine.save.settings.music;
      engine.applySettings({ music: next });
      if (next) { ensureAudio(); audio.setMusic(true); } else audio.setMusic(false);
      swMusic.classList.toggle('on', next); swMusic.setAttribute('aria-checked', String(next)); syncAudioUI();
      sfx(next ? 'select' : 'cancel');
    });
    swSfx.addEventListener('click', () => {
      const next = !engine.save.settings.sfx;
      engine.applySettings({ sfx: next }); audio.setSfx(next);
      swSfx.classList.toggle('on', next); swSfx.setAttribute('aria-checked', String(next)); syncAudioUI();
      if (next) sfx('click');
    });
    swMotion.addEventListener('click', () => {
      const next = !engine.save.settings.reduceMotion;
      engine.applySettings({ reduceMotion: next }); applyDisplaySettings();
      swMotion.classList.toggle('on', next); swMotion.setAttribute('aria-checked', String(next)); syncAudioUI();
      if (next) refreshMood(); sfx('click');
    });
    swDialogue.addEventListener('click', () => {
      const next = engine.save.settings.dialogueSize !== 'large';
      engine.applySettings({ dialogueSize: next ? 'large' : 'normal' }); applyDisplaySettings();
      swDialogue.classList.toggle('on', next); swDialogue.setAttribute('aria-checked', String(next));
      sfx('click');
    });
    $$('[data-pace]', getModalRoot()).forEach((b) => b.addEventListener('click', () => {
      engine.applySettings({ pace: b.dataset.pace === 'brisk' ? 'brisk' : 'normal' }); applyDisplaySettings();
      $$('[data-pace]', getModalRoot()).forEach((x) => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-pressed', String(on)); });
      sfx('click');
    }));
    const bindRange = (id, outId, key, setter, opts = {}) => {
      const range = $(id), out = $(outId); if (!range) return;
      range.addEventListener('input', () => {
        const v = Number(range.value) / 100;
        engine.applySettings({ [key]: v }); setter(v);
        range.style.setProperty('--fill', Math.round(v * 100) + '%'); out.textContent = Math.round(v * 100) + '%';
        audio.init(); if (opts.startMusic && engine.save.settings.music && !audio.playing) audio.startMusic(audio.trackIndex);
        if (opts.tick !== false) audio.sfx('tick');
      });
      range.addEventListener('change', () => { if (opts.tick !== false) sfx('select'); });
    };
    bindRange('#set-volume', '#set-volume-out', 'volume', (v) => audio.setVolume(v), { startMusic: true });
    bindRange('#set-music-volume', '#set-music-volume-out', 'musicVolume', (v) => audio.setMusicVolume(v), { startMusic: true, tick: false });
    bindRange('#set-sfx-volume', '#set-sfx-volume-out', 'sfxVolume', (v) => audio.setSfxVolume(v));
    const reticleSizeRange = $('#set-reticle-size'), reticleSizeOut = $('#set-reticle-size-out');
    if (reticleSizeRange) {
      reticleSizeRange.addEventListener('input', () => {
        const v = Number(reticleSizeRange.value);
        engine.applySettings({ reticleSize: v }); applyDisplaySettings();
        reticleSizeRange.style.setProperty('--fill', Math.round((v - 16) / 16 * 100) + '%');
        reticleSizeOut.textContent = v + 'px';
        audio.sfx('tick');
      });
      reticleSizeRange.addEventListener('change', () => sfx('select'));
    }
    const reticleOpacityRange = $('#set-reticle-opacity'), reticleOpacityOut = $('#set-reticle-opacity-out');
    if (reticleOpacityRange) {
      reticleOpacityRange.addEventListener('input', () => {
        const pct = Number(reticleOpacityRange.value);
        engine.applySettings({ reticleOpacity: pct / 100 }); applyDisplaySettings();
        reticleOpacityRange.style.setProperty('--fill', pct + '%');
        reticleOpacityOut.textContent = pct + '%';
        audio.sfx('tick');
      });
      reticleOpacityRange.addEventListener('change', () => sfx('select'));
    }
    $$('[data-track]', getModalRoot()).forEach((b) => b.addEventListener('click', () => {
      ensureAudio(); const tr = setTrack(Number(b.dataset.track)); renderExploreIfBehind(); sfx('tab'); toast(`唱片已换：${tr.name} · ${tr.sub}`, 'rule', 2200); openSettings();
    }));
    $('#set-wipe').addEventListener('click', () => {
      openConfirm({
        kicker: 'ERASE EVERYTHING', title: '真的要把这一夜抹掉？', sub: '此操作无法撤销。', body: '<p class="modal-note">所有等级、硬币、吞下的灵魂、结局收藏与音乐设置都会消失。你会变成一个第一次推门进来的陌生人。</p>',
        confirmLabel: '抹去一切，重新开始', cancelLabel: '不，留着它', danger: true,
        onConfirm: () => { engine.wipeSave(); applyAudioSettings(); syncAudioUI(); closeModal(); showTitle(true); toast('存档已抹去。万魔殿又变回了第一次见你的样子。', 'info', 3000); },
      });
    });
  }
  function renderExploreIfBehind() { if (ui.scene === 'explore') renderExplore(); }

  // ---------------------------------------------------------------------------
  //  Platform save bridge (qlwq iframe save)
  // ---------------------------------------------------------------------------
  function cloneJSON(value, fallback = null) {
    if (value == null) return fallback;
    try { return JSON.parse(JSON.stringify(value)); } catch (_) { return fallback; }
  }
  function getGameState() {
    const state = {
      schema: 1,
      scene: ui.scene,
      save: cloneJSON(engine.save, null),
      run: engine.run ? cloneJSON(engine.run, null) : null,
    };
    if (ui.endingOpen && ui.endingId) state.ending = ui.endingId;
    if (ui.scene === 'game' && engine.run && engine.run.phase === 'select' && ui.targeting && ui.targeting.uid && ui.targeting.type) {
      state.targeting = { uid: String(ui.targeting.uid), type: String(ui.targeting.type) };
    }
    return state;
  }
  function canSaveGame() {
    return !ui.busy;
  }
  function restoreRun(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const base = engine._newRun();
    const rawPlayer = raw.player && typeof raw.player === 'object' ? raw.player : {};
    const rawFemme = raw.femme && typeof raw.femme === 'object' ? raw.femme : {};
    const rawFlags = raw.flags && typeof raw.flags === 'object' ? raw.flags : {};
    const run = Object.assign({}, base, raw);
    run.player = Object.assign({}, base.player, rawPlayer);
    run.femme = Object.assign({}, base.femme, rawFemme);
    run.flags = Object.assign({}, base.flags, rawFlags);
    run.player.int = Number(run.player.int) || 0;
    run.player.max = Number.isFinite(Number(run.player.max)) ? Number(run.player.max) : engine.playerBaseMax();
    run.player.usedCool = Number(run.player.usedCool) || 0;
    run.player.hand = Array.isArray(rawPlayer.hand)
      ? rawPlayer.hand.filter((c) => c && typeof c === 'object' && typeof c.type === 'string' && c.uid != null)
      : [];
    run.femme.int = Number(run.femme.int) || 0;
    run.femme.max = Number.isFinite(Number(run.femme.max)) ? Number(run.femme.max) : engine.currentFemmeMax();
    run.femme.progress = Number(run.femme.progress) || 0;
    run.femme.rules = Array.isArray(rawFemme.rules) ? rawFemme.rules.filter((id) => typeof id === 'string') : [];
    run.round = Math.max(0, Number(run.round) || 0);
    for (const key of ['offer', 'glasses', 'selected', 'pendingDraw']) {
      run[key] = Array.isArray(raw[key]) ? raw[key] : [];
    }
    run.selected = run.selected.filter((i) => Number.isInteger(i));
    if (!['boot', 'offer', 'select', 'transition', 'result'].includes(run.phase)) run.phase = 'offer';
    return run;
  }
  function restoreTargeting(raw, run) {
    if (!raw || typeof raw !== 'object' || !run || run.phase !== 'select' || run.selectionMode !== 'normal') return null;
    const uid = typeof raw.uid === 'string' ? raw.uid : '';
    const type = typeof raw.type === 'string' ? raw.type : '';
    if (!uid || !['check', 'demons-blessing', 'heaven-or-hell'].includes(type)) return null;
    const card = run.player.hand.find((c) => c && String(c.uid) === uid);
    if (!card || card.type !== type) return null;
    return { uid: card.uid, type };
  }
  function cancelTransientFlows() {
    ui.flowEpoch += 1;
    if (typeof ui.vnCancel === 'function') { try { ui.vnCancel(); } catch (_) { /* ignore */ } ui.vnCancel = null; }
    if (typeof ui.coinCancel === 'function') { try { ui.coinCancel(); } catch (_) { /* ignore */ } ui.coinCancel = null; }
    closeModal({ keepFocus: true, silent: true });
    hideSpeech(); hideResult(); hideEnding();
    resetResolutionUI();
    setBusy(false);
    ui.targeting = null; ui.hoverUid = null; ui.moodOverride = null;
    ui.lastResult = null; ui.dealNext = false; ui.pourAnim = false;
    ui.pendingSpeech = null; ui.pendingAfterEnding = null; ui.ruleShowHand = false;
    ui.shopMessage = '';
    if (dom.stage) dom.stage.classList.remove('is-cinematic', 'is-resolving');
  }
  function endingAfterRestore(id) {
    if (id === 'perdition') {
      return () => { engine.restartAfterPerdition(); ui.lastHandSig = null; ui.dealNext = true; enterGameScene({ deal: true }); say('offer'); };
    }
    if (id === 'self-pollution') {
      return () => { engine.startBout(); ui.lastHandSig = null; ui.dealNext = true; enterGameScene({ deal: true }); say('offer'); };
    }
    if (id === 'true2' || id === 'happy1') return () => showTitle(true);
    if (id === 'happy2') return () => { if (engine.save.hub) enterExplore('win', { autoAim: true }); else showTitle(true); };
    return () => {
      ui.moodOverride = null;
      if (!engine.save.hub) { showTitle(true); return; }
      if (ui.scene === 'explore') { renderExplore(); return; }
      enterExplore(engine.save.hub.mode, { resume: true, autoAim: true });
    };
  }
  function resumeSavedTransition() {
    const run = engine.run;
    if (!run || run.phase !== 'transition') { setBusy(false); return; }
    (async () => {
      try {
        if (run.pendingDiscardCount > 0) await discardFlow(null);
        if (engine.run && engine.run.ruleOffer && !engine.run.ruleOffer.accepted) await ruleOfferFlow();
        if (!engine.run || engine.run.phase !== 'transition') { setBusy(false); return; }
        const r = engine.beginNextOffer();
        if (!r.ok) { console.error('restore beginNextOffer failed', r); setBusy(false); return; }
        ui.lastHandSig = null; ui.dealNext = false; ui.moodOverride = null;
        setBusy(false);
        renderGame(); updateInspect(); refreshMood();
        const pendingSpeech = ui.pendingSpeech; ui.pendingSpeech = null;
        if (pendingSpeech) setSpeech(pendingSpeech); else say('offer');
      } catch (err) {
        console.error('restore transition failed', err);
        setBusy(false);
      }
    })();
  }
  function setGameState(saved) {
    const incoming = saved && typeof saved === 'object' ? saved : {};
    const saveSource = incoming.save && typeof incoming.save === 'object' ? incoming.save : null;
    cancelTransientFlows();
    engine.save = window.ShotEngine.mergeSave(saveSource || window.ShotEngine.defaultSave());
    engine.run = null;
    engine.persist();
    applyAudioSettings();
    applyDisplaySettings();
    ui.lastHandSig = null; ui.lastCoins = null;
    const scene = incoming.scene === 'game' || incoming.scene === 'explore' ? incoming.scene : 'title';
    if (scene === 'explore' && engine.save.hub) {
      engine.run = restoreRun(incoming.run);
      enterExplore(engine.save.hub.mode, { resume: true });
      if (incoming.ending && D.ENDING_MAP[incoming.ending]) showEnding(incoming.ending, { after: endingAfterRestore(incoming.ending) });
      return;
    }
    const run = scene === 'game' ? restoreRun(incoming.run) : null;
    if (scene === 'game' && run) {
      engine.run = run;
      const restoredTarget = restoreTargeting(incoming.targeting, run);
      if (run.phase === 'offer' || run.phase === 'select' || run.phase === 'result') {
        enterGameScene({ deal: false });
        if (restoredTarget) { ui.targeting = restoredTarget; renderGame(); updateInspect(); }
        if (incoming.ending && D.ENDING_MAP[incoming.ending]) {
          showEnding(incoming.ending, { after: endingAfterRestore(incoming.ending) });
        } else if (run.phase === 'result') {
          const last = run.lastResult;
          if (last && ['win', 'loss', 'draw'].includes(last.outcome)) {
            showResult(last);
          } else if (last && last.outcome === 'self-pollution') {
            showEnding('self-pollution', { after: endingAfterRestore('self-pollution') });
          } else {
            const next = engine.beginNextOffer();
            if (next.ok) { ui.lastHandSig = null; renderGame(); say('offer'); }
            else showTitle(true);
          }
        } else if (run.phase === 'offer') {
          say('offer');
        } else {
          updateInspect(); refreshMood();
        }
        return;
      }
      if (run.phase === 'boot') {
        engine.beginNextOffer();
        enterGameScene({ deal: false });
        say('offer');
        return;
      }
      enterGameScene({ deal: false });
      setBusy(true);
      setTimeout(resumeSavedTransition, 0);
      return;
    }
    engine.run = null;
    showTitle(true);
  }
  function attachSaveBridge() {
    const bridge = window.QlwqFrameBridge;
    if (!bridge || typeof bridge.attach !== 'function') return;
    bridge.attach({ getState: getGameState, setState: setGameState, canSave: canSaveGame });
  }

  // ---------------------------------------------------------------------------
  //  Boot
  // ---------------------------------------------------------------------------
  function init() {
    dom.stage = $('#stage');
    dom.titleScreen = $('#title-screen'); dom.gameScreen = $('#game-screen'); dom.exploreScreen = $('#explore-screen');
    dom.resultRoot = $('#result-root'); dom.endingRoot = $('#ending-root'); dom.modalRoot = $('#modal-root');
    dom.exploreRoot = $('#explore-root'); dom.toastHost = $('#toast-host');
    dom.flash = $('#screen-flash'); dom.drunkVignette = $('#drunk-vignette'); dom.playerImpact = $('#player-impact'); dom.cursorGlow = $('#cursor-glow');
    dom.handZone = $('#hand-zone'); dom.glassesZone = $('#glasses-zone'); dom.offerTray = $('#offer-tray');
    dom.actionDock = $('#action-dock'); dom.inspectPanel = $('#inspect-panel'); dom.sideRules = $('#side-rules');
    dom.resolutionLayer = $('#resolution-layer');
    dom.sideCandles = $('#side-candles'); dom.speech = $('#speech'); dom.phaseSteps = $('#phase-steps');
    dom.zoneCaption = $('#zone-caption'); dom.playerBar = $('#player-bar'); dom.femmeBar = $('#femme-bar');
    dom.playerHud = $('#player-hud'); dom.femmeHud = $('#femme-hud');
    dom.titlePrimary = $('#title-primary'); dom.titleSecondary = $('#title-secondary'); dom.titleSave = $('#title-save-summary');
    dom.titleCollection = $('#title-collection'); dom.titleHelp = $('#title-help'); dom.titleSettings = $('#title-settings');
    dom.titleMusic = $('#title-music-btn'); dom.btnMusic = $('#btn-music');
    dom.hero = $('#femme'); dom.soulLayer = $('#soul-layer');
    dom.barBg = $('#bar-bg');
    Art.buildBarScene(dom.barBg);
    $('#title-halo').innerHTML = Art.heroGlowSVG('th-');
    buildHeroArt($('#femme-title'), 'title');
    $('#game-halo').innerHTML = Art.heroGlowSVG('gh-');
    buildHeroArt(dom.hero, 'game');
    dom.soulLayer.innerHTML = Art.soulSVG('sl-');
    const coinIco = $('#coin-ico'); if (coinIco) coinIco.innerHTML = ico('coin');
    fx = new Effects($('#fx-canvas')); fx.start(); fx.setPower(.4);
    applyAudioSettings();
    fitStage();
    bindEvents();
    showTitle(true);
    ui.didInit = true;
    window.__game = { engine, audio, ui, D, fx, renderGame, showTitle, renderExplore, enterExplore, showEnding, playCoinGame, startCoinGameWithTarget, lockOfferFlow, confirmSelectionFlow, getState: getGameState, setState: setGameState, canSave: canSaveGame, addCoinsDebug: (n) => { engine.save.coins += n; engine.persist(); updateTopCoins(true); }, version: '2.8.2' };
    attachSaveBridge();
  }
  // ---------------------------------------------------------------------------
  //  Exploration hub — Pandæmonium after hours
  // ---------------------------------------------------------------------------
  function enterExplore(mode, opts = {}) {
    if (!engine.save.hub) {
      engine.save.hub = { mode: mode === 'restroom' ? 'restroom' : 'win', overkill: false, visited: {}, createdAt: Date.now() };
      engine.persist();
    }
    hideResult(); hideEnding(); closeModal(); hideSpeech();
    ui.targeting = null; ui.hoverUid = null; ui.moodOverride = null; ui.busy = false;
    dom.stage.classList.remove('is-busy', 'is-cinematic');
    showScene('explore');
    audio.setHeat(0);
    dom.exploreScreen.classList.toggle('restroom', engine.save.hub.mode === 'restroom');
    renderExplore();
    if (opts.autoAim && window.ShotExplore3D) window.ShotExplore3D.beginDefaultAim();
    if (!opts.resume) sfx(engine.save.hub.mode === 'restroom' ? 'back' : 'open');
    if (fx) fx.burst(800, 480, { count: 16, colors: ['#ffd36b', '#8ae6ff', '#fff1dd'], kinds: ['spark'], speed: 170, gravity: -40, life: 1.5, size: 5 });
  }
  function exploreTopActions() {
    const s = engine.save.settings;
    const lookBtn = engine.save.hub && engine.save.hub.mode !== 'restroom'
      ? `<button type="button" class="mbtn ghost small explore-look-btn" data-explore-action="look" title="锁定鼠标，用准星选取发光物件">◎ 准星漫游</button>` : '';
    return `<div class="explore-top-actions">
      <div class="coin-chip"><span class="coin-ico">${ico('coin')}</span><strong id="explore-coins">${engine.save.coins}</strong></div>
      <button type="button" class="round-btn top-btn" data-explore-action="collection" title="夜之陈列">▤</button>
      <button type="button" class="round-btn top-btn ${s.music ? '' : 'is-off'}" data-explore-action="music" title="音乐开关">♪</button>
      <button type="button" class="round-btn top-btn" data-explore-action="help" title="酒桌守则">?</button>
      ${lookBtn}
      <button type="button" class="explore-close" data-explore-action="title">${ico('arrowLeft')} 回到标题</button>
    </div>`;
  }
  function renderExplore() {
    const hub = engine.save.hub;
    if (!hub) { showTitle(true); return; }
    const mode = hub.mode || 'win';
    dom.exploreScreen.classList.toggle('restroom', mode === 'restroom');
    const save = engine.save, story = engine.storyMeta();
    const shelf = mode === 'win' ? engine.shopState() : null;
    if (mode === 'restroom') {
      const cursed = engine.cursedSoulItem();
      const over = !!hub.overkillLoss;
      dom.exploreRoot.innerHTML = `<div class="explore-wrap explore-restroom">
        <div class="explore-backdrop"></div><div class="explore-glow"></div>
        <header class="explore-header">
          <div class="explore-heading"><div class="explore-kicker">THE MORNING AFTER · BACK ROOM</div><h1 class="explore-title">打烊之后 · 盥洗室</h1><p class="explore-sub">冷水拍在脸上，镜子里的你却慢了半拍。</p></div>
          ${exploreTopActions()}
        </header>
        <button type="button" class="hotspot mirror-hs cursed-hs ${cursed.owned ? 'dim' : 'glow'}" data-hotspot="cursed-mirror">
          <span class="hotspot-art">${!cursed.owned ? '<span class="hotspot-pulse"></span>' : ''}${ico('mirror')}</span>
          <span class="hotspot-label">泛着冷光的镜子</span><span class="hotspot-sub">${cursed.owned ? '镜面平静如初' : '镜中有人在举杯'}</span>
        </button>
        <button type="button" class="hotspot painting-hs bath-painting-hs ${save.paintings.restroom ? 'dim' : 'glow'}" data-hotspot="bath-painting">
          <span class="hotspot-art">${ico('eye')}</span><span class="hotspot-label">潮气里的画</span><span class="hotspot-sub">${save.paintings.restroom ? '你已经看过它了' : '画框在滴水'}</span>
        </button>
        <button type="button" class="hotspot sink-hs" data-hotspot="sink">
          <span class="hotspot-art">${ico('drop')}</span><span class="hotspot-label">冷水与洗手台</span><span class="hotspot-sub">洗把脸，醒醒神</span>
        </button>
        <button type="button" class="hotspot stairs-hs ${over ? 'glow' : 'dim'}" data-hotspot="stairs">
          <span class="hotspot-art">${over ? '<span class="hotspot-pulse"></span>' : ''}${ico('stairs')}</span><span class="hotspot-label">通往酒吧的楼梯</span><span class="hotspot-sub">${over ? '脚步有点发飘……' : '沿着楼梯回到万魔殿'}</span>
        </button>
        <div class="explore-status">
          <div class="explore-status-top"><span>A SHORT BREAK · 暂时退场</span><span>NIGHT ${story.roman}</span></div>
          <h3>残烛 ${save.candles}/${engine.candleCap()} · 这一局翻篇了</h3>
          ${fragmentsHTML(['输了。醉意还在太阳穴里敲。', '好在等级、硬币和收藏都留下了。', '镜子里的你，好像还想再来一杯。'], 'explore-fragments')}
          <div class="explore-stat-row">
            <span class="explore-stat">LEVEL<b>${pad2(save.level)}</b></span>
            <span class="explore-stat">当前醉意上限<b>${engine.playerBaseMax()}</b></span>
            <span class="explore-stat">${ico('key')} 钥匙<b>${(save.keys.silver ? 1 : 0) + (save.keys.gold ? 1 : 0)}/2</b></span>
            <span class="explore-stat">${ico('rose')} 女神碎片<b>${save.hasFragment ? '1' : '0'}/1</b></span>
          </div>
        </div>
        <div class="explore-badge-line">${over ? '你醉得连楼梯都在转。<b>扶着墙走上去</b>，或许会想起什么。' : '擦干脸，<b>酒桌还在等你回去</b>。'}</div>
        <div class="explore-continue">
          <button type="button" class="cta-btn" data-explore-action="continue"><span class="cta-main">回到酒桌</span><span class="cta-sub">NEXT BOUT · 再开一局</span><span class="cta-arrow">→</span></button>
          <div class="explore-continue-note">下一局：米露的醉意上限 ${engine.currentFemmeMax()} · 目标：第 ${story.roman} 层第 ${Math.min(3, save.chapterWins + 1)} 胜</div>
        </div>
      </div>`;
      if (window.ShotExplore3D) window.ShotExplore3D.sync();
      return;
    }
    const mm = engine.mirrorMode();
    const roomOpen = hub.overkill && save.story >= 3 && !hub.visited.room && !save.flags.storyCleared;
    const roomSub = roomOpen ? '门没锁……她好像在等谁' : hub.overkill && hub.visited.room ? '今晚的门已经合上' : save.story < 3 ? '到第 3 层以后才有机会打开' : '只有让她「超醉」，门才会打开';
    const mirrorLabels = { key: '墙上的铜镜 · 有微光', stage: '星门之镜 · 该做选择了', final: '最后一杯 · 镜中端酒', idle: '墙上的铜镜' };
    const mirrorSubs = { key: '三胜已满，镜中有东西要交给你', stage: '钥匙、碎片与三岔路口', final: '天快亮了，端哪一杯？', idle: '镜子里的人也在看你' };
    let contLabel, contSub, contHint, contAction = 'continue', contGold = '';
    if (mm === 'key') { contLabel = '照照铜镜'; contSub = 'THE MIRROR IS CALLING'; contHint = '三胜已满，镜中似乎有东西要交给你。'; contAction = 'mirror'; contGold = 'gold'; }
    else if (mm === 'stage') { contLabel = '走向铜镜'; contSub = 'MAKE YOUR CHOICE'; contHint = '第三层三胜已满。星门之后，是出口，还是另一个夜晚？'; contAction = 'mirror'; contGold = 'gold'; }
    else if (mm === 'final') { contLabel = '端起最后一杯'; contSub = 'THE LAST GLASS'; contHint = '第四层三胜已满。天快亮了，把一切喝到尽头吧。'; contAction = 'mirror'; contGold = 'gold'; }
    else {
      contLabel = '回到酒桌'; contSub = `NEXT BOUT · ${story.en}`;
      contHint = save.flags.storyCleared ? `自由对饮 · 米露的醉意上限 ${engine.currentFemmeMax()} · 残烛 ${save.candles}/${engine.candleCap()}` : `下一局：米露的醉意上限 ${engine.currentFemmeMax()} · 残烛 ${save.candles}/${engine.candleCap()}`;
    }
    dom.exploreRoot.innerHTML = `<div class="explore-wrap">
      <div class="explore-backdrop"></div><div class="explore-glow"></div>
      <header class="explore-header">
        <div class="explore-heading"><div class="explore-kicker">PANDÆMONIUM AFTER HOURS · 打烊之后</div><h1 class="explore-title">${esc(story.title)}</h1><p class="explore-sub">${esc(story.subtitle)}</p></div>
        ${exploreTopActions()}
      </header>
      <div class="explore3d-hint">准星模式 · 移动鼠标转动视角 · 按住 Alt 使用鼠标 · Esc 释放鼠标</div>
      <button type="button" class="hotspot shop-hs glow" data-hotspot="shop">
        <span class="hotspot-art"><span class="hotspot-pulse"></span>${ico('soul')}</span><span class="hotspot-label">灵魂酒架</span><span class="hotspot-sub">${shelf && shelf.picksLeft <= 0 ? '今晚的特供已选满 · 明晚再来' : shelf ? `今夜特供 · 还可带走 ${shelf.picksLeft}/2 件` : '吞下一枚魂，换一种醉法'}</span>
      </button>
      <button type="button" class="hotspot mirror-hs ${mm !== 'idle' ? 'glow' : ''}" data-hotspot="mirror">
        <span class="hotspot-art">${mm !== 'idle' ? '<span class="hotspot-pulse"></span>' : ''}${ico('mirror')}</span><span class="hotspot-label">${mirrorLabels[mm]}</span><span class="hotspot-sub">${mirrorSubs[mm]}</span>
      </button>
      <button type="button" class="hotspot gramophone-hs" data-hotspot="gramophone">
        <span class="hotspot-art">${ico('gramophone')}</span><span class="hotspot-label">点唱机</span><span class="hotspot-sub">${esc(audio.track.sub)}</span>
      </button>
      <button type="button" class="hotspot painting-hs ${save.paintings.bar ? 'dim' : ''}" data-hotspot="painting">
        <span class="hotspot-art">${ico('eye')}</span><span class="hotspot-label">无名画作</span><span class="hotspot-sub">${save.paintings.bar ? '画里的女人没有脸' : '画框蒙着一层薄灰'}</span>
      </button>
      <button type="button" class="hotspot room-hs ${roomOpen ? 'glow' : 'dim'}" data-hotspot="room">
        <span class="hotspot-art">${roomOpen ? '<span class="hotspot-pulse"></span>' : ''}${ico('door')}</span><span class="hotspot-label">柜台后的房门</span><span class="hotspot-sub">${esc(roomSub)}</span>
      </button>
      <button type="button" class="hotspot rabbit-hs ${hub.visited.rabbit ? 'dim' : ''}" data-hotspot="rabbit" title="好像有毛茸茸的东西">
        <span class="hotspot-art">${ico('rabbit')}</span><span class="hotspot-label">黑兔？</span>
      </button>
      <div class="explore-status">
        <div class="explore-status-top"><span>SOULS IN THE CELLAR · 今夜收获</span><span>NIGHT ${story.roman} · ${save.chapterWins}/3 胜</span></div>
        <h3>${save.chapterWins >= 3 ? (mm !== 'idle' ? '三次胜利 · 铜镜正等你做出选择' : '三次胜利 · 这一层已经通过') : `已胜 ${save.chapterWins}/3 · 第 ${Math.min(3, save.chapterWins + 1)} 局在等你`}</h3>
        ${fragmentsHTML(['酒客散去。吧台上还留着一盏灯。', '米露趴在杯沿睡着了，尾巴尖偶尔晃一下。', '现在，万魔殿归你。', '点击发光的物件，或者喝下一枚灵魂。'], 'explore-fragments')}
        <div class="explore-stat-row">
          <span class="explore-stat">LEVEL<b>${pad2(save.level)}</b></span>
          <span class="explore-stat">醉意上限<b>${engine.playerBaseMax()}</b></span>
          <span class="explore-stat">手牌上限<b>${engine.handLimit()}</b></span>
          <span class="explore-stat">${ico('key')} 银 / 金<b>${save.keys.silver ? '✓' : '—'} / ${save.keys.gold ? '✓' : '—'}</b></span>
          <span class="explore-stat">${ico('rose')} 女神碎片<b>${save.hasFragment ? '1' : '0'}/1</b></span>
        </div>
      </div>
      <div class="explore-badge-line">${mm === 'key' ? '铜镜在发光。去看看吧，<b>她不会催你的</b>。' : mm === 'stage' ? '星门。钥匙。碎片。<b>选一条路，别让她等太久。</b>' : mm === 'final' ? '天快亮了。<b>最后的两只酒杯，已经斟满。</b>' : '今晚的收获：<b>灵魂、筹码，还有她迷迷糊糊的一句晚安。</b>'}</div>
      <div class="explore-continue">
        <button type="button" class="cta-btn ${contGold}" data-explore-action="${contAction}"><span class="cta-main">${esc(contLabel)}</span><span class="cta-sub">${esc(contSub)}</span><span class="cta-arrow">→</span></button>
        <div class="explore-continue-note">${esc(contHint)}</div>
      </div>
    </div>`;
    syncAudioUI();
    if (window.ShotExplore3D) window.ShotExplore3D.sync();
  }
  function onExploreClick(e) {
    const hs = e.target.closest('[data-hotspot]');
    if (hs) { onExploreHotspot(hs.dataset.hotspot); return; }
    const act = e.target.closest('[data-explore-action]');
    if (!act) return;
    const a = act.dataset.exploreAction;
    if (a === 'continue') leaveExplore().catch(console.error);
    else if (a === 'mirror') { sfx('open'); handleMirror(); }
    else if (a === 'title') { sfx('back'); showTitle(); }
    else if (a === 'collection') { sfx('open'); openGallery('drinks'); }
    else if (a === 'help') { sfx('open'); openHelp(); }
    else if (a === 'music') { ensureAudio(); toggleMusic(); renderExplore(); }
    else if (a === 'look') { sfx('open'); if (window.ShotExplore3D) window.ShotExplore3D.requestAim(); }
  }
  function onExploreHotspot(name) {
    if (ui.modal) return;
    if (name === 'shop') { sfx('open'); openShop(ui.shopTab || 'tonight'); }
    else if (name === 'mirror') { sfx('open'); handleMirror(); }
    else if (name === 'gramophone') {
      ensureAudio(); const tr = setTrack(audio.trackIndex + 1); renderExplore(); sfx('coin');
      toast(`点唱机换上了新的唱片 · <b>${esc(tr.name)}</b>（${esc(tr.sub)}）`, 'rule', 2500);
    } else if (name === 'rabbit') {
      const res = engine.findRabbit();
      if (!res.ok) { sfx('deny'); toast(esc(res.reason), 'info', 1800); renderExplore(); return; }
      sfx('coin'); fx.coinBurst(1070, 560, 12); updateTopCoins(true); renderExplore();
      openNoteModal(res.note, res.coins);
    } else if (name === 'painting') {
      const res = engine.viewPainting('bar'); renderExplore();
      openPaintingModal('bar', res);
    } else if (name === 'room') {
      const res = engine.enterFemmeRoom();
      if (!res.ok) { sfx('deny'); toast(esc(res.reason), 'warn', 2300); return; }
      if (res.ending) { renderExplore(); showEnding('lussuria', { after: () => { if (engine.save.hub) renderExplore(); else showTitle(); } }); return; }
      renderExplore(); sfx('open'); openRoomModal(res);
    } else if (name === 'cursed-mirror') { sfx('open'); openCursedModal(); }
    else if (name === 'bath-painting') { const res = engine.viewPainting('restroom'); renderExplore(); openPaintingModal('restroom', res); }
    else if (name === 'sink') { sfx('drop'); openSinkModal(); }
    else if (name === 'stairs') { handleStairs(); }
  }
  async function leaveExplore() {
    if (ui.busy) return;
    const epoch = ui.flowEpoch;
    const hub = engine.save.hub;
    if (hub && hub.mode === 'win' && engine.mirrorMode() !== 'idle') {
      sfx('open'); toast('铜镜在看着你。先处理完这件事，再回酒桌吧。', 'info', 2200); handleMirror(); return;
    }
    const mode = hub && hub.mode === 'restroom' ? 'restroom' : 'win';
    const kind = mode === 'restroom' ? 'restroom' : (engine.save.flags.storyCleared ? 'cleared' : 'win');
    const stage = engine.save.story;
    sfx('click'); ui.lastHandSig = null; ui.dealNext = true; ui.moodOverride = null;
    engine.startBout();
    enterGameScene({ deal: true });
    hideSpeech();
    setBusy(true);
    try {
      await runReturnDialogue(kind, stage, engine.save.flags.storyCleared);
    } finally {
      if (epoch === ui.flowEpoch) setBusy(false);
    }
    if (epoch !== ui.flowEpoch) return;
    refreshMood();
    say('offer');
    sfx('select');
  }

  // ---------------------------------------------------------------------------
  //  Soul shop
  // ---------------------------------------------------------------------------
  function openShop(tab = 'tonight') {
    ui.shopTab = tab; ui.shopMessage = ''; sfx('open'); renderShop();
  }
  function shopItemHTML(it) {
    const glyphName = it.virtue ? VIRTUE_GLYPHS[it.virtue] : (it.glyph || 'heart');
    const sigil = `<span class="shop-sigil" style="--sc:${it.color}">${ico(glyphName)}</span>`;
    let action = '';
    if (it.canBuy) action = `<button type="button" class="mbtn gold small" data-buy="${it.key}">吞下 · <span class="price">${it.cost}</span></button>`;
    else {
      let label = '';
      if (it.boughtTonight) label = '今晚已带走';
      else if (it.status === 'owned') label = it.maxed ? 'MAX' : '已拥有';
      else if (it.status === 'locked') label = it.reason;
      else if (!it.offered) label = it.shelfReason || '今晚未上架';
      else if (it.picksLeft === 0) label = '今晚已选满 2 件';
      else if (it.status === 'poor') label = `硬币不足 · 还差 ${it.cost - engine.save.coins}`;
      else label = it.shelfReason || '今晚不可购买';
      action = `<span class="shop-state ${it.status === 'locked' ? 'locked' : it.status === 'owned' ? 'owned' : 'shelf'}">${esc(label)}</span>`;
    }
    const tag = it.offered && !it.boughtTonight && it.status !== 'owned' ? '<em class="shop-offer-tag">今夜特供</em>' : '';
    return `<div class="shop-item ${it.status === 'locked' ? 'locked' : ''} ${it.offered ? '' : 'offshelf'}">
      ${sigil}<div class="shop-info"><strong style="--sc:${it.color}">${esc(it.name)}${tag}</strong><p>${esc(it.desc)}</p></div><div class="shop-buy">${action}</div>
    </div>`;
  }
  function renderShop() {
    const catalog = engine.shopSections();
    const shelf = engine.shopState() || { offers: [], picksLeft: 0, shopLimit: 2, rerollsLeft: 0, bought: [] };
    const byKey = new Map(catalog.flatMap((s) => s.items).map((it) => [it.key, it]));
    const tonightItems = shelf.offers.map((key) => byKey.get(key)).filter(Boolean);
    const secs = [
      { id: 'tonight', title: '今夜特供', en: "TONIGHT'S SHELF", blurb: '一次打烊，只摆四件。今晚最多带走两件——先想好，要把哪一种醉法带回去。', items: tonightItems },
      ...catalog,
    ];
    const active = secs.find((s) => s.id === ui.shopTab) || secs[0];
    const save = engine.save;
    const nav = secs.map((s) => `<button type="button" class="shop-nav-btn ${s.id === active.id ? 'active' : ''}" data-shop-tab="${s.id}">${esc(s.title)}<small>${esc(s.en)}</small></button>`).join('');
    const shelfBar = `<div class="shop-shelf-bar">
      <span class="shelf-picks">${Array.from({ length: shelf.shopLimit }, (_, i) => `<i class="${i < shelf.picksLeft ? 'left' : 'used'}"></i>`).join('')}<span>今晚还可选 <b>${shelf.picksLeft}</b> / ${shelf.shopLimit} 件</span></span>
      <button type="button" class="mbtn ghost small shop-reroll-btn" id="shop-reroll" ${shelf.rerollsLeft > 0 ? '' : 'disabled'}>${ico('shuffle')} 摇铃换货 · 今晚还剩 ${shelf.rerollsLeft} 次</button>
    </div>`;
    const heading = `<h3 class="shop-section-title">${esc(active.title)} <small>${esc(active.en)}</small></h3><p class="shop-section-blurb">${esc(active.blurb)}</p>`;
    let body = '';
    if (active.id === 'tonight') {
      body = tonightItems.length
        ? `<div class="shop-tonight-grid">${tonightItems.map((it) => `<div class="tonight-item">${shopItemHTML(it)}</div>`).join('')}</div>`
        : '<div class="shop-empty">今晚的货架已经空了。……或者，你已把这里能带走的都带走了。<br>下一场胜利之后，再来看看。</div>';
    } else if (active.id === 'virtue') {
      body = `<div class="shop-virtues">${active.items.map((it) => `<div class="virtue-item">${shopItemHTML(it)}</div>`).join('')}</div>`;
    } else if (active.id === 'lost') {
      body = `<div class="shop-list">${active.items.map((it) => shopItemHTML(it)).join('')}</div>`;
    } else {
      const offered = active.items.filter((it) => it.offered);
      const rest = active.items.filter((it) => !it.offered);
      body = `${offered.length ? `<div class="shop-list">${offered.map((it) => shopItemHTML(it)).join('')}</div>` : ''}${rest.length ? `<div class="shop-offshelf"><h4>今晚未上架 · 下一次打烊再来</h4><div class="shop-list">${rest.map((it) => shopItemHTML(it)).join('')}</div></div>` : ''}`;
    }
    mountModal(`<div class="modal-card extra-wide shop-card">
      <div class="shop-head">
        <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">SOUL CELLAR · 打烊后的灵魂酒架</div><h2 class="modal-title">今晚，带哪两件灵魂走？</h2><p class="modal-sub">每场胜利后只摆出四件特供，今晚最多带走两件。罪魂解锁烈酒与酒诡，迷失之魂唤醒基础牌，美德之魂让你更能喝。灵魂有限，胃袋也有限。</p></div></div>
        <div class="shop-wallet">${ico('coin')}${save.coins}<small>命运筹码</small></div>
        ${modalCloseButton()}
      </div>
      <div class="shop-layout">
        <aside class="shop-nav">${nav}<div class="shop-nav-tip">一晚只有两件能带走。罪魂 I 让对应的特调登上酒单；喝下那杯酒，下次抽牌必得它的专属酒诡。<br><br>没看中？摇铃可以换一批，但今晚只有一次机会。不在「今夜特供」里的灵魂，今晚不卖。</div></aside>
        <div class="shop-body">${shelfBar}${heading}${body}<div class="shop-msg">${ui.shopMessage || ''}</div></div>
      </div>
      <div class="modal-actions"><span class="modal-note">今晚已选 ${2 - shelf.picksLeft} / 2 件 · 购买立刻生效，下一次回到酒桌时就能用上。已解锁罪魂 ${D.SIN_ORDER.filter((s) => save.sins[s] > 0).length}/7 · 等级 ${save.level} · 上限 ${engine.playerBaseMax()}</span><span class="spacer"></span><button type="button" class="mbtn ghost" data-close>离开酒架</button></div>
    </div>`, { dismissible: true, kind: 'shop' });
    $$('[data-shop-tab]', getModalRoot()).forEach((el) => el.addEventListener('click', () => { ui.shopTab = el.dataset.shopTab; ui.shopMessage = ''; sfx('click'); renderShop(); }));
    $('#shop-reroll').addEventListener('click', () => {
      const res = engine.rerollShop();
      if (!res.ok) { sfx('deny'); ui.shopMessage = `<span style="color:#acf4ff">${esc(res.reason)}</span>`; renderShop(); return; }
      sfx('magic'); flashScreen('#b4e9ff'); ui.shopTab = 'tonight';
      ui.shopMessage = `摇铃换货 · 新一批特供已经摆上（今晚还剩 ${res.rerollsLeft} 次换货，还可选 ${res.picksLeft} 件）。`;
      renderShop();
    });
    $$('[data-buy]', getModalRoot()).forEach((el) => el.addEventListener('click', () => {
      const res = engine.buySoul(el.dataset.buy);
      if (!res.ok) { sfx('deny'); ui.shopMessage = `<span style="color:#acf4ff">${esc(res.reason)}</span>`; renderShop(); return; }
      sfx('coin'); sfx('levelup'); flashScreen('#ffe5a1'); fx.coinBurst(1320, 60, 9); fx.spiritBurst(800, 450);
      updateTopCoins(true); renderExplore();
      ui.shopMessage = `<b>${esc(res.item.name)}</b> 已与你融为一体。${res.item.category === 'virtue' ? ` 醉意上限提升至 ${res.maxIntox}。` : res.item.category === 'sin' ? ' 对应的特调与酒诡已经加入牌池。' : ' 三张基础酒诡的等级上限已经提升。'} 今晚还可选 ${res.picksLeft} 件。`;
      renderShop();
    }));
  }

  // ---------------------------------------------------------------------------
  //  Cursed mirror (restroom)
  // ---------------------------------------------------------------------------
  function openCursedModal() {
    const draw = () => {
      const cur = engine.cursedSoulItem(); const can = !cur.owned && engine.save.coins >= cur.cost;
      mountModal(`<div class="modal-card mid" style="width:820px">
        ${modalCloseButton()}
        <div class="modal-head"><div class="modal-head-copy"><div class="modal-kicker">THE CURSED MIRROR · 盥洗室的镜子</div><h2 class="modal-title">镜中有人在举杯</h2><p class="modal-sub">“你看起来还能再喝一点。”镜子里的那张脸，嘴巴没有动。</p></div></div>
        <div class="modal-body">
          <div class="room-scene">
            <div class="room-door-art">${ico('mirror')}<span>${esc(cur.name)}</span></div>
            <div class="room-copy">
              <p>${cur.owned ? '三枚诅咒之魂都已沉入胃里。镜面恢复了平静——可你总觉得，门外的世界比刚才更冷了一点。' : '镜面像水一样荡开，一枚泛着冷光的灵魂慢慢浮上来。它尝起来像后悔，也像勇气。'}</p>
              <small>${esc(cur.desc)}</small>
              <div class="room-gift">${ico('skull')} 需支付 ${cur.cost} 枚命运筹码 · 当前 ${engine.save.coins} 枚</div>
            </div>
          </div>
        </div>
        <div class="modal-actions"><button type="button" class="mbtn ghost" data-close>${cur.owned ? '离开镜子' : '再想想'}</button>${cur.owned ? '' : `<button type="button" class="mbtn primary" id="buy-cursed" ${can ? '' : 'disabled'}>${ico('skull')} 饮下灵魂 · 10 枚</button>`}</div>
      </div>`, { dismissible: true, kind: 'cursed' });
      const btn = $('#buy-cursed');
      if (btn) btn.addEventListener('click', () => {
        const r = engine.buyCursedSoul();
        if (!r.ok) { sfx('deny'); toast(esc(r.reason), 'warn'); return; }
        sfx('ice'); sfx('magic'); flashScreen('#a8e8ff'); shakeStage('soft'); fx.spiritBurst(800, 360);
        updateTopCoins(true); renderExplore(); ui.modal = null; draw();
        toast(esc(r.message), 'rule', 3300);
      });
    };
    draw();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
