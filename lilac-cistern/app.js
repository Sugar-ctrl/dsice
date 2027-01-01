/* LILAC CISTERN · CHLORINE WARD — interactive 360° camera tour
 * Vanilla JS + WebGL1. No external libraries, fonts or network requests.
 * Five Cycles equirectangular panoramas rendered from the five cameras of the
 * original Blender scene. Each pano is centred on that camera's original view.
 */
import { createAudioEngine } from './walk/audio.js?v=20261227-audioprewarm';

(() => {
  'use strict';

const roomAudio = createAudioEngine();

  const CAMERAS = [
    {
      slug: 'cam01', cn: '千池之轴', en: 'Endless Tide', enUpper: 'ENDLESS TIDE', lens: 19.0,
      tags: 'HERO WIDE · SOUTH AXIS · 19.0 MM',
      desc: '南端第一道低拱下，三列近黑静池、灰绿方柱与钢管栏杆向黄绿浊雾尽头退去；褪色的磨砂墙窗与光井逐一亮起。',
      pos: '0.28, −22.45, 1.42',
    },
    {
      slug: 'cam02', cn: '水镜支廊', en: 'Stillwater Lane', enUpper: 'STILLWATER LANE', lens: 18.0,
      tags: 'WATERLINE · WEST POOL · 18.0 MM',
      desc: '贴着西池水面漂移：近黑镜水把灰绿柱列与拱圈完全复制，前方一口 Sallow 黄绿光井垂进氯色雾里。',
      pos: '−7.89, −15.35, 0.40',
    },
    {
      slug: 'cam03', cn: '瓷砖迷宫', en: 'Tiled Labyrinth', enUpper: 'TILED LABYRINTH', lens: 16.5,
      tags: 'HIGH AXIAL · OVERVIEW · 16.5 MM',
      desc: '升到南端上空，俯看整个封闭矩形：三池、六排柱、九口光井与灰绿瓷砖顶构成无尽重复的网格，钢管沿着池边收束。',
      pos: '0.35, −19.85, 5.20',
    },
    {
      slug: 'cam04', cn: '漫水支廊', en: 'Flooded Gallery', enUpper: 'FLOODED GALLERY', lens: 17.5,
      tags: 'SUBMERGED GALLERY · FLOODED · 17.5 MM',
      desc: '北端暗门之后的低矮支廊：冷薄荷色瓷砖包住低顶，浅黑水漫过两侧，只留下一条青绿马赛克走道、钢管扶手与尽头两扇发白的拱门。',
      pos: '0.10, 30.35, 1.38',
    },
    {
      slug: 'cam05', cn: '暗门回望', en: 'South Portal', enUpper: 'SOUTH PORTAL', lens: 23.0,
      tags: 'DARK THRESHOLD · FRAME · 23.0 MM',
      desc: '站在南端全黑瓷砖甬道内，透过圆拱回望：黑暗门框包住雾中发白的镜池、钢管栏杆与层层拱圈。',
      pos: '0.15, −25.95, 1.55',
    },
  ];

  const N = CAMERAS.length;
  const DEG = Math.PI / 180;
  const FADE_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : 920;
  const AUTO_MS = 10500;
  const FOV_MIN = 17;
  const FOV_MAX = 98;
  const PITCH_LIMIT = 78 * DEG;
  const $ = (s, root = document) => root.querySelector(s);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const wrapYaw = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  const vfovOf = (lens) => 2 * Math.atan((18 * 9 / 16) / lens) / DEG;
  const hfovOf = (lens) => 2 * Math.atan(18 / lens) / DEG;

  // ── DOM ────────────────────────────────────────────────────────────────
  const stageFrame = $('#stageFrame');
  const stage = $('#stage');
  const canvas = $('#gl');
  const loader = $('#loader');
  const loaderBar = $('#loaderBar');
  const loaderText = $('#loaderText');
  const fallback = $('#fallback');
  const fallbackText = $('#fallbackText');
  const camList = $('#camList');
  const camCards = Array.from(document.querySelectorAll('.cam-card'));
  const btnPrev = $('#btnPrev');
  const btnNext = $('#btnNext');
  const btnAuto = $('#btnAuto');
  const btnAutoLabel = $('#btnAutoLabel');
  const btnReset = $('#btnReset');
  const btnFull = $('#btnFull');
  const btnZoomIn = $('#btnZoomIn');
  const btnZoomOut = $('#btnZoomOut');
  const btnHideUi = $('#btnHideUi');
  const btnSfx = $('#btnSfx');
  const dragHint = $('#dragHint');
  const tourStatus = $('#tourStatus');
  const el = {
    camIndex: $('#camIndex'), camCn: $('#camCn'), camEn: $('#camEn'),
    infoCn: $('#infoCn'), infoEn: $('#infoEn'), infoTags: $('#infoTags'),
    infoDesc: $('#infoDesc'), infoLens: $('#infoLens'), infoPos: $('#infoPos'), infoFov: $('#infoFov'),
    stagePos: $('#stagePos'), stageLens: $('#stageLens'),
    hudYaw: $('#hudYaw'), hudPitch: $('#hudPitch'), hudFov: $('#hudFov'),
  };

  // ── state ──────────────────────────────────────────────────────────────
  let initialIndex = 0;
  {
    const hashMatch = location.hash.match(/cam[=\-]?([1-5])/i);
    const queryCam = new URLSearchParams(location.search).get('cam');
    const raw = hashMatch ? hashMatch[1] : queryCam;
    if (raw && Number(raw) >= 1 && Number(raw) <= N) initialIndex = Number(raw) - 1;
  }
  const view = { yaw: 0, pitch: 0, fov: vfovOf(CAMERAS[initialIndex].lens),
                 tYaw: 0, tPitch: 0, tFov: vfovOf(CAMERAS[initialIndex].lens),
                 yawVel: 0, pitchVel: 0 };
  let current = initialIndex;   // logical / selected camera
  let panoA = initialIndex;     // fading from
  let panoB = initialIndex;     // fading to
  let fade = 1;
  let ready = false;
  let autoOn = false;
  let autoElapsed = 0;
  let lastHud = 0;
  let uiHidden = false;
  const textures = new Array(N).fill(null);
  const drag = { active: false, pointerId: null, x: 0, y: 0, t: 0, vx: 0, vy: 0, lastMove: 0 };
  let gl = null, program = null, u = null, vbo = null, anisoExt = null;

  // ── quality / URLs ─────────────────────────────────────────────────────
  const search = new URLSearchParams(location.search);
  const qOverride = (search.get('q') || '').toLowerCase();
  const coarse = matchMedia('(pointer: coarse)').matches || matchMedia('(max-width: 700px)').matches;
  let quality = (qOverride === '2k' || qOverride === '4k') ? qOverride : (coarse ? '2k' : '4k');
  const panoUrl = (i) => `assets/panos/${CAMERAS[i].slug}_${quality}.jpg`;
  const pad2 = (n) => String(n).padStart(2, '0');

  // ── WebGL ──────────────────────────────────────────────────────────────
  const VERT = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;
  const FRAG = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uPanoA;
    uniform sampler2D uPanoB;
    uniform float uMix;
    uniform float uYaw;
    uniform float uPitch;
    uniform float uAspect;
    uniform float uTanHalfY;
    const float PI = 3.14159265358979323846;
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      vec3 rd = normalize(vec3(p.x * uAspect * uTanHalfY, p.y * uTanHalfY, -1.0));
      // pitch around local X; positive = look up
      float cp = cos(uPitch), sp = sin(uPitch);
      rd = vec3(rd.x, rd.y * cp - rd.z * sp, rd.y * sp + rd.z * cp);
      // yaw around local Y; positive = look right
      float cy = cos(uYaw), sy = sin(uYaw);
      rd = vec3(rd.x * cy - rd.z * sy, rd.y, rd.x * sy + rd.z * cy);
      vec2 uv = vec2(0.5 + atan(rd.x, -rd.z) / (2.0 * PI),
                     0.5 + asin(clamp(rd.y, -1.0, 1.0)) / PI);
      vec3 cA = texture2D(uPanoA, uv).rgb;
      vec3 cB = texture2D(uPanoB, uv).rgb;
      gl_FragColor = vec4(mix(cA, cB, smoothstep(0.0, 1.0, uMix)), 1.0);
    }
  `;

  function compile(type, source) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function initGL() {
    gl = canvas.getContext('webgl', {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    }) || canvas.getContext('experimental-webgl');
    if (!gl) return false;
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('Program link failed: ' + gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    u = {
      panoA: gl.getUniformLocation(program, 'uPanoA'), panoB: gl.getUniformLocation(program, 'uPanoB'),
      mix: gl.getUniformLocation(program, 'uMix'), yaw: gl.getUniformLocation(program, 'uYaw'),
      pitch: gl.getUniformLocation(program, 'uPitch'), aspect: gl.getUniformLocation(program, 'uAspect'),
      tan: gl.getUniformLocation(program, 'uTanHalfY'),
    };
    gl.uniform1i(u.panoA, 0);
    gl.uniform1i(u.panoB, 1);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    // If the device cannot hold 4096 textures, force the 2k tier.
    if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096 && quality === '4k') quality = '2k';
    return true;
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (img.decode) img.decode().then(() => resolve(img)).catch(() => resolve(img));
        else resolve(img);
      };
      img.onerror = () => reject(new Error('无法载入 ' + url));
      img.src = url;
    });
  }

  function makeTexture(img) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (anisoExt) {
      const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  function fail(message) {
    loader.classList.add('done');
    fallback.hidden = false;
    fallbackText.textContent = message;
    document.documentElement.dataset.ready = 'error';
    window.__LILAC_TOUR_READY__ = 'error';
    console.error('[LILAC CISTERN]', message);
  }

  // ── UI ─────────────────────────────────────────────────────────────────
  const signed = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + '°';
  function updateHud(force) {
    const now = performance.now();
    if (!force && now - lastHud < 90) return;
    lastHud = now;
    el.hudYaw.textContent = signed(wrapYaw(view.yaw) / DEG);
    el.hudPitch.textContent = signed(view.pitch / DEG);
    el.hudFov.textContent = view.fov.toFixed(1) + '°';
  }

  function updateUIForCamera(index, writeHash = true) {
    const c = CAMERAS[index];
    el.camIndex.textContent = pad2(index + 1);
    el.camCn.textContent = c.cn;
    el.camEn.textContent = c.enUpper;
    el.infoCn.textContent = c.cn;
    el.infoEn.textContent = c.en;
    el.infoTags.textContent = c.tags;
    el.infoDesc.textContent = c.desc;
    el.infoLens.textContent = c.lens.toFixed(1) + ' mm';
    el.infoPos.textContent = c.pos;
    el.infoFov.textContent = hfovOf(c.lens).toFixed(1) + '° × ' + vfovOf(c.lens).toFixed(1) + '°';
    el.stagePos.textContent = `S ${pad2(index + 1)} · ${c.cn}`;
    el.stageLens.textContent = `${c.lens.toFixed(1)} mm · 水平视角 ${hfovOf(c.lens).toFixed(1)}°`;
    camCards.forEach((card, i) => {
      const active = i === index;
      card.classList.toggle('active', active);
      if (active) card.setAttribute('aria-current', 'true'); else card.removeAttribute('aria-current');
    });
    if (writeHash) {
      try { history.replaceState(null, '', '#cam=' + (index + 1)); } catch (e) { /* local file */ }
    }
  }

  function scrollActiveCardIntoView(index) {
    if (window.matchMedia('(max-width: 880px)').matches) {
      const card = camCards[index];
      if (card) camList.scrollTo({ left: card.offsetLeft - 8, behavior: 'smooth' });
    }
  }

  // The photo tour has no footsteps (you do not walk here), but it shares the
  // procedural SFX engine for quiet air/water beds, drip events, switch whooshes
  // and camera-specific echo. No background music.
  function audioZoneFor(index) {
    if (index === 3) return 'FLOODED GALLERY';
    if (index === 4) return 'SOUTH PORTAL';
    return 'SOUTH LANDING';
  }
  function syncSfxUi() {
    if (!btnSfx) return;
    const st = roomAudio.getState();
    btnSfx.textContent = st.muted ? 'SFX OFF' : 'SFX ON';
    btnSfx.setAttribute('aria-pressed', st.muted ? 'true' : 'false');
    btnSfx.classList.toggle('muted', st.muted);
    btnSfx.title = st.muted ? '音效已静音 · 点击或按 M 恢复（无背景音乐）' : '音效开启 · 点击或按 M 静音（水声 / 切换机位 / 回声，无背景音乐）';
  }
  function toggleSfx() {
    roomAudio.unlock();
    const muted = roomAudio.toggleMuted();
    if (!muted) roomAudio.ui('tick');
    syncSfxUi();
  }

  function selectCamera(index, opts = {}) {
    index = ((index % N) + N) % N;
    if (index === current) {
      if (!opts.auto && autoOn) setAuto(false);
      return;
    }
    if (!opts.auto) setAuto(false);
    // If we are mid fade, start from current target texture. Tiny discontinuity is fine.
    panoA = current;
    panoB = index;
    fade = FADE_MS <= 200 ? 1 : 0;
    current = index;
    view.yaw = 0; view.pitch = 0; view.tYaw = 0; view.tPitch = 0;
    view.yawVel = 0; view.pitchVel = 0;
    view.fov = view.tFov = vfovOf(CAMERAS[index].lens);
    dragHint.classList.add('consumed');
    updateUIForCamera(index);
    scrollActiveCardIntoView(index);
    updateHud(true);
    roomAudio.ui('switch');
    if (opts.auto) autoElapsed = 0;
  }

  function stepCamera(dir) {
    selectCamera(current + dir);
  }

  function resetView() {
    view.yaw = wrapYaw(view.yaw);
    view.tYaw = 0; view.tPitch = 0;
    view.tFov = vfovOf(CAMERAS[current].lens);
    view.yawVel = 0; view.pitchVel = 0;
    dragHint.classList.add('consumed');
    roomAudio.ui('tick');
  }

  function zoomBy(mult) {
    view.tFov = clamp(view.tFov * mult, FOV_MIN, FOV_MAX);
    setAuto(false);
    dragHint.classList.add('consumed');
  }

  function setAuto(on) {
    if (autoOn === on) return;
    autoOn = on;
    autoElapsed = 0;
    btnAuto.classList.toggle('active', on);
    btnAuto.setAttribute('aria-pressed', on ? 'true' : 'false');
    btnAutoLabel.textContent = on ? '暂停巡游' : '自动巡游';
    tourStatus.classList.toggle('live', on);
    if (!on) tourStatus.textContent = '自由查看';
    roomAudio.ui('tick');
  }
  const toggleAuto = () => setAuto(!autoOn);

  function toggleUI(force) {
    uiHidden = typeof force === 'boolean' ? force : !uiHidden;
    document.body.classList.toggle('ui-hidden', uiHidden);
    roomAudio.ui('tick');
    // Wait for layout, then let the canvas breathe into its new size.
    requestAnimationFrame(() => requestAnimationFrame(resizeCanvas));
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen && document.exitFullscreen();
    } else if (stageFrame.requestFullscreen) {
      stageFrame.requestFullscreen().catch(() => {});
    }
  }

  // ── canvas sizing / drawing ─────────────────────────────────────────────
  function resizeCanvas() {
    if (!gl) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.round(rect.width * dpr);
    let h = Math.round(rect.height * dpr);
    const maxW = 2560;
    if (w > maxW) { const s = maxW / w; w = maxW; h = Math.max(1, Math.round(h * s)); }
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function draw() {
    if (!gl || !textures[panoA] || !textures[panoB]) return;
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures[panoA]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures[panoB]);
    gl.uniform1f(u.mix, fade);
    gl.uniform1f(u.yaw, view.yaw);
    gl.uniform1f(u.pitch, view.pitch);
    gl.uniform1f(u.aspect, canvas.width / canvas.height);
    gl.uniform1f(u.tan, Math.tan(view.fov * DEG * 0.5));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ── animation loop ──────────────────────────────────────────────────────
  let lastT = performance.now();
  function frame(now) {
    const rawDt = Math.max(0.001, (now - lastT) / 1000);
    lastT = now;
    const dt = Math.min(0.12, rawDt);
    const easeDt = Math.min(0.5, rawDt);
    roomAudio.update(dt, audioZoneFor(current), true);
    if (ready) {
      if (!drag.active) {
        if (Math.abs(view.yawVel) > 0.002 || Math.abs(view.pitchVel) > 0.002) {
          view.yaw += view.yawVel * dt;
          view.pitch = clamp(view.pitch + view.pitchVel * dt, -PITCH_LIMIT, PITCH_LIMIT);
          const dec = Math.exp(-dt * 4.6);
          view.yawVel *= dec; view.pitchVel *= dec;
          if (Math.abs(view.pitch) >= PITCH_LIMIT - 0.001) view.pitchVel = 0;
          view.yaw = wrapYaw(view.yaw);
          view.tYaw = view.yaw; view.tPitch = view.pitch;
        } else {
          const k = 1 - Math.exp(-easeDt * 10.5);
          view.yaw += (view.tYaw - view.yaw) * k;
          view.pitch += (view.tPitch - view.pitch) * k;
          if (Math.abs(view.tYaw - view.yaw) < 0.00015) view.yaw = view.tYaw;
          if (Math.abs(view.tPitch - view.pitch) < 0.00015) view.pitch = view.tPitch;
        }
      }
      const kf = 1 - Math.exp(-easeDt * 10.5);
      view.fov += (view.tFov - view.fov) * kf;
      if (Math.abs(view.tFov - view.fov) < 0.002) view.fov = view.tFov;
      if (fade < 1) fade = Math.min(1, fade + rawDt * 1000 / FADE_MS);
      if (autoOn) {
        autoElapsed += dt * 1000;
        if (autoElapsed >= AUTO_MS) {
          autoElapsed = 0;
          selectCamera(current + 1, { auto: true });
        }
        const secs = Math.max(0, Math.ceil((AUTO_MS - autoElapsed) / 1000));
        const text = `自动巡游 · ${secs}s 后切换`;
        if (tourStatus.textContent !== text) tourStatus.textContent = text;
      }
      draw();
      updateHud(false);
    }
    requestAnimationFrame(frame);
  }

  // ── pointer, wheel, keyboard ────────────────────────────────────────────
  function onPointerDown(e) {
    if (!ready || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.active = true; drag.pointerId = e.pointerId;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.t = performance.now(); drag.lastMove = drag.t;
    drag.vx = 0; drag.vy = 0;
    view.yawVel = 0; view.pitchVel = 0;
    setAuto(false);
    dragHint.classList.add('consumed');
    canvas.classList.add('dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* okay */ }
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    const now = performance.now();
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    const dt = Math.max(0.008, (now - drag.t) / 1000);
    const k = (view.fov * DEG) / Math.max(120, canvas.clientHeight);
    view.yaw -= dx * k;
    view.pitch = clamp(view.pitch + dy * k, -PITCH_LIMIT, PITCH_LIMIT);
    view.tYaw = view.yaw; view.tPitch = view.pitch;
    drag.vx = dx / dt; drag.vy = dy / dt;
    drag.x = e.clientX; drag.y = e.clientY; drag.t = now; drag.lastMove = now;
    e.preventDefault();
  }
  function endDrag(e) {
    if (!drag.active || (e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
    drag.active = false;
    canvas.classList.remove('dragging');
    try { canvas.releasePointerCapture(drag.pointerId); } catch (err) { /* okay */ }
    const idle = performance.now() - drag.lastMove;
    const k = (view.fov * DEG) / Math.max(120, canvas.clientHeight);
    if (idle < 130) {
      view.yawVel = -drag.vx * k * 0.82;
      view.pitchVel = drag.vy * k * 0.82;
    } else { view.yawVel = 0; view.pitchVel = 0; }
    drag.pointerId = null;
    // keep yaw bounded for the reset animation; visually identical
    view.yaw = wrapYaw(view.yaw); view.tYaw = view.yaw;
  }
  function onWheel(e) {
    if (!ready) return;
    e.preventDefault();
    let d = e.deltaY;
    if (e.deltaMode === 1) d *= 18;
    d = clamp(d, -120, 120);
    view.tFov = clamp(view.tFov * Math.exp(d * 0.00135), FOV_MIN, FOV_MAX);
    setAuto(false);
    dragHint.classList.add('consumed');
  }

  function bindEvents() {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', (e) => { if (drag.active) endDrag(e); });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', (e) => { e.preventDefault(); resetView(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    camList.addEventListener('click', (e) => {
      const btn = e.target.closest('.cam-card');
      if (!btn) return;
      selectCamera(Number(btn.dataset.index));
      btn.blur();
    });
    const blurAfter = (fn) => (e) => { fn(e); if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur(); };
    btnPrev.addEventListener('click', blurAfter(() => stepCamera(-1)));
    btnNext.addEventListener('click', blurAfter(() => stepCamera(1)));
    btnAuto.addEventListener('click', blurAfter(toggleAuto));
    btnReset.addEventListener('click', blurAfter(resetView));
    btnFull.addEventListener('click', blurAfter(toggleFullscreen));
    btnZoomIn.addEventListener('click', blurAfter(() => zoomBy(0.88)));
    btnZoomOut.addEventListener('click', blurAfter(() => zoomBy(1 / 0.88)));
    btnHideUi.addEventListener('click', blurAfter(() => toggleUI(true)));
    if (btnSfx) btnSfx.addEventListener('click', blurAfter(toggleSfx));
    const pureHint = $('#pureHint');
    if (pureHint) pureHint.addEventListener('click', () => toggleUI(false));

    document.addEventListener('fullscreenchange', () => {
      btnFull.classList.toggle('active', !!document.fullscreenElement);
      requestAnimationFrame(() => requestAnimationFrame(resizeCanvas));
    });

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target && e.target.tagName ? e.target.tagName : '';
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
      const key = e.key;
      // Let keyboard-focused buttons keep their native Space / Enter activation.
      const focusedButton = e.target && e.target.closest ? e.target.closest('button') : null;
      if (focusedButton && (key === ' ' || key === 'Spacebar' || key === 'Enter')) return;
      if (key >= '1' && key <= '5') { selectCamera(Number(key) - 1); e.preventDefault(); }
      else if (key === 'ArrowRight' || key === 'd' || key === 'D') { stepCamera(1); e.preventDefault(); }
      else if (key === 'ArrowLeft' || key === 'a' || key === 'A') { stepCamera(-1); e.preventDefault(); }
      else if (key === 'r' || key === 'R') { resetView(); e.preventDefault(); }
      else if (key === ' ' || key === 'Spacebar') { toggleAuto(); e.preventDefault(); }
      else if (key === 'f' || key === 'F') { toggleFullscreen(); e.preventDefault(); }
      else if (key === 'h' || key === 'H') { toggleUI(); e.preventDefault(); }
      else if (key === 'Escape') {
        if (document.fullscreenElement) return; // browser handles Esc for fullscreen
        if (uiHidden) toggleUI(false);
      }
      else if (key === '+' || key === '=') { zoomBy(0.9); e.preventDefault(); }
      else if (key === '-' || key === '_') { zoomBy(1.1); e.preventDefault(); }
    });

    // Audio can only start from a real user gesture. Any click / wheel / key unlocks it;
    // a separate capture listener adds the M mute shortcut without disturbing the main keys.
    let sfxGestureUnlocked = false;
    const unlockFromGesture = () => {
      if (sfxGestureUnlocked) return;
      sfxGestureUnlocked = true;
      // Defer AudioContext creation until after the first camera-switch crossfade:
      // constructing/resuming WebAudio can block the main thread for several hundred ms
      // in headless/software GPU conditions, which would skip the 920 ms fade entirely.
      // FADE_MS + 80 ms is well inside Chrome's transient user-activation window; the context
      // still resumes successfully (QA asserts contextState === 'running' below).
      setTimeout(() => {
        roomAudio.unlock();
        roomAudio.ui('enter');
        syncSfxUi();
      }, FADE_MS + 80);
    };
    window.addEventListener('pointerdown', unlockFromGesture, { capture: true, passive: true });
    window.addEventListener('wheel', unlockFromGesture, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      unlockFromGesture();
      if (!e.repeat && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        toggleSfx();
      }
    }, true);

    if (window.ResizeObserver) new ResizeObserver(() => resizeCanvas()).observe(canvas);
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('hashchange', () => {
      const m = location.hash.match(/cam[=\-]?([1-5])/i);
      if (m) selectCamera(Number(m[1]) - 1);
    });
  }

  // ── boot ────────────────────────────────────────────────────────────────
  async function boot() {
    updateUIForCamera(initialIndex, false);
    roomAudio.setPlaying(true);
    syncSfxUi();
    if (coarse) {
      const hintText = dragHint.querySelector('span');
      if (hintText) hintText.innerHTML = '拖动环视 <i>·</i> 点选机位 <small>DRAG TO LOOK AROUND</small>';
    }
    bindEvents();
    try {
      if (!initGL()) {
        fail('此浏览器或此设备未启用 WebGL。请用桌面版 Edge / Chrome / Firefox 打开，并确认硬件加速已开启。');
        return;
      }
    } catch (err) {
      fail('无法初始化 3D 画布：' + (err && err.message ? err.message : err));
      return;
    }
    resizeCanvas();
    requestAnimationFrame(frame);
    const order = [initialIndex, ...Array.from({ length: N }, (_, i) => i).filter((i) => i !== initialIndex)];
    let done = 0;
    for (const i of order) {
      loaderText.textContent = `载入 360° 全景 ${done + 1} / ${N} · ${CAMERAS[i].enUpper}`;
      loaderBar.style.width = Math.round((done / N) * 100) + '%';
      try {
        const img = await loadImage(panoUrl(i));
        textures[i] = makeTexture(img);
      } catch (err) {
        const fileHint = location.protocol === 'file:'
          ? '当前是 file:// 本地打开，浏览器会阻止 WebGL 载入本地全景。请运行 start_viewer.ps1，或在本文件夹执行 python -m http.server 后用 http://127.0.0.1:8787/ 打开。'
          : '请确认 assets/panos/ 下的全景图片完整，并通过本地 HTTP 服务器访问。';
        fail(fileHint + (err && err.message ? '（' + err.message + '）' : ''));
        return;
      }
      done++;
      loaderBar.style.width = Math.round((done / N) * 100) + '%';
      // let the browser paint the progress between large uploads
      await new Promise((r) => setTimeout(r, 25));
    }
    panoA = initialIndex; panoB = initialIndex; fade = 1;
    draw();
    ready = true;
    updateHud(true);
    loaderBar.style.width = '100%';
    loaderText.textContent = '全景已就绪 · READY';
    document.documentElement.dataset.ready = '1';
    window.__LILAC_TOUR_READY__ = true;
    await new Promise((r) => setTimeout(r, 140));
    loader.classList.add('done');
    // Do not leave the invisible loader blocking pointer events after its transition.
    setTimeout(() => { if (loader.classList.contains('done')) loader.style.display = 'none'; }, 1100);
  }

  // Public state hook for QA / automated tests and deep links.
  window.LilacTour = {
    getState: () => ({
      current, camera: CAMERAS[current].slug, fade, autoOn, uiHidden, quality, ready,
      yawDeg: wrapYaw(view.yaw) / DEG, pitchDeg: view.pitch / DEG, fovDeg: view.fov,
      targetFovDeg: view.tFov, lens: CAMERAS[current].lens,
      fullscreen: !!document.fullscreenElement,
      canvas: [canvas.width, canvas.height],
      hud: { yaw: el.hudYaw.textContent, pitch: el.hudPitch.textContent, fov: el.hudFov.textContent },
      label: el.camCn.textContent, info: el.infoCn.textContent, activeCard: camCards.findIndex((c) => c.classList.contains('active')),
      audio: roomAudio.getState(),
    }),
    selectCamera, stepCamera, resetView, toggleAuto, toggleUI, zoomBy,
    get cameras() { return CAMERAS.map((c) => ({ ...c })); },
    audio: roomAudio,
  };

  boot();
})();
