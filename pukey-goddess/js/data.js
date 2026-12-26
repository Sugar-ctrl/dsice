/*
 * 酒鬼女神的酒诡 · 万魔殿夜酌 — 数据层
 * 同人网页复刻。所有美术、文案排版、编曲与实现均为本作原创。
 */
(function () {
  'use strict';

  const DRINKS = {
    hellmouth: {
      id: 'hellmouth', name: '地狱味美思', short: '味美思', en: 'HELLMOUTH', abv: 1,
      cls: 'weak', stamp: '壹', liquid: '#5cd7f7', deep: '#154452', glow: '#b4f0ff',
      tag: '常驻', desc: '万魔殿最温柔的陷阱。一小口，只够让脸颊发热。',
    },
    hellquila: {
      id: 'hellquila', name: '地狱龙舌兰', short: '龙舌兰', en: 'HELLQUILA', abv: 5,
      cls: 'strong', stamp: '伍', liquid: '#ff8a4f', deep: '#59220f', glow: '#ffd986',
      tag: '常驻', desc: '灼喉的烈酒。喝下它，连鲸女仆都会多看你一眼。',
    },
    water: {
      id: 'water', name: '忘川水', short: '水', en: 'WATER', abv: -3,
      cls: 'water', stamp: '零', liquid: '#75e3ff', deep: '#14374d', glow: '#d5f8ff',
      tag: '醒酒', desc: '来自遗忘之河的凉意，让醉意退潮三分。',
    },
    hellspirytus: {
      id: 'hellspirytus', name: '地狱生命之水', short: '生命之水', en: 'HELLSPIRYTUS', abv: 9,
      cls: 'strong', stamp: '玖', liquid: '#d6ff79', deep: '#1d3a23', glow: '#f4ffd5',
      tag: '极烈', desc: '地狱最高纯度的烈酒。一滴就足以点燃灵魂。',
    },
    astaquila: {
      id: 'astaquila', name: '阿斯塔龙舌兰', short: '阿斯塔', en: 'ASTAQUILA', abv: 'var',
      cls: 'strong', stamp: '变', liquid: '#ffa14b', deep: '#50230e', glow: '#ffe4b8',
      tag: '鲸诡', desc: '酒精度等于米露当前的醉意。她越醉，这杯越烈。',
    },
    lucifabsinthe: {
      id: 'lucifabsinthe', name: '路西法苦艾酒', short: '路西法', en: 'LUCIFABSINTHE', abv: 1,
      cls: 'weak', sin: 'pride', card: 'heaven-or-hell', stamp: '傲', liquid: '#a8f074', deep: '#163c2b', glow: '#e8ffd0',
      tag: '傲慢', desc: '碧绿的晨星。喝下它之后，下一次抽牌必得「天堂地狱」。',
    },
    belphemead: {
      id: 'belphemead', name: '贝尔芬格蜂蜜酒', short: '贝尔芬格', en: 'BELPHEMEAD', abv: 1,
      cls: 'weak', sin: 'sloth', card: 'bell-of-confusion', stamp: '惰', liquid: '#ffd36b', deep: '#4d3310', glow: '#fff3c8',
      tag: '怠惰', desc: '甜得让人犯困的蜜酒。下一次抽牌必得「错乱之钟」。',
    },
    asmoretto: {
      id: 'asmoretto', name: '阿斯莫德杏仁酒', short: '阿斯莫德', en: 'ASMORETTO', abv: 1,
      cls: 'weak', sin: 'lust', card: 'pukey-kiss', stamp: '欲', liquid: '#86dfff', deep: '#1a3f4e', glow: '#d8f4ff',
      tag: '色欲', desc: '杏仁与玫瑰的甜香。下一次抽牌必得「呕吐之吻」。',
    },
    satavodka: {
      id: 'satavodka', name: '撒旦伏特加', short: '撒旦', en: 'SATAVODKA', abv: 5,
      cls: 'strong', sin: 'wrath', card: 'breakthrough', stamp: '怒', liquid: '#ff544c', deep: '#0d3a42', glow: '#ffbbb5',
      tag: '暴怒', desc: '瓶身冰冷，入喉如刀。下一次抽牌必得「碎杯破局」。',
    },
    mammotreau: {
      id: 'mammotreau', name: '玛门君度', short: '玛门', en: 'MAMMOTREAU', abv: 5,
      cls: 'strong', sin: 'greed', card: 'demons-blessing', stamp: '贪', liquid: '#ffdd5c', deep: '#50360c', glow: '#fff2ad',
      tag: '贪婪', desc: '琥珀色的液体里晃着金币的影子。下一次抽牌必得「恶魔的祝福」。',
    },
    leviavit: {
      id: 'leviavit', name: '利维坦阿夸维特', short: '利维坦', en: 'LEVIAVIT', abv: 5,
      cls: 'strong', sin: 'envy', card: 'resetting-shot', stamp: '妒', liquid: '#6fe8c5', deep: '#103a37', glow: '#d1fff2',
      tag: '嫉妒', desc: '海渊般的青绿。下一次抽牌必得「重置一饮」。',
    },
    beelzebourbon: {
      id: 'beelzebourbon', name: '别西卜波本', short: '别西卜', en: 'BEELZEBOURBON', abv: 5,
      cls: 'strong', sin: 'gluttony', card: 'doping', stamp: '食', liquid: '#ffb347', deep: '#49270d', glow: '#ffe2a6',
      tag: '暴食', desc: '永远喝不够的焦糖波本。下一次抽牌必得「兴奋剂」。',
    },
  };

  const SINS = {
    pride: { id: 'pride', name: '傲慢', en: 'PRIDE', color: '#d7ff79', drink: 'lucifabsinthe', card: 'heaven-or-hell', glyph: 'crown', motto: '连神也敢下注的，才有资格坐在这张桌前。' },
    sloth: { id: 'sloth', name: '怠惰', en: 'SLOTH', color: '#ffd36b', drink: 'belphemead', card: 'bell-of-confusion', glyph: 'moon', motto: '钟声一响，就什么都不用想了。' },
    lust: { id: 'lust', name: '色欲', en: 'LUST', color: '#86dfff', drink: 'asmoretto', card: 'pukey-kiss', glyph: 'heart', motto: '爱到想把一切都吐给你。' },
    wrath: { id: 'wrath', name: '暴怒', en: 'WRATH', color: '#ff6258', drink: 'satavodka', card: 'breakthrough', glyph: 'flame', motto: '既然规则讨厌，就把杯子也一起摔碎。' },
    greed: { id: 'greed', name: '贪婪', en: 'GREED', color: '#ffdd5c', drink: 'mammotreau', card: 'demons-blessing', glyph: 'coins', motto: '翻倍吧。不够，就再翻一倍。' },
    envy: { id: 'envy', name: '嫉妒', en: 'ENVY', color: '#6fe8c5', drink: 'leviavit', card: 'resetting-shot', glyph: 'serpent', motto: '别人手里的牌，看起来总是更好。' },
    gluttony: { id: 'gluttony', name: '暴食', en: 'GLUTTONY', color: '#ffb347', drink: 'beelzebourbon', card: 'doping', glyph: 'goblet', motto: '肝脏也是可以拿来下注的筹码。' },
  };
  const SIN_ORDER = ['pride', 'sloth', 'lust', 'wrath', 'greed', 'envy', 'gluttony'];

  const VIRTUES = [
    { id: 'benevolent', name: '仁慈之魂', en: 'BENEVOLENCE', color: '#b2f2ff' },
    { id: 'hopeful', name: '希望之魂', en: 'HOPE', color: '#ffe68a' },
    { id: 'faithful', name: '信念之魂', en: 'FAITH', color: '#d7ff79' },
    { id: 'just', name: '公正之魂', en: 'JUSTICE', color: '#9bd7ff' },
    { id: 'prudent', name: '谨慎之魂', en: 'PRUDENCE', color: '#cab6ff' },
    { id: 'courageous', name: '勇气之魂', en: 'COURAGE', color: '#ff9b6e' },
    { id: 'disciplined', name: '自律之魂', en: 'TEMPERANCE', color: '#a6f1d4' },
  ];

  /*
   * 卡牌门槛与数值参考玩家社区整理的原作资料，并为了网页版的单次游玩节奏做了轻量调整。
   * 门槛是「当前醉意达到多少才能按该等级结算」，不是消耗品。
   */
  const CARD_TYPES = {
    'check': {
      id: 'check', name: '查验', en: 'CHECK', sub: '点燃一杯，看穿伪装', glyph: 'eyeFlame',
      color: '#ffd76c', accent: '#ff8b5c', base: true, thresholds: [1, 13, 25, 37],
      short: '点燃火焰，辨认一杯酒的品类与真实度数。',
      levels: [
        '点燃火焰，查验所选酒杯：显现酒的品类与真实度数。',
        '查验所选酒杯；30% 概率再额外查验一杯。',
        '查验所选酒杯；60% 概率再额外查验一杯。',
        '查验所选酒杯；90% 概率再额外查验一杯。',
      ],
    },
    'double-fist': {
      id: 'double-fist', name: '双杯双饮', en: 'DOUBLE-FIST', sub: '把最烈的那杯留给她', glyph: 'twoGlasses',
      color: '#6be0ff', accent: '#ffbc7a', base: true, thresholds: [2, 14, 26, 38],
      short: '选择两杯酒自己喝；米露只能喝剩下的那杯。',
      levels: [
        '选择两杯酒自己喝下；米露只能喝剩下的那杯。',
        '选择两杯酒自己喝下；10% 概率使这两杯带来的醉意减半。',
        '选择两杯酒自己喝下；25% 概率使这两杯带来的醉意减半。',
        '选择两杯酒自己喝下；50% 概率使这两杯带来的醉意减半。',
      ],
    },
    'cool-off': {
      id: 'cool-off', name: '冷静', en: 'COOL OFF', sub: '冰锥、鲜血与清醒的代价', glyph: 'icePick',
      color: '#93e5ff', accent: '#7ab7ff', base: true, thresholds: [2, 14, 26, 38],
      short: '用冰锥让自己清醒，但会永久削减醉意上限（跨局保留）。',
      levels: [
        '用冰锥刺醒自己：当前醉意 −8，醉意上限永久 −3（跨局保留）。',
        '用冰锥刺醒自己：当前醉意 −8，醉意上限永久 −2（跨局保留）。',
        '用冰锥刺醒自己：当前醉意 −8，醉意上限永久 −1（跨局保留）。',
        '用冰锥刺醒自己：当前醉意 −10，醉意上限永久 −1（跨局保留）。',
      ],
    },
    'demons-blessing': {
      id: 'demons-blessing', name: '恶魔的祝福', en: "DEMON'S BLESSING", sub: '贪心一点，度数就翻一倍', glyph: 'sigil',
      color: '#ffdd5c', accent: '#ff7e57', sin: 'greed', thresholds: [10, 22, 34, 46],
      short: '使所选一杯酒的度数翻倍，可叠加，最高 99。',
      levels: [
        '向恶魔祈祷：使所选一杯酒的度数变为 2 倍。可对同一杯叠加。',
        '向恶魔祈祷：使所选一杯酒的度数变为 3 倍。可对同一杯叠加。',
        '向恶魔祈祷：使所选一杯酒的度数变为 4 倍。可对同一杯叠加。',
        '向恶魔祈祷：使所选一杯酒的度数变为 5 倍。可对同一杯叠加。',
      ],
    },
    'bell-of-confusion': {
      id: 'bell-of-confusion', name: '错乱之钟', en: 'BELL OF CONFUSION', sub: '钟响之后，她得多喝一杯', glyph: 'bell',
      color: '#ffd36b', accent: '#8ce0ff', sin: 'sloth', thresholds: [10, 22, 34, 46],
      short: '让米露喝下剩下的两杯；她可能会清醒过来。',
      levels: [
        '摇晃魔钟：米露喝下剩下的两杯酒。50% 概率成功。',
        '摇晃魔钟：米露喝下剩下的两杯酒。70% 概率成功。',
        '摇晃魔钟：米露喝下剩下的两杯酒。90% 概率成功。',
        '摇晃魔钟：米露必定喝下剩下的两杯酒。',
      ],
    },
    'breakthrough': {
      id: 'breakthrough', name: '碎杯破局', en: 'BREAKTHROUGH', sub: '我不喝的，谁也别想喝', glyph: 'brokenGlass',
      color: '#ff7a66', accent: '#ffb18e', sin: 'wrath', thresholds: [2, 14, 26, 38],
      short: '砸碎一杯酒，自己这回合不喝；下次抽牌可能额外获得查验。',
      levels: [
        '砸碎所选的一杯酒，你自己这回合不再饮酒；米露仍会从剩下两杯中选一杯。',
        '砸碎所选的一杯酒；下次抽牌时 50% 概率额外获得 1 张「查验」。',
        '砸碎所选的一杯酒；下次抽牌时必定额外获得 1 张「查验」。',
        '砸碎所选的一杯酒；下次抽牌时必定额外获得 2 张「查验」。',
      ],
    },
    'doping': {
      id: 'doping', name: '兴奋剂', en: 'DOPING', sub: '喝过的每一杯，都变成护肝的筹码', glyph: 'ampoule',
      color: '#ffb347', accent: '#d7ff79', sin: 'gluttony', thresholds: [1, 13, 25, 37],
      short: '本局每喝过一杯酒，就抽一张「恶魔之肝」。',
      levels: [
        '本局每喝过一杯酒，便获得 1 张「恶魔之肝 Lv.1」，令每次饮酒醉意 −1。',
        '本局每喝过一杯酒，便获得 1 张「恶魔之肝 Lv.2」，令每次饮酒醉意 −2。',
        '本局每喝过一杯酒，便获得 1 张「恶魔之肝 Lv.3」，令每次饮酒醉意 −3。',
        '本局每喝过一杯酒，便获得 1 张「恶魔之肝 Lv.MAX」，令每次饮酒醉意 −4。',
      ],
    },
    'heaven-or-hell': {
      id: 'heaven-or-hell', name: '天堂地狱', en: 'HEAVEN OR HELL', sub: '让命运的硬币决定这一杯', glyph: 'coin',
      color: '#a8f074', accent: '#ffd76c', sin: 'pride', thresholds: [2, 14, 26, 38],
      short: '抛一枚硬币，把所选酒杯变成水或地狱生命之水。',
      levels: [
        '抛一枚命运硬币：所选酒杯变为「忘川水」或「地狱生命之水」。',
        '抛一枚命运硬币：金币转速 50%，更容易停在想要的一面。',
        '抛一枚命运硬币：金币转速 25%，更容易停在想要的一面。',
        '抛一枚命运硬币：金币转速 10%，几乎能听见命运的心跳。',
      ],
    },
    'pukey-kiss': {
      id: 'pukey-kiss', name: '呕吐之吻', en: 'PUKEY KISS', sub: '把这一杯的醉，全部还给她的吻', glyph: 'lips',
      color: '#86dfff', accent: '#ffdd85', sin: 'lust', thresholds: [4, 3, 2, 1], relativeToMax: true,
      short: '本回合你喝下的醉意全部转嫁给米露；下一次抽牌时手牌被查验替代。',
      levels: [
        '当醉意距上限不超过 4 时可用。本回合醉意增量转嫁给米露；下次抽牌后手牌清空。',
        '当醉意距上限不超过 3 时可用。本回合醉意增量转嫁给米露；下次抽牌后手牌只留 1 张「查验」。',
        '当醉意距上限不超过 2 时可用。本回合醉意增量转嫁给米露；下次抽牌后手牌只留 2 张「查验」。',
        '当醉意距上限不超过 1 时可用。本回合醉意增量转嫁给米露；下次抽牌后手牌只留 3 张「查验」。',
      ],
    },
    'resetting-shot': {
      id: 'resetting-shot', name: '重置一饮', en: 'RESETTING SHOT', sub: '不满意？那就换一副手牌', glyph: 'cycle',
      color: '#6fe8c5', accent: '#d7ff79', sin: 'envy', thresholds: [2, 14, 26, 38],
      short: '把手牌换成当前牌池里的随机酒诡，可能额外获得查验。',
      levels: [
        '将手牌中所有可使用的酒诡替换为牌池中的随机酒诡。',
        '将手牌替换为随机酒诡；25% 概率额外获得 1 张「查验」。',
        '将手牌替换为随机酒诡；50% 概率额外获得 1 张「查验」。',
        '将手牌替换为随机酒诡；必定额外获得 1 张「查验」。',
      ],
    },
    'demon-liver': {
      id: 'demon-liver', name: '恶魔之肝', en: "DEMON'S LIVER", sub: '临时 · 护肝', glyph: 'liver',
      color: '#ffb347', accent: '#d7ff79', passive: true, temporary: true,
    },
    'bad-buzz': {
      id: 'bad-buzz', name: '烂醉', en: 'BAD BUZZ', sub: '临时 · 宿醉', glyph: 'spiral',
      color: '#6be5ff', accent: '#b2f2ff', passive: true, temporary: true,
    },
  };

  const PLAYABLE_CARD_IDS = ['check', 'double-fist', 'cool-off', 'demons-blessing', 'bell-of-confusion', 'breakthrough', 'doping', 'heaven-or-hell', 'pukey-kiss', 'resetting-shot'];
  const BASE_CARD_IDS = ['check', 'double-fist', 'cool-off'];

  /*
   * 鲸诡：参考公开资料中的 16 条规则；本作会登场的 15 条如下。
   * pool 为可出现的故事层数（1-4）。
   */
  const RULES = {
    'double': {
      id: 'double', name: '双倍', en: 'DOUBLE', kind: '全局规则', glyph: 'x2', color: '#4ddaff', pool: [1, 2], cost: 18,
      desc: '本局获得与消耗的硬币、所有酒的度数全部 ×2；鲸诡计数也 ×2。',
      flavor: '“快乐翻倍，醉意当然也要翻倍。”',
    },
    'triple': {
      id: 'triple', name: '三倍', en: 'TRIPLE', kind: '全局规则', glyph: 'x3', color: '#3adaff', pool: [3, 4], cost: 34,
      desc: '本局获得与消耗的硬币、所有酒的度数全部 ×3；下一回合结束时，鲸诡必定再次降临。',
      flavor: '“今晚的账，连本带利一起算。”',
    },
    'water-chaser': {
      id: 'water-chaser', name: '醒酒水', en: 'WATER CHASER', kind: '酒单规则', glyph: 'drop', color: '#7de3ff', pool: [1, 2], cost: 14,
      desc: '酒单中必定出现一杯「忘川水」，其酒精度为 −3。',
      flavor: '“怕你吐得太早，给你漱漱口。”',
    },
    'hellspirytus': {
      id: 'hellspirytus', name: '生命之水', en: 'HELLSPIRYTUS', kind: '酒单规则', glyph: 'bottle', color: '#d7ff79', pool: [1], cost: 16,
      desc: '酒单中必定出现「地狱生命之水」，其酒精度为 9。',
      flavor: '“既然这么能喝，就尝尝这个。”',
    },
    'astaquila': {
      id: 'astaquila', name: '阿斯塔龙舌兰', en: 'ASTAQUILA', kind: '酒单规则', glyph: 'serpent', color: '#ffb266', pool: [3, 4], cost: 28,
      desc: '立即将米露的当前醉意减半。酒单中必定出现「阿斯塔龙舌兰」，度数等于她出酒时的当前醉意。',
      flavor: '“我醉了多少，这杯就有多烈。”',
    },
    'chaos-trick': {
      id: 'chaos-trick', name: '混沌诡计', en: 'CHAOS TRICK', kind: '手牌规则', glyph: 'shuffle', color: '#d0a5ff', pool: [1, 2, 3, 4], cost: 18,
      desc: '立即将手牌中所有可使用的酒诡变成随机酒诡（不会变成恶魔之肝或烂醉）。',
      flavor: '“手气也是实力的一部分，对吧？”',
    },
    'sudden-death': {
      id: 'sudden-death', name: '殊死一搏', en: 'SUDDEN DEATH', kind: '酒单规则', glyph: 'skull', color: '#ff7a66', pool: [2, 3, 4], cost: 24,
      desc: '酒单只会出现酒精度 5 或以上的烈酒。',
      flavor: '“没有退路了。来，喝点烈的。”',
    },
    'brain-fog': {
      id: 'brain-fog', name: '脑雾', en: 'BRAIN FOG', kind: '手牌规则', glyph: 'cloud', color: '#b3bbff', pool: [2, 3, 4], cost: 28,
      desc: '使用任何酒诡所需的醉意门槛 +20。',
      flavor: '“醉得连牌都看不懂了？那就对了。”',
    },
    'armageddon': {
      id: 'armageddon', name: '末日', en: 'ARMAGEDDON', kind: '酒单规则', glyph: 'comet', color: '#ff6b5e', pool: [3, 4], cost: 30,
      desc: '酒单只由「忘川水」（−3）与「地狱生命之水」（9）组成。',
      flavor: '“世界末日也要先干一杯。”',
    },
    'limit': {
      id: 'limit', name: '限制', en: 'LIMIT', kind: '手牌规则', glyph: 'lock', color: '#b2f2ff', pool: [3, 4], cost: 24,
      desc: '每回合只能使用一种随机的酒诡类型；会从你手牌中挑选。',
      flavor: '“今晚只准用这一种。别问为什么。”',
    },
    'demons-decree': {
      id: 'demons-decree', name: '恶魔敕令', en: "DEMON'S DECREE", kind: '全局规则', glyph: 'scroll', color: '#ff8d72', pool: [3, 4], cost: 32,
      desc: '米露喝下酒后，醉意不会上升，反而会减少相应的酒精度。',
      flavor: '“规则上没写不能反向生效哦。”',
    },
    'last-call': {
      id: 'last-call', name: '最后点单', en: 'LAST CALL', kind: '全局规则', glyph: 'hourglass', color: '#ffcf69', pool: [3, 4], cost: 36,
      desc: '只有「超醉」才能击败米露：她必须超过上限至少 10 点。否则醉意重置为上限 −6。',
      flavor: '“想让我出局？多一点诚意，至少十点。”',
    },
    'hangover': {
      id: 'hangover', name: '宿醉', en: 'HANGOVER', kind: '手牌规则', glyph: 'spiral', color: '#86dfff', pool: [4], cost: 30,
      desc: '立即将手牌中一张随机酒诡变成「烂醉」：你每喝一杯酒，醉意增量 +1，持续 2 回合。',
      flavor: '“醒着太辛苦，不如继续醉下去。”',
    },
    'femmes-blessing': {
      id: 'femmes-blessing', name: '米露的祝福', en: "MIRU'S BLESSING", kind: '全局规则', glyph: 'brokenHeart', color: '#65e1ff', pool: [4], cost: 38,
      desc: '每回合结束时，若你喝下的酒不比米露的烈（比较双方喝到的最大酒精度），你的醉意上限永久 −10。',
      flavor: '“不喝得比我凶，凭什么留在我身边？”',
    },
    'trick-tax': {
      id: 'trick-tax', name: '诡计税', en: 'TRICK TAX', kind: '全局规则', glyph: 'tax', color: '#ffd36b', pool: [2, 3, 4], cost: 24,
      desc: '使用酒诡需要额外支付硬币：基础酒诡 4 枚，罪魂酒诡 8 枚（受双倍/三倍影响）。',
      flavor: '“出千可以，抽成五十……不，八枚。”',
    },
  };
  const RULE_POOLS = {
    1: ['double', 'water-chaser', 'hellspirytus', 'chaos-trick'],
    2: ['double', 'water-chaser', 'sudden-death', 'trick-tax', 'brain-fog', 'chaos-trick'],
    3: ['triple', 'sudden-death', 'brain-fog', 'armageddon', 'limit', 'trick-tax', 'demons-decree', 'astaquila', 'last-call', 'chaos-trick'],
    4: ['triple', 'sudden-death', 'brain-fog', 'armageddon', 'limit', 'trick-tax', 'demons-decree', 'last-call', 'hangover', 'astaquila', 'femmes-blessing', 'chaos-trick'],
  };

  const STORY_META = {
    1: { roman: 'I', title: '初访万魔殿', en: 'FIRST POUR', subtitle: '嘴上嫌麻烦的鲸女仆，已经把酒摆好了。', color: '#ffd6a3' },
    2: { roman: 'II', title: '第二重微醺', en: 'SECOND GLASS', subtitle: '银钥匙在镜中叮当作响，她偷偷多盛了一碗饭。', color: '#b8ddff' },
    3: { roman: 'III', title: '第三重酩酊', en: 'THIRD ROUND', subtitle: '星门、铜镜，还有她不肯说出口的那句“别走”。', color: '#ffd36b' },
    4: { roman: 'IV', title: '第四重不省人事', en: 'LAST CALL', subtitle: '天快亮了。把一切，都喝到尽头吧。', color: '#75e3ff' },
  };

  // v1.8 — 开场也改成旁白主导的短句；每句只做一件事。旧版长对话已拆开移入这里。
  const INTRO_LINES = [
    { speaker: '旁白', text: '夜深了。霓虹在酒架上摇晃，万魔殿还没有打烊。' },
    { speaker: '旁白', text: '你推门进去。吧台后，蓝发的鲸系女仆已经摆好了三只酒杯。' },
    { speaker: '鲸汐·米露', text: '“欢迎光临，亲爱的♡……才、才不是特意等你！只是刚好把酒摆好了而已。”' },
    { speaker: '旁白', text: '她别过脸。烛火跳了一下，她轻轻敲响杯沿。' },
    { speaker: '鲸汐·米露', text: '“今晚的规矩只有一条——谁先醉到吐出来，谁就输。”' },
    { speaker: '旁白', text: '可是醉得越厉害，就越能掀翻牌桌。她把后半句留在笑里，没有说全。' },
    { speaker: '你', cls: 'you', text: '“我只是来喝一杯。……至于灵魂，押上就押上。我还没吃饭。”' },
    { speaker: '旁白', text: '她的手指停在杯沿上。片刻后，她转身盛来一碗热腾腾的白米饭。' },
    { speaker: '鲸汐·米露', text: '“哼，空着肚子可不行。本女仆可是万魔殿的首席白米饭品鉴官！……才不是担心你。”' },
    { speaker: '旁白', text: '碗落在桌上。她终于笑了，把三只空杯推到你面前。' },
    { speaker: '鲸汐·米露', text: '“呵呵，真乖♡ 那就先挑一组酒吧——可别看走眼哦。”' },
    { speaker: '旁白', text: '“呆到天亮的话，本女仆可是会生气的。”她小声补了一句，耳尖有点红。' },
  ];

  // 原作：第 1 层 6/12/18，第 2 层 36/42/48，第 3 层 66/72/78，第 4 层 108/138/168。
  // 网页版为了在 3 局一段的节奏里更容易体验到全部卡牌和结局，对高层的上限做了轻微下调。
  const FEMME_MAX = {
    1: [6, 12, 18],
    2: [30, 38, 46],
    3: [56, 66, 78],
    4: [92, 114, 138],
  };

  const LEVEL_XP_TO_NEXT = [30, 33, 37, 41, 45, 50, 54, 59, 64, 69, 75, 80, 86, 92, 98, 105, 111, 118, 125];
  const LEVEL_MAX_HAND = [2, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 6, 6, 6, 6, 7];

  const ENDINGS = [
    {
      id: 'perdition', no: '01', kind: 'BAD END', name: '永劫沉沦', en: 'PERDITION', glyph: 'candle',
      hint: '蜡烛耗尽后，再输掉一场对局。',
      lead: '残烛熄了。最后一点火光，被她收进了酒杯。',
      beats: [
        { speaker: '旁白', text: '最后一根残烛熄灭。' },
        { speaker: '旁白', text: '你记得的最后一件事，是她俯下身。' },
        { speaker: '旁白', text: '发梢扫过脸颊，凉凉的，带着海潮味。' },
        { speaker: '鲸汐·米露', text: '“都说了……不要随随便便把自己喝坏掉啊，笨蛋。”' },
        { speaker: '旁白', text: '醒来时，万魔殿的架子上多了一枚新灵魂。' },
        { speaker: '旁白', text: '微微发亮。' },
        { speaker: '旁白', text: '她把它擦了擦，放在最顺手的那一层。' },
        { speaker: '旁白', text: '像是早就为你留好了位置。' },
      ],
    },
    {
      id: 'lussuria', no: '02', kind: 'BAD END', name: '路斯里亚', en: 'LUSSURIA', glyph: 'door',
      hint: '从第 3 层开始，以「超醉」赢下对局后走进柜台后的房门，共度三个夜晚。',
      lead: '第三扇门在身后合上。这一次，她没有让你醒来。',
      beats: [
        { speaker: '旁白', text: '门在身后合拢。' },
        { speaker: '旁白', text: '第一夜，她靠在你的肩上。' },
        { speaker: '旁白', text: '第二夜，她替你数着心跳。' },
        { speaker: '旁白', text: '第三夜，房间里只剩起伏的烛火，和两条交叠的影子。' },
        { speaker: '鲸汐·米露', text: '“‘永远’呀……可是本女仆的拿手好戏哦。”' },
        { speaker: '旁白', text: '你连梦都被她温柔地喝掉了。' },
        { speaker: '旁白', text: '这一回，没有“待机”的选项。' },
      ],
    },
    {
      id: 'cocytus', no: '03', kind: 'BAD END', name: '科赛特斯', en: 'COCYTUS', glyph: 'mirror',
      hint: '在洗手间的镜中依次饮下三枚诅咒之魂，然后在第 3 层选择「打开那扇门」。',
      lead: '三枚诅咒之魂在胃里结冰。钥匙转动，门外只有冰原。',
      beats: [
        { speaker: '旁白', text: '三枚诅咒之魂，在你的胃里结了冰。' },
        { speaker: '旁白', text: '钥匙转动。' },
        { speaker: '旁白', text: '门外不是出口。' },
        { speaker: '旁白', text: '忘川在脚下凝固成黑色的镜面，倒映着无数个曾坐在这张桌前的人。' },
        { speaker: '旁白', text: '你看见自己举杯。' },
        { speaker: '旁白', text: '看见自己再度入席。' },
        { speaker: '旁白', text: '看见这一夜，无穷无尽地重来。' },
        { speaker: '旁白', text: '没有出口。只有你亲手酿成的悔恨。' },
      ],
    },
    {
      id: 'darling-died', no: '04', kind: 'BAD END', name: '甜心已死', en: 'DARLING DIED', glyph: 'stairs',
      hint: '在仍留有残烛时，以「超醉」方式惨败；随后在洗手间选择扶着墙走上楼梯。',
      lead: '楼梯很长。数到第七级，你忘了自己为什么要往上走。',
      beats: [
        { speaker: '旁白', text: '楼梯很长。' },
        { speaker: '旁白', text: '你数到第七级，就再也想不起自己为什么要往上走。' },
        { speaker: '旁白', text: '酒精把心脏灌得太满，又轻轻一按。' },
        { speaker: '鲸汐·米露', text: '“甜心？甜心——！”' },
        { speaker: '旁白', text: '她的声音第一次那么慌张。' },
        { speaker: '旁白', text: '可惜这一回，她的吻只能落在冰凉的额头上。' },
      ],
    },
    {
      id: 'self-pollution', no: '05', kind: 'BAD END', name: '自污', en: 'SELF-POLLUTION', glyph: 'icePick',
      hint: '用「冷静」把醉意上限永久削减到 0（跨局保留）；上限归零就会触发。',
      lead: '最后一点上限也归零。你终于清醒得过了头。',
      beats: [
        { speaker: '旁白', text: '冰锥一次比一次冷。' },
        { speaker: '旁白', text: '刺痛。麻木。直到最后一点容身之处，也归零。' },
        { speaker: '旁白', text: '你听见某种东西碎裂的声音。' },
        { speaker: '旁白', text: '醉意、体温、最后的意识——从伤口里悄悄漏光。' },
        { speaker: '旁白', text: '她抱着你。笑得比任何时候都温柔。' },
        { speaker: '鲸汐·米露', text: '“都说了，不要丢下我呀。”' },
      ],
    },
    {
      id: 'pandora', no: '06', kind: 'BAD END', name: '潘多拉魔盒', en: "PANDORA'S BOX", glyph: 'eye',
      hint: '看过吧台、洗手间和她房间里的三幅画，再回到吧台触碰那幅画。',
      lead: '三幅画里的女人，同时睁开了眼睛。',
      beats: [
        { speaker: '旁白', text: '三幅画里的女人，同时睁开了眼睛。' },
        { speaker: '旁白', text: '第一幅在笑。' },
        { speaker: '旁白', text: '第二幅在哭。' },
        { speaker: '旁白', text: '第三幅只是静静地伸出手——指向你身后。' },
        { speaker: '旁白', text: '你回过头。' },
        { speaker: '旁白', text: '“自己”正坐在酒桌前，冲你举杯。' },
        { speaker: '旁白', text: '好奇心打开了盒子。' },
        { speaker: '旁白', text: '盒子里没有灾难。只有另一个你，和一场永远喝不完的酒。' },
      ],
    },
    {
      id: 'hell-within', no: '07', kind: 'BAD END', name: '地狱就在你心中', en: 'BEHOLD, HELL IS WITHIN YOU', glyph: 'heart',
      hint: '在第 3 层三次胜利后，没有女神碎片时选择「关闭地狱」；或带着碎片向现实示弱。',
      lead: '你用力关上了地狱的门。',
      beats: [
        { speaker: '旁白', text: '你用力关上了地狱的门。' },
        { speaker: '旁白', text: '门后什么也没有。' },
        { speaker: '旁白', text: '没有潮声。没有白米饭的香气。也没有她。' },
        { speaker: '旁白', text: '你低下头，看向自己的掌心。' },
        { speaker: '旁白', text: '那里正亮着熟悉的、冰蓝色的霓虹。' },
        { speaker: '旁白', text: '万魔殿从不在别处。' },
        { speaker: '旁白', text: '它是你不敢醒来的每一个夜晚。' },
      ],
    },
    {
      id: 'true1', no: '08', kind: 'TRUE END?', name: '重见繁星', en: 'RIVEDER LE STELLE', glyph: 'star',
      hint: '带着银钥匙与金钥匙，在第 3 层三次胜利后选择「打开那扇门」。',
      lead: '钥匙转动。门开了。门外是一条通往星空的长廊。',
      beats: [
        { speaker: '旁白', text: '钥匙转动。门开了。' },
        { speaker: '旁白', text: '门外是一条通往星空的长廊。' },
        { speaker: '鲸汐·米露', text: '“你看，亲爱的，天上真的有星星。”' },
        { speaker: '旁白', text: '你们并肩走了很久。' },
        { speaker: '旁白', text: '她第一次没有提酒杯，也没有提永远。' },
        { speaker: '旁白', text: '可口袋里，多了一张不知何时出现的字条。' },
        { speaker: '旁白', text: '「我无法逃离这片深海。一次又一次，我会发现自己回到这里。」' },
        { speaker: '旁白', text: '你回过头。万魔殿的灯，仍亮着。' },
        { speaker: '旁白', text: '——这是重见繁星，还是另一重梦呢？' },
      ],
    },
    {
      id: 'true2', no: '09', kind: 'TRUE END', name: '女神归来', en: 'GODDESS REGAINED', glyph: 'rose',
      hint: '带着女神碎片关闭地狱，在第 4 层赢下三局，然后在最后的选择中端起「关闭地狱」。',
      lead: '你举起那只写着「关闭地狱」的酒杯，一饮而尽。',
      beats: [
        { speaker: '旁白', text: '你举起那只写着「关闭地狱」的酒杯。一饮而尽。' },
        { speaker: '旁白', text: '剧烈的痛楚从胸口炸开。所有醉意，在一瞬间退潮。' },
        { speaker: '旁白', text: '鲸汐·米露站在逐渐崩塌的酒吧中央。' },
        { speaker: '旁白', text: '蓝宝石般的眼瞳里，终于映出了真正的你。' },
        { speaker: '鲸汐·米露', text: '“我想起来了。我不是什么坏心眼的酒保哦——”' },
        { speaker: '鲸汐·米露', text: '“我是为了让迷路的人好好吃饭、好好休息，才留在这里的。”' },
        { speaker: '鲸汐·米露', text: '“谢谢你，陪我喝了这么久。现在，醒过来吧。还有……明天也要记得吃白米饭。”' },
        { speaker: '旁白', text: '晨光刺破海蓝色的天花板。' },
        { speaker: '旁白', text: '你睁开眼。枕边似乎还残留着一点米香与甜酒的香气。' },
      ],
    },
    {
      id: 'happy1', no: '10', kind: 'HAPPY END', name: '失乐园', en: 'PARADISE LOST', glyph: 'cherry',
      hint: '抵达最后的酒杯，端起「继续干杯」。',
      lead: '你放下了能结束一切的酒，转而端起了另一只。',
      beats: [
        { speaker: '旁白', text: '你放下了那杯能结束一切的酒。' },
        { speaker: '旁白', text: '转而，端起了另一只。' },
        { speaker: '鲸汐·米露', text: '“敬我们的深海。”' },
        { speaker: '你', text: '“敬每一个不肯醒来的早晨。”' },
        { speaker: '旁白', text: '玻璃轻碰。' },
        { speaker: '旁白', text: '她笑得像个终于被纵容的孩子，把整个天堂都抛在了脑后。' },
        { speaker: '旁白', text: '第二天。第三天。' },
        { speaker: '旁白', text: '万魔殿的客人再也没离开过。' },
        { speaker: '旁白', text: '谁知道呢——也许这正是你想要的结局。' },
      ],
    },
    {
      id: 'happy2', no: '11', kind: 'HAPPY END', name: '地狱干杯', en: 'A TOAST TO HELL', glyph: 'trophy',
      hint: '把一杯酒推到 99°，让米露带着「超醉」把它喝下去，并赢下这场对局。',
      lead: '一杯 99° 的酒液，像颗小太阳在杯里燃烧。',
      beats: [
        { speaker: '旁白', text: '一杯 99° 的酒液，像颗小太阳似的在杯里燃烧。' },
        { speaker: '旁白', text: '恶魔的祝福叠到最高。' },
        { speaker: '旁白', text: '她托着腮，看你把一只普通的杯子变成深海的奇迹。' },
        { speaker: '鲸汐·米露', text: '“99°？你是真的想把本女仆的灵魂也一起点燃呀。”' },
        { speaker: '鲸汐·米露', text: '“等等，我可要进入低电量保护了！”' },
        { speaker: '旁白', text: '她仰起头，一饮而尽。' },
        { speaker: '旁白', text: '下一瞬，整个人都醉成了亮晶晶的蓝白色小星星。' },
        { speaker: '旁白', text: '这一夜，连整片深海都记住了你的名字。' },
        { speaker: '旁白', text: '——A TOAST TO HELL！' },
      ],
    },
  ];
  const ENDING_MAP = Object.fromEntries(ENDINGS.map((e) => [e.id, e]));

  const RABBIT_NOTES = [
    '黑兔的纸条：「酒精度越高，牌的门槛越高；但别忘了——门槛只是门槛，不会扣掉你的醉意。」',
    '黑兔的纸条：「正好到达上限也会出局。给胃留一点余地，就是给自己留一条命。」',
    '黑兔的纸条：「先查验，再祝福，最后才用双杯双饮或错乱之钟。顺序错了，就只能对着空气出千。」',
    '黑兔的纸条：「把两杯弱酒都留给自己，强酒自然就是她的。可要是你只剩最后一口的量，双杯也可能变成双杀。」',
    '黑兔的纸条：「呕吐之吻只转嫁“这一回合新得到”的醉意。先用掉其他需要高醉意的牌，再吻她。」',
    '黑兔的纸条：「三幅画的顺序？吧台的画、洗手间的画、她卧室里的画。好奇心会杀死一只兔子。」',
    '黑兔的纸条：「她嘴上说只是顺手照顾一下你。可你看看，桌上那碗白米饭都替你盛好了。」',
    '黑兔的纸条：「镜子里的银之魂与金之魂，会让你多握住一张牌。三胜之后，记得看看镜子。」',
    '黑兔的纸条：「对超醉的米露，房门会为她打开。三次夜晚之后，结局可就不太妙了……对心脏不太妙。」',
  ];

  const FEMME_LINES = {
    offer: [
      '选一瓶吧……才、才不是特意为你挑的，只是刚好顺手而已。',
      '今天的酒单，本女仆可是很认真准备的哦。',
      '这瓶？还是这瓶？……你的眼神已经出卖你了。',
      '要不要换一批？第一次，算我请客。快点啦。',
      '好酒要配……好好吃饭的人。你今天吃白米饭了吗？',
      '酒单可不会骗人，会骗人的是洗过的杯子。……本女仆可没在暗示什么哦。',
      '哼，今天的酒单，得看你还记不记得上次的宿醉。',
      '别用那种“随便来一杯”的表情看我。选错了，可是要自己喝完的♡',
      '三瓶里，总有一瓶是为你准备的……至于是哪一瓶，自己挑吧。',
      '要是拿不定主意就换一批。……筹码带够了吗？',
      '我闻到了哦——是空腹的味道。先、先说好，我不是在关心你。',
      '喂，别光看度数。瓶子可是本女仆一只一只摆好的，夸一句会怎样嘛。',
    ],
    pick: [
      '手别抖呀。洒出来的话，本女仆可不负责擦。',
      '喝下去——让我看看你还能撑多久。',
      '想清楚再拿。剩下的那杯，我会替你解决的。',
      '别只盯着杯子看……我、我脸上有东西吗？',
      '你的脸已经红了哦。是酒，还是……没什么，快喝！',
      '这杯是你的。……不许问为什么，手快一点啦。',
      '杯底比你的心事还干净。选吧，本女仆看着呢。',
      '哎呀，手指停在半空做什么？难道在等我替你选？',
      '喝慢一点也没关系。……我又没说不等你。',
      '每一杯都得喝完才算数哦。这是规矩，不是本女仆不舍得。',
      '别磨蹭啦，冰块都要化了。化掉的话……就当你欠我一杯。',
    ],
    playerHigh: [
      '脸红成这样……真拿你没办法。再近一点，我看看是不是发烧了。',
      '快到头了呢。没关系，本女仆会好好照顾你的。',
      '嘘——别急着吐。先把这一杯喝完，等下给你盛碗白米饭。',
      '手都在抖了还逞强。坐下，先把呼吸放慢。',
      '别以为喝得多就有奖励。……至少，本女仆的夸奖可不算奖励。',
      '要不要先停一杯？才不是心软，我只是……不想替你收拾。',
      '你现在像只煮熟的虾。……噗，没什么，快把杯子放下。',
      '再灌下去，明天可没人替你盛饭。',
    ],
    femmeHigh: [
      '唔……头有点晕……才、才没有醉。只是电量低了一点。',
      '讨厌……你怎么这么能喝。本女仆要进入待机模式了……',
      '别用那种眼神看我。我还能再喝十杯呢……大概。',
      '嗝……本、本女仆才没有醉。只是地板在转圈而已……',
      '唔……酒瓶怎么都变成白米饭了。还、还挺香的……',
      '你别得意……等我充电回来，一定要你好看！',
      '头好晕……你的脸怎么变成两张了。哪一张比较好欺负呀……',
      '不、不行了……本女仆要暂时……低电量……待机……',
    ],
    rule: [
      '既然你这么能喝，那就换个玩法吧。不许抗议哦。',
      '我的酒桌，当然由我来改规矩。……哼，这是合理优化！',
      '不满意吗？可以呀，拿筹码来换。本女仆的工时费可不便宜。',
      '准备好了吗？接下来可就不只是拼酒量了。',
      '喝得这么开心，那我也得加点工钱了。……开玩笑的，是加点规则♡',
      '接下来这一条，是我认真想过的。你要怪，就怪自己太能喝。',
      '别紧张呀。本女仆的规则，哪一条不是为了你好？',
      '哦？那副表情……已经开始算筹码了？真乖。',
      '规则可不许退货。……除非你多付一点改判费。',
    ],
    win: [
      '啊……你赢了。哼，这次是让着你啦……才没有下次。',
      '真是的……明明想多留你一会儿的。',
      '这一局算你的。下一局，本女仆可不会再放水了。',
      '哼……算你厉害。不过别太得意，下次我会连本带利赢回来。',
      '输了就输了，本女仆才不是输不起的人。……只是有点不甘心。',
      '这一杯，喝得漂亮。我就勉为其难夸你一句吧。',
      '你、你笑什么！我脸上有东西吗？……没有就别盯着看啦。',
      '好啦好啦，这一局归你。……下一局可没这么简单了。',
    ],
    overkill: [
      '呜……！太、太过分了……脑袋里全是白米饭和星星……',
      '你、你是故意的吧……居然把本女仆灌成这样……待机、要待机了……',
      '太、太欺负人了……明明是超醉，怎么连白米饭的香味都闻到了……',
      '我、我的鲸尾不听使唤了……你先别过来，让我待机一会儿……',
      '呜……你等着。等我充完电，一定把你灌到连星星都认识……',
      '脑袋里嗡嗡的……不行，不能在这里倒下。本女仆还要……还要给你盛饭……',
    ],
    lose: [
      '哎呀，吐得真难看♡ 不过这样的你……我、我勉强照顾一下吧。',
      '乖，别哭。输了的话，今晚就多陪我一会儿吧。',
      '这么快就不行了？我还没尽兴呢。',
      '都说了别喝那么急。来，靠着我，慢慢呼吸。',
      '输赢另算，身体可是自己的。……我会替你保密的，就这一次。',
      '你的灵魂先寄存在本女仆这里，等你酒醒了，再连本带利还你。……才不是想扣着不还！',
      '笨、笨蛋……醉成这样还在嘴硬。快点坐好，别摔了。',
      '这副样子可不适合被白米饭看见……来，先把嘴擦干净。',
    ],
    draw: [
      '真有默契呢。那就……再开一轮♡',
      '一起吐了？噗，这可不算是约会哦。',
      '同时倒下？……这可不算平局，是双输——算了，筹码我照付。',
      '真有默契。下次要吐，记得提前打个招呼。',
      '哼，算你走运。这轮先不扣你的命。',
    ],
    ruleNew: [
      '改好了。喜欢我的新玩法吗？',
      '这次就饶了你……才怪。规则生效啦。',
      '别哭鼻子哦，本女仆也是为你着想。',
      '新规矩生效。别担心，本女仆会非常公平地……对你。',
      '看傻了？规则就是规则，连我也不能反悔——除非我想。',
      '现在你可以继续挑酒了。慢一点，别被新规矩吓到。',
      '唔哼，这一条会很有趣的。相信本女仆的眼光。',
    ],
    check: [
      '火焰会照出它是什么。别眨眼睛。',
      '看清了吗？这杯的脾气可不小。',
      '都说了别光看酒瓶，瓶里是什么才重要。',
      '火苗亮了……哼，本女仆摆上来的酒可不会差。',
      '查清楚再喝。我可不想你有事。……只是不想你死在店里。',
    ],
    checkExtra: [
      '看，火焰多赏了你一杯。运气不错嘛。',
      '还多亮了一只……哼，今天连火都帮你。',
      '别得意。火光照得出酒，可照不出我在想什么哦。',
    ],
    blessing: [
      '哇哦……你是真的想把本女仆灌醉呀。',
      '翻倍？哼，一瓶不够，还得再来一张？',
      '度数涨得真快……你是对我有多大的执念？',
      '这样烈的酒……就只是想看我脸红吗？',
      '哼，把度数调得这么高。你最好祈祷它别落回你自己手里。',
    ],
    blessWater: [
      '把忘川水变得更冰了……你是想看我喝完打哆嗦吗？',
      '连忘川水都要动手脚？你、你这个人真是……好恶劣。',
    ],
    double: [
      '双杯双饮？我一个人喝都嫌多……那就祝你好运。',
      '你要自己喝两杯……行吧，本女仆可就坐在这里看你。',
      '自己把自己灌醉，可别怪在我头上。',
      '两杯都归你。……慢点喝，真的。',
    ],
    bell: [
      '铛——！听见钟声了吗？喝哪杯，可就不由你了。',
      '魔钟摇起来了……本女仆的头好像也有点晕。',
      '钟声一响，剩下的两杯都归我？……你、你算得真精。',
    ],
    smash: [
      '砸杯？唉……这只好看的瓶子，跟错了人。',
      '不喝就不喝，摔什么嘛。……碎片记得扫干净。',
      '碎碎平安。……哼，下次被砸的就不一定是杯子了。',
    ],
    kiss: [
      '这一回合的醉意……全都归你哦，亲爱的。',
      '别、别靠这么近……我知道，这是呕吐之吻。为了赢，对吧？',
      '唔……醉意还可以这样转交？本女仆的脸，怎么比喝了酒还烫。',
      '真是的……赢了要还我，醉意可不用还。',
    ],
    cool: [
      '冰锥刺在你自己手上……疼不疼呀，笨蛋。',
      '清醒是清醒了……但上限这种东西，可不是睡一觉就回来的哦。',
      '别用那种眼神看我。本女仆会记住你这份理智的。',
      '有勇气戳下去，怎么没勇气少喝一杯？',
    ],
    doping: [
      '恶魔之肝？哼，你这算是在拿自己的酒量做投资吗。',
      '护肝牌都准备好了……看来你今天是打定主意要喝回本了。',
      '拿着吧。本女仆可不希望明天看到一只宿醉的熊猫。',
    ],
    resetting: [
      '手牌不满意？那就全部换掉呀。反正本女仆也不喜欢猜。',
      '换牌的时候可别舍不得。舍不得孩子套不着狼，舍不得酒诡套不着……我。',
      '重新洗过一遍……真期待你抽到什么♡',
    ],
    coinHeaven: [
      '忘川水。……算你走运，这杯不醉人。',
      '天堂面。哼，这一轮就先放过你。',
      '水也能喝出甜味来？……别看我，我才没尝过。',
    ],
    coinHell: [
      '地狱面。这杯烈得像你的坏心眼。',
      '哎呀，是地狱生命之水。……别怕，我会替你记得你喝过它。',
      '这杯下肚，连呼气都能点着火呢。',
    ],
    ruleReroll: [
      '改判？……哼，真舍得花筹码。',
      '花钱换掉我的规则……你今晚的胆子，是酒给的吧。',
      '改就改。反正本女仆还有一百条规则没拿出来呢。',
      '选了就不许反悔。……筹码我可不会退哦。',
    ],
    reroll: [
      '换酒单啦？……算了，就当本女仆陪你多挑一会儿。',
      '这组不合心意吗？那换一批。运气这种东西，可别浪费。',
      '只换这一次哦。……每次都要本女仆重新摆瓶，很累的。',
    ],
  };

  // 回到酒桌时插入的小过场（v1.8：旁白为主，每句只留一个动作或一个转折）。
  const RETURN_LINES = {
    win: [
      [
        { speaker: '旁白', text: '门口风铃响了一声。' },
        { speaker: '旁白', text: '她抬起头，又飞快地低下，继续擦那只已经发亮的杯子。' },
        { speaker: '鲸汐·米露', text: '“……哼，我才没有一直盯着门看。只是刚好擦完酒杯而已。”' },
        { speaker: '旁白', text: '杯沿映出了灯。新酒单，早已摆好在你的位子前。' },
      ],
      [
        { speaker: '旁白', text: '她背对着门口，把新酒瓶摆正，又挪了挪。' },
        { speaker: '鲸汐·米露', text: '“赢了就跑，真没礼貌。还好……还好你记得回来。”' },
        { speaker: '旁白', text: '她慌忙补上一句：只是怕酒单白准备了。' },
        { speaker: '旁白', text: '杯子轻响。你坐下时，那只位子还是热的。' },
      ],
      [
        { speaker: '旁白', text: '吧台上多了一碗刚盛好的热饭。热气升起来，挡住她半张脸。' },
        { speaker: '旁白', text: '她别开眼，只把碗往你面前推了推。' },
        { speaker: '鲸汐·米露', text: '“欢、欢迎回来。……先吃饭。才不是怕你空腹喝醉。”' },
        { speaker: '旁白', text: '碗沿碰到桌面的声音很轻。她又把新酒单朝你转了一点。' },
      ],
      [
        { speaker: '旁白', text: '三只新酒瓶并排摆好。酒签上的墨迹还没干透。' },
        { speaker: '鲸汐·米露', text: '“你回来得正好。酒签可是本女仆亲手写的哦。”' },
        { speaker: '旁白', text: '你看着那些歪歪扭扭的字。她没有催，只把灯拨亮了一点。' },
        { speaker: '旁白', text: '“夸我一句会少块肉吗？”她嘟囔着，还是没有抬头。' },
      ],
    ],
    restroom: [
      [
        { speaker: '旁白', text: '冷水刚拍过脸。你推开门，酒气还黏在衣领上。' },
        { speaker: '鲸汐·米露', text: '“酒醒了？……别误会，我只是不想你吐在我的吧台前面。”' },
        { speaker: '旁白', text: '她嘴上不饶人，手却已经把一杯温水推了过来。' },
        { speaker: '旁白', text: '灯下，新的酒单和一碗白米饭已经摆好了。' },
      ],
      [
        { speaker: '旁白', text: '你回来时，她正把醒酒汤端上桌。' },
        { speaker: '鲸汐·米露', text: '“才不是特意照顾你。只是……试饮。对，试饮！”' },
        { speaker: '旁白', text: '汤还烫。她拿勺子搅了搅，没再说话。' },
        { speaker: '旁白', text: '你在杯前坐定，把空着的手收回膝上。' },
      ],
      [
        { speaker: '旁白', text: '你输了。' },
        { speaker: '旁白', text: '这句话在喉咙里滚了一圈，最后只是随着热气吐了出来。' },
        { speaker: '鲸汐·米露', text: '“知道就好。输一杯而已，又没输掉命。……下次，别逞强了。”' },
        { speaker: '旁白', text: '她把醒酒汤放在你手边。夜，还得从这一口慢慢接着喝。' },
      ],
    ],
    cleared: [
      [
        { speaker: '旁白', text: '天已经亮过一次了。窗外的海，还在慢慢地蓝。' },
        { speaker: '鲸汐·米露', text: '“还舍不得走呀？……真拿你没办法。那就坐下吧。”' },
        { speaker: '旁白', text: '她又摆出三只杯子，像是早就知道你会回来。' },
        { speaker: '旁白', text: '白米饭多盛了一份。酒也是。' },
      ],
      [
        { speaker: '旁白', text: '万魔殿的灯没有熄。' },
        { speaker: '鲸汐·米露', text: '“欢迎回来，酒鬼大人。还以为你终于学会按时睡觉了呢。”' },
        { speaker: '旁白', text: '你拉开椅子。她没再问，只把新酒单转了过来。' },
        { speaker: '旁白', text: '“就一杯哦。”——她说。倒酒的手，却没有停。' },
      ],
    ],
  };
  const RETURN_STAGE_LINES = {
    1: ['第一层还没走完。霓虹映在空杯里，夜也还长。', '她悄悄把酒瓶摆正，像是在等你再坐近一点。'],
    2: ['第二层。酒杯比昨夜更烈，她的耳尖却比昨夜更红。', '越往上，酒就越不听话；她还是把灯留着。'],
    3: ['第三层。你最近好像没好好吃饭。她看在眼里，嘴上不提。', '都到了这里，就别逞强了。撑不住的时候，叫她一声。'],
    4: ['最后一层。天快亮了，杯底映着一点灰蓝的光。', '不管最后是哪杯，她都会第一个看见你醒来。'],
  };

  const BOTTLE_TIPS = [
    '味美思 1°：最安全的低度酒',
    '龙舌兰 5°：快而烈的威胁',
    '忘川水 −3°：醒酒，也会让米露清醒',
    '生命之水 9°：终局利器，也可能烧穿你',
  ];

  window.ShotData = {
    DRINKS, SINS, SIN_ORDER, VIRTUES, CARD_TYPES, PLAYABLE_CARD_IDS, BASE_CARD_IDS,
    RULES, RULE_POOLS, STORY_META, FEMME_MAX, LEVEL_XP_TO_NEXT, LEVEL_MAX_HAND,
    ENDINGS, ENDING_MAP, RABBIT_NOTES, FEMME_LINES, BOTTLE_TIPS, RETURN_LINES, RETURN_STAGE_LINES, INTRO_LINES,
  };
})();
