/*
 * 对饮规则引擎。
 * 规则基于《酒鬼女神的酒诡》的公开玩法资料，用更紧凑的数值适配网页版；
 * 所有页面交互都通过此处的状态机完成，UI 层只负责动画与呈现。
 */
(function () {
  'use strict';

  const D = window.ShotData;
  const STORAGE_KEY = 'pukey-goddess-profane-v1';
  const VERSION = 1;
  const CURSED_BONUS = [0, 5, 13, 25];
  const CURSED_PER_LEVEL = [5, 8, 12];
  const LEVEL_LABELS = ['I', 'II', 'III', 'IV'];
  const ROMAN_LEVEL = (n) => LEVEL_LABELS[n - 1] || 'MAX';
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const isPassive = (type) => type === 'demon-liver' || type === 'bad-buzz';
  const pad2 = (n) => String(n).padStart(2, '0');

  function defaultSettings() {
  return { music: true, sfx: true, volume: 0.72, musicVolume: 1, sfxVolume: 1, track: 0, reduceMotion: false, pace: 'normal', dialogueSize: 'normal', reticleSize: 20, reticleOpacity: 0.85 };
  }

  function defaultSave() {
    return {
      version: VERSION, started: false, createdAt: Date.now(), savedAt: Date.now(),
      level: 1, xp: 0, coins: 80,
      story: 1, chapterWins: 0,
      wins: 0, losses: 0, overkills: 0, draws: 0, runs: 0,
      candles: 1, coolOffPenalty: 0,
      sins: { pride: 0, sloth: 0, lust: 0, wrath: 0, greed: 0, envy: 0, gluttony: 0 },
      lost: 0, virtues: [], keys: { silver: false, gold: false },
      hasFragment: false, fragmentCount: 0, cursed: 0, nightsWithFemme: 0,
      endings: [], notes: [], seenDrinks: [], seenCards: [], seenRules: [], seenEndingsUnread: [],
      paintings: { bar: false, restroom: false, room: false },
      flags: { lustUnlocked: false, endlessUnlocked: false, tutorialSeen: false, storyCleared: false, pandoraSeen: false },
      hub: null,
      settings: defaultSettings(),
      stats: { totalDrinks: 0, totalXp: 0, roundsPlayed: 0, discards: 0, cardsPlayed: 0, maxAbv: 0, rerolls: 0, rulesChanged: 0, roomsVisited: 0, rabbitsFound: 0, moneyEarned: 0, moneySpent: 0 },
      seq: 1,
    };
  }

  function mergeSave(parsed) {
    const base = defaultSave();
    if (!parsed || typeof parsed !== 'object') return base;
    const out = Object.assign(base, parsed);
    out.settings = Object.assign(defaultSettings(), parsed.settings || {});
    out.sins = Object.assign(base.sins, parsed.sins || {});
    out.stats = Object.assign(base.stats, parsed.stats || {});
    out.flags = Object.assign(base.flags, parsed.flags || {});
    out.paintings = Object.assign(base.paintings, parsed.paintings || {});
    out.keys = Object.assign(base.keys, parsed.keys || {});
    out.virtues = Array.isArray(parsed.virtues) ? parsed.virtues.filter((v) => D.VIRTUES.some((x) => x.id === v)) : [];
    for (const k of ['endings', 'notes', 'seenDrinks', 'seenCards', 'seenRules', 'seenEndingsUnread']) {
      out[k] = Array.isArray(parsed[k]) ? parsed[k] : [];
    }
    out.level = Math.max(1, Math.min(20, Number(out.level) || 1));
    out.story = Math.max(1, Math.min(4, Number(out.story) || 1));
    out.chapterWins = Math.max(0, Math.min(3, Number(out.chapterWins) || 0));
    out.coolOffPenalty = Math.max(0, Number(out.coolOffPenalty) || 0);
    out.seq = Math.max(1, Number(out.seq) || 1);
    return out;
  }

  class Engine {
    constructor(storage) {
      this.storage = storage || (typeof window !== 'undefined' ? window.localStorage : null);
      this.random = Math.random;
      this.save = defaultSave();
      this.run = null;
      this.load();
    }

    // ------------------------------------------------------------------
    //  Persistence
    // ------------------------------------------------------------------
    load() {
      if (!this.storage) return this.save;
      try {
        const raw = this.storage.getItem(STORAGE_KEY);
        if (!raw) return this.save;
        const parsed = JSON.parse(raw);
        this.save = mergeSave(parsed);
        this.save.savedAt = Date.now();
      } catch (_) { this.save = defaultSave(); }
      return this.save;
    }

    persist() {
      this.save.savedAt = Date.now();
      if (this.storage) {
        try { this.storage.setItem(STORAGE_KEY, JSON.stringify(this.save)); } catch (_) { /* storage can be unavailable */ }
      }
    }

    hasSave() { return !!(this.save && this.save.started); }

    newGame(keepSettings = false) {
      const settings = keepSettings && this.save ? clone(this.save.settings) : defaultSettings();
      this.save = defaultSave();
      this.save.settings = settings;
      this.save.started = true;
      this.save.createdAt = Date.now();
      this.save.runs = 1;
      this.save.candles = this.candleCap();
      this.run = null;
      this.persist();
      return this.startBout();
    }

    wipeSave() {
      const settings = this.save ? clone(this.save.settings) : defaultSettings();
      this.save = defaultSave();
      this.save.settings = settings;
      this.run = null;
      this.persist();
    }

    applySettings(partial) {
      this.save.settings = Object.assign({}, this.save.settings, partial);
      this.persist();
      return this.save.settings;
    }

    touchSettings() { this.save.settings = defaultSettings(); }

    // ------------------------------------------------------------------
    //  Derived player stats
    // ------------------------------------------------------------------
    candleCapForLevel(level) { return level >= 6 ? 3 : level >= 3 ? 2 : 1; }
    candleCap() { return this.candleCapForLevel(this.save.level); }
    playerBaseMax() {
      const base = 15 + (this.save.level - 1) + this.save.virtues.length * 5 + CURSED_BONUS[this.save.cursed || 0];
      return Math.max(0, base - (this.save.coolOffPenalty || 0));
    }
    handLimit() {
      const base = D.LEVEL_MAX_HAND[Math.max(0, Math.min(19, this.save.level - 1))];
      return base + (this.save.keys.silver ? 1 : 0) + (this.save.keys.gold ? 1 : 0);
    }
    xpNeeded() { return this.save.level >= 20 ? 0 : D.LEVEL_XP_TO_NEXT[this.save.level - 1]; }
    levelInfo() {
      return {
        level: this.save.level, xp: this.save.xp, need: this.xpNeeded(), max: this.save.level >= 20,
        maxIntox: this.playerBaseMax(), handLimit: this.handLimit(), candleCap: this.candleCap(),
      };
    }
    startingHandCount() {
      return Math.min(this.handLimit(), 2 + Math.floor((this.save.level - 1) / 5));
    }
    currentFemmeMax() {
      const arr = D.FEMME_MAX[this.save.story] || D.FEMME_MAX[1];
      return arr[Math.min(2, this.save.chapterWins)];
    }
    storyMeta() { return D.STORY_META[this.save.story] || D.STORY_META[1]; }
    unlockedEndingCount() { return this.save.endings.length; }

    // ------------------------------------------------------------------
    //  Small random helpers
    // ------------------------------------------------------------------
    _rand() { return Math.max(0, Math.min(0.999999999, this.random())); }
    _pick(arr) { return arr[Math.floor(this._rand() * arr.length)]; }
    _chance(p) { return this._rand() < p; }
    _shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(this._rand() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    }
    _nextSeq() { const s = this.save.seq || 1; this.save.seq = s + 1; return s; }
    _cardUid() { return 'c' + this._nextSeq(); }

    // ------------------------------------------------------------------
    //  Rules helpers
    // ------------------------------------------------------------------
    ruleActive(id) { return !!(this.run && this.run.femme.rules.includes(id)); }
    activeRules() { return this.run ? this.run.femme.rules.map((id) => ({ id, ...D.RULES[id] })) : []; }
    coinMult() { return this.ruleActive('double') ? 2 : this.ruleActive('triple') ? 3 : 1; }
    coinReward(raw) { return Math.round(raw * this.coinMult()); }
    cardTax(type) {
      if (!this.ruleActive('trick-tax')) return 0;
      const t = D.CARD_TYPES[type];
      return (t && t.base ? 4 : 8) * this.coinMult();
    }
    ruleCostNow(id) {
      const r = D.RULES[id];
      return { cost: r ? (r.cost * this.coinMult()) : 0, base: r ? r.cost : 0 };
    }
    rulePool() { return D.RULE_POOLS[this.save.story] || D.RULE_POOLS[1]; }
    ruleSlots() { return this.save.story === 1 ? 1 : 2; }
    _pickRule(exclude) {
      const ex = new Set(exclude || []);
      const pool = this.rulePool().filter((id) => !ex.has(id));
      return this._pick(pool.length ? pool : this.rulePool());
    }
    _makeRuleOffer() {
      const offers = [];
      const maxSlots = this.ruleSlots();
      const active = this.run && this.run.femme ? this.run.femme.rules : [];
      const exclude = active.filter((id) => !offers.includes(id));
      for (let i = 0; i < maxSlots; i++) {
        const id = this._pickRule(offers.concat(exclude));
        offers.push(id);
      }
      return { offers, rerolls: 0, accepted: false };
    }

    // ------------------------------------------------------------------
    //  Cards / drinks pools
    // ------------------------------------------------------------------
    sinOfCard(type) {
      const t = D.CARD_TYPES[type];
      return t && t.sin ? t.sin : null;
    }
    unlockedLevelCount(type) {
      const t = D.CARD_TYPES[type];
      if (!t || t.passive) return 0;
      if (t.base) return 1 + Math.max(0, Math.min(3, this.save.lost));
      return Math.max(0, Math.min(4, this.save.sins[t.sin] || 0));
    }
    unlockedCardTypes() {
      const out = [];
      for (const type of D.PLAYABLE_CARD_IDS) {
        if (this.unlockedLevelCount(type) > 0) out.push(type);
      }
      return out;
    }
    randomPlayableType(exclude) {
      const ex = new Set(exclude || []);
      let pool = this.unlockedCardTypes().filter((t) => !ex.has(t));
      if (!pool.length) pool = D.BASE_CARD_IDS.slice();
      return this._pick(pool);
    }
    _thresholdBase(type, idx) {
      const t = D.CARD_TYPES[type];
      if (t.relativeToMax) {
        const pMax = this.run ? this.run.player.max : this.playerBaseMax();
        return pMax - t.thresholds[idx];
      }
      return t.thresholds[idx];
    }
    thresholdFor(type, idx) {
      const fog = this.ruleActive('brain-fog') ? 20 : 0;
      const t = D.CARD_TYPES[type];
      const base = this._thresholdBase(type, idx);
      return t.relativeToMax ? base + fog : base + fog;
    }
    cardInfo(cardOrType) {
      const card = typeof cardOrType === 'string' ? { type: cardOrType } : cardOrType;
      const type = card.type;
      const t = D.CARD_TYPES[type];
      if (!t) return null;
      if (t.passive) {
        const lvl = card.level || 1;
        return {
          type, name: t.name, en: t.en, sub: t.sub, glyph: t.glyph, color: t.color, accent: t.accent,
          passive: true, temporary: true, level: lvl, levelLabel: 'Lv.' + lvl, unlockedMax: 1,
          desc: type === 'demon-liver'
            ? `令每次饮酒的醉意上升量 −${lvl}。※剩余 ${card.ttl ?? 2} 回合。`
            : `令每次饮酒的醉意上升量 +${lvl}。※剩余 ${card.ttl ?? 2} 回合。`,
          short: t.sub, usable: false, req: null, ttl: card.ttl ?? 2,
        };
      }
      const unlocked = this.unlockedLevelCount(type);
      const pInt = this.run ? this.run.player.int : 0;
      let levelIndex = -1;
      for (let i = unlocked - 1; i >= 0; i--) {
        if (pInt >= this.thresholdFor(type, i)) { levelIndex = i; break; }
      }
      const req = this.thresholdFor(type, 0);
      const effectiveIdx = levelIndex >= 0 ? levelIndex : 0;
      const nextIdx = levelIndex + 1 < unlocked ? levelIndex + 1 : null;
      return {
        type, name: t.name, en: t.en, sub: t.sub, glyph: t.glyph, color: t.color, accent: t.accent,
        passive: false, unlockedMax: unlocked, unlocked: unlocked > 0, levelIndex,
        levelLabel: levelIndex >= 0 ? (levelIndex === 3 ? 'Lv.MAX' : 'Lv.' + (levelIndex + 1)) : '未达门槛',
        req, threshold: levelIndex >= 0 ? this.thresholdFor(type, levelIndex) : req,
        nextThreshold: nextIdx !== null ? this.thresholdFor(type, nextIdx) : null,
        desc: t.levels[effectiveIdx], short: t.short, usable: levelIndex >= 0 && unlocked > 0,
        maxed: unlocked >= 4, relativeToMax: !!t.relativeToMax,
        tax: this.cardTax(type),
      };
    }
    _checkCardUsable(card) {
      const t = D.CARD_TYPES[card.type];
      if (!this.run) return { ok: false, reason: '还没有入席' };
      if (this.run.phase !== 'select') return { ok: false, reason: '现在不是出千的时候' };
      if (t.passive) return { ok: false, reason: '被动效果会自动生效' };
      if (this.run.selectionMode !== 'normal') return { ok: false, reason: '已经进入选杯阶段' };
      const info = this.cardInfo(card);
      if (info.levelIndex < 0) return { ok: false, reason: `醉意不足 · 需要 ${info.req}` };
      if (this.ruleActive('limit') && this.run.limitType && card.type !== this.run.limitType) {
        const lim = D.CARD_TYPES[this.run.limitType];
        return { ok: false, reason: `「限制」：本回合只能用「${lim ? lim.name : this.run.limitType}」` };
      }
      const tax = this.cardTax(card.type);
      if (tax > 0 && this.save.coins < tax) return { ok: false, reason: `诡计税 · 还需 ${tax} 枚硬币` };
      return { ok: true, info, tax };
    }
    canUseCard(card) { return this._checkCardUsable(card); }

    // ------------------------------------------------------------------
    //  A new bout / run state
    // ------------------------------------------------------------------
    _newRun() {
      return {
        uid: Date.now() + '-' + Math.floor(this._rand() * 1e6),
        phase: 'boot', round: 0, story: this.save.story,
        player: { int: 0, max: this.playerBaseMax(), hand: [], usedCool: 0 },
        femme: { int: 0, max: this.currentFemmeMax(), rules: [], progress: 0 },
        offer: [], offerLocked: false, offerInfo: null,
        glasses: [], selected: [], selectionMode: 'normal', selectionMeta: null,
        freeRerollsRemaining: 1 + (this.save.cursed || 0), paidRerolls: 0,
        flags: { pukeyPending: null }, pendingDraw: [],
        playerGlassCount: 0, roundPlayerGlassCount: 0,
        roundReward: 0, limitType: null, redirectGain: false,
        pendingDiscardCount: 0, ruleOffer: null,
        lastResolution: null, lastResult: null, lastDrawSummary: null,
        selfPolluted: false, transitionNote: null,
      };
    }

    startBout(opts = {}) {
      this.save.hub = null;
      if (!opts.keepCandles) this.save.candles = Math.max(0, this.save.candles || 0);
      if (this.save.candles <= 0) this.save.candles = this.candleCap();
      this.run = this._newRun();
      let types;
      if (this.save.wins === 0 && this.save.roundsPlayed === undefined && this.save.stats.roundsPlayed === 0 && this.save.chapterWins === 0) {
        types = ['check', 'double-fist'];
      } else {
        types = this._pickStartingTypes(this.startingHandCount());
      }
      for (const type of types) this._addCard(type);
      this.beginNextOffer();
      this.save.stats.runs = (this.save.stats.runs || 0) + 1;
      this.persist();
      return this.run;
    }

    _pickStartingTypes(n) {
      const pool = this.unlockedCardTypes();
      const picked = [];
      const bag = this._shuffle(pool);
      for (let i = 0; i < n; i++) {
        if (i < bag.length) picked.push(bag[i]);
        else picked.push(this._pick(pool));
      }
      return picked;
    }

    _addCard(type, extra = {}) {
      const card = Object.assign({ uid: this._cardUid(), type }, extra);
      this.run.player.hand.push(card);
      if (!this.save.seenCards.includes(type)) this.save.seenCards.push(type);
      return card;
    }

    // ------------------------------------------------------------------
    //  Offer (bottle draft)
    // ------------------------------------------------------------------
    _baseAbvFor(drinkId) {
      if (drinkId === 'astaquila') return Math.max(1, this.run ? this.run.femme.int : 1);
      const d = D.DRINKS[drinkId];
      return d ? d.abv : 1;
    }
    _scaledAbv(base) { return base > 0 ? base * this.coinMult() : base; }
    _makeOfferEntry(drinkId) {
      const base = this._baseAbvFor(drinkId);
      return {
        drinkId, baseAbv: base, abv: this._scaledAbv(base),
        card: D.DRINKS[drinkId] && D.DRINKS[drinkId].card ? D.DRINKS[drinkId].card : null,
        cls: D.DRINKS[drinkId] ? D.DRINKS[drinkId].cls : 'weak',
      };
    }
    _generateOffer() {
      const weak = ['hellmouth'];
      const strong = ['hellquila'];
      for (const sin of D.SIN_ORDER) {
        if ((this.save.sins[sin] || 0) >= 1) {
          const id = D.SINS[sin].drink;
          if (D.DRINKS[id].cls === 'weak') weak.push(id); else strong.push(id);
        }
      }
      const active = new Set(this.run.femme.rules);
      const poolW = weak.slice(), poolS = strong.slice();
      let ids = [];
      const pickDiff = (pool, prev) => {
        let list = pool;
        if (pool.length > 1 && prev) {
          const filtered = pool.filter((x) => x !== prev);
          if (filtered.length) list = filtered;
        }
        return this._pick(list);
      };
      if (active.has('armageddon')) {
        for (let i = 0; i < 3; i++) ids.push(this._rand() < 0.5 ? 'water' : 'hellspirytus');
        if (ids.every((x) => x === ids[0])) ids[2] = ids[0] === 'water' ? 'hellspirytus' : 'water';
      } else if (active.has('sudden-death')) {
        for (let i = 0; i < 3; i++) ids.push(pickDiff(poolS, ids[i - 1]));
      } else {
        const r = this._rand();
        let nStrong;
        if (r < 0.45) nStrong = 1; else if (r < 0.90) nStrong = 2; else if (r < 0.95) nStrong = 0; else nStrong = 3;
        const arr = [];
        for (let i = 0; i < nStrong; i++) arr.push('S');
        for (let i = 0; i < 3 - nStrong; i++) arr.push('W');
        ids = this._shuffle(arr).map((k) => {
          const pool = k === 'S' ? poolS : poolW;
          return pickDiff(pool, ids.length ? ids[ids.length - 1] : '');
        });
        // pickDiff cannot reference ids before map finishes reliably for duplicates; re-roll duplicate triples when possible.
        if (new Set(ids).size === 1) {
          const altPool = (D.DRINKS[ids[0]].cls === 'weak' && poolW.length > 1) ? poolW : poolS.length > 1 ? poolS : null;
          if (altPool) ids[2] = this._pick(altPool.filter((x) => x !== ids[0]));
        }
      }
      if (!active.has('armageddon')) {
        const locked = new Set();
        const force = (newId, pred, fallbackAny) => {
          if (ids.includes(newId)) { locked.add(ids.indexOf(newId)); return; }
          let slot = ids.findIndex((id, i) => !locked.has(i) && pred(id, i));
          if (slot < 0 && fallbackAny) slot = ids.findIndex((_, i) => !locked.has(i));
          if (slot < 0) slot = 2;
          ids[slot] = newId; locked.add(slot);
        };
        if (active.has('water-chaser')) force('water', (id) => D.DRINKS[id].cls === 'weak' && id !== 'water', true);
        if (active.has('hellspirytus')) force('hellspirytus', (id) => D.DRINKS[id].cls === 'strong' && id !== 'hellspirytus', true);
        if (active.has('astaquila')) force('astaquila', (id) => !['water', 'hellspirytus', 'astaquila'].includes(id), true);
      } else if (active.has('astaquila')) {
        ids[0] = 'astaquila';
      }
      return ids.map((id) => this._makeOfferEntry(id));
    }
    offerInfo() {
      const entries = this.run.offer;
      const specialCount = entries.filter((e) => e.card).length;
      const sameClass = entries.length === 3 && new Set(entries.map((e) => D.DRINKS[e.drinkId].cls)).size === 1;
      const base = 3 + this.save.story;
      const specialBonus = specialCount * 3;
      const sameBonus = sameClass ? 2 : 0;
      const raw = base + specialBonus + sameBonus;
      return { base, specialCount, specialBonus, sameBonus, sameClass, raw, mult: this.coinMult(), reward: this.coinReward(raw) };
    }
    rerollOffer() {
      if (!this.run || this.run.phase !== 'offer') return { ok: false, reason: '现在不能更换酒单' };
      let cost = 0;
      if (this.run.freeRerollsRemaining > 0) {
        this.run.freeRerollsRemaining--;
      } else {
        cost = this.coinReward(10 + this.run.paidRerolls * 10);
        if (this.save.coins < cost) return { ok: false, reason: `硬币不足 · 更换需要 ${cost}`, cost };
        this.save.coins -= cost;
        this.save.stats.moneySpent += cost;
        this.run.paidRerolls++;
      }
      this.save.stats.rerolls = (this.save.stats.rerolls || 0) + 1;
      this.run.offer = this._generateOffer();
      this.run.offerInfo = this.offerInfo();
      this.persist();
      return { ok: true, cost, offer: this.run.offer, info: this.run.offerInfo, free: cost === 0 };
    }
    lockOffer() {
      if (!this.run || this.run.phase !== 'offer') return { ok: false, reason: '现在不能确认酒单' };
      const info = this.offerInfo();
      this.save.coins += info.reward;
      this.save.stats.moneyEarned += info.reward;
      this.run.roundReward = info.reward;
      const perm = this._shuffle([0, 1, 2]);
      this.run.glasses = perm.map((offerIdx, slot) => {
        const entry = this.run.offer[offerIdx];
        if (!this.save.seenDrinks.includes(entry.drinkId)) this.save.seenDrinks.push(entry.drinkId);
        return {
          uid: 'g' + slot, slot, drinkId: entry.drinkId, originalDrinkId: entry.drinkId,
          baseAbv: entry.baseAbv, abv: entry.abv, originalAbv: entry.abv,
          revealed: false, boosted: 0, transformed: false, consumer: null, smashed: false,
        };
      });
      this.run.offerLocked = true;
      this.run.offerInfo = info;
      this.run.phase = 'select';
      this.run.selectionMode = 'normal';
      this.run.selectionMeta = null;
      this.run.selected = [];
      this.run.roundPlayerGlassCount = 0;
      this.run.limitType = null;
      if (this.ruleActive('limit')) {
        const playable = [...new Set(this.run.player.hand.filter((c) => !isPassive(c.type)).map((c) => c.type))];
        const choices = playable.length ? playable : this.unlockedCardTypes();
        this.run.limitType = this._pick(choices);
      }
      this.save.stats.roundsPlayed = (this.save.stats.roundsPlayed || 0) + 1;
      this.persist();
      return { ok: true, info, reward: info.reward, glasses: this.run.glasses };
    }
    beginNextOffer() {
      if (!this.run) return { ok: false, reason: '还没有开始' };
      if (!['boot', 'transition'].includes(this.run.phase)) return { ok: false, reason: '当前不能开始下一回合' };
      if (this.run.pendingDiscardCount > 0) return { ok: false, reason: '请先弃掉溢出的手牌' };
      if (this.run.ruleOffer && !this.run.ruleOffer.accepted) return { ok: false, reason: '请先处理鲸诡' };
      this.run.round += 1;
      this.run.phase = 'offer';
      this.run.offer = this._generateOffer();
      this.run.offerInfo = this.offerInfo();
      this.run.glasses = [];
      this.run.selected = [];
      this.run.selectionMode = 'normal';
      this.run.selectionMeta = null;
      this.run.offerLocked = false;
      this.run.freeRerollsRemaining = 1 + (this.save.cursed || 0);
      this.run.paidRerolls = 0;
      this.run.roundPlayerGlassCount = 0;
      this.run.limitType = null;
      this.run.redirectGain = false;
      this.run.roundReward = 0;
      this.run.ruleOffer = null;
      this.run.pendingDiscardCount = 0;
      this.run.transitionNote = null;
      this.persist();
      return { ok: true, run: this.run };
    }
    // kept for older call sites / debugging
    startRound() { return this.beginNextOffer(); }

    // ------------------------------------------------------------------
    //  Glass selection and card use
    // ------------------------------------------------------------------
    selectGlass(index) {
      if (!this.run || this.run.phase !== 'select') return { ok: false };
      if (index < 0 || index >= this.run.glasses.length) return { ok: false };
      if (this.run.glasses[index].smashed) return { ok: false };
      const mode = this.run.selectionMode;
      const cur = this.run.selected.slice();
      if (mode === 'double') {
        const at = cur.indexOf(index);
        if (at >= 0) cur.splice(at, 1);
        else if (cur.length < 2) cur.push(index);
        else cur.splice(0, 1, index); // replace oldest
      } else {
        cur.length = 0; cur.push(index);
      }
      this.run.selected = cur;
      return { ok: true, selected: cur, mode };
    }
    clearSelection() {
      if (!this.run) return;
      this.run.selected = [];
    }
    _removeCard(uid) {
      const idx = this.run.player.hand.findIndex((c) => c.uid === uid);
      if (idx < 0) return null;
      return this.run.player.hand.splice(idx, 1)[0];
    }
    _payTax(tax) {
      if (tax <= 0) return;
      this.save.coins -= tax;
      this.save.stats.moneySpent += tax;
    }
    _cardByUid(uid) { return this.run.player.hand.find((c) => c.uid === uid); }

    // Declare a card. Target-taking cards return needs:'target'; selection cards consume now.
    playCard(uid) {
      if (!this.run) return { ok: false, reason: '还没有入席' };
      const card = this._cardByUid(uid);
      if (!card) return { ok: false, reason: '这张牌已经不在手里了' };
      const check = this._checkCardUsable(card);
      if (!check.ok) return check;
      const { info, tax } = check;
      const type = card.type;
      if (['check', 'demons-blessing'].includes(type)) {
        return { ok: true, needs: 'target', card, info };
      }
      if (type === 'heaven-or-hell') {
        return { ok: true, needs: 'coin', card, info };
      }
      // Consume now.
      if (tax > 0) this._payTax(tax);
      this._removeCard(uid);
      this.save.stats.cardsPlayed = (this.save.stats.cardsPlayed || 0) + 1;
      const lvl = info.levelIndex;
      if (type === 'double-fist') {
        this.run.selectionMode = 'double';
        this.run.selectionMeta = { type, levelIndex: lvl, uid };
        this.run.selected = [];
        this.persist();
        return { ok: true, needs: 'selection', card, info, mode: 'double' };
      }
      if (type === 'bell-of-confusion') {
        this.run.selectionMode = 'bell';
        this.run.selectionMeta = { type, levelIndex: lvl, uid, failChance: [0.5, 0.3, 0.1, 0][lvl] };
        this.run.selected = [];
        this.persist();
        return { ok: true, needs: 'selection', card, info, mode: 'bell' };
      }
      if (type === 'breakthrough') {
        let extra = 0;
        if (lvl === 1) extra = this._chance(0.5) ? 1 : 0;
        else if (lvl === 2) extra = 1;
        else if (lvl === 3) extra = 2;
        for (let i = 0; i < extra; i++) this.run.pendingDraw.push('check');
        this.run.selectionMode = 'smash';
        this.run.selectionMeta = { type, levelIndex: lvl, uid, bonusChecks: extra };
        this.run.selected = [];
        this.persist();
        return { ok: true, needs: 'selection', card, info, mode: 'smash', extraChecks: extra };
      }
      if (type === 'cool-off') {
        const beforeInt = this.run.player.int, beforeMax = this.run.player.max;
        const gainLoss = [3, 2, 1, 1][lvl];
        this.run.player.int = Math.max(0, this.run.player.int - 8);
        if (lvl === 3) this.run.player.int = Math.max(0, this.run.player.int - 2); // Lv.MAX: -10 total
        this.run.player.max = Math.max(0, this.run.player.max - gainLoss);
        this.save.coolOffPenalty = Math.max(0, (this.save.coolOffPenalty || 0) + gainLoss);
        this.run.player.usedCool += 1;
        const event = { type: 'cool-off', levelIndex: lvl, intBefore: beforeInt, intAfter: this.run.player.int, maxBefore: beforeMax, maxAfter: this.run.player.max, uses: this.run.player.usedCool, penalty: this.save.coolOffPenalty };
        if (this.run.player.max <= 0) {
          this.run.selfPolluted = true;
          this.run.phase = 'result';
          this.run.lastResult = { outcome: 'self-pollution', endingId: 'self-pollution', coolEvent: event };
          this.unlockEnding('self-pollution');
          // The bad ending ends this run: a new attempt starts with a fresh limit.
          this.save.coolOffPenalty = 0;
          this.persist();
          return { ok: true, needs: 'ending', kind: 'self-pollution', card, info, event };
        }
        this.persist();
        return { ok: true, needs: 'none', kind: 'cool-off', card, info, event };
      }
      if (type === 'doping') {
        const count = this.run.playerGlassCount;
        const lvlVal = lvl + 1;
        const created = [];
        for (let i = 0; i < count; i++) {
          const c = this._addCard('demon-liver', { level: lvlVal, ttl: 2 });
          created.push(c);
        }
        this.persist();
        return { ok: true, needs: 'none', kind: 'doping', card, info, createdCount: created.length, liverLevel: lvlVal };
      }
      if (type === 'pukey-kiss') {
        const keep = lvl;
        this.run.flags.pukeyPending = { keep };
        this.run.redirectGain = true;
        this.run.pukeyUsed = true;
        this.run.selectionMode = 'pukey';
        this.run.selectionMeta = { type, levelIndex: lvl, uid };
        this.run.selected = [];
        this.persist();
        return { ok: true, needs: 'selection', card, info, mode: 'normal', pukey: true, keep };
      }
      if (type === 'resetting-shot') {
        const newTypes = [];
        for (const old of this.run.player.hand.slice()) {
          if (isPassive(old.type)) continue;
          const nt = this.randomPlayableType();
          old.type = nt;
          if (!this.save.seenCards.includes(nt)) this.save.seenCards.push(nt);
          newTypes.push(nt);
        }
        const addChance = [0, 0.25, 0.5, 1][lvl];
        let addedCheck = false;
        if (this._chance(addChance)) { this._addCard('check'); addedCheck = true; }
        this.persist();
        return { ok: true, needs: 'none', kind: 'resetting-shot', card, info, replaced: newTypes.length, addedCheck };
      }
      this.persist();
      return { ok: true, needs: 'none', card, info };
    }

    applyTargetedCard(uid, glassIndex) {
      if (!this.run || this.run.phase !== 'select') return { ok: false, reason: '现在不是出千的时候' };
      const card = this._cardByUid(uid);
      if (!card) return { ok: false, reason: '这张牌已经不在手里了' };
      const check = this._checkCardUsable(card);
      if (!check.ok) return check;
      const glass = this.run.glasses[glassIndex];
      if (!glass) return { ok: false, reason: '请选择一杯酒' };
      const { info, tax } = check;
      const type = card.type, lvl = info.levelIndex;
      if (type === 'check') {
        if (tax > 0) this._payTax(tax);
        this._removeCard(uid);
        this.save.stats.cardsPlayed = (this.save.stats.cardsPlayed || 0) + 1;
        const revealed = [];
        if (!glass.revealed) { glass.revealed = true; revealed.push(glassIndex); }
        const chance = [0, 0.3, 0.6, 0.9][lvl];
        let extra = false;
        if (this._chance(chance)) {
          const hidden = this.run.glasses.map((g, i) => i).filter((i) => !this.run.glasses[i].revealed);
          if (hidden.length) { const pick = this._pick(hidden); this.run.glasses[pick].revealed = true; revealed.push(pick); extra = true; }
        }
        glass.flame = true;
        this.persist();
        return { ok: true, kind: 'check', card, info, revealed, extra, targetIndex: glassIndex };
      }
      if (type === 'demons-blessing') {
        if (tax > 0) this._payTax(tax);
        this._removeCard(uid);
        this.save.stats.cardsPlayed = (this.save.stats.cardsPlayed || 0) + 1;
        const factor = [2, 3, 4, 5][lvl];
        const before = glass.abv;
        // The original card also multiplies Water: −3 → −6, −9, −12, −15.
        glass.abv = before > 0 ? Math.min(99, before * factor) : before * factor;
        glass.boosted = (glass.boosted || 0) + 1;
        glass.revealed = true;
        if (glass.abv > (this.save.stats.maxAbv || 0)) this.save.stats.maxAbv = glass.abv;
        this.persist();
        return { ok: true, kind: 'demons-blessing', card, info, targetIndex: glassIndex, factor, before, after: glass.abv, reached99: glass.abv >= 99 };
      }
      return { ok: false, reason: '这张牌不能直接作用于酒杯' };
    }

    prepareHeavenOrHell(uid, glassIndex) {
      if (!this.run || this.run.phase !== 'select') return { ok: false, reason: '现在不是出千的时候' };
      const card = this._cardByUid(uid);
      if (!card || card.type !== 'heaven-or-hell') return { ok: false, reason: '需要「天堂地狱」' };
      const check = this._checkCardUsable(card);
      if (!check.ok) return check;
      const glass = this.run.glasses[glassIndex];
      if (!glass) return { ok: false, reason: '请选择一杯酒' };
      if (check.tax > 0) this._payTax(check.tax);
      this._removeCard(uid);
      this.save.stats.cardsPlayed = (this.save.stats.cardsPlayed || 0) + 1;
      this.persist();
      return { ok: true, kind: 'heaven-or-hell', card, info: check.info, targetIndex: glassIndex, levelIndex: check.info.levelIndex, spinDuration: [1200, 2400, 4800, 12000][check.info.levelIndex] };
    }
    settleHeavenOrHell(glassIndex, toHell) {
      if (!this.run) return { ok: false };
      const glass = this.run.glasses[glassIndex];
      if (!glass) return { ok: false };
      const before = glass.abv;
      if (toHell) {
        glass.drinkId = 'hellspirytus'; glass.baseAbv = 9; glass.abv = this._scaledAbv(9);
      } else {
        glass.drinkId = 'water'; glass.baseAbv = -3; glass.abv = -3;
      }
      glass.transformed = true; glass.revealed = true; glass.boosted = 0; glass.flame = true;
      if (!this.save.seenDrinks.includes(glass.drinkId)) this.save.seenDrinks.push(glass.drinkId);
      this.persist();
      return { ok: true, toHell, targetIndex: glassIndex, before, after: glass.abv, drinkId: glass.drinkId };
    }

    // ------------------------------------------------------------------
    //  Drawing / temporary cards
    // ------------------------------------------------------------------
    _drawForRound(playerGlassInput) {
      // Accept glass objects (preferred) or slot indices from older callers; numbers used to be
      // passed here directly, which silently disabled every "next draw guarantees" signature wine.
      const playerGlasses = (playerGlassInput || [])
        .map((g) => (typeof g === 'number' ? this.run.glasses[g] : g))
        .filter(Boolean);
      const added = [];
      const summary = { added: [], purged: false, kept: 0, randomCount: 0 };
      const pukey = this.run.flags.pukeyPending;
      if (pukey) {
        this.run.player.hand = this.run.player.hand.filter((c) => isPassive(c.type));
        for (let i = 0; i < pukey.keep; i++) added.push(this._addCard('check'));
        this.run.flags.pukeyPending = null;
        summary.purged = true; summary.kept = pukey.keep; summary.added = added.map((c) => ({ uid: c.uid, type: c.type, guaranteed: true }));
        this.run.lastDrawSummary = summary;
        return summary;
      }
      const planned = [];
      for (const g of playerGlasses) {
        const d = D.DRINKS[g.drinkId];
        if (d && d.card) planned.push({ type: d.card, guaranteed: true });
      }
      while (this.run.pendingDraw.length) planned.push({ type: this.run.pendingDraw.shift(), guaranteed: true, pending: true });
      for (let i = 0; i < playerGlasses.length; i++) planned.push({ type: null, guaranteed: false });
      for (const pl of planned) {
        const type = pl.type || this.randomPlayableType();
        const c = this._addCard(type);
        added.push(c);
        summary.added.push({ uid: c.uid, type, guaranteed: !!pl.guaranteed });
        if (!pl.guaranteed) summary.randomCount++;
      }
      this.run.lastDrawSummary = summary;
      return summary;
    }
    _tickTemporary() {
      const removed = [];
      const hand = this.run.player.hand;
      for (let i = hand.length - 1; i >= 0; i--) {
        const c = hand[i];
        if (!isPassive(c.type)) continue;
        c.ttl = (c.ttl ?? 2) - 1;
        if (c.ttl <= 0) { removed.push({ type: c.type, level: c.level || 1 }); hand.splice(i, 1); }
      }
      return removed;
    }
    countPlayableCards() { return this.run.player.hand.filter((c) => !isPassive(c.type)).length; }

    // ------------------------------------------------------------------
    //  Resolve a drinking round
    // ------------------------------------------------------------------
    resolveRound() {
      if (!this.run || this.run.phase !== 'select') return { ok: false, reason: '现在不能结算' };
      const run = this.run;
      const mode = run.selectionMode;
      const selected = run.selected.slice();
      if (mode === 'double' ? selected.length !== 2 : selected.length !== 1) return { ok: false, reason: '请先选好酒杯' };
      if (mode === 'normal' && selected[0] == null) return { ok: false, reason: '选择一杯酒吧' };
      const glasses = run.glasses;
      const before = {
        playerInt: run.player.int, playerMax: run.player.max,
        femmeInt: run.femme.int, femmeMax: run.femme.max,
        playerProgress: run.femme.progress, coins: this.save.coins, level: this.save.level, xp: this.save.xp,
      };
      const meta = run.selectionMeta || { type: 'normal', levelIndex: 0 };
      let playerIdx = [], femmeIdx = [], unusedIdx = [], smashedIdx = null;
      let bellFailed = false, bellSuccess = false;
      const minOf = (idxList) => idxList.reduce((best, i) => glasses[i].abv < glasses[best].abv ? i : best, idxList[0]);
      const others = (sel) => glasses.map((_, i) => i).filter((i) => !sel.includes(i));
      if (mode === 'double') {
        playerIdx = selected.slice();
        femmeIdx = others(selected).slice();
      } else if (mode === 'bell') {
        const fail = meta.failChance ?? 0.5;
        if (this._chance(fail)) {
          bellFailed = true; playerIdx = [selected[0]];
          const rem = others([selected[0]]); femmeIdx = [minOf(rem)]; unusedIdx = rem.filter((i) => i !== femmeIdx[0]);
        } else {
          bellSuccess = true; playerIdx = [selected[0]]; femmeIdx = others([selected[0]]);
        }
      } else if (mode === 'smash') {
        smashedIdx = selected[0]; glasses[smashedIdx].smashed = true;
        const rem = others([smashedIdx]); femmeIdx = [minOf(rem)]; unusedIdx = rem.filter((i) => i !== femmeIdx[0]);
      } else {
        playerIdx = [selected[0]];
        const rem = others([selected[0]]); femmeIdx = [minOf(rem)]; unusedIdx = rem.filter((i) => i !== femmeIdx[0]);
      }
      for (const i of playerIdx) glasses[i].consumer = 'player';
      for (const i of femmeIdx) glasses[i].consumer = 'femme';
      for (const i of unusedIdx) glasses[i].consumer = 'unused';
      if (smashedIdx !== null) glasses[smashedIdx].consumer = 'smashed';

      const tempCards = run.player.hand.filter((c) => isPassive(c.type));
      const badBuzz = sum(tempCards.filter((c) => c.type === 'bad-buzz').map((c) => c.level || 1));
      const liver = sum(tempCards.filter((c) => c.type === 'demon-liver').map((c) => c.level || 1));
      let halving = false;
      if (mode === 'double' && (meta.levelIndex || 0) >= 1) {
        const hc = [0, 0.10, 0.25, 0.50][meta.levelIndex || 0];
        halving = this._chance(hc);
      }
      const playerGains = [];
      for (const i of playerIdx) {
        const g = glasses[i];
        let gain;
        if (g.abv > 0) gain = Math.max(0, g.abv + badBuzz - liver);
        else gain = g.abv;
        if (halving && gain > 0) gain = Math.max(0, Math.round(gain * 0.5));
        playerGains.push({ index: i, abv: g.abv, gain });
      }
      let redirected = 0, playerGain = 0;
      if (run.redirectGain) {
        redirected = sum(playerGains.map((x) => x.gain));
        playerGain = 0;
      } else {
        playerGain = sum(playerGains.map((x) => x.gain));
      }
      const femmeGains = [];
      let femmeDelta = 0;
      const decree = this.ruleActive('demons-decree');
      for (const i of femmeIdx) {
        const g = glasses[i];
        const delta = decree ? -g.abv : g.abv;
        femmeGains.push({ index: i, abv: g.abv, delta });
        femmeDelta += delta;
      }
      if (redirected !== 0) femmeDelta += redirected;
      // Click stats and drink counters
      run.player.int = Math.max(0, run.player.int + playerGain);
      run.femme.int = Math.max(0, run.femme.int + femmeDelta);
      run.playerGlassCount += playerIdx.length;
      run.roundPlayerGlassCount = playerIdx.length;
      this.save.stats.totalDrinks = (this.save.stats.totalDrinks || 0) + playerIdx.length;

      // XP equals the actual alcohol gain that landed on the player.
      let levelsGained = [];
      let xpGained = 0;
      if (playerGain > 0) {
        xpGained = Math.floor(playerGain);
        levelsGained = this._gainXp(xpGained);
      }
      run.levelUps = levelsGained;

      // Miru's Blessing — punishes not out-drinking her.
      let femmeBlessingPenalty = 0;
      if (this.ruleActive('femmes-blessing') && mode !== 'smash') {
        const pMaxAbv = playerIdx.length ? Math.max(...playerIdx.map((i) => glasses[i].abv)) : -Infinity;
        const fMaxAbv = femmeIdx.length ? Math.max(...femmeIdx.map((i) => glasses[i].abv)) : -Infinity;
        if (pMaxAbv <= fMaxAbv) {
          const beforeMax = run.player.max;
          run.player.max = Math.max(1, run.player.max - 10);
          femmeBlessingPenalty = beforeMax - run.player.max;
        }
      }

      // Last Call — only an Overkill counts.
      let lastCallSaved = false;
      if (this.ruleActive('last-call') && run.femme.int >= run.femme.max && run.femme.int < run.femme.max + 10) {
        run.femme.int = Math.max(0, run.femme.max - 6);
        lastCallSaved = true;
      }

      const pDead = run.player.int >= run.player.max;
      const fDead = run.femme.int >= run.femme.max;
      const fOver = run.femme.int >= run.femme.max + 10;
      const pOver = run.player.int >= run.player.max + 10;
      let outcome = 'ongoing';
      if (pDead && fDead) outcome = 'draw';
      else if (fDead) outcome = 'win';
      else if (pDead) outcome = 'loss';

      const after = {
        playerInt: run.player.int, playerMax: run.player.max,
        femmeInt: run.femme.int, femmeMax: run.femme.max,
        playerProgress: run.femme.progress, coins: this.save.coins, level: this.save.level, xp: this.save.xp,
      };
      const res = {
        ok: true, outcome, mode, selected, playerIdx, femmeIdx, unusedIdx, smashedIdx,
        playerGains, femmeGains, playerGain, femmeDelta, redirected, halving, badBuzz, liver,
        bellFailed, bellSuccess, lastCallSaved, femmeBlessingPenalty, decree,
        before, after, xpGained, levelsGained, winCoins: 0, drawCoins: 0, coinsGained: 0,
        overkill: false, pOverkill: pOver, fragmentAwarded: false, endingId: null,
        ruleTriggered: false, ruleOffer: null, pendingDiscardCount: 0, tempExpired: [], drawSummary: null,
        candlesRemaining: this.save.candles, nextRound: null, comboOutcome: outcome,
      };

      if (outcome === 'win') {
        res.overkill = fOver;
        res.winCoins = this.coinReward(20 + this.save.story * 5 + (fOver ? 15 : 0));
        this.save.coins += res.winCoins;
        this.save.stats.moneyEarned += res.winCoins;
        this.save.wins += 1;
        if (fOver) this.save.overkills += 1;
        if (!this.save.flags.storyCleared) this.save.chapterWins = Math.min(3, this.save.chapterWins + 1);
        res.coinsGained = res.winCoins;
        if (run.pukeyUsed && !this.save.hasFragment) {
          this.save.hasFragment = true; this.save.fragmentCount = 1; res.fragmentAwarded = true;
        }
        // Secret finale: send a 99° glass to Femme and finish with an Overkill.
        const ninetyNine = playerIdx.concat(femmeIdx).some((i) => glasses[i].abv >= 99);
        if (fOver && ninetyNine) {
          res.specialEndingNew = this.unlockEnding('happy2');
          res.specialEnding = 'happy2';
        }
        this.save.hub = { mode: 'win', overkill: fOver, visited: {}, createdAt: Date.now() };
        run.phase = 'result';
        res.candlesRemaining = this.save.candles;
      } else if (outcome === 'loss') {
        this.save.losses += 1;
        this.save.candles = Math.max(0, this.save.candles - 1);
        res.candlesRemaining = this.save.candles;
        if (this.save.candles <= 0) {
          res.endingId = 'perdition';
          res.endingNew = this.unlockEnding('perdition');
          this.save.hub = null;
        } else {
          this.save.hub = { mode: 'restroom', overkillLoss: pOver, visited: {}, createdAt: Date.now() };
        }
        run.phase = 'result';
      } else if (outcome === 'draw') {
        this.save.draws += 1;
        res.drawCoins = this.coinReward(4);
        this.save.coins += res.drawCoins;
        this.save.stats.moneyEarned += res.drawCoins;
        res.coinsGained = res.drawCoins;
        this.save.hub = null;
        run.phase = 'result';
      } else {
        // Ongoing: temporary cards count down, then the draw phase happens.
        res.tempExpired = this._tickTemporary();
        res.drawSummary = this._drawForRound(playerIdx.map((i) => glasses[i]));
        // Rule trigger progress
        const dbl = this.ruleActive('double');
        const tri = this.ruleActive('triple');
        run.femme.progress += femmeIdx.length * (dbl ? 2 : 1);
        const due = run.femme.progress >= 3 || tri;
        if (due) {
          run.femme.progress = 0;
          run.ruleOffer = this._makeRuleOffer();
          res.ruleTriggered = true;
          res.ruleOffer = run.ruleOffer;
        }
        run.redirectGain = false;
        res.pendingDiscardCount = Math.max(0, this.countPlayableCards() - this.handLimit());
        run.pendingDiscardCount = res.pendingDiscardCount;
        run.phase = 'transition';
        run.transitionNote = null;
      }
      after.playerInt = run.player.int; after.playerMax = run.player.max;
      after.femmeInt = run.femme.int; after.femmeMax = run.femme.max;
      after.coins = this.save.coins; after.level = this.save.level; after.xp = this.save.xp;
      res.after = after;
      res.candlesRemaining = this.save.candles;
      run.lastResolution = res;
      run.lastResult = res;
      this.persist();
      return res;
    }

    _gainXp(amount) {
      let remaining = Math.max(0, Math.floor(amount));
      const gained = [];
      while (remaining > 0 && this.save.level < 20) {
        const need = D.LEVEL_XP_TO_NEXT[this.save.level - 1];
        const room = need - this.save.xp;
        if (remaining >= room) {
          remaining -= room; this.save.xp = 0;
          const oldCap = this.candleCapForLevel(this.save.level);
          this.save.level += 1;
          const newCap = this.candleCapForLevel(this.save.level);
          if (newCap > oldCap) this.save.candles = Math.min(newCap, this.save.candles + (newCap - oldCap));
          if (this.run) this.run.player.max += 1;
          gained.push(this.save.level);
          if (this.save.level >= 20) { this.save.xp = 0; break; }
        } else {
          this.save.xp += remaining; remaining = 0;
        }
      }
      this.save.stats.totalXp = (this.save.stats.totalXp || 0) + Math.max(0, Math.floor(amount));
      return gained;
    }

    discardOverflow(uids) {
      if (!this.run || this.run.phase !== 'transition') return { ok: false, reason: '现在不需要弃牌' };
      const need = this.run.pendingDiscardCount;
      if (!need) return { ok: false, reason: '手牌没有溢出' };
      const unique = [...new Set(uids || [])];
      if (unique.length !== need) return { ok: false, reason: `请选择 ${need} 张牌弃掉` };
      for (const uid of unique) {
        const c = this._cardByUid(uid);
        if (!c) return { ok: false, reason: '选中的牌已不在手中' };
        if (isPassive(c.type)) return { ok: false, reason: '临时牌不占手牌上限，不能弃掉' };
      }
      for (const uid of unique) this._removeCard(uid);
      const gained = this.coinReward(2) * need;
      this.save.coins += gained;
      this.save.stats.moneyEarned += gained;
      this.save.stats.discards = (this.save.stats.discards || 0) + need;
      this.run.pendingDiscardCount = 0;
      this.persist();
      return { ok: true, coinsGained: gained, discarded: unique };
    }

    // ------------------------------------------------------------------
    //  Miru's Whale Trick (鲸诡)
    // ------------------------------------------------------------------
    rerollRuleOffer(index) {
      if (!this.run || !this.run.ruleOffer || this.run.ruleOffer.accepted) return { ok: false, reason: '现在不能改判' };
      const offers = this.run.ruleOffer.offers;
      if (index < 0 || index >= offers.length) return { ok: false, reason: '没有这条鲸诡' };
      const current = offers[index];
      const { cost: baseCost, base } = this.ruleCostNow(current);
      const cost = baseCost;
      if (this.save.coins < cost) return { ok: false, reason: `硬币不足 · 改判需要 ${cost}`, cost };
      const pool = this.rulePool().filter((id) => !offers.includes(id) && !this.run.femme.rules.includes(id));
      if (!pool.length) return { ok: false, reason: '已没有其他可选规则' };
      const next = this._pick(pool);
      this.save.coins -= cost;
      this.save.stats.moneySpent += cost;
      offers[index] = next;
      this.run.ruleOffer.rerolls += 1;
      this.save.stats.rulesChanged = (this.save.stats.rulesChanged || 0) + 1;
      this.persist();
      return { ok: true, cost, oldId: current, newId: next, offers: offers.slice() };
    }
    acceptRuleOffer() {
      if (!this.run || !this.run.ruleOffer || this.run.ruleOffer.accepted) return { ok: false, reason: '没有待处理的鲸诡' };
      const offers = this.run.ruleOffer.offers.slice();
      this.run.ruleOffer.accepted = true;
      this.run.femme.rules = offers.slice();
      for (const id of offers) if (!this.save.seenRules.includes(id)) this.save.seenRules.push(id);
      const events = [];
      for (const id of offers) {
        if (id === 'astaquila') {
          const before = this.run.femme.int;
          this.run.femme.int = Math.floor(this.run.femme.int / 2);
          events.push({ kind: 'astaquila', before, after: this.run.femme.int });
        } else if (id === 'chaos-trick') {
          const changed = [];
          for (const c of this.run.player.hand) {
            if (isPassive(c.type)) continue;
            c.type = this.randomPlayableType();
            if (!this.save.seenCards.includes(c.type)) this.save.seenCards.push(c.type);
            changed.push(c.type);
          }
          events.push({ kind: 'chaos-trick', changed });
        } else if (id === 'hangover') {
          const candidates = this.run.player.hand.filter((c) => !isPassive(c.type));
          if (candidates.length) {
            const c = this._pick(candidates);
            c.type = 'bad-buzz'; c.level = 1; c.ttl = 2; c.uid = this._cardUid();
            events.push({ kind: 'hangover', uid: c.uid });
          } else events.push({ kind: 'hangover', uid: null });
        }
      }
      this.save.stats.rulesApplied = (this.save.stats.rulesApplied || 0) + 1;
      this.persist();
      return { ok: true, rules: offers.slice(), events };
    }

    // ------------------------------------------------------------------
    //  Endings / meta story
    // ------------------------------------------------------------------
    unlockEnding(id) {
      if (!D.ENDING_MAP[id]) return false;
      if (this.save.endings.includes(id)) return false;
      this.save.endings.push(id);
      this.persist();
      return true;
    }
    canClaimMirrorKey() {
      return this.save.chapterWins >= 3 && ((this.save.story === 1 && !this.save.keys.silver) || (this.save.story === 2 && !this.save.keys.gold));
    }
    mirrorMode() {
      if (this.save.flags.storyCleared) return 'idle';
      if (this.canClaimMirrorKey()) return 'key';
      if (this.save.story === 3 && this.save.chapterWins >= 3) return 'stage';
      if (this.save.story === 4 && this.save.chapterWins >= 3) return 'final';
      return 'idle';
    }
    claimMirrorKey() {
      if (!this.canClaimMirrorKey()) return { ok: false, reason: '镜面还没有回应' };
      const isSilver = this.save.story === 1;
      if (isSilver) this.save.keys.silver = true; else this.save.keys.gold = true;
      const prevStory = this.save.story;
      if (!this.save.hub) this.save.hub = { mode: 'win', overkill: false, visited: {}, createdAt: Date.now() };
      this.save.hub.visited = this.save.hub.visited || {};
      this.save.hub.visited.mirror = true; this.save.hub.storyAdvanced = true;
      this.save.story = Math.min(4, this.save.story + 1);
      this.save.chapterWins = 0;
      this.persist();
      return { ok: true, key: isSilver ? 'silver' : 'gold', prevStory, story: this.save.story, handLimit: this.handLimit(), maxIntox: this.playerBaseMax() };
    }
    advanceToStory4() {
      if (!(this.save.story === 3 && this.save.chapterWins >= 3 && this.save.hasFragment)) return { ok: false, reason: '需要女神碎片与第三层三次胜利' };
      this.save.story = 4;
      this.save.chapterWins = 0;
      if (!this.save.hub) this.save.hub = { mode: 'win', overkill: false, visited: {}, createdAt: Date.now() };
      this.save.hub.storyAdvanced = true; this.save.hub.visited = this.save.hub.visited || {}; this.save.hub.visited.mirror = true;
      this.persist();
      return { ok: true, story: 4 };
    }
    completeMainStory(endingId) {
      if (!['true2', 'happy1'].includes(endingId)) return { ok: false };
      if (!(this.save.story === 4 && this.save.chapterWins >= 3)) return { ok: false, reason: '还没有到最后一杯' };
      const isNew = this.unlockEnding(endingId);
      this.save.flags.storyCleared = true;
      if (endingId === 'happy1') this.save.flags.endlessUnlocked = true;
      this.save.chapterWins = 0;
      this.save.hub = null;
      this.persist();
      return { ok: true, endingId, isNew };
    }
    restartAfterPerdition() {
      this.save.chapterWins = 0;
      this.save.candles = this.candleCap();
      this.save.hub = null;
      this.save.runs = (this.save.runs || 0) + 1;
      this.persist();
      return this.startBout();
    }

    // ------------------------------------------------------------------
    //  Exploration hub + soul shop
    // ------------------------------------------------------------------
    ensureHub() {
      if (!this.save.hub) return null;
      if (!this.save.hub.visited) this.save.hub.visited = {};
      return this.save.hub;
    }
    _hubItemState(item) {
      if (item.locked) return { status: 'locked', reason: item.lockReason || '尚未满足条件' };
      if (item.owned) return { status: 'owned', reason: '已拥有' };
      if (this.save.coins < item.cost) return { status: 'poor', reason: `还差 ${item.cost - this.save.coins} 枚硬币` };
      return { status: 'available', reason: '' };
    }
    _shopCatalogSections() {
      const sinItems = D.SIN_ORDER.map((sin) => {
        const s = D.SINS[sin], cur = this.save.sins[sin] || 0;
        if (cur >= 4) {
          return { key: 'sin-' + sin, category: 'sin', sin, name: `${s.name}之魂 MAX`, glyph: s.glyph, color: s.color, cost: 50, owned: true, maxed: true, desc: `「${D.CARD_TYPES[s.card].name}」已可发挥 Lv.MAX 效果。` };
        }
        const nextN = cur + 1;
        const card = D.CARD_TYPES[s.card];
        let locked = false, lockReason = '';
        if (nextN === 1 && sin === 'envy') {
          const count = ['pride', 'sloth', 'lust', 'wrath', 'greed', 'gluttony'].filter((x) => (this.save.sins[x] || 0) >= 1).length;
          if (count < 4) { locked = true; lockReason = `需先解锁其他 4 种罪魂（当前 ${count}/4）`; }
        }
        if (nextN === 1 && sin === 'lust' && !this.save.flags.lustUnlocked) { locked = true; lockReason = '需先在第 3 层以后「超醉」胜出，并进入她的房间共度一夜'; }
        const lvlLabel = cur >= 4 ? 'MAX' : ROMAN_LEVEL(nextN);
        const desc = nextN === 1
          ? `将「${D.DRINKS[s.drink].name}」加入酒单，并解锁「${card.name}」。`
          : `「${card.name}」强化至 ${lvlLabel === 'MAX' ? 'Lv.MAX' : lvlLabel}：${card.levels[Math.min(3, nextN - 1)]}`;
        return { key: 'sin-' + sin, category: 'sin', sin, name: `${s.name}之魂 ${lvlLabel}`, glyph: s.glyph, color: s.color, cost: 50, owned: false, maxed: false, locked, lockReason, desc, cur };
      });
      const lostNames = ['I', 'II', 'III'];
      const lostCur = this.save.lost || 0;
      const lostItems = [];
      if (lostCur >= 3) lostItems.push({ key: 'lost-done', category: 'lost', name: '迷失之魂 MAX', glyph: 'sparkles', color: '#ffd6df', cost: 50, owned: true, desc: '「查验」「双杯双饮」「冷静」均已觉醒至最高等级。' });
      else {
        const nextN = lostCur + 1;
        lostItems.push({ key: 'lost', category: 'lost', name: `迷失之魂 ${lostNames[lostCur]}`, glyph: 'sparkles', color: '#ffd6df', cost: 50, owned: false, desc: `「查验」「双杯双饮」「冷静」的上限提升：现在可按醉意发挥至 Lv.${nextN === 3 ? 'MAX' : nextN + 1} 的效果。` });
      }
      const virtueItems = D.VIRTUES.map((v) => ({
        key: 'virtue-' + v.id, category: 'virtue', virtue: v.id, name: v.name, glyph: v.glyph || 'heart', color: v.color, cost: 50,
        owned: this.save.virtues.includes(v.id), desc: '饮下后，永久提升醉意上限 +5（下一场对局生效）。', compact: true,
      }));
      return [
        { id: 'sin', title: '七宗罪之魂', en: 'SEVEN SINS', blurb: '每一枚罪魂，都是一瓶新酒与一张新酒诡。', items: sinItems },
        { id: 'lost', title: '迷失之魂', en: 'LOST SOULS', blurb: '同时强化三张初始酒诡的等级上限。', items: lostItems },
        { id: 'virtue', title: '美德之魂', en: 'VIRTUES', blurb: '每枚令醉意上限 +5。醉意越高，牌的门槛越高——但别越过那条线。', items: virtueItems },
      ];
    }
    _ensureShopStock() {
      const hub = this.ensureHub();
      if (!hub || hub.mode !== 'win') return null;
      if (!hub.shop || !Array.isArray(hub.shop.offers)) {
        hub.shop = { offers: this._rollShopOffers(4), picksLeft: 2, rerollsLeft: 1, bought: [], createdAt: Date.now() };
        this.persist();
      } else {
        hub.shop.picksLeft = Math.max(0, Math.min(2, Number(hub.shop.picksLeft ?? 2)));
        hub.shop.rerollsLeft = Math.max(0, Number(hub.shop.rerollsLeft ?? 0));
        if (!Array.isArray(hub.shop.bought)) hub.shop.bought = [];
      }
      return hub.shop;
    }
    _rollShopOffers(n = 4, excludeKeys = []) {
      const all = this._shopCatalogSections().flatMap((s) => s.items);
      const candidates = all.filter((it) => !it.owned && !it.locked && !it.maxed);
      const fresh = candidates.filter((it) => !excludeKeys.includes(it.key));
      const pool = fresh.length ? fresh : candidates;
      const groups = {};
      for (const it of this._shuffle(pool.slice())) (groups[it.category] = groups[it.category] || []).push(it.key);
      const out = [];
      for (const cat of this._shuffle(Object.keys(groups))) {
        const bag = groups[cat];
        if (bag.length && out.length < n) out.push(bag.pop());
      }
      const rest = this._shuffle(Object.values(groups).flat());
      while (out.length < n && rest.length) {
        const key = rest.pop();
        if (key && !out.includes(key)) out.push(key);
      }
      // If there are too few fresh candidates to fill the whole shelf, top up with older candidates
      // only after the new ones are exhausted. Preferring fresh keeps "摇铃换货" meaningful.
      for (const it of this._shuffle(candidates.filter((x) => !pool.includes(x)))) {
        if (out.length >= n) break;
        if (!out.includes(it.key)) out.push(it.key);
      }
      return out;
    }
    shopState() {
      const hub = this.ensureHub();
      if (!hub || hub.mode !== 'win') return null;
      const shop = this._ensureShopStock();
      return { offers: shop.offers.slice(), picksLeft: shop.picksLeft, picksUsed: 2 - shop.picksLeft, shopLimit: 2, rerollsLeft: shop.rerollsLeft, bought: shop.bought.slice() };
    }
    shopSections() {
      const hub = this.ensureHub();
      const shop = hub && hub.mode === 'win' ? this._ensureShopStock() : null;
      return this._shopCatalogSections().map((sec) => ({
        ...sec,
        items: sec.items.map((item) => {
          const base = this._hubItemState(item);
          const offered = !!shop && shop.offers.includes(item.key);
          const boughtTonight = !!shop && shop.bought.includes(item.key);
          const canBuy = !!shop && offered && !boughtTonight && shop.picksLeft > 0 && base.status === 'available';
          let shelfReason = '';
          if (base.status !== 'available') shelfReason = base.reason;
          else if (boughtTonight) shelfReason = '今晚已带走';
          else if (!offered) shelfReason = '今晚未上架';
          else if (shop.picksLeft <= 0) shelfReason = '今晚已选满 2 件';
          return Object.assign({}, item, base, { offered, boughtTonight, canBuy, shelfReason, shopLimit: 2, picksLeft: shop ? shop.picksLeft : null });
        }),
      }));
    }
    buySoul(key) {
      const shop = this._ensureShopStock();
      if (!shop) return { ok: false, reason: '只能在打烊后的万魔殿里喝下灵魂。' };
      const all = this.shopSections().flatMap((s) => s.items);
      const item = all.find((i) => i.key === key);
      if (!item) return { ok: false, reason: '没有这件商品' };
      if (item.status === 'owned') return { ok: false, reason: '已经拥有了' };
      if (!shop.offers.includes(key)) return { ok: false, reason: '今晚的货架上没有这件灵魂。' };
      if (shop.picksLeft <= 0) return { ok: false, reason: '今晚只能带走 2 件灵魂。' };
      if (item.status === 'locked') return { ok: false, reason: item.reason };
      if (item.status === 'poor') return { ok: false, reason: item.reason };
      this.save.coins -= item.cost;
      this.save.stats.moneySpent += item.cost;
      let message = '';
      if (item.category === 'sin') {
        this.save.sins[item.sin] += 1;
        message = `吞下了「${item.name}」。`;
      } else if (item.category === 'lost') {
        this.save.lost = Math.min(3, (this.save.lost || 0) + 1);
        message = `吞下了「${item.name}」。`;
      } else if (item.category === 'virtue') {
        if (!this.save.virtues.includes(item.virtue)) this.save.virtues.push(item.virtue);
        message = `吞下了「${item.name}」。醉意上限 +5。`;
      }
      shop.picksLeft = Math.max(0, shop.picksLeft - 1);
      if (!shop.bought.includes(key)) shop.bought.push(key);
      this.persist();
      return { ok: true, item, cost: item.cost, message, maxIntox: this.playerBaseMax(), picksLeft: shop.picksLeft };
    }
    rerollShop() {
      const hub = this.ensureHub();
      if (!hub || hub.mode !== 'win') return { ok: false, reason: '只能在打烊后的万魔殿里摇铃换货。' };
      const shop = this._ensureShopStock();
      if (shop.rerollsLeft <= 0) return { ok: false, reason: '今晚已经摇过铃了，明晚再来。' };
      shop.offers = this._rollShopOffers(4, shop.offers.slice());
      shop.rerollsLeft = Math.max(0, shop.rerollsLeft - 1);
      this.persist();
      return { ok: true, offers: shop.offers.slice(), rerollsLeft: shop.rerollsLeft, picksLeft: shop.picksLeft };
    }
    cursedSoulItem() {
      const cur = this.save.cursed || 0;
      if (cur >= 3) return { key: 'cursed-done', name: '诅咒之魂 MAX', glyph: 'skull', color: '#9fe8ff', cost: 10, owned: true, desc: '三枚诅咒之魂已与你的胃袋融为一体。' };
      const bonus = CURSED_PER_LEVEL[cur];
      return {
        key: 'cursed', name: `诅咒之魂 ${ROMAN_LEVEL(cur + 1)}`, glyph: 'skull', color: '#9fe8ff', cost: 10, owned: false,
        desc: `醉意上限 +${bonus}；每回合额外获得 1 次免费更换酒单。（献出诅咒会让「打开那扇门」通往另一个结局）`, bonus,
      };
    }
    buyCursedSoul() {
      if (!this.save.hub || this.save.hub.mode !== 'restroom') return { ok: false, reason: '镜中的灵魂只在败北后的洗手间出现。' };
      const item = this.cursedSoulItem();
      if (item.owned) return { ok: false, reason: '镜中已经什么也没有了。' };
      if (this.save.coins < item.cost) return { ok: false, reason: `硬币不足 · 还差 ${item.cost - this.save.coins}` };
      this.save.coins -= item.cost; this.save.stats.moneySpent += item.cost;
      this.save.cursed = Math.min(3, (this.save.cursed || 0) + 1);
      this.persist();
      return { ok: true, item, message: `饮下了「${item.name}」。${item.desc}`, maxIntox: this.playerBaseMax() };
    }
    enterFemmeRoom() {
      const hub = this.ensureHub();
      if (!hub || hub.mode !== 'win') return { ok: false, reason: '房门紧锁着。' };
      if (!hub.overkill || this.save.story < 3) return { ok: false, reason: '只有让她「超醉」胜出，柜台后的房门才会打开。' };
      if (hub.visited.room) return { ok: false, reason: '今晚她已经睡着了。' };
      hub.visited.room = true; this.save.paintings.room = true;
      this.save.stats.roomsVisited = (this.save.stats.roomsVisited || 0) + 1;
      if (this.save.nightsWithFemme >= 2) {
        this.save.nightsWithFemme += 1;
        const isNew = this.unlockEnding('lussuria');
        this.persist();
        return { ok: true, ending: 'lussuria', isNew, nights: this.save.nightsWithFemme };
      }
      this.save.nightsWithFemme += 1;
      if (this.save.nightsWithFemme === 1) this.save.flags.lustUnlocked = true;
      this.persist();
      return { ok: true, ending: null, first: this.save.nightsWithFemme === 1, nights: this.save.nightsWithFemme };
    }
    findRabbit() {
      const hub = this.ensureHub();
      if (!hub || hub.mode !== 'win') return { ok: false, reason: '这里没有黑兔。' };
      if (hub.visited.rabbit) return { ok: false, reason: '黑兔已经溜走了。' };
      hub.visited.rabbit = true;
      const coins = 25;
      this.save.coins += coins; this.save.stats.moneyEarned += coins;
      this.save.stats.rabbitsFound = (this.save.stats.rabbitsFound || 0) + 1;
      const idx = (this.save.stats.rabbitsFound - 1) % D.RABBIT_NOTES.length;
      const note = D.RABBIT_NOTES[idx];
      this.save.notes.push(note);
      this.persist();
      return { ok: true, coins, note };
    }
    viewPainting(kind) {
      if (!['bar', 'restroom', 'room'].includes(kind)) return { ok: false };
      this.save.paintings[kind] = true;
      const all = this.save.paintings.bar && this.save.paintings.restroom && this.save.paintings.room;
      this.persist();
      return { ok: true, allThree: all, paintings: clone(this.save.paintings), promptPandora: all && !this.save.endings.includes('pandora') };
    }
    acceptPandora() {
      if (!(this.save.paintings.bar && this.save.paintings.restroom && this.save.paintings.room)) return { ok: false };
      this.save.flags.pandoraSeen = true;
      const isNew = this.unlockEnding('pandora');
      this.persist();
      return { ok: true, endingId: 'pandora', isNew };
    }
    acceptCursedDoor() {
      if (!this.save.keys.silver || !this.save.keys.gold || this.save.cursed < 3) return { ok: false };
      const isNew = this.unlockEnding('cocytus');
      this.persist();
      return { ok: true, endingId: 'cocytus', isNew };
    }
    acceptOpenDoor() {
      if (!this.save.keys.silver || !this.save.keys.gold) return { ok: false, reason: '需要银钥匙与金钥匙。' };
      if (this.save.cursed >= 3) return this.acceptCursedDoor();
      const isNew = this.unlockEnding('true1');
      this.persist();
      return { ok: true, endingId: 'true1', isNew };
    }
    acceptHellWithin() {
      const isNew = this.unlockEnding('hell-within');
      this.persist();
      return { ok: true, endingId: 'hell-within', isNew };
    }
    setFlag(name, value) { this.save.flags[name] = value; this.persist(); }
    markTutorialSeen() { this.setFlag('tutorialSeen', true); }

    // ------------------------------------------------------------------
    //  Read helpers for UI
    // ------------------------------------------------------------------
    getActiveRules() { return this.activeRules(); }
    getOfferInfo() { return this.run ? this.offerInfo() : null; }
    getNextStory() { return this.storyMeta(); }
    getXpProgress() {
      const need = this.xpNeeded();
      return need ? Math.min(1, this.save.xp / need) : 1;
    }
    getCursedRerollCount() { return this.save.cursed || 0; }
    getRerollCost() {
      if (!this.run) return 0;
      return this.run.freeRerollsRemaining > 0 ? 0 : this.coinReward(10 + this.run.paidRerolls * 10);
    }
    getDialogue(kind) { return this._pick(D.FEMME_LINES[kind] || D.FEMME_LINES.offer); }
    exportState() { return { save: clone(this.save), run: this.run ? clone(this.run) : null }; }
  }

  window.ShotEngine = { Engine, STORAGE_KEY, defaultSave, mergeSave, CURSED_BONUS, CURSED_PER_LEVEL, ROMAN_LEVEL };
})();
