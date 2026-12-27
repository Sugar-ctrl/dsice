/*
 * v2.1 — Pandæmonium 3D stage.
 * Two Three.js layers sandwich the 2D Miru portrait:
 *   back WebGL canvas (room / shelves / lamps) → 2D hero + halo → front WebGL canvas (counter + candles) → DOM UI.
 * Miru is therefore really behind the bar top: her lower body is occluded by the 3D counter.
 * All game logic / text / cards stay 2D DOM. Falls back to the original 2D bar on failure.
 */
(function () {
  'use strict';

  const Bar3D = {
    _started: false,
    _ready: false,
    _active: false,
    _running: false,
    _raf: 0,
    _t: 0,
    _last: 0,
    _pointer: { x: 0, y: 0, tx: 0, ty: 0 },
    _animated: [],
    _pools: [],
    _twinkleMats: [],
    _motes: null,
    _moteData: null,
    _camBase: null,
    _lookBase: null,

    init() {
      if (this._started) return;
      this._started = true;
      if (!this._canUse()) return;
      const host = document.getElementById('bar3d-host');
      const canvas = document.getElementById('bar3d-canvas');
      const frontCanvas = document.getElementById('bar3d-front-canvas');
      if (!host || !canvas || !frontCanvas || !window.THREE || !THREE.GLTFLoader) return;

      try {
        const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
        const makeRenderer = (targetCanvas, alpha, scale) => {
          const r = new THREE.WebGLRenderer({ canvas: targetCanvas, antialias: true, alpha, powerPreference: 'high-performance' });
          // The stage is a soft painted backdrop, not pixel art: 0.9× for the
          // room and 0.7× for the foreground counter keep text crisp (DOM stays
          // native) while bringing the two-canvas 1600×900 render back to ~60fps.
          r.setPixelRatio(ratio * scale);
          r.setSize(1600, 900, false);
          r.outputEncoding = THREE.sRGBEncoding;
          r.toneMapping = THREE.ACESFilmicToneMapping;
          r.toneMappingExposure = 1.16;
          r.shadowMap.enabled = false;
          return r;
        };
        const renderer = makeRenderer(canvas, false, .9);
        renderer.setClearColor(0x040a0e, 1);
        this._renderer = renderer;
        const frontRenderer = makeRenderer(frontCanvas, true, .7);
        frontRenderer.setClearColor(0x000000, 0);
        this._frontRenderer = frontRenderer;

        const scene = new THREE.Scene();
        scene.background = null;
        this._scene = scene;

        // Matches the preview camera in tools/blender/build_bar3d.py.
        const camera = new THREE.PerspectiveCamera(37.2, 1600 / 900, 0.1, 80);
        this._camBase = new THREE.Vector3(0, 3.9, 11.0);
        this._lookBase = new THREE.Vector3(0, 3.3, -0.8);
        this._lookTarget = this._lookBase.clone();
        camera.position.copy(this._camBase);
        camera.lookAt(this._lookBase);
        this._camera = camera;

        // Only a breath of fill under the furniture. Shape now comes from local
        // practicals (bar, pendant undersides, bottle-niche accents), never a
        // hemisphere / directional wash across the whole room.
        scene.add(new THREE.AmbientLight(0x0a1822, 0.06));

        this._glowTex = this._makeGlowTexture();
        for (const cv of [canvas, frontCanvas]) {
          cv.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            this._fail('context-lost');
          }, false);
        }

        window.addEventListener('pointermove', (e) => {
          if (!this._ready || !this._active) return;
          this._pointer.tx = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth) * 2 - 1));
          this._pointer.ty = Math.max(-1, Math.min(1, (e.clientY / window.innerHeight) * 2 - 1));
        }, { passive: true });

        this._tick = this._tick.bind(this);
        const loader = new THREE.GLTFLoader();
        window.ShotGLB.load(loader, 'BAR3D', 'assets/bar3d/bar3d.glb', 'assets/bar3d/bar3d.embedded.js',
          (gltf) => this._onLoaded(gltf), (err) => this._fail(err));
      } catch (err) {
        this._fail(err);
      }
    },

    _canUse() {
      if (/[?&]bar3d=0(?:&|$)/.test(location.search)) return false;
      if (!window.WebGLRenderingContext) return false;
      try {
        const probe = document.createElement('canvas');
        return !!(probe.getContext('webgl') || probe.getContext('experimental-webgl'));
      } catch (_) { return false; }
    },

    _makeGlowTexture() {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.12, 'rgba(255,255,255,.82)');
      grd.addColorStop(0.36, 'rgba(255,255,255,.24)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    },

    _anchorPos(gltfScene, name) {
      const node = gltfScene.getObjectByName(name);
      if (!node) return null;
      gltfScene.updateMatrixWorld(true);
      return new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    },

    _addGlow(scene, pos, color, opacity, size) {
      if (!this._glowTex) return null;
      const mat = new THREE.SpriteMaterial({
        map: this._glowTex, color, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(pos);
      sprite.scale.set(size, size, 1);
      sprite.userData.baseSize = size;
      scene.add(sprite);
      return sprite;
    },

    _addLightPool(scene, o) {
      if (!window.ShotLight || !window.ShotLight.pool) return null;
      const mesh = window.ShotLight.pool(scene, o);
      if (mesh) this._pools.push({ mesh, baseOpacity: o.opacity, speed: o.speed || 1.4, phase: o.phase || 0, amp: o.amp == null ? .05 : o.amp });
      return mesh;
    },

    _createMotes(scene) {
      const count = 46;
      const positions = new Float32Array(count * 3);
      const data = [];
      const rnd = (seed) => {
        const v = Math.sin(seed * 12.9898 + 4.1414) * 43758.5453;
        return v - Math.floor(v);
      };
      for (let i = 0; i < count; i++) {
        const x = (rnd(i + 1) * 2 - 1) * 6.8;
        const y = 2.8 + rnd(i + 51) * 4.3;
        const z = -1.5 + rnd(i + 101) * 5.0;
        positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
        data.push({
          x, y, z, ph: rnd(i + 151) * Math.PI * 2,
          sx: .19 + rnd(i + 201) * .22, sy: .34 + rnd(i + 251) * .4, sz: .15 + rnd(i + 301) * .22,
          ax: .06 + rnd(i + 351) * .12, ay: .08 + rnd(i + 401) * .14, az: .04 + rnd(i + 451) * .1,
        });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        map: this._glowTex, color: 0x9be4ff, size: .11, sizeAttenuation: true,
        transparent: true, opacity: .34, blending: THREE.AdditiveBlending,
        depthWrite: false, alphaTest: .01,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      points.layers.set(0);
      scene.add(points);
      this._motes = points;
      this._moteData = data;
    },

    _updateMotes(t, reduced) {
      if (!this._motes || !this._moteData) return;
      const arr = this._motes.geometry.attributes.position.array;
      for (let i = 0; i < this._moteData.length; i++) {
        const m = this._moteData[i];
        if (reduced) { arr[i * 3] = m.x; arr[i * 3 + 1] = m.y; arr[i * 3 + 2] = m.z; continue; }
        arr[i * 3] = m.x + Math.sin(t * m.sx + m.ph) * m.ax;
        arr[i * 3 + 1] = m.y + Math.sin(t * m.sy + m.ph) * m.ay;
        arr[i * 3 + 2] = m.z + Math.cos(t * m.sz + m.ph) * m.az;
      }
      this._motes.geometry.attributes.position.needsUpdate = true;
    },

    _renderFrame() {
      const cam = this._camera, scene = this._scene;
      cam.layers.set(0);
      this._renderer.render(scene, cam);
      cam.layers.set(1);
      this._frontRenderer.render(scene, cam);
      cam.layers.set(0);
    },

    _onLoaded(gltf) {
      const scene = this._scene;
      const root = gltf.scene;
      root.name = 'PandæmoniumStage';
      scene.add(root);
      root.updateMatrixWorld(true);

      const emissiveBoost = {
        M_Stars: 2.6, M_Moon: 2.0, M_Bulb: 3.2, M_Flame: 3.0, M_FlameCore: 4.2,
        M_Niche_Line: 1.8, M_Crystal: 1.25, M_Brass_Highlight: 0.8,
      };
      const boostFor = (name) => {
        if (emissiveBoost[name] != null) return emissiveBoost[name];
        if (name && name.indexOf('M_Bottle_') === 0) return 1.0;
        if (name === 'M_Niche_Teal') return 0.5;
        if (name === 'M_Window_Glass') return 0.75;
        if (name === 'M_Wax') return 0.5;
        return null;
      };
      root.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          // Front-layer batches are the bar top/front, candlesticks and rice bowl.
          o.layers.set(o.name.indexOf('FG_') === 0 ? 1 : 0);
        }
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          m.side = THREE.DoubleSide;
          if (m.transparent) m.depthWrite = false;
          const b = boostFor(m.name);
          if (b != null) m.emissiveIntensity = b;
        }
      });

      // Subtle emissive twinkle on shared materials (stars, moon, bulbs, flames).
      const twDefs = {
        M_Stars: { speed: 1.7, phase: .4, amp: .34 },
        M_Moon: { speed: 1.05, phase: 1.2, amp: .2 },
        M_Bulb: { speed: 2.4, phase: 2.0, amp: .16 },
        M_Flame: { speed: 5.3, phase: .7, amp: .3 },
        M_FlameCore: { speed: 6.1, phase: 1.9, amp: .22 },
        M_Niche_Line: { speed: 1.1, phase: 2.4, amp: .12 },
      };
      const seen = new Set();
      root.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m && twDefs[m.name] && !seen.has(m.uuid)) {
            seen.add(m.uuid);
            this._twinkleMats.push({ mat: m, base: m.emissiveIntensity, ...twDefs[m.name] });
          }
        }
      });

      // Only the outer pendant pair carries real light: two soft cones aimed
      // down onto the counter. The inner pair stays emissive glass + halo so
      // the back wall does not get an even wash.
      for (let i = 0; i < 4; i++) {
        const pos = this._anchorPos(root, 'FX_LAMP_' + i);
        if (!pos) continue;
        let light = null;
        if (i === 0 || i === 3) {
          light = window.ShotLight.spot(scene, {
            name: 'BAR_PendantSpot_' + i, color: 0xffbf7a, intensity: 7.0,
            distance: 10.0, angle: .62, penumbra: .9, decay: 1.5,
            position: [pos.x, pos.y - .12, pos.z],
            target: [pos.x * .86, 1.1, pos.z + .55],
          });
        }
        const glow = this._addGlow(scene, pos, 0xffbd70, 0.78, 2.55);
        this._animated.push({ light, base: light ? 7.0 : 0, glow, baseOpacity: 0.78, speed: 3.1 + i * 0.37, phase: i * 1.7, amp: 0.12 });
      }
      // One dedicated warm-white stage spot on the middle of the counter. The
      // tight cone + soft penumbra lifts the bar top under the three glasses
      // (and breaks the symmetry of the two outer pendant pools).
      const centerSpot = window.ShotLight.spot(scene, {
        name: 'BAR_CenterSpot', color: 0xffd29a, intensity: 4.6,
        distance: 12.0, angle: .36, penumbra: .82, decay: 1.25,
        position: [0, 6.6, 1.35], target: [0, 2.56, 1.35],
      });
      if (centerSpot) this._animated.push({ light: centerSpot, base: 4.6, glow: null, baseOpacity: 0, speed: 1.9, phase: .7, amp: .055 });
      // Fake the soft spill of rectangular lamp undersides: additive warm decks
      // on the bar top and a barely-there glow on the foreground floor. No
      // shadow maps, no full-screen fill — just two cheap local draw calls.
      this._addLightPool(scene, { name: 'BAR_CounterPool', x: 0, y: 2.529, z: .25, w: 7.6, d: 1.7, color: 0xffb167, opacity: .34, layer: 1, speed: 1.7, phase: .8, amp: .06 });
      this._addLightPool(scene, { name: 'BAR_FrontSpill', x: 0, y: .04, z: 4.25, w: 8.4, d: 3.2, color: 0xff9d59, opacity: .12, speed: 1.25, phase: 1.3, amp: .05 });
      for (const side of ['L', 'R']) {
        const pos = this._anchorPos(root, 'FX_NICHE_' + side);
        if (!pos) continue;
        const glow = this._addGlow(scene, pos, 0x38cfea, 0.24, 4.2);
        this._animated.push({ light: null, lightBase: null, base: 0, glow, baseOpacity: 0.24, speed: 1.4, phase: side === 'L' ? 0.4 : 2.1, amp: 0.08 });
      }
      const candleNames = ['FX_CANDLE_Candle0', 'FX_CANDLE_Candle1', 'FX_CANDLE_Candle2', 'FX_CANDLE_Candle3'];
      candleNames.forEach((name, i) => {
        const pos = this._anchorPos(root, name);
        if (!pos) return;
        const glow = this._addGlow(scene, pos, 0xffa85b, 0.68, 0.72);
        if (glow) glow.layers.set(1); // foreground light is drawn above the 2D hero as well
        this._animated.push({ light: null, lightBase: null, base: 0, glow, baseOpacity: 0.68, speed: 7.1 + i * 0.63, phase: i * 2.3, amp: 0.2 });
      });

      // Lights must be visible to the front camera's layer too, otherwise the
      // foreground bar would be lit by emissive materials only.
      scene.traverse((o) => { if (o.isLight) o.layers.enable(1); });

      this._createMotes(scene);
      this._renderFrame();
      this._ready = true;
      const stage = document.getElementById('stage');
      const game = document.getElementById('game-screen');
      if (stage) stage.dataset.bar3d = 'live';
      if (game) game.classList.add('bar3d-live');
      if (this._active) this._start();
    },

    _fail(err) {
      this._ready = false;
      this._running = false;
      const stage = document.getElementById('stage');
      const game = document.getElementById('game-screen');
      if (stage) delete stage.dataset.bar3d;
      if (game) game.classList.remove('bar3d-live');
      if (err) console.warn('Bar3D unavailable, staying on the 2D stage:', err && err.message ? err.message : err);
    },

    setActive(on) {
      this._active = !!on;
      if (this._active && this._ready) this._start();
    },

    _reduced() {
      return document.body.classList.contains('reduce-motion') ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    },

    _start() {
      if (!this._ready || this._running) return;
      this._running = true;
      this._last = performance.now();
      this._raf = requestAnimationFrame(this._tick);
    },

    _tick(now) {
      if (!this._active || !this._ready) { this._running = false; return; }
      const dt = Math.min(0.05, Math.max(0, (now - this._last) / 1000));
      this._last = now; this._t += dt;
      const reduced = this._reduced();
      const t = this._t, p = this._pointer;
      if (reduced) { p.tx = 0; p.ty = 0; p.x += (0 - p.x) * Math.min(1, dt * 4); p.y += (0 - p.y) * Math.min(1, dt * 4); }
      else { p.x += (p.tx - p.x) * Math.min(1, dt * 3.2); p.y += (p.ty - p.y) * Math.min(1, dt * 3.2); }
      const cam = this._camera, base = this._camBase, look = this._lookBase;
      // Slow breathing camera drift keeps the stage alive even when the pointer rests.
      const breatheX = reduced ? 0 : Math.sin(t * .27) * .045 + Math.sin(t * .113 + 1.7) * .02;
      const breatheY = reduced ? 0 : Math.sin(t * .21 + 1.1) * .03;
      cam.position.set(base.x + p.x * 0.34 + breatheX, base.y - p.y * 0.16 + breatheY, base.z);
      this._lookTarget.set(look.x + p.x * 0.12 + breatheX * .5, look.y - p.y * 0.055 + breatheY * .5, look.z);
      cam.lookAt(this._lookTarget);
      // Miru is a 2D cutout sandwiched between the two WebGL layers. A tiny
      // opposite shift to the pointer gives her a separate depth plane without
      // touching the existing heroBreath transform animation.
      const game = this._game || (this._game = document.getElementById('game-screen'));
      if (game) {
        const hx = reduced ? 0 : -p.x * 6;
        const hy = reduced ? 0 : -p.y * 3.5;
        game.style.setProperty('--bar3d-hero-x', hx.toFixed(2) + 'px');
        game.style.setProperty('--bar3d-hero-y', hy.toFixed(2) + 'px');
      }

      for (const a of this._animated) {
        const amp = reduced ? 0 : a.amp;
        const wave = 0.5 + 0.5 * Math.sin(t * a.speed + a.phase) * Math.sin(t * a.speed * .61 + a.phase * .7);
        if (a.light) {
          a.light.intensity = a.base * (1 - amp * .5 + amp * wave);
          if (a.lightBase && !reduced) {
            a.light.position.x = a.lightBase.x + Math.sin(t * .55 + a.phase) * .05;
            a.light.position.y = a.lightBase.y + Math.sin(t * .43 + a.phase * 1.3) * .025;
          }
        }
        if (a.glow) {
          a.glow.material.opacity = a.baseOpacity * (1 - amp * .35 + amp * wave * .7);
          const size = (a.glow.userData.baseSize || 1) * (1 + (reduced ? 0 : (wave - .5) * a.amp * .35));
          a.glow.scale.set(size, size, 1);
        }
      }
      for (const tw of this._twinkleMats) {
        if (reduced) { tw.mat.emissiveIntensity = tw.base; continue; }
        const w = .5 + .5 * Math.sin(t * tw.speed + tw.phase);
        tw.mat.emissiveIntensity = tw.base * (1 + (w - .5) * (tw.amp || .2));
      }
      for (const p of this._pools) {
        const w = .5 + .5 * Math.sin(t * p.speed + p.phase);
        p.mesh.material.opacity = p.baseOpacity * (reduced ? 1 : 1 - p.amp * .35 + p.amp * w * .7);
      }
      this._updateMotes(t, reduced);
      this._renderFrame();
      this._raf = requestAnimationFrame(this._tick);
    },
  };

  window.ShotBar3D = Bar3D;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Bar3D.init());
  else Bar3D.init();
})();
