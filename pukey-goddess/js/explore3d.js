/*
 * v2.2 — after-hours 3D exploration hub.
 * A dedicated WebGL room for "打烊后的万魔殿": look around by dragging the empty
 * scene / arrow keys, or lock the pointer with the ◎ 准星漫游 button and pick the
 * glowing DOM hotspots with the centre reticle. The 2D restroom variant stays 2D.
 */
(function () {
  'use strict';

  const HOTSPOT_ANCHORS = {
    painting: 'HOTSPOT_painting',
    shop: 'HOTSPOT_shop',
    gramophone: 'HOTSPOT_gramophone',
    mirror: 'HOTSPOT_mirror',
    room: 'HOTSPOT_room',
    rabbit: 'HOTSPOT_rabbit',
  };
  const W = 1600, H = 900, CX = W / 2, CY = H / 2;

  const Explore3D = {
    _started: false, _ready: false, _active: false, _running: false,
    _enabled: false, _raf: 0, _t: 0, _last: 0,
    _startedDrag: false,
    _yaw: 0, _pitch: 0, _basePitch: 0.046,
    _dirty: true, _aiming: false, _aimed: null, _activating: false, _dragging: null,
    _wantAim: false, _altHeld: false, _lockDenied: false, _aimReleaseReason: '', _lastAimRequest: 0, _modalObserver: null,
    _hotspots: [], _hotspotMap: new Map(),
    _animated: [], _pools: [], _twinkleMats: [], _spinners: [], _motes: null, _moteData: null,

    sync() {
      const screen = document.getElementById('explore-screen');
      if (!screen) return;
      this._screen = screen;
      this._enabled = !screen.classList.contains('restroom');
      if (!this._enabled) {
        screen.classList.remove('explore3d-live');
        this._clearAimHighlight();
        this._wantAim = false; this._altHeld = false; this._aimReleaseReason = '';
        if (this._aiming || document.pointerLockElement === this._canvas) this._exitAim();
        this._hotspots = []; this._hotspotMap = new Map(); this._hint = null;
        return;
      }
      this._collectHotspots();
      if (!this._started) this._init();
      if (this._ready) {
        screen.classList.add('explore3d-live');
        this._applyView();
        this._projectHotspots();
        this._updateHint();
        if (this._active) {
          this._start();
          if (this._wantAim && !this._aiming) this._tryAim('sync');
        }
      }
    },

    setActive(on) {
      this._active = !!on;
      if (!this._active) {
        this._dragging = null;
        this._wantAim = false; this._altHeld = false; this._aimReleaseReason = '';
        if (this._aiming || document.pointerLockElement === this._canvas) this._exitAim();
      } else if (this._enabled && this._ready) {
        this._start();
      }
    },

    init() { this._init(); },

    _init() {
      if (this._started) return;
      this._started = true;
      this._tick = this._tick.bind(this);
      const screen = document.getElementById('explore-screen');
      const canvas = document.getElementById('explore3d-canvas');
      if (!screen || !canvas || !window.THREE || !THREE.GLTFLoader) return;
      if (/[?&]bar3d=0(?:&|$)/.test(location.search)) return;
      this._screen = screen;
      this._canvas = canvas;
      try {
        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * 0.70);
        renderer.setSize(W, H, false);
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.16;
        renderer.shadowMap.enabled = false;
        renderer.setClearColor(0x03080c, 1);
        this._renderer = renderer;

        const scene = new THREE.Scene();
        this._scene = scene;
        const camera = new THREE.PerspectiveCamera(60, W / H, 0.08, 70);
        camera.rotation.order = 'YXZ';
        camera.position.set(0, 1.65, 0);
        camera.rotation.set(this._basePitch, 0, 0);
        this._camera = camera;

        // Keep only a whisper of cool fill; all readable pools below come from
        // local practicals. No hemisphere / directional light washes the room.
        scene.add(new THREE.AmbientLight(0x0a1722, 0.06));

        this._glowTex = this._makeGlowTexture();
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this._fail('context-lost'); }, false);
        this._bindEvents();
        const loader = new THREE.GLTFLoader();
        window.ShotGLB.load(loader, 'AFTERHOURS', 'assets/explore3d/afterhours.glb', 'assets/explore3d/afterhours.embedded.js',
          (gltf) => this._onLoaded(gltf), (err) => this._fail(err));
      } catch (err) {
        this._fail(err);
      }
    },

    _makeGlowTexture() {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const ctx = c.getContext('2d'); if (!ctx) return null;
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.12, 'rgba(255,255,255,.82)');
      g.addColorStop(0.36, 'rgba(255,255,255,.24)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; return tex;
    },

    _makeWoodTexture(base, dark, light, seed) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256;
      const ctx = c.getContext('2d'); if (!ctx) return null;
      const rnd = (i) => { const v = Math.sin(i * 12.9898 + seed * 3.1414) * 43758.5453; return v - Math.floor(v); };
      ctx.fillStyle = base; ctx.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 86; i++) {
        const y = rnd(i + seed) * 300 - 22;
        const phase = rnd(i + seed + 50) * 6.28;
        const amp = 1.5 + rnd(i + seed + 100) * 5;
        ctx.globalAlpha = .035 + rnd(i + seed + 150) * .095;
        ctx.strokeStyle = i % 3 === 0 ? light : dark;
        ctx.lineWidth = .55 + rnd(i + seed + 200) * 2.1;
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 12) {
          const py = y + Math.sin(x * .022 + phase) * amp + Math.sin(x * .061 + phase * 1.7) * amp * .35;
          if (x === 0) ctx.moveTo(x, py); else ctx.lineTo(x, py);
        }
        ctx.stroke();
      }
      for (let k = 0; k < 4; k++) {
        const kx = 50 + rnd(seed + k + 7) * 400, ky = 35 + rnd(seed + k + 27) * 185;
        ctx.globalAlpha = .13; ctx.strokeStyle = dark; ctx.lineWidth = 1;
        for (let rr = 2; rr < 7; rr++) {
          ctx.beginPath(); ctx.ellipse(kx, ky, rr * 2.4, rr * 1.05, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.encoding = THREE.sRGBEncoding;
      try { tex.anisotropy = Math.min(4, this._renderer.capabilities.getMaxAnisotropy()); } catch (_) {}
      return tex;
    },

    _makeLeatherTexture() {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const ctx = c.getContext('2d'); if (!ctx) return null;
      ctx.fillStyle = '#2a1820'; ctx.fillRect(0, 0, 256, 256);
      const rnd = (i) => { const v = Math.sin(i * 11.71 + 3.31) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; i < 1500; i++) {
        const x = rnd(i + 1) * 256, y = rnd(i + 31) * 256, r = .35 + rnd(i + 61) * 1.15;
        ctx.globalAlpha = .045 + rnd(i + 91) * .075;
        ctx.fillStyle = i % 4 === 0 ? '#ffd4dd' : '#050203';
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.encoding = THREE.sRGBEncoding;
      return tex;
    },

    _addPlanarUV(g, mode) {
      const pos = g.attributes.position; if (!pos) return;
      const arr = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        let u, v;
        if (mode === 'top') { u = x * .34; v = z * .60; }
        else if (mode === 'front') { u = x * .46; v = y * .95; }
        else if (mode === 'leather') { u = (x + z) * 1.2; v = (x - z) * 1.2; }
        else { u = (x + z) * .36; v = y * .72; }
        arr[i * 2] = u; arr[i * 2 + 1] = v;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(arr, 2));
    },

    _applyMaterialUpgrade(root) {
      const topTex = this._makeWoodTexture('#4b241c', '#190a0a', '#805038', 2);
      const warmTex = this._makeWoodTexture('#2a1b18', '#0f0809', '#4c2e24', 31);
      const darkTex = this._makeWoodTexture('#130d0e', '#070506', '#23191a', 47);
      const floorA = this._makeWoodTexture('#3a241b', '#190d0b', '#6a4634', 71);
      const floorB = this._makeWoodTexture('#2c1b16', '#120a09', '#513326', 97);
      const floorC = this._makeWoodTexture('#241511', '#0b0706', '#493025', 131);
      const leatherTex = this._makeLeatherTexture();
      const upgrades = {
        AH_BarTop: { tex: topTex, uv: 'top', bump: .018 },
        AH_BarFront: { tex: warmTex, uv: 'front', bump: .02 },
        AH_BarPanel: { tex: warmTex, uv: 'front', bump: .022 },
        AH_Wood: { tex: warmTex, uv: 'generic', bump: .016 },
        AH_WoodRed: { tex: warmTex, uv: 'generic', bump: .02 },
        AH_WoodDark: { tex: darkTex, uv: 'generic', bump: .014 },
        AH_BarLeather: { tex: leatherTex, uv: 'leather', bump: .022 },
        AH_FloorPlankA: { tex: floorA, uv: 'top', bump: .05 },
        AH_FloorPlankB: { tex: floorB, uv: 'top', bump: .05 },
        AH_FloorPlankC: { tex: floorC, uv: 'top', bump: .05 },
      };
      root.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          const cfg = m && upgrades[m.name];
          if (!cfg || !cfg.tex) continue;
          this._addPlanarUV(o.geometry, cfg.uv);
          m.map = cfg.tex; m.color.setHex(0xffffff);
          if (cfg.bump) { m.bumpMap = cfg.tex; m.bumpScale = cfg.bump; }
          m.needsUpdate = true;
        }
      });
    },

    _makeShadowTexture() {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const ctx = c.getContext('2d'); if (!ctx) return null;
      const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
      g.addColorStop(0, 'rgba(0,0,0,.78)');
      g.addColorStop(0.48, 'rgba(0,0,0,.5)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
      return new THREE.CanvasTexture(c);
    },

    _addContactShadows(scene) {
      this._shadowTex = this._makeShadowTexture();
      if (!this._shadowTex) return;
      const add = (x, z, w, d, opacity) => {
        const geo = new THREE.PlaneBufferGeometry(w, d);
        const mat = new THREE.MeshBasicMaterial({ map: this._shadowTex, transparent: true, opacity, depthWrite: false });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, .006, z);
        mesh.renderOrder = 1;
        scene.add(mesh);
      };
      add(5.3, -6.72, 4.0, 1.42, .6);
      add(4.52, -5.77, .82, .82, .5);
      add(6.02, -5.77, .82, .82, .5);
      add(3.0, -5.85, 1.32, 1.32, .46);
      add(-2.0, -6.5, 1.8, 1.8, .42);
    },

    _anchorPos(root, name) {
      const node = root.getObjectByName(name);
      if (!node) return null;
      root.updateMatrixWorld(true);
      return new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    },

    _addGlow(scene, pos, color, opacity, size) {
      if (!this._glowTex) return null;
      const mat = new THREE.SpriteMaterial({
        map: this._glowTex, color, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
      });
      const s = new THREE.Sprite(mat);
      s.position.copy(pos); s.scale.set(size, size, 1);
      s.userData.baseSize = size;
      scene.add(s);
      return s;
    },

    _addLightPool(scene, o) {
      if (!window.ShotLight || !window.ShotLight.pool) return null;
      const mesh = window.ShotLight.pool(scene, o);
      if (mesh) this._pools.push({ mesh, baseOpacity: o.opacity, speed: o.speed || 1.4, phase: o.phase || 0, amp: o.amp == null ? .05 : o.amp });
      return mesh;
    },

    _createMotes(scene) {
      const count = 42;
      const positions = new Float32Array(count * 3);
      const data = [];
      const rnd = (seed) => { const v = Math.sin(seed * 12.9898 + 4.1414) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; i < count; i++) {
        const x = (rnd(i + 1) * 2 - 1) * 6.8;
        const y = 0.5 + rnd(i + 51) * 3.9;
        const z = -7.2 + rnd(i + 101) * 11.2;
        positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
        data.push({
          x, y, z, ph: rnd(i + 151) * Math.PI * 2,
          sx: .17 + rnd(i + 201) * .2, sy: .27 + rnd(i + 251) * .35, sz: .16 + rnd(i + 301) * .22,
          ax: .06 + rnd(i + 351) * .14, ay: .06 + rnd(i + 401) * .12, az: .05 + rnd(i + 451) * .12,
        });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        map: this._glowTex, color: 0xffdca2, size: .095, sizeAttenuation: true,
        transparent: true, opacity: .32, blending: THREE.AdditiveBlending,
        depthWrite: false, alphaTest: .01,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      scene.add(pts);
      this._motes = pts; this._moteData = data;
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

    _onLoaded(gltf) {
      const scene = this._scene, root = gltf.scene;
      root.name = 'AfterHoursRoom';
      scene.add(root);
      root.updateMatrixWorld(true);

      const boost = {
        AH_Stars: 2.7, AH_MirrorStar: 2.3, AH_Bulb: 3.2, AH_Flame: 2.8, AH_Wax: 0.6,
        AH_Fairy: 1.8, AH_Ember: 2.5, AH_EmberCore: 3.4, AH_Eye: 2.4, AH_DoorGlow: 1.2,
        AH_Crystal: 1.1, AH_MirrorGlass: 0.7, AH_NightGlass: 0.8, AH_GoldHi: 0.45,
        AH_PaintingFace: 0.25, AH_BarLamp: 2.4, AH_BarGlass: 0.55, AH_BarSpirit: 0.35,
      };
      const boostFor = (name) => {
        if (boost[name] != null) return boost[name];
        if (name && name.indexOf('AH_Jar') === 0) return 1.0;
        return null;
      };
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          m.side = THREE.DoubleSide;
          if (m.transparent) m.depthWrite = false;
          const b = boostFor(m.name);
          if (b != null) m.emissiveIntensity = b;
        }
      });
      this._applyMaterialUpgrade(root);

      const twDefs = {
        AH_Stars: { speed: 1.8, phase: .4, amp: .34 },
        AH_MirrorStar: { speed: 1.5, phase: 1.1, amp: .24 },
        AH_Bulb: { speed: 2.2, phase: 2.0, amp: .14 },
        AH_Flame: { speed: 4.8, phase: .7, amp: .28 },
        AH_Fairy: { speed: 1.9, phase: .9, amp: .28 },
        AH_Crystal: { speed: 1.3, phase: 2.6, amp: .16 },
        AH_Ember: { speed: 4.4, phase: 1.3, amp: .26 },
        AH_MirrorGlass: { speed: 1.1, phase: .1, amp: .14 },
        AH_BarLamp: { speed: 2.6, phase: 1.7, amp: .13 },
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

      this._anchors = {};
      for (const name of Object.values(HOTSPOT_ANCHORS)) {
        const p = this._anchorPos(root, name);
        if (p) this._anchors[name] = p;
      }

      for (let i = 0; i < 3; i++) {
        const pos = this._anchorPos(root, 'FX_AH_LAMP_' + i);
        if (!pos) continue;
        let light = null;
        if (i === 0 || i === 1) {
          light = new THREE.PointLight(0xffb56a, 3.3, 5.4, 1.65);
          light.name = 'AH_PendantLight_' + i;
          light.position.copy(pos); light.position.y -= .18;
          scene.add(light);
        }
        const glow = this._addGlow(scene, pos, 0xffbb70, 0.68, 2.15);
        this._animated.push({ light, base: light ? 3.3 : 0, glow, baseOpacity: .68, speed: 3.0 + i * .43, phase: i * 1.4, amp: .13 });
      }
      for (const [name, color, opacity, size, speed, phase] of [
        ['FX_AH_SHELF', 0x56d7ff, 0.24, 3.4, 1.3, .4],
        ['FX_AH_MIRROR', 0x67dcff, 0.16, 2.7, 1.1, 2.1],
        ['FX_AH_FIRE', 0xff8c47, 0.62, 2.15, 5.2, 1.5],
      ]) {
        const pos = this._anchorPos(root, name); if (!pos) continue;
        const glow = this._addGlow(scene, pos, color, opacity, size);
        let light = null;
        if (name === 'FX_AH_FIRE') {
          light = new THREE.PointLight(0xff8d45, 2.2, 3.2, 1.7);
          light.name = 'AH_HearthPoint';
          light.position.copy(pos); light.position.x -= .12;
          scene.add(light);
        }
        this._animated.push({ light, base: light ? 2.2 : 0, glow, baseOpacity: opacity, speed, phase, amp: name === 'FX_AH_FIRE' ? .24 : .09 });
      }
      // cool moonlight glow outside the left-wall porthole
      const moonPos = new THREE.Vector3(-7.95, 2.68, -2.7);
      const moonGlow = this._addGlow(scene, moonPos, 0x65cfff, .2, 3.0);
      const moonLight = window.ShotLight.spot(scene, {
        name: 'AH_MoonSpot', color: 0x69d5ff, intensity: 3.6, distance: 9.0,
        angle: .62, penumbra: .95, decay: 1.3,
        position: [-7.68, 2.65, -2.7], target: [-3.0, .85, -1.9],
      });
      this._animated.push({ light: moonLight, base: moonLight ? 3.6 : 0, glow: moonGlow, baseOpacity: .2, speed: .9, phase: .3, amp: .07 });

      // The bar keeps the strongest warm pool; the console nook gets only a
      // small, quieter fill so they read as separate islands in the dark.
      const consoleLight = new THREE.PointLight(0xffb770, 2.0, 3.2, 1.8);
      consoleLight.name = 'AH_ConsolePoint';
      consoleLight.position.set(.35, 1.95, -7.55);
      scene.add(consoleLight);
      this._animated.push({ light: consoleLight, base: 2.0, glow: null, baseOpacity: 0, speed: 2.05, phase: .5, amp: .06 });

      // warm banker's lamp on the new bar counter — its own small pool of light
      const barLampPos = this._anchorPos(root, 'FX_AH_BARLAMP');
      if (barLampPos) {
        const barLight = new THREE.PointLight(0xffb461, 4.2, 4.0, 1.7);
        barLight.name = 'AH_BarLampPoint';
        barLight.position.copy(barLampPos); barLight.position.y -= .08;
        scene.add(barLight);
        const barGlow = this._addGlow(scene, barLampPos, 0xffbe6e, .62, 1.5);
        this._animated.push({ light: barLight, base: 4.2, glow: barGlow, baseOpacity: .62, speed: 3.4, phase: 1.2, amp: .12 });
      }
      for (let i = 0; i < 2; i++) {
        const p = this._anchorPos(root, 'FX_AH_SCONCE_' + i);
        if (!p) continue;
        const glow = this._addGlow(scene, p, 0xffb96b, .52, .82);
        this._animated.push({ light: null, base: 0, glow, baseOpacity: .52, speed: 4.7 + i * .62, phase: i * 2.1, amp: .18 });
      }

      // Cheap soft area-spill pools on the plank floor (additive radial decks).
      this._addLightPool(scene, { name: 'AH_PoolBar', x: 5.15, y: .032, z: -4.9, w: 3.7, d: 2.0, color: 0xffad61, opacity: .33, speed: 1.7, phase: .8, amp: .06 });
      this._addLightPool(scene, { name: 'AH_PoolConsole', x: .35, y: .032, z: -6.5, w: 2.7, d: 1.35, color: 0xffb46c, opacity: .28, speed: 2.05, phase: .5, amp: .05 });
      this._addLightPool(scene, { name: 'AH_PoolPendantL', x: -4.15, y: .032, z: -2.75, w: 3.0, d: 2.0, color: 0xffaf67, opacity: .17, speed: 1.9, phase: 1.4, amp: .06 });
      this._addLightPool(scene, { name: 'AH_PoolPendantR', x: 4.15, y: .032, z: -2.75, w: 3.0, d: 2.0, color: 0xffaf67, opacity: .17, speed: 1.9, phase: 2.1, amp: .06 });
      this._addLightPool(scene, { name: 'AH_PoolMoon', x: -5.35, y: .032, z: -2.3, w: 2.3, d: 1.7, color: 0x58c9f4, opacity: .15, speed: .9, phase: .3, amp: .05 });
      this._addLightPool(scene, { name: 'AH_PoolHearth', x: 5.65, y: .032, z: -2.55, w: 2.2, d: 1.4, color: 0xff8c48, opacity: .21, speed: 5.2, phase: 1.5, amp: .12 });
      this._addLightPool(scene, { name: 'AH_PoolSconceL', x: -1.28, y: 2.48, z: -8.17, w: 1.6, d: 1.9, vertical: true, color: 0xffb66d, opacity: .19, speed: 4.7, phase: 2.1, amp: .1 });
      this._addLightPool(scene, { name: 'AH_PoolSconceR', x: 1.98, y: 2.48, z: -8.17, w: 1.6, d: 1.9, vertical: true, color: 0xffb66d, opacity: .19, speed: 5.3, phase: 4.2, amp: .1 });

      // Animated gramophone record: all three pieces have their origin at the disc centre.
      for (const n of ['FX_DISC', 'FX_DISC_LABEL', 'FX_DISC_MARK']) {
        const o = root.getObjectByName(n); if (o) this._spinners.push(o);
      }

      this._createMotes(scene);
      this._addContactShadows(scene);
      this._loadCharacter(root);
      this._ready = true;
      this._enabled = !this._screen.classList.contains('restroom');
      if (this._enabled) {
        this._screen.classList.add('explore3d-live');
        this._applyView();
        this._projectHotspots();
        this._updateHint();
        if (this._active) {
          this._start();
          if (this._wantAim && !this._aiming) this._tryAim('ready');
        }
      }
    },

    _fail(err) {
      this._ready = false; this._running = false;
      if (this._screen) { this._screen.classList.remove('explore3d-live'); this._exitAim(); }
      if (err) console.warn('Explore3D unavailable, staying on the 2D after-hours hub:', err && err.message ? err.message : err);
    },

    _loadCharacter(root) {
      if (!window.THREE || !THREE.TextureLoader) return;
      const texLoader = new THREE.TextureLoader();
      const smileSrc = (location.protocol === 'file:' && window.__AFTERHOURS_SMILE_PNG_B64)
        ? 'data:image/png;base64,' + window.__AFTERHOURS_SMILE_PNG_B64
        : 'assets/characters/full_smile.png';
      texLoader.load(smileSrc, (tex) => {
        if (!this._scene) return;
        tex.encoding = THREE.sRGBEncoding;
        const mat = new THREE.SpriteMaterial({
          map: tex, transparent: true, alphaTest: .06, depthWrite: false, depthTest: true, color: 0xe8f0f7,
        });
        const sprite = new THREE.Sprite(mat);
        const anchor = this._anchorPos(root, 'FX_AH_HERO') || new THREE.Vector3(5.14, 1.58, -7.53);
        sprite.position.copy(anchor);
        sprite.scale.set(2.1, 3.15, 1);
        sprite.renderOrder = 2;
        this._scene.add(sprite);
        this._character = sprite;
        this._characterBaseY = anchor.y;
        const charGlow = this._addGlow(this._scene, new THREE.Vector3(anchor.x, anchor.y + .25, anchor.z - .05), 0x72cfea, .12, 2.8);
        if (charGlow) this._animated.push({ light: null, base: 0, glow: charGlow, baseOpacity: .12, speed: 1.05, phase: .6, amp: .09 });
      }, undefined, () => { console.warn('Explore3D character sprite failed to load'); });
    },

    _reduced() {
      return document.body.classList.contains('reduce-motion') ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    },

    _clampPitch() { this._pitch = Math.max(-0.78, Math.min(0.56, this._pitch)); },
    _applyView() {
      if (!this._camera) return;
      this._camera.rotation.set(this._basePitch + this._pitch, this._yaw, 0);
      this._dirty = true;
    },
    _resetView() { this._yaw = 0; this._pitch = 0; this._applyView(); },

    _collectHotspots() {
      this._hotspots = []; this._hotspotMap = new Map();
      this._clearAimHighlight();
      if (!this._screen) return;
      const list = this._screen.querySelectorAll('#explore-root [data-hotspot]');
      list.forEach((el) => {
        const id = el.dataset.hotspot;
        const anchorName = HOTSPOT_ANCHORS[id];
        if (!anchorName) return;
        let r = 105;
        try {
          const rect = el.getBoundingClientRect();
          const m = Math.max(rect.width || 0, rect.height || 0);
          if (m > 0) r = Math.max(84, Math.min(172, m * 0.56));
        } catch (_) {}
        const h = { el, id, anchorName, x: 0, y: 0, visible: false, radius: r };
        this._hotspots.push(h); this._hotspotMap.set(id, h);
        el.style.right = 'auto'; el.style.bottom = 'auto';
      });
      this._hint = this._screen.querySelector('.explore3d-hint');
      this._reticle = document.getElementById('explore3d-reticle');
    },

    _projectHotspots() {
      if (!this._ready || !this._camera) return;
      const cam = this._camera;
      cam.updateMatrixWorld();
      const dir = new THREE.Vector3();
      cam.getWorldDirection(dir);
      for (const h of this._hotspots) {
        const a = this._anchors[h.anchorName];
        if (!a) { h.visible = false; h.el.classList.add('is-offscreen'); continue; }
        const dx = a.x - cam.position.x, dy = a.y - cam.position.y, dz = a.z - cam.position.z;
        const inFront = dx * dir.x + dy * dir.y + dz * dir.z > 0.4;
        const v = a.clone().project(cam);
        const visible = inFront && v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.04 && Math.abs(v.y) < 1.07;
        h.x = (v.x * .5 + .5) * W; h.y = (-v.y * .5 + .5) * H; h.visible = visible;
        if (visible) {
          h.el.classList.remove('is-offscreen');
          h.el.style.left = h.x + 'px'; h.el.style.top = h.y + 'px';
        } else {
          h.el.classList.add('is-offscreen');
        }
      }
      this._dirty = false;
      this._updateAimTarget();
    },

    _updateAimTarget() {
      if (!this._aiming) { this._clearAimHighlight(); return; }
      let best = null, bd = Infinity;
      for (const h of this._hotspots) {
        if (!h.visible) continue;
        const d = Math.hypot(h.x - CX, h.y - CY);
        if (d < h.radius && d < bd) { best = h; bd = d; }
      }
      for (const h of this._hotspots) h.el.classList.toggle('is-aimed', h === best);
      this._aimed = best;
      if (this._reticle) this._reticle.classList.toggle('has-target', !!best);
    },

    _clearAimHighlight() {
      if (this._hotspots) for (const h of this._hotspots) h.el.classList.remove('is-aimed');
      this._aimed = null;
      if (this._reticle) this._reticle.classList.remove('has-target');
    },

    _modalOpen() {
      const root = document.getElementById('modal-root');
      return !!(root && root.childElementCount);
    },

    _updateHint() {
      if (!this._hint) return;
      if (this._aiming) {
        this._hint.textContent = '准星模式 · 移动鼠标转动视角，对准发光物件后单击或按 Enter 选取 · 按住 Alt 使用鼠标 · Esc 释放鼠标';
      } else if (this._altHeld && this._wantAim) {
        this._hint.textContent = '鼠标模式 · 点击按钮或发光物件 · 松开 Alt 回到准星模式';
      } else if (this._wantAim) {
        this._hint.textContent = '准星模式待进入 · 点击画面或「◎ 准星漫游」锁定鼠标 · 按住 Alt 可用鼠标';
      } else if (this._lockDenied) {
        this._hint.textContent = '鼠标模式 · 当前嵌入环境不允许锁定鼠标（可在「↗ 新标签页」打开）· 拖动空白处环视，或点「◎ 准星漫游」重试';
      } else {
        this._hint.textContent = '鼠标模式 · 点击「◎ 准星漫游」锁定准星 · 拖动空白处环视 · R 回正';
      }
    },

    _setAimState(on) {
      this._aiming = !!on;
      if (this._screen) this._screen.classList.toggle('is-aiming', this._aiming);
      if (!this._aiming) this._clearAimHighlight();
      this._updateHint();
    },

    _onAimDenied() {
      if (!this._wantAim && this._lockDenied) return;
      this._lastAimRequest = 0;
      this._setAimState(false);
      if (this._wantAim) { this._wantAim = false; this._lockDenied = true; }
      this._updateHint();
      console.warn('Explore3D pointer lock was refused');
    },

    _bindEvents() {
      document.addEventListener('pointerlockchange', () => {
        const locked = document.pointerLockElement === this._canvas;
        const reason = this._aimReleaseReason;
        this._aimReleaseReason = '';
        if (!locked && this._wantAim && !reason) {
          // Browser-driven unlock (usually Esc): leave default aim so the
          // cursor can be used freely; the ◎ button can re-arm it.
          this._wantAim = false;
        }
        this._setAimState(locked);
        if (locked) {
          this._wantAim = true; this._lockDenied = false;
          this._lastAimRequest = 0;
          this._dirty = true;
          if (this._active && this._enabled) this._start();
        } else if (this._active && this._enabled && this._wantAim && !this._altHeld && !this._modalOpen()) {
          this._tryAim('relock');
        }
        this._updateHint();
      });
      document.addEventListener('pointerlockerror', () => this._onAimDenied());
      document.addEventListener('mousemove', (e) => {
        if (document.pointerLockElement !== this._canvas) return;
        if (!this._aiming) return;
        this._yaw -= (e.movementX || 0) * 0.00215;
        this._pitch -= (e.movementY || 0) * 0.0018;
        this._clampPitch();
        this._applyView();
      });
      this._screen.addEventListener('pointerdown', (e) => this._onPointerDown(e));
      window.addEventListener('pointermove', (e) => this._onPointerMove(e));
      window.addEventListener('pointerup', (e) => this._onPointerUp(e));
      window.addEventListener('pointercancel', () => { this._dragging = null; });
      document.addEventListener('keydown', (e) => this._onKeyDown(e));
      document.addEventListener('keyup', (e) => this._onKeyUp(e));
      window.addEventListener('blur', () => { if (this._altHeld) { this._altHeld = false; this._updateHint(); } });
      document.addEventListener('click', (e) => this._onClickCapture(e), true);
      const modalRoot = document.getElementById('modal-root');
      if (modalRoot && window.MutationObserver) {
        this._modalObserver = new MutationObserver(() => this._onModalChange());
        this._modalObserver.observe(modalRoot, { childList: true });
      }
    },

    _onModalChange() {
      if (!this._active || !this._enabled || !this._ready) return;
      if (this._modalOpen()) {
        if (this._aiming || document.pointerLockElement === this._canvas) {
          this._aimReleaseReason = 'modal';
          this._setAimState(false);
          if (document.pointerLockElement === this._canvas) document.exitPointerLock();
        }
        this._updateHint();
        return;
      }
      if (this._wantAim && !this._altHeld) this._tryAim('modal-closed');
      this._updateHint();
    },

    _onPointerDown(e) {
      if (!this._active || !this._enabled || !this._ready || this._aiming) return;
      if (this._wantAim && !this._altHeld && !this._modalOpen()) {
        if (this._tryAim('pointerdown')) return;
      }
      if (e.button !== 0) return;
      const t = e.target;
      if (t && t.closest && t.closest('button, a, input, textarea, select, summary, [role="button"], .modal-root, #modal-root')) return;
      this._dragging = { id: e.pointerId, lx: e.clientX, ly: e.clientY, moved: 0 };
    },
    _onPointerMove(e) {
      const d = this._dragging;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.lx, dy = e.clientY - d.ly;
      d.lx = e.clientX; d.ly = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
      if (!dx && !dy) return;
      this._yaw -= dx * 0.0023;
      this._pitch -= dy * 0.002;
      this._clampPitch();
      this._applyView();
    },
    _onPointerUp(e) {
      if (this._dragging && this._dragging.id === e.pointerId) this._dragging = null;
    },

    _onKeyDown(e) {
      if (!this._active || !this._enabled || !this._ready) return;
      if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
        if (!this._altHeld) {
          this._altHeld = true;
          if (this._aiming || document.pointerLockElement === this._canvas) {
            this._aimReleaseReason = 'alt';
            this._setAimState(false);
            if (document.pointerLockElement === this._canvas) document.exitPointerLock();
          }
          this._updateHint();
        }
        e.preventDefault();
        return;
      }
      const t = e.target;
      if (t && (t.closest && t.closest('input, textarea, select, [contenteditable="true"]'))) return;
      const modal = document.getElementById('modal-root');
      if (modal && modal.childElementCount) return;
      if (e.key === 'Escape') {
        this._wantAim = false; this._altHeld = false;
        if (this._aiming || document.pointerLockElement === this._canvas) {
          this._aimReleaseReason = 'escape';
          this._setAimState(false);
          if (document.pointerLockElement === this._canvas) document.exitPointerLock();
        }
        this._updateHint();
        return;
      }
      const k = (e.key || '').toLowerCase();
      const step = e.shiftKey ? 0.11 : 0.052;
      let handled = true;
      if (k === 'arrowleft' || k === 'a') this._yaw += step;
      else if (k === 'arrowright' || k === 'd') this._yaw -= step;
      else if (k === 'arrowup' || k === 'w') this._pitch += step * .7;
      else if (k === 'arrowdown' || k === 's') this._pitch -= step * .7;
      else if (k === 'r') { this._resetView(); }
      else handled = false;
      if (handled) {
        this._clampPitch(); this._applyView(); e.preventDefault();
        return;
      }
      if (this._aiming && (e.key === 'Enter' || e.key === ' ')) {
        if (this._aimed) { e.preventDefault(); this._activateAimTarget(); }
      }
    },

    _onKeyUp(e) {
      if (!(e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) return;
      this._altHeld = false;
      this._updateHint();
      if (!this._active || !this._enabled || !this._ready) return;
      if (this._wantAim && !this._modalOpen()) this._tryAim('alt-up');
    },

    _onClickCapture(e) {
      if (!this._aiming || this._activating) return;
      if (this._aimed) {
        e.preventDefault(); e.stopPropagation();
        this._activateAimTarget();
      }
    },

    _activateAimTarget() {
      const el = this._aimed;
      if (!el) return;
      this._activating = true;
      this._aimReleaseReason = 'activate';
      this._setAimState(false);
      if (document.pointerLockElement) document.exitPointerLock();
      try { el.el.click(); } finally { this._activating = false; }
    },

    _tryAim(reason) {
      if (!this._ready || !this._enabled || !this._active || !this._wantAim) return false;
      if (document.pointerLockElement === this._canvas) return true;
      if (this._altHeld || this._modalOpen()) return false;
      const now = performance.now();
      if (now - this._lastAimRequest < 280) return false;
      this._lastAimRequest = now; this._lockDenied = false;
      try {
        const p = this._canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => this._onAimDenied());
        return true;
      } catch (_) { this._onAimDenied(); return false; }
    },

    beginDefaultAim() {
      if (!this._active || !this._enabled) return false;
      this._wantAim = true; this._lockDenied = false;
      if (!this._ready) return false;
      return this._tryAim('default');
    },

    requestAim() {
      if (!this._ready || !this._enabled || !this._active) return false;
      this._wantAim = true; this._lockDenied = false;
      return this._tryAim('button');
    },

    _exitAim() {
      this._setAimState(false);
      if (document.pointerLockElement === this._canvas) document.exitPointerLock();
    },

    _start() {
      if (!this._ready || this._running) return;
      this._running = true; this._last = performance.now();
      this._raf = requestAnimationFrame(this._tick);
    },

    _tick(now) {
      if (!this._active || !this._enabled || !this._ready) { this._running = false; return; }
      const dt = Math.min(0.05, Math.max(0, (now - this._last) / 1000));
      this._last = now; this._t += dt;
      const reduced = this._reduced(), t = this._t;
      if (this._character) {
        this._character.position.y = this._characterBaseY + (reduced ? 0 : Math.sin(t * .85) * .012);
      }
      if (!reduced) {
        for (const o of this._spinners) o.rotation.y -= dt * 1.25;
        for (const a of this._animated) {
          const wave = 0.5 + 0.5 * Math.sin(t * a.speed + a.phase) * Math.sin(t * a.speed * .61 + a.phase * .7);
          if (a.light) a.light.intensity = a.base * (1 - a.amp * .5 + a.amp * wave);
          if (a.glow) {
            a.glow.material.opacity = a.baseOpacity * (1 - a.amp * .35 + a.amp * wave * .7);
            const s = (a.glow.userData.baseSize || 1) * (1 + (wave - .5) * a.amp * .35);
            a.glow.scale.set(s, s, 1);
          }
        }
        for (const tw of this._twinkleMats) {
          const w = .5 + .5 * Math.sin(t * tw.speed + tw.phase);
          tw.mat.emissiveIntensity = tw.base * (1 + (w - .5) * (tw.amp || .2));
        }
      } else {
        for (const a of this._animated) {
          if (a.light) a.light.intensity = a.base;
          if (a.glow) { a.glow.material.opacity = a.baseOpacity; const s = a.glow.userData.baseSize || 1; a.glow.scale.set(s, s, 1); }
        }
        for (const tw of this._twinkleMats) tw.mat.emissiveIntensity = tw.base;
      }
      for (const p of this._pools) {
        const w = .5 + .5 * Math.sin(t * p.speed + p.phase);
        p.mesh.material.opacity = p.baseOpacity * (reduced ? 1 : 1 - p.amp * .35 + p.amp * w * .7);
      }
      this._updateMotes(t, reduced);
      if (this._dirty) this._projectHotspots();
      this._renderer.render(this._scene, this._camera);
      this._raf = requestAnimationFrame(this._tick);
    },
  };

  window.ShotExplore3D = Explore3D;
})();
