/*
 * 原创矢量美术 — 深海哥特风图标、光晕与万魔殿布景（角色立绘见 assets/characters，图片由用户提供）
 */
(function () {
  'use strict';

  const ICON_PATHS = {
    coin: '<circle cx="32" cy="32" r="22" fill="currentColor" fill-opacity=".12"/><path d="M32 16v32M24 23h11a6 6 0 0 1 0 12h-7a6 6 0 0 0 0 12h12"/>',
    heart: '<path d="M32 54S9 40 9 23a12 12 0 0 1 22-6 12 12 0 0 1 23 6c0 17-22 31-22 31Z" fill="currentColor" fill-opacity=".16"/>',
    flame: '<path d="M34 7c3 12-8 15-6 24 5-3 7-8 9-12 8 7 15 14 15 24a20 20 0 0 1-40 0c0-10 6-17 12-24 2 6 4 8 10 12-1-9-2-16 0-24Z" fill="currentColor" fill-opacity=".14"/>',
    candle: '<path d="M22 40h20v17H22zM32 40V24"/><path d="M32 24c-8-5-4-12 0-18 4 6 8 13 0 18Z" fill="currentColor" fill-opacity=".24"/>',
    moon: '<path d="M45 8a24 24 0 1 0 10 41A21 21 0 0 1 45 8Z" fill="currentColor" fill-opacity=".14"/><path d="m46 24 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="currentColor"/>',
    crown: '<path d="m9 21 12 10 11-19 11 19 12-10-6 31H15Z" fill="currentColor" fill-opacity=".18"/><path d="M16 52h32M16 58h32"/>',
    coins: '<ellipse cx="25" cy="24" rx="14" ry="7" fill="currentColor" fill-opacity=".18"/><path d="M11 24v9c0 4 6 7 14 7s14-3 14-7v-9M11 34v8c0 4 6 7 14 7s14-3 14-7v-8"/><circle cx="45" cy="41" r="12" fill="currentColor" fill-opacity=".14"/><path d="M45 33v16"/>',
    serpent: '<path d="M48 12c-17-5-28 3-28 13 0 12 24 5 24 18 0 8-10 10-20 7"/><path d="M48 12c4 5 6 10 3 16M12 17l8-5-1 9"/><circle cx="47" cy="14" r="2.3" fill="currentColor"/>',
    goblet: '<path d="M16 10h32l-4 18c-2 8-7 11-12 11s-10-3-12-11ZM32 39v15M22 55h20M18 17h28" fill="currentColor" fill-opacity=".08"/>',
    bell: '<path d="M12 47c7-5 7-10 8-22 1-11 6-16 12-16s11 5 12 16c1 12 1 17 8 22ZM26 55c2 4 10 4 12 0" fill="currentColor" fill-opacity=".15"/><path d="M32 9V5M22 14 18 9M42 14l4-5"/>',
    icePick: '<path d="M45 8 19 36M45 8l-4 15-22 13M19 36l-8 17 8 4 8-15Z" fill="currentColor" fill-opacity=".15"/><path d="m22 49 7 7M10 58l7-7"/>',
    eyeFlame: '<path d="M6 35c10-15 36-15 52 0-14 15-38 15-52 0Z" fill="currentColor" fill-opacity=".12"/><circle cx="32" cy="35" r="9" fill="currentColor" fill-opacity=".25"/><circle cx="32" cy="35" r="3.5" fill="currentColor"/><path d="M35 18c-1-7 5-9 4-15 7 7 8 15 1 21"/><path d="M25 59h14"/>',
    twoGlasses: '<path d="M9 12h20l-3 17c-1 5-4 7-7 7s-6-2-7-7ZM19 36v14M12 53h14" fill="currentColor" fill-opacity=".13"/><path d="M35 16h20l-3 17c-1 5-4 7-7 7s-6-2-7-7ZM45 40v11M38 54h14"/><path d="m12 27 14-7M38 31l14-8"/>',
    sigil: '<circle cx="32" cy="32" r="24" fill="currentColor" fill-opacity=".1"/><path d="m32 9 6.7 17.1L57 32l-18.3 5.9L32 55l-6.7-17.1L7 32l18.3-5.9ZM32 16v32M18 32h28" /><circle cx="32" cy="32" r="5" fill="currentColor"/>',
    brokenGlass: '<path d="M14 12h30L39 34 31 27l-2 26-6-20-4 22-7-30Z" fill="currentColor" fill-opacity=".15"/><path d="m46 11 6 7-9 2 7 5M26 9l3 5M48 34l5 3M12 45l5-3"/>',
    ampoule: '<path d="M25 8h14M28 8v16L17 43a11 11 0 0 0 9 16h12a11 11 0 0 0 9-16L36 24V8" fill="currentColor" fill-opacity=".14"/><path d="M22 41h20M31 36v20M27 46h10" /><path d="M46 14v12M40 20h12"/>',
    lips: '<path d="M6 32c8-11 16-14 26-7 10-7 18-4 26 7-13 1-19 7-26 15-7-8-13-14-26-15Z" fill="currentColor" fill-opacity=".18"/><path d="M6 32c11 2 18 4 26 1 8 3 15 1 26-1M19 45c5 0 10 1 13 4 4-3 9-4 13-4"/>',
    cycle: '<path d="M52 23A22 22 0 0 0 13 19M12 41a22 22 0 0 0 39 4" fill="none"/><path d="M12 10v10h10M52 54V44H42" /><path d="M23 32a9 9 0 0 1 15-6M41 32c0 6-5 11-11 11" />',
    liver: '<path d="M51 15c-9 1-19-1-28 2C11 21 6 34 13 43c6 9 19 12 29 7 10-5 15-20 9-35Z" fill="currentColor" fill-opacity=".2"/><path d="M37 16c-2 8-2 16-4 23M25 22c1 5-1 10-5 15M42 32c4 2 7 3 10 2"/>',
    spiral: '<path d="M32 32c0-5 7-5 7 0 0 8-11 9-15 2-5-9 3-20 15-19 14 1 20 16 14 29-6 13-24 16-37 7" fill="none"/><circle cx="32" cy="32" r="2.6" fill="currentColor"/>',
    x2: '<path d="m12 20 20 24M32 20 12 44"/><path d="M39 39c3-8 16-10 16-2 0 5-13 5-15 11h17" fill="currentColor" fill-opacity=".08"/>',
    x3: '<path d="m8 20 18 24M26 20 8 44"/><path d="M39 19c7-5 17-2 16 5-1 5-7 6-11 6 6 1 12 5 10 11-3 8-15 7-20 2" fill="currentColor" fill-opacity=".08"/>',
    drop: '<path d="M32 5C23 20 12 29 12 41a20 20 0 0 0 40 0C52 29 41 20 32 5Z" fill="currentColor" fill-opacity=".17"/><path d="M22 40c0 7 4 11 10 12"/>',
    bottle: '<path d="M25 6h14v11l5 8v28a5 5 0 0 1-5 5H25a5 5 0 0 1-5-5V25l5-8Z" fill="currentColor" fill-opacity=".13"/><path d="M20 34h24M20 43h24M26 9h12"/>',
    shuffle: '<path d="M10 17h10c12 0 12 30 24 30h10M44 38l10 9-10 9M10 47h10c4 0 7-3 9-8M40 12l10 5-10 5"/>',
    skull: '<path d="M32 6C18 6 9 16 9 29c0 9 5 14 11 17v10h24V46c6-3 11-8 11-17C55 16 46 6 32 6Z" fill="currentColor" fill-opacity=".15"/><circle cx="23" cy="30" r="5" fill="currentColor"/><circle cx="41" cy="30" r="5" fill="currentColor"/><path d="m32 35-3 6h6ZM27 56v-5M37 56v-5"/>',
    cloud: '<path d="M16 47c-8 0-11-10-5-15-1-9 8-15 17-11 4-8 18-8 21 3 9 0 13 13 5 19-2 2-4 4-8 4Z" fill="currentColor" fill-opacity=".17"/><path d="M20 28c5-2 9 0 12 3M36 24c4 1 7 4 8 8M23 40h17"/>',
    comet: '<path d="M52 8 27 33" /><circle cx="22" cy="40" r="13" fill="currentColor" fill-opacity=".16"/><path d="m51 9-5 2 4 3-9 0 5 5-11 2M38 7l7 6M18 37l-7 7M16 34l-10 2M22 51l-2 7"/>',
    lock: '<rect x="15" y="28" width="34" height="28" rx="5" fill="currentColor" fill-opacity=".13"/><path d="M21 28v-7a11 11 0 0 1 22 0v7"/><circle cx="32" cy="42" r="4" fill="currentColor"/><path d="M32 45v6"/>',
    scroll: '<path d="M15 13h34a6 6 0 0 1 6 6v5H15M21 24v22M15 24H9v29a6 6 0 0 0 6 6h35a6 6 0 0 0 5-5v-5H21V24Z" fill="currentColor" fill-opacity=".1"/><path d="M28 33h20M28 40h16M28 47h12"/>',
    hourglass: '<path d="M14 7h36M14 57h36M19 7c0 15 26 15 26 25S19 42 19 57M45 7c0 15-26 15-26 25s26 10 26 25" fill="currentColor" fill-opacity=".1"/><path d="M25 50h14"/>',
    brokenHeart: '<path d="M32 55S9 41 9 24a12 12 0 0 1 22-6l-4 11 8 7-6 8 5 6M32 55s23-14 23-31a12 12 0 0 0-22-6l-4 11 8 7-6 8 5 6" fill="currentColor" fill-opacity=".15"/>',
    tax: '<path d="M16 19h32v32H16z" fill="currentColor" fill-opacity=".1"/><path d="M24 12v14M32 12v14M40 12v14M10 32h12M42 32h12M24 39h16M24 45h10M36 48l12-14"/>',
    door: '<path d="M15 58V14a5 5 0 0 1 5-5h24a5 5 0 0 1 5 5v44M9 58h46" fill="currentColor" fill-opacity=".13"/><path d="M36 14v44M32 20h16v12H32zM40 37v6"/>',
    mirror: '<ellipse cx="32" cy="28" rx="20" ry="23" fill="currentColor" fill-opacity=".13"/><path d="M24 13 41 47M32 53v8M22 61h20M22 8l-5-4M42 8l5-4"/>',
    stairs: '<path d="M7 55h14V43h13V31h13V19h12V7" fill="currentColor" fill-opacity=".12"/><path d="M7 55h14V43h13V31h13V19h12V7M42 7h14v12H42"/>',
    eye: '<path d="M5 32c11-17 43-17 54 0-11 17-43 17-54 0Z" fill="currentColor" fill-opacity=".12"/><circle cx="32" cy="32" r="11" fill="currentColor" fill-opacity=".24"/><circle cx="32" cy="32" r="4" fill="currentColor"/>',
    star: '<path d="m32 5 7.3 18.2L60 25l-15.6 13.8L49 59 32 48 15 59l4.6-20.2L4 25l20.7-1.8Z" fill="currentColor" fill-opacity=".16"/>',
    rose: '<path d="M32 32c8-5 15 4 8 11-9 8-24-2-18-15 8-15 30-10 32 8 2 16-17 25-32 17" fill="currentColor" fill-opacity=".13"/><path d="M32 32c6 2 7 8 2 11-6 2-11-3-8-8 2-5 10-4 12 1M31 50c-3 4-5 7-6 10M32 53c6-4 13-5 19-4-4 5-11 7-19 4ZM30 58c-5-1-9-3-12-7 5-1 10 0 14 3"/>',
    cherry: '<circle cx="22" cy="43" r="11" fill="currentColor" fill-opacity=".2"/><circle cx="43" cy="46" r="11" fill="currentColor" fill-opacity=".2"/><path d="M23 33C27 21 35 13 47 9M43 36c-4-10-5-20-2-30 7 7 9 16 2 30M32 17c8-2 12-2 18 1"/>',
    trophy: '<path d="M19 8h26v18c0 11-6 18-13 18s-13-7-13-18ZM19 15H7v8c0 8 5 12 14 11M45 15h12v8c0 8-5 12-14 11M32 44v11M21 57h22" fill="currentColor" fill-opacity=".12"/>',
    rabbit: '<path d="M20 28C8 11 13 1 20 8s10 15 9 23M39 29c3-18 11-27 16-19 4 7-1 18-9 26" fill="currentColor" fill-opacity=".13"/><path d="M15 48c0-14 9-25 21-25 13 0 23 10 23 25 0 11-10 12-22 9-11 3-22-1-22-9Z" fill="currentColor" fill-opacity=".12"/><circle cx="26" cy="42" r="2.5" fill="currentColor"/><circle cx="43" cy="42" r="2.5" fill="currentColor"/><path d="m34 47 3 3-4 2"/>',
    gramophone: '<path d="M24 23c2-13 21-20 32-8 6 7 3 16-7 22-7 4-14 2-18-3" fill="currentColor" fill-opacity=".16"/><path d="M30 33 22 55M17 57h32M46 32l-2-8M12 38l6-4M54 38l-6-4"/>',
    brush: '<path d="m45 8 11 11-25 23-12-12Z" fill="currentColor" fill-opacity=".13"/><path d="m19 30-7 7c-5 9-5 15-4 18 5-3 14-5 23-11l5-6M38 17l10 10"/>',
    horn: '<path d="M16 51C14 25 30 9 51 13c-9 6-13 14-14 24l9 3-14 19Z" fill="currentColor" fill-opacity=".1"/><path d="M27 28c5 1 10 5 13 9M22 37c6 1 11 5 14 10"/>',
    plus: '<path d="M32 12v40M12 32h40"/>',
    check: '<path d="m10 33 14 15 30-33"/>',
    close: '<path d="M13 13l38 38M51 13 13 51"/>',
    arrowRight: '<path d="M8 32h46M37 14l18 18-18 18"/>',
    arrowLeft: '<path d="M56 32H10M27 14 9 32l18 18"/>',
    info: '<circle cx="32" cy="32" r="25"/><path d="M32 29v17"/><circle cx="32" cy="19" r="2.2" fill="currentColor"/>',
    settings: '<circle cx="32" cy="32" r="9"/><path d="M32 5v8M32 51v8M5 32h8M51 32h8M13 13l6 6M45 45l6 6M51 13l-6 6M19 45l-6 6"/><circle cx="32" cy="32" r="20" stroke-dasharray="4 8"/>',
    music: '<path d="M25 46V13l29-6v34"/><ellipse cx="16" cy="48" rx="10" ry="7" fill="currentColor" fill-opacity=".15"/><ellipse cx="44" cy="43" rx="10" ry="7" fill="currentColor" fill-opacity=".15"/><path d="M25 22l29-6"/>',
    mute: '<path d="M7 23h12L34 11v42L19 41H7ZM42 23l15 18M57 23 42 41"/>',
    book: '<path d="M8 12c9-3 17-2 24 3 7-5 15-6 24-3v42c-9-3-17-2-24 3-7-5-15-6-24-3ZM32 15v42" fill="currentColor" fill-opacity=".1"/>',
    sparkles: '<path d="m23 6 5 15 15 5-15 5-5 15-5-15-15-5 15-5ZM47 31l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill="currentColor" fill-opacity=".16"/>',
    play: '<path d="M18 8 54 32 18 56Z" fill="currentColor" fill-opacity=".18"/>',
    trash: '<path d="M12 17h40M24 17V9h16v8M17 17l3 39h24l3-39M27 26v21M37 26v21"/>',
    volume: '<path d="M6 23h12L32 11v42L18 41H6ZM41 21c6 6 6 16 0 22M48 13c12 11 12 27 0 38"/>',
    die: '<rect x="9" y="9" width="46" height="46" rx="8" fill="currentColor" fill-opacity=".1"/><circle cx="21" cy="21" r="3.5" fill="currentColor"/><circle cx="43" cy="43" r="3.5" fill="currentColor"/><circle cx="32" cy="32" r="3.5" fill="currentColor"/><circle cx="43" cy="21" r="3.5" fill="currentColor"/><circle cx="21" cy="43" r="3.5" fill="currentColor"/>',
    key: '<circle cx="19" cy="32" r="11"/><path d="M30 32h27M46 32v10M55 32v8"/><circle cx="19" cy="32" r="3" fill="currentColor"/>',
    soul: '<path d="M32 6c12 0 19 10 19 22v16c0 9-9 13-16 8-4 6-14 6-19-1-8 3-13-5-11-13 2-6 1-11-1-17C4 11 17 5 32 6Z" fill="currentColor" fill-opacity=".15"/><circle cx="24" cy="31" r="3" fill="currentColor"/><circle cx="40" cy="31" r="3" fill="currentColor"/><path d="M28 41c4 4 8 4 12 0"/>',
  };

  function icon(name, className = '') {
    const body = ICON_PATHS[name] || ICON_PATHS.sparkles;
    return `<svg class="ico ${className}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  }

  // Each inline SVG instance gets its own gradient / clipPath ids, otherwise a
  // hidden scene (title) would steal the references of the visible one (game).
  function prefixSvgIds(raw, prefix) {
    if (!prefix) return raw;
    return raw
      .replace(/\bid="([^"]+)"/g, (m, id) => `id="${prefix}${id}"`)
      .replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${prefix}${id})`);
  }

  function soulSVG(prefix = '') {
    return prefixSvgIds(`
<svg viewBox="0 0 260 300" class="soul-svg" aria-hidden="true">
  <defs>
    <radialGradient id="soulGlow"><stop offset="0" stop-color="#dffcff" stop-opacity=".9"/><stop offset=".45" stop-color="#72ddff" stop-opacity=".35"/><stop offset="1" stop-color="#72ddff" stop-opacity="0"/></radialGradient>
    <linearGradient id="soulGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#c2f6ff"/><stop offset="1" stop-color="#7ce7ff"/></linearGradient>
  </defs>
  <circle cx="130" cy="150" r="126" fill="url(#soulGlow)"/>
  <path d="M130 45c47 0 77 39 77 86v78c0 28-28 42-53 42-16 0-25-7-28-18-11 21-35 26-55 10-12 13-35 10-43-6-8-17 5-31 23-35-15-12-13-35 5-44 12-6 17-19 15-38-4-41 19-75 59-75Z" fill="url(#soulGrad)" stroke="#f3ffff" stroke-width="7" stroke-linejoin="round"/>
  <path d="M84 147c8-13 23-13 30 0M146 147c8-13 23-13 30 0" fill="none" stroke="#3d5d7d" stroke-width="7" stroke-linecap="round"/>
  <path d="M113 185c11 10 24 10 35 0" fill="none" stroke="#3d5d7d" stroke-width="7" stroke-linecap="round"/>
  <ellipse cx="88" cy="171" rx="12" ry="8" fill="#97e4ff" opacity=".65"/><ellipse cx="172" cy="171" rx="12" ry="8" fill="#97e4ff" opacity=".65"/>
  <path d="M50 87c-7-15 11-28 20-15M208 108c15-9 28 8 16 19M128 8v22M42 52l14 12M218 40l-14 10" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>
  <path d="M193 218c-7-9-17-1-11 6 3 4 9 7 11 8 2-1 8-4 11-8 6-7-4-15-11-6Z" fill="#86e3ff"/>
</svg>`, prefix);
  }

  function heroGlowSVG(prefix = '') {
    return prefixSvgIds(`
<svg viewBox="0 0 800 800" class="halo-svg" aria-hidden="true">
  <defs>
    <radialGradient id="haloGlow"><stop offset="0" stop-color="#5bdaff" stop-opacity=".55"/><stop offset=".5" stop-color="#2eafdb" stop-opacity=".24"/><stop offset="1" stop-color="#5bdaff" stop-opacity="0"/></radialGradient>
    <linearGradient id="haloRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c1f1ff"/><stop offset=".5" stop-color="#4cd9ff"/><stop offset="1" stop-color="#ffd36b"/></linearGradient>
  </defs>
  <circle cx="400" cy="390" r="390" fill="url(#haloGlow)"/>
  <circle cx="400" cy="390" r="305" fill="none" stroke="url(#haloRing)" stroke-width="3" stroke-dasharray="2 18" opacity=".85"/>
  <circle cx="400" cy="390" r="330" fill="none" stroke="url(#haloRing)" stroke-width="1.5" opacity=".5"/>
  <g opacity=".75" fill="#d0f6ff">
    <path d="m400 69 7 18 19 2-14 13 4 19-16-10-16 10 4-19-14-13 19-2Z"/>
    <circle cx="137" cy="226" r="4"/><circle cx="93" cy="520" r="6"/><circle cx="665" cy="206" r="5"/><circle cx="691" cy="513" r="4"/>
    <path d="m664 184 4 10 10 1-8 7 2 10-8-5-9 5 3-10-8-7 10-1Z"/>
    <path d="m92 472 5 12 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1Z"/>
  </g>
</svg>`, prefix);
  }

  /**
   * 生成哥特式花窗/酒架布景。背景全部由 CSS 渐变与 DOM 酒瓶组成，可随霓虹呼吸。
   */
  // --------------------------------------------------------------------------
  //  酒单酒瓶模型（v1.4）：12 款酒各有独立瓶型、瓶塞 / 封蜡、纹章与酒签。
  //  全部是实时 SVG，颜色取自各酒的 liquid / deep / glow。
  // --------------------------------------------------------------------------
  const BOTTLE_SHAPES = {
    hellmouth: {
      body: 'M35 21 H65 V45 C65 54 82 58 82 79 V132 Q82 142 73 142 H27 Q18 142 18 132 V79 C18 58 35 54 35 45 Z',
      cap: '<rect x="36" y="9" width="28" height="9" rx="3" fill="#1f303b"/><path d="M34 17 H66 V30 Q66 38 50 41 Q34 38 34 30 Z" fill="#ca9750"/><path d="M36 29 Q50 35 64 29" fill="none" stroke="#ffe4ad" stroke-width="1.3" opacity=".55"/>',
      hl: 'M27 85 C23 98 24 117 29 131',
      motif: '<path d="M50 55 l4 8 8 1 -6 6 2 8 -8 -4 -8 4 2 -8 -6 -6 8 -1Z" fill="none" stroke="#fff1c1" stroke-width="1.7" opacity=".75"/>',
      label: { y: 89, w: 43, h: 37, rx: 7 },
    },
    hellquila: {
      body: 'M39 27 H61 V39 C62 42 80 44 80 56 V132 Q80 142 70 142 H30 Q20 142 20 132 V56 C20 44 38 42 39 39 Z',
      cap: '<rect x="36" y="15" width="28" height="15" rx="5" fill="#b97842"/><rect x="35" y="13" width="30" height="5" rx="2" fill="#f0bb79"/><path d="M44 17v9M50 17v11M56 17v9" stroke="#5d321c" stroke-width="1.3" opacity=".65"/>',
      hl: 'M28 68 C25 86 25 115 30 131',
      motif: '<path d="M50 58 v11 M50 59 l-6 9 M50 59 l6 9 M39 63 l7 5 M61 63 l-7 5" fill="none" stroke="#ffe3a5" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>',
      label: { y: 91, w: 48, h: 36, rx: 18 },
    },
    water: {
      body: 'M43 27 H57 V39 C62 46 68 55 67 67 C66 75 61 83 59 94 C57 104 58 112 58 127 Q57 142 50 142 Q43 142 42 127 C42 112 43 104 41 94 C39 83 34 75 33 67 C32 55 38 46 43 39 Z',
      cap: '<circle cx="50" cy="15" r="10" fill="rgba(117,227,255,.2)" stroke="#bdf7ff" stroke-width="1.5"/><path d="M42 24 H58 V31 H42Z" fill="#2e6176"/><path d="M45 13 Q50 10 55 13" fill="none" stroke="#fff" stroke-width="1.3" opacity=".6"/>',
      hl: 'M38 68 C35 76 36 83 39 92 M45 108 C42 116 42 125 45 132',
      motif: '<path d="M50 51 q-5 8 0 12 q5 -4 0 -12Z" fill="#bdf7ff" fill-opacity=".3" stroke="#d6fbff" stroke-width="1.1"/>',
      label: { y: 85, w: 34, h: 32, rx: 16 },
    },
    hellspirytus: {
      body: 'M44 25 H56 V53 C56 60 68 63 70 78 V131 Q70 142 60 142 H40 Q30 142 30 131 V78 C32 63 44 60 44 53 Z',
      cap: '<rect x="39" y="10" width="22" height="16" rx="3" fill="#9fb4be"/><rect x="37" y="22" width="26" height="5" rx="1.5" fill="#d7e4e8"/><path d="M43 28 H57" stroke="#fff" stroke-width="1.2" opacity=".6"/><path d="M42 13 v10 M50 13 v10 M58 13 v10" stroke="#526875" stroke-width="1" opacity=".65"/>',
      hl: 'M36 79 C33 96 33 117 37 132',
      motif: '<path d="M50 56 C44 65 45 71 50 75 C55 71 56 65 50 56Z" fill="#f5ff9b" fill-opacity=".28" stroke="#f5ff9b" stroke-width="1.4"/><path d="M38 80 H62" stroke="#f5ff9b" stroke-width="1" opacity=".45"/>',
      label: { y: 88, w: 40, h: 35, rx: 5 },
    },
    astaquila: {
      body: 'M51 24 C46 30 47 36 50 43 C63 46 80 57 82 78 C84 102 76 126 63 137 C55 144 43 143 33 135 C18 123 16 98 23 79 C30 61 42 53 44 45 C45 36 46 30 51 24 Z',
      cap: '<path d="M48 22 C45 14 51 9 57 11 C58 17 55 22 51 25Z" fill="#f4c36f"/><path d="M53 7 l1.8 4.8 5 .8 -3.6 3.5 .9 5 -4.2 -2.4 -4.2 2.4 .9 -5 -3.6 -3.5 5 -.8Z" fill="#fff2b5"/>',
      hl: 'M28 88 C25 103 30 121 38 132',
      motif: '<path d="M28 64 l1.5 3.5 3.6 .6 -2.6 2.5 .6 3.6 -3.1 -1.7 -3.1 1.7 .6 -3.6 -2.6 -2.5 3.6 -.6Z M73 115 l1.3 3 3.1 .5 -2.2 2.2 .5 3 -2.7 -1.5 -2.7 1.5 .5 -3 -2.2 -2.2 3.1 -.5Z" fill="#fff4c3" opacity=".75"/>',
      label: { y: 88, w: 42, h: 36, rx: 11 },
    },
    lucifabsinthe: {
      body: 'M40 22 H60 V53 C72 56 78 64 78 79 V131 Q78 142 68 142 H32 Q22 142 22 131 V79 C22 64 28 56 40 53 Z',
      cap: '<rect x="37" y="12" width="26" height="12" rx="3" fill="#c3a35b"/><rect x="35" y="22" width="30" height="5" rx="2" fill="#f4d995"/><path d="M36 29 h28" stroke="#2e492d" stroke-width="1.5" opacity=".65"/>',
      hl: 'M29 84 C25 100 26 118 32 131',
      motif: '<path d="M39 71 l2 -10 7 5 4 -12 4 12 7 -5 2 10 Z" fill="none" stroke="#e9ffd3" stroke-width="1.8" stroke-linejoin="round" opacity=".8"/><path d="M59 28 C77 28 83 39 74 49" fill="none" stroke="#f0d58e" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="72" cy="51" rx="5" ry="6.5" fill="none" stroke="#f0d58e" stroke-width="1.4"/>',
      label: { y: 87, w: 42, h: 40, rx: 19 },
    },
    belphemead: {
      behind: '<path d="M74 68 C96 66 99 103 78 112" fill="none" stroke="#7b5828" stroke-width="8" stroke-linecap="round"/><path d="M76 69 C93 68 95 99 79 109" fill="none" stroke="#ffd681" stroke-width="3.4" stroke-linecap="round" opacity=".65"/>',
      body: 'M39 45 H61 V55 C79 62 86 82 82 108 C79 130 65 142 50 142 C35 142 21 130 18 108 C14 82 21 62 39 55 Z',
      cap: '<rect x="39" y="27" width="22" height="17" rx="4" fill="#b68044"/><rect x="35" y="26" width="30" height="7" rx="3" fill="#f0c476"/><path d="M42 42 Q50 46 58 42" fill="none" stroke="#ffe1aa" stroke-width="1.2" opacity=".5"/>',
      hl: 'M28 76 C23 95 25 118 34 132',
      motif: '<path d="M50 51 l6 3.5 v7 L50 65 l-6 -3.5 v-7Z" fill="none" stroke="#fff0b5" stroke-width="1.4" opacity=".75"/><circle cx="50" cy="58" r="2.2" fill="#ffe29a" opacity=".8"/>',
      label: { y: 88, w: 44, h: 38, rx: 10 },
    },
    asmoretto: {
      body: 'M42 22 H58 V42 C68 48 82 64 82 86 C82 108 69 127 50 142 C31 127 18 108 18 86 C18 64 32 48 42 42 Z',
      cap: '<path d="M45 17 L30 24 L44 29 Z M55 17 L70 24 L56 29 Z" fill="#ffdc8d"/><circle cx="50" cy="23" r="4.5" fill="#ffe9ae"/>',
      hl: 'M29 82 C25 98 30 115 37 127',
      motif: '<path d="M50 61 C43 51 30 61 42 71 L50 78 L58 71 C70 61 57 51 50 61Z" fill="none" stroke="#c5f6ff" stroke-width="1.7" opacity=".8"/>',
      label: { y: 85, w: 42, h: 38, rx: 17 },
    },
    satavodka: {
      body: 'M31 32 H69 L72 50 V132 Q72 142 63 142 H37 Q28 142 28 132 V50 Z',
      cap: '<rect x="37" y="20" width="26" height="14" rx="2" fill="#8da2ad"/><rect x="35" y="30" width="30" height="5" rx="1.5" fill="#dcebf1"/><path d="M40 23 v8 M46 23 v8 M54 23 v8 M60 23 v8" stroke="#40545f" stroke-width="1" opacity=".6"/>',
      hl: 'M34 58 C33 80 34 111 36 132',
      motif: '<path d="M55 57 l-12 15 h8 l-4 12 13 -18 h-8Z" fill="#ffe1ab" fill-opacity=".25" stroke="#ffe1ab" stroke-width="1.4" stroke-linejoin="round"/>',
      label: { y: 90, w: 42, h: 36, rx: 3 },
    },
    mammotreau: {
      body: 'M42 28 H58 V45 C76 48 87 65 87 88 C87 117 70 142 50 142 C30 142 13 117 13 88 C13 65 24 48 42 45 Z',
      cap: '<rect x="37" y="13" width="26" height="14" rx="4" fill="#c4924e"/><path d="M35 17 H65 V23 Q55 27 50 27 Q45 27 35 23Z" fill="#f0c174"/><path d="M42 28 v8 M50 27 v11 M58 28 v8" stroke="#ffe0a3" stroke-width="2" opacity=".6"/>',
      hl: 'M21 88 C18 104 25 121 35 133',
      motif: '<circle cx="50" cy="65" r="9" fill="#000" fill-opacity=".15" stroke="#fff0b8" stroke-width="1.7"/><path d="M50 58 v14 M44 63 h12 M45 68 h10" stroke="#fff0b8" stroke-width="1.6" fill="none"/>',
      label: { y: 91, w: 48, h: 38, rx: 19 },
    },
    leviavit: {
      body: 'M41 24 H59 V44 L76 64 L71 131 Q69 142 60 142 H40 Q31 142 29 131 L24 64 L41 44 Z',
      cap: '<rect x="37" y="12" width="26" height="13" rx="3" fill="#4aa594"/><rect x="36" y="21" width="28" height="5" rx="2" fill="#9ce9d3"/><path d="M38 29 h24" stroke="#d1fff2" stroke-width="1" opacity=".45"/>',
      inside: '<path d="M22 72 Q31 66 40 72 T58 72 T78 72 M22 84 Q31 78 40 84 T58 84 T78 84" fill="none" stroke="#d1fff2" stroke-width="1.7" opacity=".32"/>',
      hl: 'M30 73 C27 88 29 112 34 132',
      motif: '<path d="M50 50 l6 7 -6 7 -6 -7Z" fill="none" stroke="#d1fff2" stroke-width="1.5" opacity=".75"/>',
      label: { y: 90, w: 40, h: 38, rx: 5 },
    },
    beelzebourbon: {
      body: 'M39 27 H61 V42 C70 42 80 48 80 60 V126 Q80 141 64 142 H36 Q20 141 20 126 V60 C20 48 30 42 39 42 Z',
      cap: '<rect x="39" y="15" width="22" height="14" rx="4" fill="#b17e4e"/><rect x="35" y="25" width="30" height="7" rx="2" fill="#252a2d"/><path d="M40 17 v13 M50 17 v15 M60 17 v13" stroke="#5a3820" stroke-width="1.1" opacity=".5"/>',
      inside: '<path d="M28 62 V136 M35 58 V136 M42 56 V136 M58 56 V136 M65 58 V136 M72 62 V136" fill="none" stroke="#fff" stroke-opacity=".09" stroke-width="2"/>',
      hl: 'M29 68 C26 90 30 116 36 132',
      motif: '<path d="M50 52 v11 M50 53 l-7 9 M50 53 l7 9 M40 58 l5 5 M60 58 l-5 5" fill="none" stroke="#ffe1a3" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>',
      label: { y: 88, w: 44, h: 38, rx: 11 },
    },
  };

  function bottleSVG(d, index = 0) {
    if (!d) return '';
    const s = BOTTLE_SHAPES[d.id] || BOTTLE_SHAPES.hellmouth;
    const u = `btl-${index}-${d.id}-`;
    const liq = d.liquid || '#8de6ff', deep = d.deep || '#183c49', glow = d.glow || '#eafcff';
    const lg = s.label || { y: 88, w: 42, h: 36, rx: 7 };
    const cy = lg.h / 2 - 1, rr = Math.min(lg.w, lg.h) / 2 - 5;
    const hl = s.hl || 'M29 86 C25 100 27 118 32 131';
    return `<svg class="bottle-svg bottle-${d.id}" viewBox="0 0 100 150" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="${u}glass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#061019"/><stop offset=".16" stop-color="${deep}"/><stop offset=".42" stop-color="${liq}"/><stop offset=".56" stop-color="${glow}"/><stop offset=".68" stop-color="${liq}"/><stop offset=".86" stop-color="${deep}"/><stop offset="1" stop-color="#040b12"/>
        </linearGradient>
        <linearGradient id="${u}shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".24" stop-color="#fff" stop-opacity="0"/><stop offset=".74" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".46"/></linearGradient>
        <clipPath id="${u}clip"><path d="${s.body}"/></clipPath>
      </defs>
      ${s.behind || ''}
      <ellipse cx="50" cy="145.3" rx="${s.rx || 29}" ry="4.1" fill="#000" opacity=".4"/>
      <path d="${s.body}" fill="url(#${u}glass)"/>
      <g clip-path="url(#${u}clip)">
        <path d="${s.body}" fill="url(#${u}shade)"/>
        ${s.inside || ''}
        <path d="${hl}" fill="none" stroke="${glow}" stroke-width="5.2" stroke-linecap="round" opacity=".13"/>
        <path d="${hl}" fill="none" stroke="#fff" stroke-width="${s.hlw || 2.8}" stroke-linecap="round" opacity=".45"/>
      </g>
      <path d="${s.body}" fill="none" stroke="${glow}" stroke-width="1.35" opacity=".45"/>
      ${s.cap || ''}
      ${s.motif || ''}
      <g transform="translate(${lg.x || 50} ${lg.y})">
        <rect x="${-lg.w / 2}" y="0" width="${lg.w}" height="${lg.h}" rx="${lg.rx ?? 7}" fill="rgba(4,14,23,.9)" stroke="${glow}" stroke-opacity=".62" stroke-width="1.1"/>
        <rect x="${-lg.w / 2 + 2.3}" y="2.3" width="${lg.w - 4.6}" height="${lg.h - 4.6}" rx="${Math.max(1, (lg.rx ?? 7) - 2)}" fill="none" stroke="#ffdfa6" stroke-opacity=".36" stroke-width=".8"/>
        <circle cx="0" cy="${cy}" r="${rr}" fill="#041019" fill-opacity=".45" stroke="#ffe4ac" stroke-opacity=".65" stroke-width=".9"/>
        <text x="0" y="${cy + .8}" text-anchor="middle" dominant-baseline="central" fill="#fff0ce" font-size="${Math.min(21, lg.h * .56)}" font-family="ZCOOL XiaoWei, KaiTi, STKaiti, serif">${d.stamp || ''}</text>
        <path d="M-10 ${lg.h - 5.2} H10" stroke="#ffdfa6" stroke-opacity=".35" stroke-width=".8"/>
      </g>
    </svg>`;
  }

  /**
   * 生成哥特式花窗/酒架布景。背景全部由 CSS 渐变与 DOM 酒瓶组成，可随霓虹呼吸。
   */
  function buildBarScene(root) {
    if (!root) return;
    const colors = ['#47daff', '#8be6ff', '#ffd76c', '#a8f074', '#9b82ff', '#75e3ff', '#ff9b58', '#7fe4ff'];
    const makeShelf = (count, seed) => {
      let bottles = '';
      for (let i = 0; i < count; i++) {
        const h = 24 + ((i * 37 + seed * 13) % 30);
        const c = colors[(i * 3 + seed) % colors.length];
        const w = 11 + ((i + seed) % 4) * 2;
        bottles += `<i class="bottle" style="--bh:${h}px;--bw:${w}px;--bc:${c};--bd:${(i * 7 + seed) % 5 * .3 + .6}s;--bd2:${(i * 5 + seed) % 4 * .4 + .5}s"></i>`;
      }
      return `<div class="shelf">${bottles}<span class="shelf-board"></span></div>`;
    };
    const shelfRows = [0, 1, 2, 3, 4].map((r) => `<div class="shelf-row">${makeShelf(7, r + 1)}${makeShelf(7, r + 6)}</div>`).join('');
    root.innerHTML = `
      <div class="bar-wall"></div>
      <div class="bar-bloom"></div>
      <div class="bar-arches">
        <div class="arch arch-left"><div class="arch-light"></div><div class="arch-shelves">${makeShelf(5, 11)}${makeShelf(4, 12)}${makeShelf(5, 13)}</div><div class="arch-mullions"></div></div>
        <div class="arch arch-center"><div class="arch-light"></div><div class="arch-grid"></div></div>
        <div class="arch arch-right"><div class="arch-light"></div><div class="arch-shelves">${makeShelf(5, 21)}${makeShelf(4, 22)}${makeShelf(5, 23)}</div><div class="arch-mullions"></div></div>
      </div>
      <div class="bar-side-decor side-left">
        <div class="wall-frame frame-one"></div><div class="wall-frame frame-two"></div>
        <div class="sconce"><span class="candle-flame"></span><span class="candle-stick"></span></div>
        <div class="wall-shelf">${makeShelf(4, 31)}</div>
      </div>
      <div class="bar-side-decor side-right">
        <div class="pennant-chain"></div><div class="pennant-chain second"></div>
        <div class="wall-shelf">${makeShelf(4, 41)}</div>
        <div class="sconce"><span class="candle-flame"></span><span class="candle-stick"></span></div>
        <div class="skull-sign"><span class="sign-eye left"></span><span class="sign-eye right"></span><span class="sign-horn left"></span><span class="sign-horn right"></span><span class="sign-jaw"></span></div>
      </div>
      <div class="bar-haze"></div>
    `;
    // 花窗竖条
    const grid = root.querySelector('.arch-grid');
    if (grid) {
      let bars = '';
      for (let i = 0; i < 7; i++) bars += '<i></i>';
      grid.innerHTML = bars;
    }
  }

  function handSVG(side) {
    const flip = side === 'left' ? '' : 'transform="translate(440 0) scale(-1 1)"';
    return `<svg viewBox="0 0 440 360" aria-hidden="true"><g ${flip}>
      <path d="M32 360C34 297 44 259 79 232L104 156C103 136 121 120 138 134L151 174L158 96C159 72 184 68 187 94L190 170L207 88C213 63 240 67 238 95L228 182L250 120C260 98 288 108 278 135L251 232C274 263 283 305 279 360Z" fill="#0a0e14" stroke="#f8e8e2" stroke-width="7" stroke-linejoin="round"/>
      <path d="M148 223C175 239 217 240 243 222M120 204C120 257 122 302 133 353M195 208C198 260 193 302 182 352M238 215C250 253 251 304 246 352" fill="none" stroke="#f8e8e2" stroke-width="5" stroke-linecap="round" opacity=".9"/>
      <path d="M83 301C104 285 126 287 140 300M198 292C224 278 244 286 258 301" fill="none" stroke="#5addff" stroke-width="4" stroke-linecap="round"/>
    </g></svg>`;
  }

  window.ShotArt = { icon, soulSVG, heroGlowSVG, buildBarScene, handSVG, bottleSVG };
})();
