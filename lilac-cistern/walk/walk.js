/* LILAC CISTERN · CHLORINE WARD · 自由行走原型 02
 * Real-time walkable approximation of the Cycles scene.
 * three.js r160 (vendored locally) · WebGL2 · no network requests beyond localhost.
 *
 * Budget decisions taken here:
 *   - geometry: 1,000+ source meshes merged by material -> 23 draw calls, ~103k tris;
 *   - tiles: world-projected, generated 4x4 tile atlases with normal/roughness maps;
 *   - light: PMREM environment from the camera-01 360 pano + hemisphere + 9 sallow point fills
 *     and 4 cold mint gallery point fills;
 *   - water: one shared half-resolution planar-reflection pass for the three pools + gallery channels;
 *   - fog/beams: FogExp2 + 9 additive shafts + additive halos (no volumetric scattering);
 *   - performance: 3 quality presets + runtime dynamic resolution (rAF EMA, 60fps target).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createAudioEngine } from './audio.js?v=20270101-m3-10';

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;

const EYE = 1.62;
const PLAYER_R = 0.27;
const WATER_Y = -0.08;
const WADE_FLOOR = -1.15;         // runtime-rebuilt pool floor: 1.07 m of water, eye stays above water
const WADE_DEPTH = WATER_Y - WADE_FLOOR;
const GALLERY_FLOOR = -0.48;      // existing shallow gallery channel floor
const GALLERY_WALK_TOP = 0.10;    // existing raised teal mosaic walkway top
const GALLERY_WALK_EDGE = 0.655;  // walkway + its two pale border strips
const START = { x: 0.28, z: 22.20, yaw: 0.0, pitch: 0.045 };

const CFG = {
  high:     { label: 'HIGH',     dprCap: 1.35, reflection: 0.50, lights: 9, galleryLights: 4, minScale: 0.65, targetMs: 16.7 },
  balanced: { label: 'BALANCED', dprCap: 1.00, reflection: 0.35, lights: 5, galleryLights: 2, minScale: 0.60, targetMs: 16.7 },
  perf:     { label: 'PERF',     dprCap: 0.78, reflection: 0.20, lights: 0, galleryLights: 0, minScale: 0.55, targetMs: 22.0 },
};
const QUALITY_ORDER = ['high', 'balanced', 'perf'];
const PARAMS = new URLSearchParams(location.search);
const initialQuality = CFG[PARAMS.get('q')] ? PARAMS.get('q') : 'high';

const state = {
  ready: false, mode: 'title', quality: initialQuality, scale: 1.0,
  adaptOn: PARAMS.get('adapt') !== '0', lockEnabled: true, everLocked: false,
  pointerLocked: false, pointerLockedAt: 0, gpu: '', startedAt: 0,
  // Future sanity (0..100). Full sanity is the default; no UI/change yet.
  sanity: 100,
};
const player = {
  x: START.x, z: START.z, yaw: START.yaw, pitch: START.pitch, vx: 0, vz: 0,
  eyeY: EYE, floorY: 0, groundY: 0, depth: 0, inWater: false, gaitPhase: 0, wadeAcc: 0, wadeSide: 1,
};
// Body-worn camera rig (Bodycam-inspired): the aim point is player.yaw / player.pitch,
// but the camera has real inertia, chest roll, breathing drift and footfall shocks.
// The rig is visual only — movement/collision/audio all still use player.yaw exactly.
const bodycam = {
  enabled: true, fov: 64, yaw: START.yaw, pitch: START.pitch, prevYaw: START.yaw,
  roll: 0, gait: 0, stepDist: 0, impact: 0, side: 0, yawRate: 0, gaitAmp: 0,
  bobY: 0, swayX: 0, breath: 0,
};
const keys = Object.create(null);
const drag = { id: null, x: 0, y: 0, moved: false, total: 0, shootCandidate: false };
const perf = {
  ema: 16.7, last: 0, lastHudPerf: 0, lastHud: 0, adjustAt: 0, lastChange: 0,
  stats: { calls: 0, triangles: 0 }, firstFrameAt: 0,
};
const run = { active: false, startedAt: 0, elapsedMs: 0, endedAt: 0, photoCount: 0 };
// Per-run first-time guide state (not persisted; every new run shows again).
const guideState = { moved: false, camera: false, album: false, complete: false, distance: 0 };
const GUIDE_MOVE_DISTANCE = 0.5;
// M3 first-bloom state (per run, no persistence). Camera-only reveal geometry lives
// in m3RevealScene and is rendered only into camState.viewRT (never the eye view).
const m3State = {
  foundFlowers: { lotus: false, land: false },
  seenFlowers: { lotus: false, land: false }, // once seen in the LCD this run, the bloom stays visible at any later distance
  flowerFound: false, // true only after BOTH flowers have been photographed
  objective: '寻找两朵发出光芒的花', objectiveShown: false,
  pendingSuccess: null, pendingFailure: null, lastVerdict: null,
};
const m3Card = { open: false, hadLock: false };
let m3RevealScene = null, m3GlowTexture = null;
let m3FlowerVisuals = {}; // id -> { group, glow }
let m3FlowerSamplesLocal = {}; // id -> Vector3[16] (lotus petals / lily bells)
let m3FoliageStats = { groundBlades: 0, waterBlades: 0, waterLeaves: 0, fieldRadius: 24, densityMultiplier: 3.2 };
let m3FoliageMeshes = []; // rebuilt by setM3FieldRadius() — future big-map radius hook
let m3FlowerVisibility = { lotus: 0, land: 0 }; // current fade factor: 0 hidden → 1 fully visible
let m3FlowerUltraAssets = null; // { lotus, lily, meta, textures } loaded from assets/flowers
let m3FlowerSets = null; // { standard:{visuals,samples}, ultra?:{visuals,samples} }
let m3ActiveFlowerDetail = 'standard';
let m3GrassTextures = null; // original grass micro-maps (extreme layer only)
let m3DuckweedTextures = null; // cool-sage wet duckweed maps (all grass tiers)
let m3TurfRecords = []; // continuous 8m core turf sampling, shared by standard/extreme
let m3StdTurfMesh = null; // lightweight standard turf InstancedMesh
let m3TurfRadius = 8; // actual core radius (capped when field radius is smaller)
let m3StdGroundMesh = null; // standard ground blade InstancedMesh
let m3ExtremeGrassBuilt = false;
let m3ExtremeGrassMeshes = [];
let m3ExtremeStats = null;
const m3GrassWindU = { time: { value: 0 } };
// Camera-only reveal scene only renders once the camera is raised past this progress.
const M3_REVEAL_MIN_PROGRESS = 0.001;
const M3_FLOWER_SAMPLES_THRESHOLD = 2 / 3;
const M3_FLOWER_HEIGHT_MIN = 0.035; // lotus reference: fraction of frame height at the capture view; 3.5% gives ~8m walking distance
const M3_LAND_FLOWER_HEIGHT_MIN = 0.018; // user 2027-01-01 21:30: lily now 1.1× (from 1.5×); its angular-size gate scales with the actual blossom (8m ≈2.1%, same ~8m allowance)
const M3_FLOWER_POS = new THREE.Vector3(7.89, WATER_Y + 0.02, 15.0); // ninth→tenth round: right of spawn in the EAST pool; 37.1m from the north lily (was 13.7m)
const M3_LAND_FLOWER_POS = new THREE.Vector3(0.0, 0.015, -21.25); // north platform, opposite end from the old west-walk spot
const M3_FLOWER_IDS = ['lotus', 'land']; // both must be photographed (any order) for M3 completion
let M3_FIELD_RADIUS = 24; // BOTH blooms share this circular radius; change at runtime via setM3FieldRadius() (reserved big-map hook)
const M3_FIELD_DENSITY_MULT = 3.2; // both the near max and far min density are scaled >=3x vs the previous field
const M3_VISIBLE_RADIUS = 10.0; // both blooms only begin to appear in the LCD within 10m (unseen)
const M3_VISIBLE_FADE = 1.5; // soft fade: 0 at 10m → 1 at 8.5m
const M3_VISIBLE_PHOTO_MIN = 0.85; // must be at least this revealed to accept a photo
const M3_VISIBLE_SEEN_MIN = 0.5; // in the LCD and at least half-revealed ⇒ permanently seen this run
const m3Raycaster = new THREE.Raycaster();
const m3RayDir = new THREE.Vector3(), m3TmpA = new THREE.Vector3(), m3TmpB = new THREE.Vector3();
let m3NoticeTimer = 0;

// ── fixed architectural coordinates (three.js: x = Blender x, y = Blender z, z = -Blender y)
const PIER_X = [-10.23, -5.55, -3.14, 3.14, 5.55, 10.23];
const PIER_Z = [20, 16, 12, 8, 4, 0, -4, -8, -12, -16, -20];
const WELLS_CENTRAL = [14, 6, -2, -10, -18];           // z for x=0 central wells
const WELLS_SIDE = [{ x: -7.89, z: 10 }, { x: -7.89, z: -6 }, { x: 7.89, z: 6 }, { x: 7.89, z: -10 }];
const STRIP_X = [-11.275, -4.345, 4.345, 11.275];
const STRIP_Z = [18, 14, 10, 6, 2, -2, -6, -10, -14, -18];
const POOLS = [
  { x: 0, z: 0, hw: 2.3, hd: 19.5 },       // central pool, half-width / half-depth in z
  { x: -7.89, z: 0, hw: 1.5, hd: 16.5 },   // west
  { x: 7.89, z: 0, hw: 1.5, hd: 16.5 },    // east
];
// flooded service gallery beyond the north portal (Blender y 28.45..51.6 -> z -28.45..-51.6)
const GALLERY = { z0: -51.60, z1: -28.45, x: 4.0, pierX: 2.25, walkHalf: 0.63 };
const GALLERY_PIERS_Z = [-31.8, -35.8, -39.8, -43.8, -47.8];

// ── DOM ───────────────────────────────────────────────────────────────────
const canvas = $('#scene');
const loader = $('#loader');
const loaderBar = $('#loaderBar');
const loaderText = $('#loaderText');
const intro = $('#intro');
const pauseScreen = $('#pauseScreen');
const summaryScreen = $('#summaryScreen');
const enterBtn = $('#enterBtn');
const enterLabel = $('#enterLabel');
const introKicker = $('#introKicker');
const introTitle = $('#introTitle');
const resumeBtn = $('#resumeBtn');
const restartBtn = $('#restartBtn');
const titleBtn = $('#titleBtn');
const endBtn = $('#endBtn');
const summaryRestartBtn = $('#summaryRestartBtn');
const summaryTitleBtn = $('#summaryTitleBtn');
const summaryTime = $('#summaryTime');
const summaryTimeInline = $('#summaryTimeInline');
const summaryPhotos = $('#summaryPhotos');
const summaryStatus = $('#summaryStatus');
const pauseTimecode = $('#pauseTimecode');
const diagDetails = $('#diagDetails');
const visualScreen = $('#visualScreen');
const visualSettingsBtn = $('#visualSettingsBtn');
const visualBackBtn = $('#visualBackBtn');
const visualResetBtn = $('#visualResetBtn');
const visualAdapt = $('#visualAdapt');
const visualAdaptText = $('#visualAdaptText');
const visualStatus = $('#visualStatus');
const visualScroll = $('#visualScroll');
const visualRangeEls = Array.from(document.querySelectorAll('#visualScreen input[type=range][data-key]'));
const settingsTabButtons = Array.from(document.querySelectorAll('.settings-tab[data-settings-tab]'));
const settingsPanels = Array.from(document.querySelectorAll('.settings-panel[data-settings-panel]'));
const gameRaiseModeButtons = Array.from(document.querySelectorAll('#settingsPanelGame [data-raise-mode]'));
const gameSprintModeButtons = Array.from(document.querySelectorAll('#settingsPanelGame [data-sprint-mode]'));
const gameSensRange = $('#gameSensRange'), gameSensOut = $('#gameSensOut');
const gameInvertY = $('#gameInvertY'), gameInvertYText = $('#gameInvertYText');
const gameResetBtn = $('#gameResetBtn'), gameSaveNote = $('#gameSaveNote');
const keyBindList = $('#keyBindList'), keyBindMessage = $('#keyBindMessage'), keyResetBtn = $('#keyResetBtn'), keyBindCount = $('#keyBindCount');
const albumCloseKey = $('#albumCloseKey'), albumHint = $('#albumHint');
const cameraFinder = $('#cameraFinder');
const vfCount = $('#vfCount');
const bodycamLens = document.querySelector('.bodycam-lens');
const playGuide = $('#playGuide');
const skipGuideChk = $('#skipGuideChk');
const guideSegEls = {};
if (playGuide) for (const el of playGuide.querySelectorAll('.guide-seg')) guideSegEls[el.dataset.guide] = el;
const guideMoveKeys = $('#guideMoveKeys'), guideCameraKey = $('#guideCameraKey'), guideCameraVerb = $('#guideCameraVerb');
const guideShutterKey = $('#guideShutterKey'), guideAlbumKey = $('#guideAlbumKey');
const flowerFeedbackButtons = Array.from(document.querySelectorAll('[data-flower-feedback]'));
const flowerDetailButtons = Array.from(document.querySelectorAll('[data-flower-detail]'));
const grassDetailButtons = Array.from(document.querySelectorAll('[data-grass-detail]'));
const m3Notice = $('#m3Notice');
const m3CardScreen = $('#m3CardScreen'), m3CardImage = $('#m3CardImage'), m3CardMeta = $('#m3CardMeta'), m3CardTitle = $('#m3CardTitle'), m3CardSub = $('#m3CardSub'), m3CardCloseBtn = $('#m3CardCloseBtn');
const albumScreen = $('#albumScreen'), albumGrid = $('#albumGrid'), albumEmpty = $('#albumEmpty');
const albumCountLabel = $('#albumCountLabel'), albumPageLabel = $('#albumPageLabel');
const albumFocusInfo = $('#albumFocusInfo'), albumPrevBtn = $('#albumPrevBtn'), albumNextBtn = $('#albumNextBtn');
const albumDownloadBtn = $('#albumDownloadBtn'), albumCloseBtn = $('#albumCloseBtn'), albumToast = $('#albumToast');
const errorPanel = $('#errorPanel');
const errorText = $('#errorText');
const fpsReadout = $('#fpsReadout');
const scaleReadout = $('#scaleReadout');
const resReadout = $('#resReadout');
const zoneReadout = $('#zoneReadout');
const coordReadout = $('#coordReadout');
const headingReadout = $('#headingReadout');
const qualityReadout = $('#qualityReadout');
const qualityButtons = Array.from(document.querySelectorAll('.quality-switch button'));
const audioToggle = $('#audioToggle');
const audioLabel = $('#audioLabel');
const echoReadout = $('#echoReadout');
const wadeReadout = $('#wadeReadout');
const audio = createAudioEngine();

// ── three.js globals ───────────────────────────────────────────────────────
let renderer, scene, camera, gltf, envRT = null;
let MATS = {};
let tileTex = {};
const waterGroup = new THREE.Group();
const beamsGroup = new THREE.Group();
const glowGroup = new THREE.Group();
let waterMeshes = [];
let waterMat = null;
let waterMats = [];
let wadingFloorMesh = null;
let waterClock = 0;
const rippleStats = { spawned: 0, last: null };
// Ripple v3: 8 slots keep every step alive through its tail (deep-water steps are
// ~0.96 s apart, shallow gallery steps ~0.52 s, fast running ~0.46 s), a smooth
// fade-to-zero prevents pop-out, the front travels at 1.55 m/s (was 0.48), and each
// step carries its movement direction + a per-step lobe phase. A continuous analytic
// wake (V arms + churned centre + small bow wave) carries the feeling of moving water.
const RIPPLE_SLOTS = 8;
const RIPPLE_LIFE = 3.4;
const RIPPLE_FADE = 1.05;
const RIPPLE_SPEED = 1.55;
const RIPPLE_DECAY = 0.52;
const RIPPLE_BAND0 = 0.065;
const RIPPLE_BAND_GROWTH = 0.16;
const wake = { x: 0, z: 0, dx: 0, dz: -1, strength: 0 };
// Reused scratch vectors for the per-frame planar-reflection setup. Previously this
// function allocated 8 Vector3s every frame (≈480/s) — needless GC pressure that could
// surface as periodic hitches while looking around.
const reflScratch = {
  v: new THREE.Vector3(), upW: new THREE.Vector3(), mp: new THREE.Vector3(),
  md: new THREE.Vector3(), mu: new THREE.Vector3(), target: new THREE.Vector3(),
};
let pendingResolution = false;
let resolutionApplies = 0;
let reflectionFrame = 0;
let reflCam = null, reflRT = null, waterClipPlane = null;
let lensRT = null, lensScene = null, lensCam = null, lensMat = null;
const lensPrev = { yaw: 0, pitch: 0, blurX: 0, blurY: 0 };
const VISUAL_DEFAULTS = Object.freeze({
  quality: 'high', adapt: true, blur: 0.22, distort: 0.085, chroma: 0.0018,
  vignette: 0.30, grain: 0.012, exposure: 0.94, fov: 64, shake: 1.0,
  flowerDetail: 'standard', grassDetail: 'standard',
});
const VISUAL_RANGES = {
  blur: [0, 0.55], distort: [0, 0.17], chroma: [0, 0.0036], vignette: [0, 0.60],
  grain: [0, 0.036], exposure: [0.70, 1.20], fov: [50, 85], shake: [0, 1.5],
};
const VISUAL_STORAGE_KEY = 'lilacCistern.visual.v1';
const visualCfg = { ...VISUAL_DEFAULTS };
// Gameplay interaction settings + custom bindings (local only, like visual settings).
const GAMEPLAY_DEFAULTS = Object.freeze({ raiseMode: 'hold', sprintMode: 'hold', sensitivity: 1, invertY: false, flowerFeedback: 'toast', skipGuide: false });
const gameplayCfg = { ...GAMEPLAY_DEFAULTS };
const gameplayInputState = { runToggled: false };
const GAMEPLAY_STORAGE_KEY = 'lilacCistern.gameplay.v1';
const BINDINGS_STORAGE_KEY = 'lilacCistern.bindings.v1';
const ACTION_DEFS = Object.freeze([
  { id: 'forward', label: '前进', desc: '向前行走', group: '移动', defaultCode: 'KeyW' },
  { id: 'back', label: '后退', desc: '向后行走', group: '移动', defaultCode: 'KeyS' },
  { id: 'left', label: '左移', desc: '向左平移', group: '移动', defaultCode: 'KeyA' },
  { id: 'right', label: '右移', desc: '向右平移', group: '移动', defaultCode: 'KeyD' },
  { id: 'run', label: '奔跑', desc: '快走（按住 / 切换）', group: '移动', defaultCode: 'ShiftLeft' },
  { id: 'camera', label: '举起相机', desc: '根据举镜模式举起 / 放下', group: '相机', defaultCode: 'Mouse2' },
  { id: 'shutter', label: '快门', desc: '拍摄照片', group: '相机', defaultCode: 'Mouse0' },
  { id: 'album', label: '相册', desc: '举镜时打开；相册内关闭', group: '系统', defaultCode: 'KeyP' },
  { id: 'mute', label: '静音', desc: '静音 / 恢复全部音效', group: '系统', defaultCode: 'KeyM' },
]);
const actionById = Object.fromEntries(ACTION_DEFS.map((a) => [a.id, a]));
const ACTION_DEFAULT_BINDINGS = Object.freeze(Object.fromEntries(ACTION_DEFS.map((a) => [a.id, a.defaultCode])));
const bindings = { ...ACTION_DEFAULT_BINDINGS };
let settingsTab = 'visual';
let keyCapture = null; // { actionId } while listening for the next keyboard key / mouse button
const KEY_LABELS = Object.freeze({
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: '空格', Enter: 'Enter', NumpadEnter: '小键盘 Enter',
  ShiftLeft: '左 Shift', ShiftRight: '右 Shift', ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl', AltLeft: '左 Alt', AltRight: '右 Alt',
  Escape: 'Esc', Backspace: 'Backspace', Tab: 'Tab', CapsLock: 'CapsLock', PageUp: 'PageUp', PageDown: 'PageDown', Home: 'Home', End: 'End',
  Insert: 'Insert', Delete: 'Delete', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`', Mouse0: '鼠标左键', Mouse1: '鼠标中键', Mouse2: '鼠标右键',
});
function keyLabelForCode(code) {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return '小键盘 ' + code.slice(6);
  return KEY_LABELS[code] || code;
}
function actionForCode(code) {
  for (const a of ACTION_DEFS) if (bindings[a.id] === code) return a;
  return null;
}
function isActionHeld(id) { return !!keys[bindings[id]]; }
function currentRaiseMode() { return gameplayCfg.raiseMode; }

// Mouse-look spike guard. A single corrupt/oversized movementX/Y (pointer-lock
// acquisition, browser relock glitch, pointer capture jump) used to rotate the
// view by an arbitrary angle in one event. Drop extreme spikes and cap the
// normal per-event delta; also ignore the short pointer-lock settle window.
const LOOK_GUARD = Object.freeze({ maxEventPx: 60, dropSpikePx: 300, lockSettleMs: 120 });
function applyLookDeltaPx(dx, dy, scale) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
  if (Math.abs(dx) > LOOK_GUARD.dropSpikePx || Math.abs(dy) > LOOK_GUARD.dropSpikePx) return false;
  const cx = clamp(dx, -LOOK_GUARD.maxEventPx, LOOK_GUARD.maxEventPx);
  const cy = clamp(dy, -LOOK_GUARD.maxEventPx, LOOK_GUARD.maxEventPx);
  const pitchSign = gameplayCfg.invertY ? -1 : 1;
  player.yaw -= cx * scale;
  player.pitch = clamp(player.pitch - cy * scale * pitchSign, -72 * DEG, 72 * DEG);
  return true;
}

const lensCfg = { enabled: true, distort: 0.085, chroma: 0.0018, vignette: 0.30, grain: 0.012, blur: 0.22, exposure: 0.94 };
// M2 handheld digital camera viewmodel / live-view / shutter state.
const CAMERA_FOV_RATIO = 50 / 64;         // raised framing narrows the base FOV to ~78%
const CAMERA_SHUTTER_BLACKOUT = 150;      // ms blackout while the two curtains move
const CAMERA_REVIEW_MS = 600;             // ms instant review of the just-taken photo
const camState = {
  ready: false, root: null, viewScene: null, viewCamera: null,
  screenMesh: null, screenMat: null, viewRT: null,
  screenCenter: null, screenSize: null, asset: null,
  progress: 0, vel: 0, wantRaised: false, captureQueued: false,
  shutterAt: -1e9, reviewUntil: -1e9,
  reviewTexture: null, photos: [], lastPhoto: null,
};
// Photo album playback: opened with P only while the camera is raised. Photos are
// the current run's in-memory camState.photos (no persistence across reload).
const albumState = {
  open: false, page: 0, focus: 0, hadLock: false,
  dirHandle: null, dirName: '', saving: false, toastTimer: 0,
};
const textureMatrix = new THREE.Matrix4();
let wellLights = [];
let galleryLights = [];
let hemiLight = null, keyLight = null;
let glowTex = null;

// ── collision world (2D AABB, XZ plane; X = Blender X, Z = −Blender Y) ─────
const COLLIDERS = [];
function box(x0, x1, z0, z1) {
  COLLIDERS.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
}
function buildColliders() {
  // Pool basins are now walk-in wading zones (the basin colliders were removed).
  // Their new shallow floors, steps and corridor walkway are handled by groundHeightAt().
  // 66 square plinth footprints
  for (const x of PIER_X) for (const z of PIER_Z) box(x - 0.32, x + 0.32, z - 0.32, z + 0.32);
  // enclosing side walls
  box(-13.0, -12.0, -30, 30); box(12.0, 13.0, -30, 30);
  // end walls with a 2.5 m portal gap in the middle
  for (const s of [-1, 1]) {
    box(-12.0, -1.25, s * 23.2, s * 23.7); box(1.25, 12.0, s * 23.2, s * 23.7);
    // tunnel cheek walls; only the south tunnel has a closed back wall
    box(-1.70, -1.25, s * 23.2, s * 28.25); box(1.25, 1.70, s * 23.2, s * 28.25);
    if (s === 1) box(-1.70, 1.70, s * 27.95, s * 28.30);
  }
  // flooded gallery shell: south wall wings around the 2.5 m portal, side walls, closed end
  box(-4.30, -1.25, -28.45, -28.19); box(1.25, 4.30, -28.45, -28.19);
  box(-4.30, -4.00, -51.90, -28.19); box(4.00, 4.30, -51.90, -28.19);
  box(-4.30, 4.30, -51.90, -51.60);
  // gallery piers stand in the shallow water as solid square AABBs
  for (const z of GALLERY_PIERS_Z) {
    for (const x of [-GALLERY.pierX, GALLERY.pierX]) box(x - 0.20, x + 0.20, z - 0.20, z + 0.20);
  }
}

function poolAt(x, z) {
  for (const p of POOLS) {
    if (Math.abs(x - p.x) <= p.hw + 0.01 && Math.abs(z - p.z) <= p.hd + 0.01) return p;
  }
  return null;
}

// Walkable top surface height (three.js metres). Deck = 0, pool floors = WADE_FLOOR,
// central south steps descend in six 0.19 m risers, gallery walkway = +0.10, channels = −0.48.
function groundHeightAt(x, z) {
  const p = poolAt(x, z);
  if (p) {
    if (p === POOLS[0] && z > 16.5) {
      const i = clamp(Math.ceil((19.5 - z) / 0.5), 1, 6);
      return Math.max(WADE_FLOOR, -0.19 * i);
    }
    return WADE_FLOOR;
  }
  if (z < GALLERY.z1 && z > GALLERY.z0 && Math.abs(x) < GALLERY.x - 0.02) {
    return Math.abs(x) <= GALLERY_WALK_EDGE ? GALLERY_WALK_TOP : GALLERY_FLOOR;
  }
  return 0;
}
function waterDepthAt(x, z) {
  return Math.max(0, WATER_Y - groundHeightAt(x, z));
}

function hitsCollider(x, z) {
  for (let i = 0; i < COLLIDERS.length; i++) {
    const b = COLLIDERS[i];
    if (x > b.x0 - PLAYER_R && x < b.x1 + PLAYER_R && z > b.z0 - PLAYER_R && z < b.z1 + PLAYER_R) return b;
  }
  return null;
}
function moveWithCollisions(dx, dz) {
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.055));
  const sx = dx / steps, sz = dz / steps;
  let blocked = false;
  for (let i = 0; i < steps; i++) {
    const nx = player.x + sx;
    if (!hitsCollider(nx, player.z)) player.x = nx; else { player.vx = 0; blocked = true; }
    const nz = player.z + sz;
    if (!hitsCollider(player.x, nz)) player.z = nz; else { player.vz = 0; blocked = true; }
  }
  return blocked;
}

function zoneName(x, z) {
  const inPool = poolAt(x, z);
  if (inPool) return inPool === POOLS[0] ? '中央池 · CENTRAL POOL' : (x < 0 ? '西池 · WEST POOL' : '东池 · EAST POOL');
  if (z < -28.30) return '漫水支廊 · FLOODED GALLERY';
  if (z > 23.25) return '南端暗门 · SOUTH PORTAL';
  if (z < -23.25) return '北端暗门 · NORTH PORTAL';
  if (z > 19.2) return '南端台地 · SOUTH LANDING';
  if (z < -19.2) return '北端平台 · NORTH DECK';
  if (Math.abs(x) > 10.45) return '外廊 · OUTER AISLE';
  if (x > -5.4 && x < -3.3) return '西中廊 · WEST WALK';
  if (x > 3.3 && x < 5.4) return '东中廊 · EAST WALK';
  return '池岸 · POOL DECK';
}
function surfaceAt(x, z) {
  // 4 footstep materials. Any submerged walkable ground (pool floor / steps / gallery
  // channels) is wade; the raised gallery walkway stays mosaic and dry decks stay tile.
  if (waterDepthAt(x, z) > 0.035) return 'wade';
  if (z < GALLERY.z1 + 0.03) return 'mosaic';
  if (z > 23.25 || z < -23.25) return 'tunnel';
  return 'tile';
}

// ── loader helpers ────────────────────────────────────────────────────────
function setLoader(pct, text) {
  loaderBar.style.width = pct + '%';
  if (text) loaderText.textContent = text;
}
function showError(err) {
  loader.classList.add('done');
  errorPanel.hidden = false;
  errorText.textContent = (location.protocol === 'file:'
    ? '请通过本地 HTTP 服务器打开（在 web 目录运行 python -m http.server 8787，然后访问 http://127.0.0.1:8787/walk/）。'
    : '请确认 assets/ 与 vendor/ 下的文件完整，并使用支持 WebGL2 的桌面浏览器。') +
    (err && err.message ? ' ［' + err.message + '］' : '');
  console.error('[WALK]', err);
  document.documentElement.dataset.walkReady = 'error';
  window.__LILAC_WALK_READY__ = 'error';
}

// ── renderer ──────────────────────────────────────────────────────────────
function initRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: false, depth: true, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.autoClear = true;
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x09110f, 1);
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    state.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch (e) { state.gpu = 'unknown'; }

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x09110f);
  scene.fog = new THREE.FogExp2(0x63756f, 0.0210);

  camera = new THREE.PerspectiveCamera(bodycam.fov, 1, 0.05, 90);
  camera.rotation.order = 'YXZ';
  camera.position.set(player.x, player.eyeY, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);

  waterClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1000);
  renderer.clippingPlanes = [waterClipPlane];
  renderer.localClippingEnabled = false;

  reflCam = new THREE.PerspectiveCamera(bodycam.fov, 1, 0.05, 90);
  reflRT = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
  });
  reflRT.texture.generateMipmaps = false;
  reflRT.texture.colorSpace = THREE.NoColorSpace;
  scene.add(waterGroup);
  scene.add(beamsGroup);
  scene.add(glowGroup);
  waterGroup.renderOrder = 1;
  glowGroup.renderOrder = 2;
  beamsGroup.renderOrder = 3;
  buildColliders();
  setupLensPost();
}

function loadTexture(tl, path, colorSpace) {
  return tl.loadAsync(path).then((t) => {
    t.colorSpace = colorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  });
}

async function loadAssets() {
  const tl = new THREE.TextureLoader();
  const fams = ['lilac', 'butter', 'ice', 'teal', 'niche', 'rose', 'pool', 'gallery'];
  setLoader(8, '生成世界投影方砖 · generated tile atlases');
  const jobs = [];
  for (const fam of fams) {
    tileTex[fam] = {};
    jobs.push(loadTexture(tl, `assets/textures/tile_${fam}_albedo.jpg`, THREE.SRGBColorSpace)
      .then((t) => { tileTex[fam].albedo = t; }));
    jobs.push(loadTexture(tl, `assets/textures/tile_${fam}_normal.png`, THREE.NoColorSpace)
      .then((t) => { tileTex[fam].normal = t; }));
    jobs.push(loadTexture(tl, `assets/textures/tile_${fam}_rough.jpg`, THREE.NoColorSpace)
      .then((t) => { tileTex[fam].rough = t; }));
  }
  tileTex.misc = {};
  const extraMaps = [
    ['steelAlbedo', 'assets/textures/metal_steel_albedo.jpg', THREE.SRGBColorSpace],
    ['steelNormal', 'assets/textures/metal_steel_normal.png', THREE.NoColorSpace],
    ['steelRough', 'assets/textures/metal_steel_rough.png', THREE.NoColorSpace],
    ['paintNormal', 'assets/textures/paint_normal.png', THREE.NoColorSpace],
    ['paintRough', 'assets/textures/paint_rough.png', THREE.NoColorSpace],
    ['mottle', 'assets/textures/emit_frost_mottle.jpg', THREE.SRGBColorSpace],
  ];
  for (const [key, path, cs] of extraMaps) {
    jobs.push(loadTexture(tl, path, cs).then((t) => { tileTex.misc[key] = t; }));
  }
  jobs.push(loadTexture(tl, 'assets/textures/water_normal.png', THREE.NoColorSpace)
    .then((t) => { tileTex.waterNormal = t; }));
  jobs.push(loadTexture(tl, 'assets/textures/pool_caustic.jpg', THREE.SRGBColorSpace)
    .then((t) => { tileTex.caustic = t; }));
  await Promise.all(jobs);
  setLoader(34, '载入 23 个合并材质块 · one GLB');
  const gl = new GLTFLoader();
  gltf = await gl.loadAsync('assets/walk_scene.glb');
  setLoader(72, '载入手持数码相机 · CC0 LOD0 减面模型');
  const camGltf = await gl.loadAsync('assets/camera/digital_camera_opt.glb');

  // M3 ultra flowers (user 2027-01-01): original Blender high-poly meshes + procedural
  // micro-surface maps.  Loading failure must never break the game: the standard
  // procedural flower set remains available and becomes the effective fallback.
  setLoader(75, '载入 Blender 原创高精度双花 · ultra GLB + PBR maps');
  try {
    const [ultraLotus, ultraLily] = await Promise.all([
      gl.loadAsync('assets/flowers/lotus_ultra.glb'), gl.loadAsync('assets/flowers/lily_ultra.glb'),
    ]);
    const meta = await fetch('assets/flowers/flower_ultra_meta.json').then((r) => r.json());
    const texFiles = {
      lotusAlbedo: ['lotus_petal_albedo.png', THREE.SRGBColorSpace], lotusNormal: ['lotus_petal_normal.png', THREE.NoColorSpace],
      lilyAlbedo: ['lily_bell_albedo.png', THREE.SRGBColorSpace], lilyNormal: ['lily_bell_normal.png', THREE.NoColorSpace],
      leafAlbedo: ['leaf_albedo.png', THREE.SRGBColorSpace], leafNormal: ['leaf_normal.png', THREE.NoColorSpace],
    };
    const textures = {};
    await Promise.all(Object.entries(texFiles).map(async ([key, [file, cs]]) => {
      const t = await loadTexture(tl, 'assets/flowers/' + file, cs);
      t.flipY = false; t.needsUpdate = true; textures[key] = t;
    }));
    m3FlowerUltraAssets = { lotus: ultraLotus.scene, lily: ultraLily.scene, meta, textures };
  } catch (err) {
    console.warn('[M3] ultra flowers unavailable — standard procedural flowers remain', err);
    m3FlowerUltraAssets = null;
  }
  // Grass micro-maps are tiny and independent of the flower ultra set. The heavy
  // extreme grass geometry itself is NOT built here — it is lazy on first opt-in.
  try {
    const ga = await loadTexture(tl, 'assets/flowers/grass_blade_albedo.png', THREE.SRGBColorSpace);
    const gn = await loadTexture(tl, 'assets/flowers/grass_blade_normal.png', THREE.NoColorSpace);
    ga.flipY = false; gn.flipY = false; ga.needsUpdate = true; gn.needsUpdate = true;
    m3GrassTextures = { albedo: ga, normal: gn };
  } catch (err) {
    console.warn('[M3] extreme grass maps unavailable — standard grass only', err);
    m3GrassTextures = null;
  }
  try {
    const da = await loadTexture(tl, 'assets/flowers/duckweed_albedo.png', THREE.SRGBColorSpace);
    const dn = await loadTexture(tl, 'assets/flowers/duckweed_normal.png', THREE.NoColorSpace);
    da.flipY = false; dn.flipY = false; da.needsUpdate = true; dn.needsUpdate = true;
    m3DuckweedTextures = { albedo: da, normal: dn };
  } catch (err) {
    console.warn('[M3] duckweed maps unavailable — flat fallback material remains', err);
    m3DuckweedTextures = null;
  }

  setLoader(63, '从漫水支廊全景生成环境光探针 · PMREM environment');
  const envTex = await tl.loadAsync('../assets/panos/cam04_4k.jpg');
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  envRT = pmrem.fromEquirectangular(envTex);
  scene.environment = envRT.texture;
  envTex.dispose();
  pmrem.dispose();
  setupCameraViewmodel(camGltf);
}

// ── M3 · first bloom — procedural camera-only flower + golden pollen clues ──
function makeM3PetalGeometry(length, width, curve) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(width * 0.55, length * 0.14, width * 0.95, length * 0.56, 0, length);
  sh.bezierCurveTo(-width * 0.95, length * 0.56, -width * 0.55, length * 0.14, 0, 0);
  const g = new THREE.ShapeGeometry(sh, 14);
  g.rotateX(-Math.PI / 2); // root at origin, tip toward local -Z, face up
  const pos = g.attributes.position, colors = [];
  for (let i = 0; i < pos.count; i++) {
    const t = clamp(-pos.getZ(i) / length, 0, 1);
    pos.setY(i, pos.getY(i) + curve * length * t * t);
    colors.push(0.78 + 0.50 * t, 0.76 + 0.46 * t, 0.70 + 0.42 * t);
  }
  pos.needsUpdate = true;
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeBoundingSphere();
  return g;
}
function makeM3GlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, 'rgba(255,249,225,0.9)');
  g.addColorStop(0.42, 'rgba(255,232,168,0.34)');
  g.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
function m3RandFactory(seed) {
  let x = seed >>> 0;
  return function () { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
}
function m3FootprintHit(x, z, pad = 0) {
  for (let i = 0; i < COLLIDERS.length; i++) {
    const b = COLLIDERS[i];
    if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return true;
  }
  return false;
}
// A unit-height bent grass blade (base at y=0, tip at y=1) with a dark-root → pale-tip vertex gradient.
function makeM3BladeGeometry(base, tip) {
  const levels = 5, pos = [], col = [], idx = [];
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1);
    const w = 0.029 * Math.pow(1 - t, 0.72) + 0.002;
    const bend = 0.16 * t * t, zz = 0.045 * t * t;
    pos.push(bend - w, t, zz, bend + w, t, zz);
    const k = Math.pow(t, 0.8);
    for (let j = 0; j < 2; j++) col.push(base[0] + (tip[0] - base[0]) * k, base[1] + (tip[1] - base[1]) * k, base[2] + (tip[2] - base[2]) * k);
  }
  for (let i = 0; i < levels - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
// ── extreme grass: original high-detail geometry families (lazy-built only) ──
function makeM3ExtremeBladeGeometry(broad = false, rowsOverride = 0) {
  const rows = rowsOverride || (broad ? 10 : 13), cols = 3;
  const pos = [], col = [], uv = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const w0 = broad ? 0.044 : 0.027;
    const width = w0 * (0.06 + Math.pow(Math.max(0, 1 - t), 0.66)) * (1 - 0.10 * t);
    const bx = (broad ? 0.085 : 0.150) * t * t + (broad ? 0.030 : 0.050) * t * t * t;
    const bz = (broad ? 0.070 : 0.052) * t * t + (broad ? 0.020 : 0.018) * t * t * t;
    const twist = (broad ? 0.26 : 0.62) * Math.pow(t, 1.25) * (broad ? 1 : -1);
    const fold = (broad ? 0.52 : 0.82) * width;
    for (let j = 0; j < cols; j++) {
      const v = j - 1;
      const x = bx + v * width * Math.cos(twist);
      const z = bz + v * width * Math.sin(twist)
        + v * v * width * 0.14 * Math.sin(t * 7.0 + (broad ? 0.5 : 1.3));
      const y = t + fold * Math.pow(Math.abs(v), 1.5) * (0.45 + 0.55 * t) - (j === 1 ? 0.16 * width * (1 - t) : 0);
      pos.push(x, y, z);
      uv.push((v + 1) * 0.5, t);
      const shade = 0.58 + 0.42 * Math.pow(t, 0.72) + (j === 1 ? 0.045 : -0.04);
      col.push(shade, shade, shade);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols - 1; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols + 1, d = a + cols;
    idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
function makeM3ExtremeCloverGeometry() {
  const pos = [], col = [], uv = [], idx = [];
  // two crossed tapered stem ribbons
  for (const rot of [0, Math.PI / 2]) {
    const dx = Math.cos(rot) * 0.012, dz = Math.sin(rot) * 0.012, base = pos.length / 3, rows = 4;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, yy = t * 0.36, w = 1 - 0.42 * t;
      pos.push(-dx * w, yy, -dz * w, dx * w, yy, dz * w);
      uv.push(0, t, 1, t);
      const s = 0.38 + 0.30 * t; col.push(s, s, s, s, s, s);
    }
    for (let i = 0; i < rows; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  // three oval leaflets
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3 + 0.3, ca = Math.cos(a), sa = Math.sin(a), base = pos.length / 3, rows = 6, cols = 2;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const u = i / rows, vv = j / cols * 2 - 1;
      const rad = 0.62 * u, hw = 0.27 * Math.pow(Math.max(0.001, Math.sin(Math.PI * (0.08 + 0.84 * u))), 0.66);
      const side = vv * hw;
      pos.push(ca * rad - sa * side, 0.35 + 0.14 * u + 0.075 * Math.pow(Math.abs(vv), 1.35) * Math.sin(Math.PI * u), sa * rad + ca * side);
      uv.push((vv + 1) * 0.5, u);
      const shade = 0.73 + 0.27 * Math.sin(Math.PI * u * 0.9) + (Math.abs(vv) < 0.01 ? 0.035 : 0);
      col.push(shade, shade, shade);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const p = base + i * (cols + 1) + j, q = p + 1, r = q + cols + 1, s = p + cols + 1;
      idx.push(p, q, r, p, r, s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
function makeM3ExtremeSeedheadGeometry() {
  const pos = [], col = [], uv = [], idx = [];
  const rows = 9, cols = 2, base = 0;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, w = 0.010 * (1 - 0.55 * t) + 0.002;
    for (let j = 0; j < cols; j++) {
      const v = j * 2 - 1;
      pos.push(0.10 * t * t + v * w, t, 0.030 * t * t + v * w * 0.25);
      uv.push(j, t);
      const s = 0.56 + 0.36 * t; col.push(s, s, s);
    }
  }
  for (let i = 0; i < rows; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  // pale seed spikelets as crossed diamonds at the top of the stalk
  for (let k = 0; k < 6; k++) {
    const t = 0.76 + 0.043 * k;
    const cx = 0.10 * t * t + Math.sin(k * 2.4) * 0.034 * (0.4 + t);
    const cy = t + 0.014 * ((k % 2) ? 1 : -1);
    const cz = 0.030 * t * t + Math.cos(k * 2.4) * 0.030;
    for (const az of [0, Math.PI / 2]) {
      const dx = Math.cos(az) * 0.019, dz = Math.sin(az) * 0.019, b = pos.length / 3;
      pos.push(cx, cy + 0.040, cz, cx + dx, cy, cz + dz, cx, cy - 0.028, cz, cx - dx, cy, cz - dz);
      for (let j = 0; j < 4; j++) { uv.push(0.5, 0.92); const s = 0.82; col.push(s, s * 0.96, s * 0.80); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
// Lightweight standard-tier continuous turf sprig: four short curved leaves in
// one instance. 24 tris/sprig.  The higher standard colour palette matches the
// old grass blades, so the fill reads as the same grass, just low and dense.
function makeM3TurfSprigGeometry() {
  const pos = [], col = [], uv = [], idx = [];
  const leaves = [
    { a: -0.62, h: 0.78, spread: 0.052, w: 0.028 },
    { a: 0.34, h: 0.98, spread: 0.038, w: 0.030 },
    { a: 1.75, h: 0.70, spread: 0.056, w: 0.026 },
    { a: 3.05, h: 0.88, spread: 0.045, w: 0.029 },
  ];
  for (const lf of leaves) {
    const dx = Math.cos(lf.a), dz = Math.sin(lf.a), px = -Math.sin(lf.a), pz = Math.cos(lf.a);
    const base = pos.length / 3, rows = 3;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, sp = lf.spread * Math.pow(t, 1.28), w = lf.w * (1 - 0.58 * t), yy = lf.h * Math.pow(t, 0.86);
      for (let j = 0; j < 2; j++) {
        const v = j ? 1 : -1;
        pos.push(dx * sp + px * v * w, yy, dz * sp + pz * v * w);
        uv.push(j, t);
        const k = Math.pow(t, 0.8);
        col.push(0.045 + 0.205 * k, 0.16 + 0.42 * k, 0.09 + 0.25 * k);
      }
    }
    for (let i = 0; i < rows; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
function m3ExtremeGrassHash(i) {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}
// PBR grass gets a world-coherent gust field via a vertex shader injection. The
// displacement is weighted by blade height squared (root stays anchored); the phase
// comes from the instance position so neighbouring blades form travelling waves.
function m3WindifyExtremeGrass(mat, kind, amp, norm) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.m3GrassTime = m3GrassWindU.time;
    const anchor = '#include <begin_vertex>';
    if (shader.vertexShader.includes(anchor)) {
      shader.vertexShader = 'uniform float m3GrassTime;\n' + shader.vertexShader.replace(anchor,
        anchor + `
#ifdef USE_INSTANCING
  float m3gh = clamp(position.y / ${norm.toFixed(3)}, 0.0, 1.0);
  float m3ph = instanceMatrix[3].x * 0.83 + instanceMatrix[3].z * 0.59;
  float m3gust = 0.58 * sin(m3GrassTime * 1.35 + m3ph) + 0.27 * sin(m3GrassTime * 2.30 + m3ph * 1.63) + 0.15 * sin(m3GrassTime * 0.55 + m3ph * 0.7);
  float m3sway = pow(m3gh, 2.0) * ${amp.toFixed(4)} * m3gust;
  transformed.x += m3sway * 0.78;
  transformed.z += m3sway * 0.55;
  transformed.y -= abs(m3sway) * 0.15;
#endif`);
    }
  };
  mat.customProgramCacheKey = () => 'm3ExtremeGrassWind_' + kind;
  return mat;
}
function m3ExtremeGrassMaterial(kind) {
  const m = new THREE.MeshPhysicalMaterial({
    map: m3GrassTextures.albedo, normalMap: m3GrassTextures.normal, normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: kind === 'clover' ? 0.50 : 0.58, metalness: 0, clearcoat: 0.06, clearcoatRoughness: 0.50,
    sheen: kind === 'clover' ? 0.40 : 0.32, sheenColor: new THREE.Color(0xe6f2cf), sheenRoughness: 0.58,
    side: THREE.DoubleSide, vertexColors: true, envMapIntensity: 0.80,
    emissive: new THREE.Color(0x122616), emissiveIntensity: kind === 'seed' ? 0.04 : 0.018,
  });
  const amp = kind === 'clover' ? 0.022 : (kind === 'seed' ? 0.075 : (kind === 'broad' ? 0.060 : 0.064));
  const norm = kind === 'clover' ? 0.55 : 1.0;
  return m3WindifyExtremeGrass(m, kind, amp, norm);
}
function effectiveM3GrassDetail() {
  return (visualCfg.grassDetail === 'extreme' && m3ExtremeGrassBuilt) ? 'extreme' : 'standard';
}
function applyM3GrassVisibility() {
  const ext = effectiveM3GrassDetail() === 'extreme';
  if (m3StdGroundMesh) m3StdGroundMesh.visible = !ext;
  if (m3StdTurfMesh) m3StdTurfMesh.visible = !ext;
  for (const o of m3ExtremeGrassMeshes) o.visible = ext;
}
function buildM3ExtremeGrass() {
  if (!m3StdGroundMesh || !m3StdGroundMesh.count || !m3GrassTextures) return false;
  const src = m3StdGroundMesh, n = src.count;
  // Wild mixed meadow (clean, no dead leaves): 13-col high-detail fescue blades,
  // broad meadow grass, three-leaflet clover and a sparse set of seed heads.
  const buckets = { fescue: [], broad: [], clover: [], seed: [] };
  for (let i = 0; i < n; i++) {
    if (i % 9 === 4) buckets.clover.push(i);
    else if (i % 61 === 7) buckets.seed.push(i);
    else if (i % 5 === 1) buckets.broad.push(i);
    else buckets.fescue.push(i);
  }
  const meshes = [], M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  let tris = 0;
  function addInst(bucket, geo, mat, name, kind) {
    if (!bucket.length) { geo.dispose(); mat.dispose(); return null; }
    const m = new THREE.InstancedMesh(geo, mat, bucket.length);
    for (let k = 0; k < bucket.length; k++) {
      const i = bucket[k], h = m3ExtremeGrassHash(i + 1.3);
      src.getMatrixAt(i, M); M.decompose(P, Q, S);
      if (kind === 'clover') {
        dummy.position.copy(P); dummy.quaternion.identity(); dummy.rotation.set(0, h * Math.PI * 2, 0);
        dummy.scale.setScalar(0.085 + 0.045 * m3ExtremeGrassHash(i + 4.2));
      } else if (kind === 'seed') {
        dummy.position.copy(P); dummy.quaternion.copy(Q); dummy.scale.set(S.x * 0.93, S.y * 1.17, S.z * 0.93);
      } else if (kind === 'broad') {
        dummy.position.copy(P); dummy.quaternion.copy(Q); dummy.scale.set(S.x * 1.10, S.y * 0.84, S.z * 1.10);
      } else {
        dummy.position.copy(P); dummy.quaternion.copy(Q); dummy.scale.set(S.x * 0.98, S.y * (0.98 + 0.14 * h), S.z * 0.98);
      }
      dummy.updateMatrix(); m.setMatrixAt(k, dummy.matrix);
      const c = new THREE.Color();
      if (kind === 'clover') c.setRGB(0.72 + 0.22 * h, 0.86 + 0.14 * h, 0.64 + 0.18 * h);
      else if (kind === 'seed') c.setRGB(0.80 + 0.18 * h, 0.78 + 0.14 * h, 0.58 + 0.16 * h);
      else if (kind === 'broad') c.setRGB(0.68 + 0.22 * h, 0.82 + 0.16 * h, 0.55 + 0.18 * h);
      else c.setRGB(0.60 + 0.28 * h, 0.78 + 0.20 * h, 0.55 + 0.20 * h);
      m.setColorAt(k, c);
    }
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false; m.name = name;
    m3RevealScene.add(m); m3FoliageMeshes.push(m); meshes.push(m);
    tris += (geo.index.count / 3) * bucket.length;
    return m;
  }
  addInst(buckets.fescue, makeM3ExtremeBladeGeometry(false), m3ExtremeGrassMaterial('fescue'), 'M3_EXTREME_FESCUE_LCD_ONLY', 'fescue');
  addInst(buckets.broad, makeM3ExtremeBladeGeometry(true), m3ExtremeGrassMaterial('broad'), 'M3_EXTREME_BROAD_LCD_ONLY', 'broad');
  addInst(buckets.clover, makeM3ExtremeCloverGeometry(), m3ExtremeGrassMaterial('clover'), 'M3_EXTREME_CLOVER_LCD_ONLY', 'clover');
  addInst(buckets.seed, makeM3ExtremeSeedheadGeometry(), m3ExtremeGrassMaterial('seed'), 'M3_EXTREME_SEEDHEAD_LCD_ONLY', 'seed');
  // Extreme-tier continuous turf from the SAME 8m sample records: finer short blades
  // plus small broad leaves and miniature clover.  Hidden outside extreme mode.
  const tr = m3TurfRecords, tb = { fescue: [], broad: [], clover: [] };
  for (let i = 0; i < tr.length; i++) {
    if (i % 13 === 5) tb.clover.push(i);
    else if (i % 7 === 3) tb.broad.push(i);
    else tb.fescue.push(i);
  }
  function addTurf(bucket, geo, mat, name, kind) {
    if (!bucket.length) { geo.dispose(); mat.dispose(); return null; }
    const m = new THREE.InstancedMesh(geo, mat, bucket.length);
    for (let k = 0; k < bucket.length; k++) {
      const i = bucket[k], r = tr[i], h = m3ExtremeGrassHash(i + 4.4);
      dummy.position.set(r.x, r.y, r.z);
      if (kind === 'clover') { dummy.rotation.set(0, r.yaw + h * 0.8, 0); dummy.scale.setScalar(0.042 + 0.028 * h); }
      else { dummy.rotation.set(0, r.yaw, 0); dummy.scale.set(r.wide * 0.78, r.h * 1.25, r.wide * 0.78); }
      dummy.updateMatrix(); m.setMatrixAt(k, dummy.matrix);
      const c = new THREE.Color();
      if (kind === 'clover') c.setRGB(0.70 + 0.22 * h, 0.85 + 0.14 * h, 0.68 + 0.18 * h);
      else if (kind === 'broad') c.setRGB(0.68 + 0.22 * h, 0.82 + 0.16 * h, 0.55 + 0.18 * h);
      else c.setRGB(0.60 + 0.28 * h, 0.78 + 0.20 * h, 0.55 + 0.20 * h);
      m.setColorAt(k, c);
    }
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false; m.name = name;
    m3RevealScene.add(m); m3FoliageMeshes.push(m); meshes.push(m);
    tris += (geo.index.count / 3) * bucket.length;
    return m;
  }
  addTurf(tb.fescue, makeM3ExtremeBladeGeometry(false, 6), m3ExtremeGrassMaterial('fescue'), 'M3_EXTREME_TURF_FESCUE_LCD_ONLY', 'fescue');
  addTurf(tb.broad, makeM3ExtremeBladeGeometry(true, 6), m3ExtremeGrassMaterial('broad'), 'M3_EXTREME_TURF_BROAD_LCD_ONLY', 'broad');
  addTurf(tb.clover, makeM3ExtremeCloverGeometry(), m3ExtremeGrassMaterial('clover'), 'M3_EXTREME_TURF_CLOVER_LCD_ONLY', 'clover');

  // Sparse dew beads near blade tips (clean water drops, additive glints).
  const dewPos = [];
  for (let i = 0; i < n; i += 13) {
    src.getMatrixAt(i, M); P.setFromMatrixPosition(M); S.setFromMatrixScale(M);
    const h = m3ExtremeGrassHash(i + 9.1);
    dewPos.push(P.x + Math.sin(i * 1.7) * S.x * 0.012, P.y + S.y * (0.62 + 0.28 * h), P.z + Math.cos(i * 1.37) * S.z * 0.012);
  }
  if (dewPos.length && m3GlowTexture) {
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(dewPos, 3));
    const dm = new THREE.PointsMaterial({
      map: m3GlowTexture, color: 0xd6efff, size: 0.020, sizeAttenuation: true, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const dew = new THREE.Points(dg, dm);
    dew.frustumCulled = false; dew.name = 'M3_EXTREME_DEW_LCD_ONLY';
    m3RevealScene.add(dew); m3FoliageMeshes.push(dew); meshes.push(dew);
  }
  m3ExtremeStats = {
    built: true, fescue: buckets.fescue.length, broad: buckets.broad.length, clover: buckets.clover.length,
    seedheads: buckets.seed.length, dew: Math.floor(dewPos.length / 3), triangles: Math.round(tris),
    turfFescue: tb.fescue.length, turfBroad: tb.broad.length, turfClover: tb.clover.length, turfPlants: tr.length,
    wind: true, pbr: true, vertexAO: true, turf: true,
  };
  m3ExtremeGrassMeshes = meshes;
  m3ExtremeGrassBuilt = true;
  console.info('[M3] extreme grass built', JSON.stringify(m3ExtremeStats));
  return true;
}
function ensureM3ExtremeGrass() {
  if (m3ExtremeGrassBuilt) return true;
  if (!m3RevealScene || !m3StdGroundMesh || !m3GrassTextures) return false;
  try { return buildM3ExtremeGrass(); }
  catch (err) {
    console.warn('[M3] extreme grass build failed — standard grass remains', err);
    m3ExtremeGrassBuilt = false; m3ExtremeGrassMeshes = []; m3ExtremeStats = null; return false;
  }
}
function setM3GrassDetail(detail) {
  if (detail !== 'extreme' && detail !== 'standard') return effectiveM3GrassDetail();
  visualCfg.grassDetail = detail;
  if (detail === 'extreme' && !ensureM3ExtremeGrass()) visualCfg.grassDetail = 'standard';
  applyM3GrassVisibility();
  saveVisualSettings(); syncVisualUI();
  return effectiveM3GrassDetail();
}
// Continuous core turf: a jittered hex-like grid (not clusters) inside an 8m radius
// around each bloom, clipped to dry walkable surfaces.  It fills the gaps between the
// existing clustered tufts; the main kernel/counts above stay untouched.  Height and
// colour fade over the last ~1m so the continuous core meets the clustered outer field
// without a hard circular seam.
function buildM3TurfRecords() {
  const TR = Math.min(8.0, Math.max(0, M3_FIELD_RADIUS - M3_FIELD_GROUND_KERNEL.clearance));
  m3TurfRadius = TR;
  if (TR <= 0) return [];
  const spacing = 0.095;
  const x0 = Math.max(-11.86, Math.min(M3_FLOWER_POS.x, M3_LAND_FLOWER_POS.x) - TR);
  const x1 = Math.min(11.86, Math.max(M3_FLOWER_POS.x, M3_LAND_FLOWER_POS.x) + TR);
  const z0 = Math.max(-51.56, Math.min(M3_FLOWER_POS.z, M3_LAND_FLOWER_POS.z) - TR);
  const z1 = Math.min(23.12, Math.max(M3_FLOWER_POS.z, M3_LAND_FLOWER_POS.z) + TR);
  const rnd = m3RandFactory(0x711f8a3c);
  const out = [];
  for (let gx = Math.ceil(x0 / spacing) * spacing; gx <= x1; gx += spacing) {
    for (let gz = Math.ceil(z0 / spacing) * spacing; gz <= z1; gz += spacing) {
      const x = gx + (rnd() - 0.5) * spacing * 0.78, z = gz + (rnd() - 0.5) * spacing * 0.78;
      const dxL = x - M3_FLOWER_POS.x, dzL = z - M3_FLOWER_POS.z, dxD = x - M3_LAND_FLOWER_POS.x, dzD = z - M3_LAND_FLOWER_POS.z;
      const d = Math.min(Math.hypot(dxL, dzL), Math.hypot(dxD, dzD));
      if (d > TR) continue;
      if (m3FieldSurfaceKind(x, z) !== 0) continue; // dry ground only; water gets duckweed only
      const wide = 0.82 + rnd() * 0.30;
      if (!m3GrassFootprintDry(x, z, wide)) continue; // whole-leaf dry footprint, no shore overhang
      const edge = clamp((TR - d) / 1.05, 0, 1);
      if (edge <= 0.02) continue;
      const h = (0.020 + 0.036 * rnd()) * (0.55 + 0.45 * edge);
      out.push({ x, y: groundHeightAt(x, z) + 0.006, z, h, wide, yaw: rnd() * Math.PI * 2, shade: 0.80 + 0.22 * rnd() });
    }
  }
  return out;
}
function buildM3StandardTurf(records) {
  if (!records.length) return null;
  const geo = makeM3TurfSprigGeometry();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geo, mat, records.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    dummy.position.set(r.x, r.y, r.z); dummy.rotation.set(0, r.yaw, 0); dummy.scale.set(r.wide, r.h, r.wide);
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(r.shade, r.shade, r.shade));
  }
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false; mesh.name = 'M3_CONTINUOUS_TURF_STD_LCD_ONLY';
  m3RevealScene.add(mesh); m3FoliageMeshes.push(mesh);
  m3StdTurfMesh = mesh;
  return mesh;
}

// LCD-only circular guidance fields. There is no pollen any more: each bloom owns
// ONE 24 m circular field, centred on that bloom. Every surface point inside a circle
// is filled by surface type — dry walkable tile ⇒ grass blades; pooled water ⇒ duckweed
// leaves + small water-grass. So the north lily's circle puts duckweed on the water it
// reaches, and the lotus's circle puts grass on the dry pool banks it reaches. Both
// flowers use the same radius. Overlap takes the DENSER of the two flowers (never sums).
const M3_FIELD_GROUND_KERNEL = { clearance: 0.55, min: 1.7, max: 134.0 }; // min lowered to 1/4 of 6.8; max unchanged
const M3_FIELD_WATER_KERNEL = { clearance: 0.52, min: 2.72, max: 208.0 }; // min lowered to 1/4 of 10.9; max unchanged
const M3_FIELD_BLADE_SHARE = 0; // user correction 2027-01-01: NO grass-shaped blades on water — water surface is duckweed leaves only
function m3FieldSurfaceKind(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return -1;
  const inHall = Math.abs(x) < 11.86 && z > -23.15 && z < 23.12;
  const inPassage = Math.abs(x) < 1.20 && z <= -23.15 && z > -28.45;
  const inGallery = Math.abs(x) < 3.97 && z <= -28.45 && z > -51.56;
  if (!inHall && !inPassage && !inGallery) return -1;
  if (m3FootprintHit(x, z, 0.025)) return -1;
  return waterDepthAt(x, z) > 0.004 ? 1 : 0; // 1 = water, 0 = dry tile / dry mosaic
}
function m3FieldWeight(d, k, R) {
  if (d >= R || d < k.clearance) return 0;
  const s = 1 - (d - k.clearance) / (R - k.clearance);
  // User 2027-01-01: strict exponential growth with BOTH endpoints unchanged.
  // d = min × (max/min)^s, s=0 at the circle rim (min) → s=1 at the bloom (max).
  return k.min * Math.pow(k.max / k.min, Math.max(0, Math.min(1, s)));
}
// One grass blade must have its whole curved footprint on DRY ground: base + full bend
// + leaf width + 3cm safety margin. This stops bank blades from leaning out over water.
function m3GrassFootprintDry(x, z, wide) {
  const r = 0.205 * wide + 0.03;
  if (waterDepthAt(x, z) > 0.003) return false;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    if (waterDepthAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0.003) return false;
  }
  return true;
}
function m3FieldClosenessAt(x, z, k) {
  const R = M3_FIELD_RADIUS, dxL = x - M3_FLOWER_POS.x, dzL = z - M3_FLOWER_POS.z;
  const dxD = x - M3_LAND_FLOWER_POS.x, dzD = z - M3_LAND_FLOWER_POS.z;
  const dL = Math.sqrt(dxL * dxL + dzL * dzL), dD = Math.sqrt(dxD * dxD + dzD * dzD);
  let s = 0;
  if (dL < R && dL >= k.clearance) s = Math.max(s, 1 - (dL - k.clearance) / (R - k.clearance));
  if (dD < R && dD >= k.clearance) s = Math.max(s, 1 - (dD - k.clearance) / (R - k.clearance));
  return s;
}
// Reserved interface for future larger maps: changing the radius rebuilds both circular
// fields with the same kernels, density curve, cluster sizes and surface rules. Sampling
// bounds follow the radius automatically (clipped to the current map interior).
function getM3FieldConfig() {
  return {
    radius: M3_FIELD_RADIUS, densityCurve: 'exponential', densityFormula: 'min*(max/min)^closeness', densityMultiplier: M3_FIELD_DENSITY_MULT,
    ground: { ...M3_FIELD_GROUND_KERNEL }, water: { ...M3_FIELD_WATER_KERNEL },
    clusterAvg: { ground: 4.5, leaves: 3.5 }, waterBladeShare: M3_FIELD_BLADE_SHARE,
  };
}
function setM3FieldRadius(next) {
  const r = Number(next);
  if (!Number.isFinite(r) || r < 4 || r > 120 || !m3RevealScene) return false;
  M3_FIELD_RADIUS = Math.round(r * 10) / 10;
  buildM3DensityFields();
  return true;
}
function makeM3DuckweedMaterial() {
  if (!m3DuckweedTextures) return new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  const m = new THREE.MeshPhysicalMaterial({
    map: m3DuckweedTextures.albedo, normalMap: m3DuckweedTextures.normal, normalScale: new THREE.Vector2(0.60, 0.60),
    roughness: 0.34, metalness: 0, clearcoat: 0.62, clearcoatRoughness: 0.22,
    sheen: 0.28, sheenColor: new THREE.Color(0xcfeae7), sheenRoughness: 0.42,
    side: THREE.DoubleSide, transparent: false, envMapIntensity: 1.0,
    emissive: new THREE.Color(0x0b2422), emissiveIntensity: 0.018,
  });
  m.name = 'M3_DUCKWEED_COOL_SAGE_WET_PBR';
  return m;
}

function buildM3DensityFields() {
  m3FoliageStats.groundBlades = 0; m3FoliageStats.waterBlades = 0; m3FoliageStats.waterLeaves = 0;
  m3FoliageStats.fieldRadius = M3_FIELD_RADIUS; m3FoliageStats.densityMultiplier = M3_FIELD_DENSITY_MULT;
  for (const mesh of m3FoliageMeshes) {
    m3RevealScene.remove(mesh);
    try { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); } catch (err) { /* */ }
  }
  m3FoliageMeshes = [];
  m3ExtremeGrassMeshes = []; m3ExtremeGrassBuilt = false; m3ExtremeStats = null; m3StdGroundMesh = null;
  m3StdTurfMesh = null; m3TurfRecords = [];
  const R = M3_FIELD_RADIUS, dummy = new THREE.Object3D();
  const gCap = 60000, lCap = 40000, bCap = 10000;
  const gGeo = makeM3BladeGeometry([0.035, 0.14, 0.07], [0.25, 0.58, 0.32]);
  const gMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const gInst = new THREE.InstancedMesh(gGeo, gMat, gCap);
  const leafGeo = new THREE.CircleGeometry(1, 16); leafGeo.rotateX(-Math.PI / 2);
  const leafMat = makeM3DuckweedMaterial();
  const lInst = new THREE.InstancedMesh(leafGeo, leafMat, lCap);
  const bGeo = makeM3BladeGeometry([0.04, 0.20, 0.12], [0.25, 0.58, 0.36]);
  const bMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const bInst = new THREE.InstancedMesh(bGeo, bMat, bCap);

  const rand = m3RandFactory(0x24c1f1e2);
  // Sampling bbox follows the CURRENT radius (clipped to the map). This is the piece that
  // makes a future bigger-map radius expansion a single call instead of hard-coded 24m bounds.
  const mapX0 = -11.86, mapX1 = 11.86, mapZ0 = -51.56, mapZ1 = 23.12;
  const bx0 = Math.max(mapX0, Math.min(M3_FLOWER_POS.x, M3_LAND_FLOWER_POS.x) - R);
  const bx1 = Math.min(mapX1, Math.max(M3_FLOWER_POS.x, M3_LAND_FLOWER_POS.x) + R);
  const bz0 = Math.max(mapZ0, Math.min(M3_FLOWER_POS.z, M3_LAND_FLOWER_POS.z) - R);
  const bz1 = Math.min(mapZ1, Math.max(M3_FLOWER_POS.z, M3_LAND_FLOWER_POS.z) + R);
  const maxW = Math.max(M3_FIELD_GROUND_KERNEL.max, M3_FIELD_WATER_KERNEL.max);
  const K = Math.ceil((bx1 - bx0) * (bz1 - bz0) * maxW);
  // Clustered patch process. A cluster CENTRE is accepted with probability w/(maxW·E[cluster size]),
  // so spawning 3–6 blades (or 3–4 leaves / 2–3 water blades) keeps the expected per-area instance
  // count equal to the previous smooth kernel. Low-density areas show distinct tufts/islands with
  // bare gaps; high-density tufts overlap into one continuous meadow / duckweed carpet.
  const AVG_G = 4.5, AVG_LEAF = 3.5, AVG_BLADE = 2.5;
  const qBladeCluster = M3_FIELD_BLADE_SHARE * AVG_LEAF / ((1 - M3_FIELD_BLADE_SHARE) * AVG_BLADE + M3_FIELD_BLADE_SHARE * AVG_LEAF);
  const AVG_WATER = qBladeCluster * AVG_BLADE + (1 - qBladeCluster) * AVG_LEAF;
  let gc = 0, lc = 0, bc = 0, gClusters = 0, lClusters = 0, bClusters = 0, grassBlockedWater = 0, grassBoundaryMiss = 0;
  for (let n = 0; n < K; n++) {
    const x = bx0 + rand() * (bx1 - bx0), z = bz0 + rand() * (bz1 - bz0);
    const dxL = x - M3_FLOWER_POS.x, dzL = z - M3_FLOWER_POS.z;
    const dxD = x - M3_LAND_FLOWER_POS.x, dzD = z - M3_LAND_FLOWER_POS.z;
    const dL = Math.sqrt(dxL * dxL + dzL * dzL), dD = Math.sqrt(dxD * dxD + dzD * dzD);
    if (dL >= R && dD >= R) continue;
    if (dL < M3_FIELD_WATER_KERNEL.clearance || dD < M3_FIELD_GROUND_KERNEL.clearance) continue;
    const surf = m3FieldSurfaceKind(x, z); if (surf < 0) continue;
    const k = surf === 0 ? M3_FIELD_GROUND_KERNEL : M3_FIELD_WATER_KERNEL;
    const wL = m3FieldWeight(dL, k, R), wD = m3FieldWeight(dD, k, R);
    const w = Math.max(wL, wD);
    if (w <= 0) continue;
      const meanChildren = surf === 0 ? AVG_G : AVG_WATER;
    // Water-edge clipping removes ~6% of ground clusters that fail the full dry-footprint test.
    // Compensate acceptance so the realised average ground density still matches the previous round.
    const boundaryComp = surf === 0 ? 1.064 : 1;
    if (rand() * maxW * meanChildren / boundaryComp > w) continue;
    const closeness = m3FieldClosenessAt(x, z, k);
    if (surf === 0) {
      const nChild = 3 + Math.floor(rand() * 4), clusterR = 0.16 - 0.08 * closeness;
      let placed = 0;
      for (let j = 0; j < nChild && gc < gCap; j++) {
        for (let attempt = 0; attempt < 4; attempt++) {
          const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * clusterR;
          const x2 = x + Math.cos(a) * rr, z2 = z + Math.sin(a) * rr;
          if (m3FieldSurfaceKind(x2, z2) !== 0) { grassBoundaryMiss++; continue; }
          const wide = 0.75 + rand() * 0.5;
          if (!m3GrassFootprintDry(x2, z2, wide)) { grassBlockedWater++; continue; }
          const c2 = Math.max(0.01, m3FieldClosenessAt(x2, z2, k));
          const h = 0.04 + 0.18 * Math.pow(c2, 1.15) * (0.65 + 0.55 * rand());
          dummy.position.set(x2, groundHeightAt(x2, z2) + 0.008, z2);
          dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22, 'YXZ');
          dummy.scale.set(wide, h, wide); dummy.updateMatrix();
          gInst.setMatrixAt(gc, dummy.matrix);
          const shade = 0.66 + rand() * 0.30; gInst.setColorAt(gc, new THREE.Color(shade, shade, shade));
          gc++; placed++; break;
        }
      }
      if (placed) gClusters++;
    } else if (rand() < qBladeCluster) {
      const nChild = 2 + Math.floor(rand() * 2), clusterR = 0.075;
      let placed = 0;
      for (let j = 0; j < nChild && bc < bCap; j++) {
        for (let attempt = 0; attempt < 3; attempt++) {
          const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * clusterR;
          const x2 = x + Math.cos(a) * rr, z2 = z + Math.sin(a) * rr;
          if (m3FieldSurfaceKind(x2, z2) !== 1) continue;
          const c2 = Math.max(0.01, m3FieldClosenessAt(x2, z2, k));
          const h = 0.028 + 0.12 * Math.pow(c2, 1.0) * (0.6 + rand() * 0.5);
          dummy.position.set(x2, WATER_Y + 0.018, z2);
          dummy.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3, 'YXZ');
          const wide = 0.65 + rand() * 0.45; dummy.scale.set(wide, h, wide); dummy.updateMatrix();
          bInst.setMatrixAt(bc, dummy.matrix);
          const shade = 0.68 + rand() * 0.30; bInst.setColorAt(bc, new THREE.Color(shade, shade, shade));
          bc++; placed++; break;
        }
      }
      if (placed) bClusters++;
    } else {
      const nChild = 3 + Math.floor(rand() * 2), clusterR = 0.17 - 0.06 * closeness;
      let placed = 0;
      for (let j = 0; j < nChild && lc < lCap; j++) {
        for (let attempt = 0; attempt < 3; attempt++) {
          const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * clusterR;
          const x2 = x + Math.cos(a) * rr, z2 = z + Math.sin(a) * rr;
          if (m3FieldSurfaceKind(x2, z2) !== 1) continue;
          const c2 = Math.max(0.01, m3FieldClosenessAt(x2, z2, k));
          const rad = 0.013 + 0.036 * Math.pow(c2, 0.8) * (0.65 + rand() * 0.7);
          dummy.position.set(x2, WATER_Y + 0.010 + rand() * 0.006, z2);
          dummy.rotation.set(0, rand() * Math.PI * 2, 0);
          dummy.scale.set(rad * (0.8 + rand() * 0.5), 1, rad * (0.55 + rand() * 0.5));
          dummy.updateMatrix(); lInst.setMatrixAt(lc, dummy.matrix);
          const tint = rand();
          lInst.setColorAt(lc, new THREE.Color().setRGB(0.62 + 0.24 * tint, 0.80 + 0.18 * tint, 0.82 + 0.16 * tint));
          lc++; placed++; break;
        }
      }
      if (placed) lClusters++;
    }
  }
  // Continuous short-turf core (8m around each bloom; standard tier is the default).
  m3TurfRecords = buildM3TurfRecords();
  buildM3StandardTurf(m3TurfRecords);
  for (const [inst, count, name] of [[gInst, gc, 'M3_GROUND_GRASS_LCD_ONLY'], [lInst, lc, 'M3_WATER_DUCKWEED_LCD_ONLY'], [bInst, bc, 'M3_WATER_GRASS_LCD_ONLY']]) {
    inst.count = count; inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false; inst.name = name; m3RevealScene.add(inst); m3FoliageMeshes.push(inst);
  }
  m3StdGroundMesh = gInst;
  m3FoliageStats.groundBlades = gc; m3FoliageStats.waterLeaves = lc; m3FoliageStats.waterBlades = bc;
  m3FoliageStats.proposals = K; m3FoliageStats.densityMaxGround = M3_FIELD_GROUND_KERNEL.max; m3FoliageStats.densityMinGround = M3_FIELD_GROUND_KERNEL.min;
  m3FoliageStats.densityMaxWater = M3_FIELD_WATER_KERNEL.max; m3FoliageStats.densityMinWater = M3_FIELD_WATER_KERNEL.min;
  m3FoliageStats.densityCurve = 'exponential'; m3FoliageStats.densityFormula = 'min*(max/min)^closeness';
  m3FoliageStats.clustered = true; m3FoliageStats.clusterAvg = { ground: AVG_G, leaves: AVG_LEAF, waterBlades: AVG_BLADE };
  m3FoliageStats.clusters = { ground: gClusters, leaves: lClusters, waterBlades: bClusters };
  m3FoliageStats.grassBlockedWater = grassBlockedWater; m3FoliageStats.grassBoundaryMiss = grassBoundaryMiss;
  m3FoliageStats.turfRadius = m3TurfRadius; m3FoliageStats.turfPlants = m3TurfRecords.length; m3FoliageStats.turfLeaves = m3TurfRecords.length * 4; m3FoliageStats.turfTiers = 'standard+extreme';
  m3FoliageStats.duckweedPBR = !!m3DuckweedTextures; m3FoliageStats.duckweedMaterial = m3DuckweedTextures ? 'pbr-cool-sage-wet' : 'basic-fallback';
  if (visualCfg.grassDetail === 'extreme') ensureM3ExtremeGrass();
  applyM3GrassVisibility();
  console.info('[M3] circular fields', JSON.stringify(m3FoliageStats));
}
// The land bloom (user-selected type): lily of the valley — arching green stems,
// hanging white bell blossoms with tiny gold stamens, broad basal leaves.
function buildM3LandLily() {
  const group = new THREE.Group(); group.name = 'M3_LAND_LILY_OF_THE_VALLEY';
  const mats = [];
  const reg = (m) => { m.transparent = true; mats.push({ mat: m, base: m.opacity }); return m; };
  const stemMat = reg(new THREE.MeshBasicMaterial({ toneMapped: false })); stemMat.color.setRGB(0.10, 0.32, 0.17);
  const leafMat = reg(new THREE.MeshBasicMaterial({ color: 0x3f7a55, vertexColors: true, side: THREE.DoubleSide, opacity: 0.94, toneMapped: false }));
  const bellMat = reg(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, opacity: 0.97, toneMapped: false })); bellMat.color.setRGB(1.28, 1.26, 1.13);
  const goldMat = reg(new THREE.MeshBasicMaterial({ toneMapped: false })); goldMat.color.setRGB(3.2, 1.85, 0.58);
  const dummy = new THREE.Object3D();
  // broad basal leaves
  const leafGeo = makeM3PetalGeometry(0.39, 0.16, 0.64);
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, 5);
  for (let i = 0; i < 5; i++) {
    const sc = 0.86 + (i % 3) * 0.09;
    dummy.position.set(0, 0.008, 0); dummy.rotation.set(0, i * Math.PI * 2 / 5 + 0.34, 0, 'YXZ');
    dummy.scale.set(sc, sc, sc); dummy.updateMatrix(); leafInst.setMatrixAt(i, dummy.matrix);
  }
  leafInst.frustumCulled = false; group.add(leafInst);
  // three arching flowering stems
  const stems = [
    { pts: [[0.01,0.03,0.00],[0.015,0.20,0.01],[0.08,0.36,-0.01],[0.19,0.47,-0.03],[0.30,0.49,-0.05]], ts: [0.58,0.70,0.82,0.93] },
    { pts: [[-0.01,0.03,0.02],[-0.04,0.17,0.03],[-0.12,0.32,0.05],[-0.23,0.40,0.08],[-0.34,0.38,0.10]], ts: [0.60,0.76,0.90] },
    { pts: [[0.00,0.03,-0.01],[-0.015,0.18,0.03],[-0.035,0.31,0.11],[-0.05,0.40,0.20],[-0.06,0.42,0.29]], ts: [0.62,0.78,0.92] },
  ];
  const bells = [];
  for (const st of stems) {
    const curve = new THREE.CatmullRomCurve3(st.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.011, 5, false), stemMat));
    for (const t of st.ts) { const p = curve.getPoint(t); bells.push({ p, s: 0.92 + ((bells.length % 3) / 2) * 0.12 }); }
  }
  // hanging bell blossoms: lathed white bell, open mouth downward
  const bellGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.004, 0), new THREE.Vector2(0.015, -0.010), new THREE.Vector2(0.028, -0.030),
    new THREE.Vector2(0.040, -0.052), new THREE.Vector2(0.058, -0.073), new THREE.Vector2(0.071, -0.083),
    new THREE.Vector2(0.067, -0.091),
  ], 12);
  const bellInst = new THREE.InstancedMesh(bellGeo, bellMat, bells.length);
  const stamenGeo = new THREE.SphereGeometry(0.012, 6, 5);
  const stamenInst = new THREE.InstancedMesh(stamenGeo, goldMat, bells.length * 4);
  for (let i = 0; i < bells.length; i++) {
    const b = bells[i];
    dummy.position.copy(b.p); dummy.rotation.set(0, 0, 0, 'YXZ'); dummy.scale.set(b.s, b.s, b.s); dummy.updateMatrix(); bellInst.setMatrixAt(i, dummy.matrix);
    for (let j = 0; j < 3; j++) {
      const a = j * Math.PI * 2 / 3 + 0.4;
      dummy.position.set(b.p.x + Math.cos(a) * 0.020, b.p.y - 0.088 * b.s, b.p.z + Math.sin(a) * 0.020);
      dummy.rotation.set(0, 0, 0, 'YXZ'); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); stamenInst.setMatrixAt(i * 4 + j, dummy.matrix);
    }
    dummy.position.set(b.p.x, b.p.y - 0.099 * b.s, b.p.z); dummy.scale.set(1.35, 1.35, 1.35); dummy.updateMatrix(); stamenInst.setMatrixAt(i * 4 + 3, dummy.matrix);
  }
  bellInst.frustumCulled = false; stamenInst.frustumCulled = false; group.add(bellInst); group.add(stamenInst);
  // 16 detection samples: cluster centre + 3 points each on 5 spread bells (upper / belly / rim)
  const centers = bells.map((b) => new THREE.Vector3(b.p.x, b.p.y - 0.045 * b.s, b.p.z));
  const centre = new THREE.Vector3(); for (const c of centers) centre.add(c); centre.multiplyScalar(1 / centers.length);
  const samples = [centre.clone()];
  for (const idx of [0, 2, 4, 6, 8]) {
    const b = bells[idx];
    samples.push(new THREE.Vector3(b.p.x, b.p.y - 0.012, b.p.z));
    samples.push(new THREE.Vector3(b.p.x, b.p.y - 0.046, b.p.z));
    samples.push(new THREE.Vector3(b.p.x, b.p.y - 0.084 * b.s, b.p.z));
  }
  return { group, mats, samples, centre };
}
function setupM3() {
  m3RevealScene = new THREE.Scene();
  // The M3 reveal scene is a separate LCD-only scene. Give it the main PMREM
  // environment plus a three-light rig for the high-poly MeshPhysical flower set.
  m3RevealScene.environment = scene.environment;
  const m3Hemi = new THREE.HemisphereLight(0xdce9df, 0x1b211c, 0.92);
  m3RevealScene.add(m3Hemi);
  const m3Key = new THREE.DirectionalLight(0xfff2d9, 1.12); m3Key.position.set(-3, 6, 4); m3RevealScene.add(m3Key);
  const m3Rim = new THREE.DirectionalLight(0xc1efe3, 0.42); m3Rim.position.set(4, 2, -5); m3RevealScene.add(m3Rim);
  m3GlowTexture = makeM3GlowTexture();
  m3FlowerVisuals = {};
  const dummy = new THREE.Object3D();

  // ── water lotus: unchanged silhouette (white petals + gold stamens), unique materials for fade ──
  {
    const flower = new THREE.Group(); flower.name = 'M3_FIRST_BLOOM_LOTUS'; flower.position.copy(M3_FLOWER_POS); flower.scale.setScalar(1.32);
    const petalMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.97, depthWrite: true, toneMapped: false });
    const goldMat = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 1 }); goldMat.color.setRGB(3.3, 1.95, 0.62);
    const outerGeo = makeM3PetalGeometry(0.47, 0.29, 0.58), innerGeo = makeM3PetalGeometry(0.33, 0.18, 0.82);
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(outerGeo, petalMat); m.rotation.y = i * Math.PI * 2 / 9; m.position.y = 0.018; flower.add(m); }
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(innerGeo, petalMat); m.rotation.y = i * Math.PI * 2 / 6 + Math.PI / 6; m.position.y = 0.062; m.scale.setScalar(0.9); flower.add(m); }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 10), goldMat); dome.scale.y = 0.62; dome.position.y = 0.135; flower.add(dome);
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI * 2 / 9, r = 0.065 + (i % 3) * 0.018;
      const st = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), goldMat); st.position.set(Math.cos(a) * r, 0.162 + (i % 2) * 0.012, Math.sin(a) * r); flower.add(st);
    }
    const glowMat = new THREE.SpriteMaterial({ map: m3GlowTexture, transparent: true, opacity: 0.56, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false });
    glowMat.color.setRGB(1.55, 1.22, 0.72);
    const glow = new THREE.Sprite(glowMat); glow.position.y = 0.19; glow.scale.set(1.45, 1.45, 1); flower.add(glow);
    m3FlowerVisuals.lotus = { group: flower, glow, glowBase: 0.56, glowScale: 1.45, mats: [{ mat: petalMat, base: 0.97 }, { mat: goldMat, base: 1 }] };
    m3RevealScene.add(flower);
    const samples = [new THREE.Vector3(0, 0.14, 0)];
    for (let i = 0; i < 9; i++) { const a = i * Math.PI * 2 / 9; samples.push(new THREE.Vector3(Math.cos(a) * 0.42, 0.275, Math.sin(a) * 0.42)); }
    for (let i = 0; i < 6; i++) { const a = i * Math.PI * 2 / 6 + Math.PI / 6; samples.push(new THREE.Vector3(Math.cos(a) * 0.28, 0.31, Math.sin(a) * 0.28)); }
    m3FlowerSamplesLocal.lotus = samples;
  }
  // ── land lily of the valley at the NORTH platform ──
  {
    const built = buildM3LandLily();
    built.group.position.copy(M3_LAND_FLOWER_POS); built.group.scale.setScalar(1.1); // user 2027-01-01 21:30: final 1.1× tiny lily; own 0.020 photo gate
    const glowMat = new THREE.SpriteMaterial({ map: m3GlowTexture, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false });
    glowMat.color.setRGB(1.4, 1.1, 0.66);
    const glow = new THREE.Sprite(glowMat); glow.position.copy(built.centre); glow.scale.set(1.05, 1.05, 1); built.group.add(glow);
    m3FlowerVisuals.land = { group: built.group, glow, glowBase: 0.42, glowScale: 1.05, mats: built.mats };
    m3RevealScene.add(built.group);
    m3FlowerSamplesLocal.land = built.samples;
  }
  m3FlowerSets = { standard: { visuals: m3FlowerVisuals, samples: m3FlowerSamplesLocal } };
  if (m3FlowerUltraAssets) {
    const ultra = buildM3UltraFlowerSet();
    if (ultra) m3FlowerSets.ultra = ultra;
  }
  const actualDetail = applyM3FlowerDetail(visualCfg.flowerDetail);
  if (actualDetail !== visualCfg.flowerDetail) { visualCfg.flowerDetail = actualDetail; saveVisualSettings(); }
  syncM3Reveal(performance.now());
  syncGameUI();
  buildM3DensityFields();
}

// ── M3 ultra flowers: Blender original high-poly meshes + procedural maps ──
// PBR materials are created per flower so opacity fades remain independent. The
// game-state samples stay the 16 standard points for both detail sets, so detail
// switching cannot change photo scoring or saved run progress.
function m3UltraMaterial(id, kind) {
  const tx = m3FlowerUltraAssets.textures;
  if (kind === 'gold') {
    const m = new THREE.MeshStandardMaterial({
      color: 0xd8a246, metalness: 0.72, roughness: 0.25, envMapIntensity: 1.15,
      emissive: 0xffb85e, emissiveIntensity: 0.30, transparent: true, opacity: 1, side: THREE.DoubleSide,
    });
    return m;
  }
  if (kind === 'green') {
    return new THREE.MeshPhysicalMaterial({
      map: tx.leafAlbedo, normalMap: tx.leafNormal, normalScale: new THREE.Vector2(0.75, 0.75),
      color: new THREE.Color(0.68, 0.80, 0.70), roughness: 0.57, metalness: 0, clearcoat: 0.08, clearcoatRoughness: 0.5, sheen: 0.16,
      sheenColor: new THREE.Color(0xcfe9cd), side: THREE.DoubleSide, transparent: true, opacity: 0.97,
      envMapIntensity: 0.74, emissive: 0x163d29, emissiveIntensity: 0.008,
      transmission: 0.035, thickness: 0.06, ior: 1.35,
    });
  }
  const isLotus = kind === 'petal';
  return new THREE.MeshPhysicalMaterial({
    map: isLotus ? tx.lotusAlbedo : tx.lilyAlbedo,
    normalMap: isLotus ? tx.lotusNormal : tx.lilyNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.37, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.38, sheen: 0.5,
    sheenColor: new THREE.Color(0xfff3d7), sheenRoughness: 0.58, side: THREE.DoubleSide, transparent: true, opacity: 0.965,
    envMapIntensity: 1.08, emissive: 0xffedc9, emissiveIntensity: isLotus ? 0.058 : 0.045,
    transmission: 0.085, thickness: 0.08, ior: 1.34, attenuationColor: new THREE.Color(0xffefcf), attenuationDistance: 0.18,
  });
}
function buildM3UltraFlowerSet() {
  const A = m3FlowerUltraAssets; if (!A) return null;
  const visuals = {};
  for (const id of M3_FLOWER_IDS) {
    const group = id === 'lotus' ? A.lotus : A.lily;
    if (!group) return null;
    group.position.copy(id === 'lotus' ? M3_FLOWER_POS : M3_LAND_FLOWER_POS);
    group.scale.setScalar(id === 'lotus' ? 1.32 : 1.1);
    const materials = {};
    group.traverse((o) => {
      if (!o.isMesh) return;
      const srcName = (o.material && o.material.name) || '';
      const kind = srcName.includes('GOLD') ? 'gold' : (srcName.includes('BELL') ? 'bell' : (srcName.includes('PETAL') ? 'petal' : 'green'));
      if (!materials[kind]) materials[kind] = m3UltraMaterial(id, kind);
      o.material = materials[kind];
      o.frustumCulled = false;
    });
    const mats = Object.values(materials).map((mat) => ({ mat, base: mat.opacity }));
    const glowMat = new THREE.SpriteMaterial({
      map: m3GlowTexture, transparent: true, opacity: id === 'lotus' ? 0.42 : 0.30,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
    });
    glowMat.color.setRGB(...(id === 'lotus' ? [1.36, 1.13, 0.70] : [1.26, 1.02, 0.62]));
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(0, 0.19, 0);
    if (id === 'land') {
      const c = A.meta && A.meta.lily && A.meta.lily.center;
      if (c) glow.position.set(c[0], c[1], c[2]);
      else glow.position.copy(m3FlowerSets.standard.samples.land[0]);
    }
    const gs = id === 'lotus' ? 1.45 : 1.05;
    glow.scale.set(gs, gs, 1);
    group.add(glow);
    group.visible = false;
    m3RevealScene.add(group);
    visuals[id] = { group, glow, glowBase: id === 'lotus' ? 0.42 : 0.30, glowScale: gs, mats };
  }
  return { visuals, samples: {
    lotus: m3FlowerSets.standard.samples.lotus.slice(),
    land: m3FlowerSets.standard.samples.land.slice(),
  } };
}
function applyM3FlowerDetail(detail) {
  if (!m3FlowerSets) return 'standard';
  const d = detail === 'ultra' && m3FlowerSets.ultra ? 'ultra' : 'standard';
  for (const key of Object.keys(m3FlowerSets)) {
    if (key === d) continue;
    for (const id of M3_FLOWER_IDS) {
      const vis = m3FlowerSets[key].visuals[id];
      if (vis && vis.group) vis.group.visible = false;
    }
  }
  m3ActiveFlowerDetail = d;
  m3FlowerVisuals = m3FlowerSets[d].visuals;
  m3FlowerSamplesLocal = m3FlowerSets[d].samples;
  syncM3Reveal(performance.now());
  return d;
}
function setM3FlowerDetail(detail) {
  if (detail !== 'ultra' && detail !== 'standard') return m3ActiveFlowerDetail;
  visualCfg.flowerDetail = detail;
  const actual = applyM3FlowerDetail(detail);
  saveVisualSettings(); syncVisualUI();
  return actual;
}

// ── materials ──────────────────────────────────────────────────────────────
function hdr(hex, mult) { return new THREE.Color(hex).multiplyScalar(mult); }
const ENV_MULT = 0.68;

function tileMaterial(fam, opts = {}) {
  const t = tileTex[fam];
  const m = new THREE.MeshStandardMaterial({
    map: t.albedo, normalMap: t.normal, roughnessMap: t.rough,
    roughness: 1.0, metalness: 0.0,
    color: opts.color !== undefined ? opts.color : 0xffffff,
    envMapIntensity: (opts.env !== undefined ? opts.env : 0.75) * ENV_MULT,
    normalScale: new THREE.Vector2(opts.normal !== undefined ? opts.normal : 0.72, opts.normal !== undefined ? opts.normal : 0.72),
  });
  if (opts.emissive) {
    m.emissiveMap = tileTex.caustic;
    m.emissive = new THREE.Color(opts.emissiveColor || 0xffffff);
    m.emissiveIntensity = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0.82;
  }
  return m;
}

function createMaterials() {
  MATS = {};
  MATS['M_Tile_Lilac_Rose'] = tileMaterial('lilac', { env: 0.62, normal: 0.70 });
  MATS['M_Tile_Butter_Yellow'] = tileMaterial('butter', { env: 0.58, normal: 0.70 });
  MATS['M_Tile_Ceiling_IceBlue'] = tileMaterial('ice', { env: 0.60, normal: 0.68 });
  MATS['M_Tile_Deck_FrostedBlue'] = tileMaterial('ice', { env: 0.56, normal: 0.68 });
  MATS['M_Tile_Deep_Teal'] = tileMaterial('teal', { env: 0.72, normal: 0.72 });
  MATS['M_Tile_Night_Indigo'] = tileMaterial('niche', { env: 0.46, normal: 0.64 });
  MATS['M_Tile_PaleBlue_Border'] = tileMaterial('ice', { env: 0.60, normal: 0.64 });
  MATS['M_Tile_Rose_Coping'] = tileMaterial('rose', { env: 0.64, normal: 0.68 });
  MATS['M_Tile_Pool_Blue_Mosaic'] = tileMaterial('pool', {
    env: 0.82, normal: 0.74, color: 0xffffff,
    emissive: true, emissiveColor: 0xffffff, emissiveIntensity: 0.14,
  });
  MATS['M_Tile_PoolSteps_Butter'] = tileMaterial('butter', { env: 0.66, normal: 0.70 });
  MATS['M_Tile_Gallery_Frost'] = tileMaterial('gallery', { env: 0.62, normal: 0.68 });
  MATS['M_Tile_Gallery_TealMosaic'] = tileMaterial('teal', { env: 0.72, normal: 0.72 });
  const misc = tileTex.misc;
  // Painted / enameled steel is a dielectric coat, not bare metal: lower metalness,
  // satin roughness with orange-peel normal + dust/pinhole roughness variation.
  MATS['M_Enamel_NightSlate'] = new THREE.MeshStandardMaterial({
    color: 0x193433, roughness: 0.38, metalness: 0.10, envMapIntensity: 0.88 * ENV_MULT,
    normalMap: misc.paintNormal, normalScale: new THREE.Vector2(0.30, 0.30),
    roughnessMap: misc.paintRough,
  });
  MATS['M_PaintedPipe_Teal'] = new THREE.MeshStandardMaterial({
    color: 0x1c5150, roughness: 0.48, metalness: 0.06, envMapIntensity: 0.78 * ENV_MULT,
    normalMap: misc.paintNormal, normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: misc.paintRough,
  });
  // Brushed stainless steel: real albedo + anisotropic streak roughness + micro normal.
  MATS['M_Steel_DullBrushed'] = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: misc.steelAlbedo, roughness: 1.0, metalness: 0.94,
    roughnessMap: misc.steelRough, normalMap: misc.steelNormal,
    normalScale: new THREE.Vector2(0.24, 0.24), envMapIntensity: 0.95 * ENV_MULT,
  });
  const emit = (hex, mult) => new THREE.MeshBasicMaterial({ color: hdr(hex, mult), map: misc.mottle });
  MATS['M_Emit_Ceiling_Strip_ColdOpal'] = emit(0xe2eee7, 1.55);
  MATS['M_Emit_LightWell_FrostedSky'] = emit(0xe5f0e9, 1.70);
  MATS['M_Emit_LightWell_Small'] = emit(0xdbeae1, 1.42);
  MATS['M_Emit_Tunnel_ColdSlit'] = emit(0x7c958a, 0.30);
  MATS['M_Emit_FrostedBlindWindow'] = emit(0xc8dcd1, 1.05);
  MATS['M_Emit_Gallery_ColdStrip'] = emit(0xd8e8dc, 2.40);
  MATS['M_Emit_Gallery_FrostedWindow'] = emit(0xd2e6da, 1.80);
  MATS['M_Emit_Gallery_Portal'] = emit(0xe4f0e4, 2.80);

  // Raster-only depth-bias hierarchy for coplanar architecture. Blender boxes that
  // are harmless in Cycles ray tracing share faces exactly (pool rim): the basin
  // wall top / inner face, deck cells, coping inner face and teal band all overlap.
  // Settle those ties deterministically without moving shared Cycles geometry:
  //   teal band (inlaid)  <  rose coping  <  deck  <  blue pool mosaic
  // Also: tunnel jamb Night_Indigo wins over the coincident Lilac_Rose wall cut.
  // (negative polygon offset pulls toward the camera, positive pushes away).
  for (const [key, factor, units] of [
    ['M_Tile_Deep_Teal', -1, -1],
    ['M_Tile_Lilac_Rose', 1, 1],
    ['M_Tile_Deck_FrostedBlue', 1, 1],
    ['M_Tile_Pool_Blue_Mosaic', 2, 2],
  ]) {
    const m = MATS[key];
    if (m) { m.polygonOffset = true; m.polygonOffsetFactor = factor; m.polygonOffsetUnits = units; }
  }

  const missing = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const key = o.name.replace(/^WALK__/, '');
    const mat = MATS[key];
    if (mat) o.material = mat; else missing.push(o.name);
    o.frustumCulled = true;
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    o.castShadow = false; o.receiveShadow = false;
  });
  if (missing.length) console.warn('[WALK] materials missing for:', missing);
  scene.add(gltf.scene);
}

// ── lights ────────────────────────────────────────────────────────────────
function setupLights() {
  hemiLight = new THREE.HemisphereLight(0xd4ded8, 0x101915, 0.44);
  scene.add(hemiLight);
  keyLight = new THREE.DirectionalLight(0xd7e2dc, 0.16);
  keyLight.position.set(-4.0, 9.5, 4.0);
  scene.add(keyLight);
  scene.add(keyLight.target);
  wellLights = [];
  for (const z of WELLS_CENTRAL) {
    const l = new THREE.PointLight(0xdbe8e1, 30.0, 16.0, 2.0);
    l.position.set(0, 5.75, z);
    scene.add(l); wellLights.push(l);
  }
  for (const w of WELLS_SIDE) {
    const l = new THREE.PointLight(0xd7e5de, 13.5, 11.0, 2.0);
    l.position.set(w.x, 5.75, w.z);
    scene.add(l); wellLights.push(l);
  }
  galleryLights = [];
  for (const z of [-31.8, -38.0, -44.2, -50.0]) {
    const l = new THREE.PointLight(0xcfe4d8, 22.0, 14.0, 2.0);
    l.position.set(0, 2.55, z);
    scene.add(l); galleryLights.push(l);
  }
  applyLightBudget();
}
function applyLightBudget() {
  const n = CFG[state.quality].lights;
  for (let i = 0; i < wellLights.length; i++) wellLights[i].visible = i < n;
  const g = CFG[state.quality].galleryLights || 0;
  for (let i = 0; i < galleryLights.length; i++) galleryLights[i].visible = i < g;
}
function countVisibleLights() {
  return wellLights.filter((l) => l.visible).length + galleryLights.filter((l) => l.visible).length;
}

// ── additive light shafts (no volumetric scattering, depth-faded shells) ───
// Tiny local indexed-geometry merge (position / normal / uv / index only). Kept
// inside walk.js rather than importing BufferGeometryUtils: the extra module was an
// avoidable boot dependency, and a failed import leaves the loader stuck before the
// module's own try/catch can show an error. Handles exactly the beam + water planes.
function mergeSimpleGeometries(geometries) {
  const names = Object.keys(geometries[0].attributes);
  let vertexTotal = 0, indexTotal = 0;
  for (const g of geometries) {
    vertexTotal += g.attributes.position.count;
    indexTotal += g.index ? g.index.count : g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const first = geometries[0].attributes[name];
    const size = first.itemSize;
    const arr = new Float32Array(vertexTotal * size);
    let off = 0;
    for (const g of geometries) {
      const a = g.attributes[name];
      arr.set(a.array.subarray(0, a.count * size), off);
      off += a.count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  const idx = vertexTotal > 65535 ? new Uint32Array(indexTotal) : new Uint16Array(indexTotal);
  let vOff = 0, iOff = 0;
  for (const g of geometries) {
    const n = g.index ? g.index.count : g.attributes.position.count;
    for (let i = 0; i < n; i++) idx[iOff + i] = (g.index ? g.index.getX(i) : i) + vOff;
    vOff += g.attributes.position.count; iOff += n;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

function buildBeams() {
  const beamShader = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(0.68, 0.78, 0.74) },
      uIntensity: { value: 0.11 },
    },
    vertexShader: `
      varying vec3 vWPos; varying vec3 vWNormal; varying float vH;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vWNormal = normalize(mat3(modelMatrix) * normal);
        vH = clamp((position.y - 0.16) / (6.43 - 0.16), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uIntensity;
      varying vec3 vWPos; varying vec3 vWNormal; varying float vH;
      void main() {
        vec3 V = normalize(cameraPosition - vWPos);
        float facing = abs(dot(normalize(vWNormal), V));
        float core = pow(facing, 2.0);
        float h = mix(0.12, 1.0, smoothstep(0.0, 0.85, vH));
        float a = uIntensity * core * h;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  function beamGeometry(hw, hz) {
    const nseg = 28, nz = 8, zb = 0.16, zt = 6.43;
    const pos = [], idx = [];
    for (let j = 0; j <= nz; j++) {
      const f = j / nz;
      const y = zb + (zt - zb) * f;
      const rx = (hw * 1.36) * (1 - f) + (hw * 0.88) * f;
      const rz = (hz * 1.30) * (1 - f) + (hz * 0.88) * f;
      for (let i = 0; i < nseg; i++) {
        const a = 2 * Math.PI * i / nseg;
        pos.push(rx * Math.cos(a), y, rz * Math.sin(a));
      }
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nseg; i++) {
      const i2 = (i + 1) % nseg, a = j * nseg + i, b = j * nseg + i2, c = (j + 1) * nseg + i2, d = (j + 1) * nseg + i;
      idx.push(a, b, c, a, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  const central = beamGeometry(1.5, 1.05), side = beamGeometry(0.95, 0.80);
  const parts = [];
  for (const z of WELLS_CENTRAL) {
    const g = central.clone(); g.translate(0, 0, z); parts.push(g);
  }
  for (const w of WELLS_SIDE) {
    const g = side.clone(); g.translate(w.x, 0, w.z); parts.push(g);
  }
  // All 9 beam shells have one shared additive shader → merge into one mesh (9→1 draws).
  const mergedBeamGeo = mergeSimpleGeometries(parts);
  for (const g of parts) g.dispose();
  central.dispose(); side.dispose();
  const beamMesh = new THREE.Mesh(mergedBeamGeo, beamShader);
  beamMesh.renderOrder = 3; beamMesh.frustumCulled = true; beamsGroup.add(beamMesh);
  beamsGroup.userData.material = beamShader;
}

// ── additive bloom-like halos for wells and strips (cheap, no post pass) ───
function buildHalos() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(238,248,242,1)');
  gr.addColorStop(0.10, 'rgba(213,235,225,0.88)');
  gr.addColorStop(0.30, 'rgba(168,205,191,0.34)');
  gr.addColorStop(0.65, 'rgba(100,140,127,0.07)');
  gr.addColorStop(1, 'rgba(65,100,88,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const halos = [];
  // One InstancedBufferGeometry replaces ~70 individual additive Sprite draw calls.
  // The billboard math + additive RGBA blend reproduce SpriteMaterial's output, with
  // opacity folded into the per-instance linear colour (see glow-sprite note below).
  const add = (x, y, z, sx, sy, opacity, hex) => {
    const col = new THREE.Color(hex);
    halos.push({ x, y, z, sx, sy, r: col.r * opacity, g: col.g * opacity, b: col.b * opacity });
  };
  for (const z of WELLS_CENTRAL) add(0, 6.10, z, 5.2, 4.0, 0.12, 0xd5e8de);
  for (const w of WELLS_SIDE) add(w.x, 6.08, w.z, 3.1, 2.5, 0.10, 0xd0e5da);
  for (const x of STRIP_X) for (const z of STRIP_Z) add(x, 6.06, z, 1.1, 2.5, 0.065, 0xd3e8de);
  // flooded gallery: mint strip glow, window and portal bleed (all additive, no post pass)
  for (let z = -30.5; z > -51.0; z -= 3.0) add(0, 2.76, z, 1.05, 2.2, 0.075, 0xcde3d6);
  for (let k = 0; k < 6; k++) {
    const z = -30.8 - 4.0 * k;
    for (const sx of [-1, 1]) add(sx * 3.93, 1.95, z, 1.05, 1.28, 0.045, 0xc9e2d4);
  }
  for (const sx of [-1, 1]) add(sx * 1.18, 1.08, -51.50, 1.55, 2.30, 0.10, 0xd9e9de);

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const n = halos.length;
  const centers = new Float32Array(n * 3), scales = new Float32Array(n * 2), colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const h = halos[i];
    centers.set([h.x, h.y, h.z], i * 3); scales.set([h.sx, h.sy], i * 2); colors.set([h.r, h.g, h.b], i * 3);
  }
  g.setAttribute('iCenter', new THREE.InstancedBufferAttribute(centers, 3));
  g.setAttribute('iScale', new THREE.InstancedBufferAttribute(scales, 2));
  g.setAttribute('iColor', new THREE.InstancedBufferAttribute(colors, 3));
  g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    uniforms: { tGlow: { value: glowTex } },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute vec3 iCenter; attribute vec2 iScale; attribute vec3 iColor;
      varying vec2 vUv; varying vec3 vColor;
      void main() {
        vec4 mv = viewMatrix * vec4(iCenter, 1.0);
        mv.xy += vec2(position.x * iScale.x, position.y * iScale.y);
        gl_Position = projectionMatrix * mv;
        vUv = uv; vColor = iColor;
      }`,
    fragmentShader: `
      uniform sampler2D tGlow;
      varying vec2 vUv; varying vec3 vColor;
      void main() {
        vec4 tx = texture2D(tGlow, vUv);
        gl_FragColor = vec4(tx.rgb * vColor, tx.a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 2; glowGroup.add(mesh);
  glowGroup.userData.material = mat; glowGroup.userData.haloCount = n;
}

// ── water: Fresnel / Beer–Lambert absorption * shared planar reflection ─────
// w3 (water pass 3): the old normal map had ~0.70 RMS slope (saturated ±1), so the
// reflection looked like warped oil rings. The new map is ~0.067 RMS slope and the
// shader uses physical F0 = 0.025, a depth-dependent transmission and a physically
// balanced alpha. All surfaces still share ONE reflection target.
function setupWater() {
  const sharedU = {
    tReflection: { value: reflRT.texture },
    tNormal: { value: tileTex.waterNormal },
    uTextureMatrix: { value: new THREE.Matrix4() },
    uTime: { value: 0 },
    uDistort: { value: 0.14 },
    uDeepColor: { value: new THREE.Color(0.004, 0.018, 0.013) },
    uTint: { value: new THREE.Color(0.030, 0.075, 0.052) },
    uAbsorb: { value: 0.55 },
    uReflectionGain: { value: 1.0 },
    uDebug: { value: 0.0 },
    uRipples: { value: Array.from({ length: RIPPLE_SLOTS }, () => new THREE.Vector4(0, 0, -1000, 0)) },
    // xy = normalized direction of the wading motion; z = per-step lobe phase; w = irregularity
    uRippleDirs: { value: Array.from({ length: RIPPLE_SLOTS }, () => new THREE.Vector4(0, -1, 0, 0.09)) },
    // xy = wake origin, zw = normalized movement direction; strength smoothes in/out in JS
    uWake: { value: new THREE.Vector4(0, 0, 0, -1) },
    uWakeStrength: { value: 0 },
  };
  const vertex = `
      uniform mat4 uTextureMatrix;
      varying vec4 vRefl; varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vRefl = uTextureMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`;
  const fragment = `
      precision highp float;
      uniform sampler2D tReflection; uniform sampler2D tNormal;
      uniform float uTime, uDistort, uReflectionGain, uDebug, uDepth, uAbsorb;
      uniform vec4 uRipples[${RIPPLE_SLOTS}];
      uniform vec4 uRippleDirs[${RIPPLE_SLOTS}];
      uniform vec4 uWake;
      uniform float uWakeStrength;
      uniform vec3 uDeepColor, uTint;
      varying vec4 vRefl; varying vec3 vWorld;
      void main() {
        vec2 baseUv = vWorld.xz * 0.43;
        vec3 n1 = texture2D(tNormal, baseUv + vec2(uTime * 0.009, uTime * 0.004)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(tNormal, baseUv * 2.17 + vec2(-uTime * 0.015, uTime * 0.012)).xyz * 2.0 - 1.0;
        vec3 n3 = texture2D(tNormal, baseUv * 0.53 + vec2(uTime * 0.0025, -uTime * 0.0035)).xyz * 2.0 - 1.0;
        // Subtle multi-scale capillary slopes; the new map never saturates.
        vec2 slope = n1.xy * 0.52 + n2.xy * 0.27 + n3.xy * 0.38;
        // Local wading ripples v3: directional, irregular lobes instead of a perfect
        // circle; faster front (1.55 m/s, was 0.48) so the leading arc is visible ahead
        // without turning; a smooth 1.05 s tail fade + attack; 8 slots keep old steps
        // alive through their fade instead of being overwritten while still visible.
        float rippleGlint = 0.0;
        for (int i = 0; i < ${RIPPLE_SLOTS}; i++) {
          vec4 rp = uRipples[i];
          float age = uTime - rp.z;
          if (age > 0.0 && age < ${RIPPLE_LIFE} && rp.w > 0.001) {
            vec4 rd = uRippleDirs[i];
            vec2 dv = vWorld.xz - rp.xy;
            float r0 = length(dv);
            vec2 u = dv / max(r0, 0.0001);
            vec2 perp = vec2(-rd.y, rd.x);
            float ca = dot(u, rd.xy);
            float sa = dot(u, perp);
            float cos2 = ca * ca - sa * sa;
            float sin2 = 2.0 * ca * sa;
            // Direction-biased, slightly pear/lobe-shaped front: never a plain circle.
            float lobe = 1.0 + 0.085 * ca + rd.w * (0.55 * cos2 * cos(rd.z) + 0.45 * sin2 * sin(rd.z));
            float rr = r0 / max(lobe, 0.72);
            float front = 0.085 + age * ${RIPPLE_SPEED};
            float band = ${RIPPLE_BAND0} + age * ${RIPPLE_BAND_GROWTH};
            float attack = smoothstep(0.0, 0.07, age);
            float tail = 1.0 - smoothstep(${RIPPLE_LIFE - RIPPLE_FADE}, ${RIPPLE_LIFE}, age);
            float env = exp(-age * ${RIPPLE_DECAY}) * attack * tail * (1.0 - smoothstep(0.0, band, abs(rr - front)));
            float wave = sin((rr - front) * 32.0) + 0.32 * sin((rr - front) * 56.0 + 1.7 + rd.z * 0.25);
            float dirW = 0.72 + 0.28 * ca;
            slope += u * (wave * env * rp.w * 0.95 * dirW);
            rippleGlint += max(wave, 0.0) * env * rp.w * dirW;
          }
        }
        // Continuous wake while wading: two curved V arms trailing behind the actual
        // displacement direction, a churned centre strip, and a faint bow shoulder ahead.
        if (uWakeStrength > 0.001) {
          vec2 wd = uWake.zw;
          float wl = length(wd);
          wd = wl > 0.0001 ? wd / wl : vec2(0.0, -1.0);
          vec2 wp = vec2(-wd.y, wd.x);
          vec2 dvw = vWorld.xz - uWake.xy;
          float al = dot(dvw, wd);
          float si = dot(dvw, wp);
          float behind = max(-al, 0.0);
          float ahead = max(al, 0.0);
          float endFade = 1.0 - smoothstep(2.05, 2.95, behind);
          float wAmt = uWakeStrength * endFade;
          // trailing V arms
          float arm = 0.10 + behind * 0.27;
          float armD = abs(si) - arm;
          float armW = 0.060 + behind * 0.030;
          float armEnv = exp(-(armD * armD) / (armW * armW));
          float backIn = smoothstep(0.035, 0.26, behind);
          float armDecay = exp(-behind * 0.58);
          float armWave = sin(armD * 38.0 - behind * 5.0 + uTime * 1.8) + 0.30 * sin(armD * 61.0 + behind * 7.0 + 0.8);
          float armAmp = armEnv * backIn * armDecay * wAmt;
          slope += wp * sign(si) * (armWave * armAmp * 0.62);
          rippleGlint += max(armWave, 0.0) * armAmp * 0.42;
          // turbulent centre strip
          float stripW = 0.07 + behind * 0.10;
          float stripEnv = exp(-(si * si) / (stripW * stripW)) * exp(-behind * 1.05) * smoothstep(0.02, 0.18, behind) * wAmt;
          float churn = sin(si * 42.0 + behind * 23.0 + uTime * 5.0) * 0.55 + sin(behind * 33.0 - si * 37.0 + uTime * 3.2 + 1.4) * 0.30;
          slope += wp * (churn * stripEnv * 0.50) + wd * (sin(behind * 27.0 - uTime * 2.3) * stripEnv * 0.20);
          rippleGlint += max(churn, 0.0) * stripEnv * 0.35;
          // faint bow shoulders ahead of the wader
          float bowD = abs(si) - (0.14 + ahead * 0.42);
          float bowEnv = exp(-(bowD * bowD) / (0.075 * 0.075)) * exp(-ahead * 2.2) * smoothstep(0.01, 0.14, ahead) * uWakeStrength;
          float bowWave = sin(bowD * 30.0 + ahead * 7.0 + uTime * 2.0);
          slope += wp * sign(si) * (bowWave * bowEnv * 0.24);
          rippleGlint += max(bowWave, 0.0) * bowEnv * 0.16;
        }
        vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 V = normalize(cameraPosition - vWorld);
        float ndv = clamp(dot(N, V), 0.001, 1.0);
        // Water F0 ~0.02 (slightly raised for the low-light interior), Schlick Fresnel.
        float fres = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);
        vec4 p = vRefl;
        p.xy += slope * uDistort * p.w;
        vec2 ruv = clamp(p.xy / p.w, 0.002, 0.998);
        vec3 refl = texture2D(tReflection, ruv).rgb * uReflectionGain;
        // Flat-basin approximation: path length grows at grazing angles (no depth pass).
        float path = uDepth * (1.0 + 0.55 * pow(1.0 - ndv, 2.0));
        float trans = exp(-uAbsorb * path);      // Beer–Lambert transmission
        vec3 scatter = uDeepColor + uTint * (0.06 + 0.08 * (1.0 - ndv));
        float alpha = 1.0 - (1.0 - fres) * trans;
        alpha = clamp(alpha, 0.012, 0.985);
        // Energy-conserving air/water interface: reflected part + absorbed/scattered body.
        vec3 col = (fres * refl + (1.0 - fres) * (1.0 - trans) * scatter) / alpha;
        col += vec3(0.50, 0.68, 0.62) * (rippleGlint * 0.022 / max(alpha, 0.20));
        if (uDebug > 0.5) { col = refl; alpha = 0.97; }
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
  const make = (depth) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.FrontSide,
    blending: THREE.NormalBlending, toneMapped: true,
    uniforms: { ...sharedU, uDepth: { value: depth } },
    vertexShader: vertex, fragmentShader: fragment,
  });
  // Water depth now matches the raised runtime wading floor (WADE_FLOOR = −1.15 m → 1.07 m).
  // The absorption model therefore sees the real shallow-water thickness and reveals more bottom.
  const poolMat = make(+WADE_DEPTH.toFixed(2));
  const galleryMat = make(+(WATER_Y - GALLERY_FLOOR).toFixed(2));
  waterMats = [poolMat, galleryMat];
  waterMat = poolMat;                  // shared uTime / uTextureMatrix / uRipples / debug uniforms
  // All three pools share identical depth now → bake their plane transforms and merge
  // into one mesh. The two gallery channels likewise merge into one. Water draws 5→2.
  const poolParts = [];
  for (const p of POOLS) {
    const g = new THREE.PlaneGeometry(p.hw * 2 - 0.035, p.hd * 2 - 0.035, 1, 1);
    g.rotateX(-Math.PI / 2); g.translate(p.x, WATER_Y, p.z); poolParts.push(g);
  }
  const poolGeo = mergeSimpleGeometries(poolParts);
  for (const g of poolParts) g.dispose();
  const poolWater = new THREE.Mesh(poolGeo, poolMat);
  poolWater.renderOrder = 1; waterGroup.add(poolWater); waterMeshes.push(poolWater);
  // the two shallow side channels of the flooded service gallery share the same water level
  // (Blender z = -0.08) and therefore the same single planar reflection target
  const gx0 = 0.655, gx1 = GALLERY.x - 0.02;
  const gz = (GALLERY.z0 + GALLERY.z1) / 2;
  const channelParts = [];
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(gx1 - gx0, GALLERY.z1 - GALLERY.z0, 1, 1);
    g.rotateX(-Math.PI / 2); g.translate(s * (gx1 + gx0) / 2, WATER_Y, gz); channelParts.push(g);
  }
  const channelGeo = mergeSimpleGeometries(channelParts);
  for (const g of channelParts) g.dispose();
  const channelWater = new THREE.Mesh(channelGeo, galleryMat);
  channelWater.renderOrder = 1; waterGroup.add(channelWater); waterMeshes.push(channelWater);
}

function resetBodycam() {
  bodycam.yaw = player.yaw; bodycam.pitch = player.pitch; bodycam.prevYaw = player.yaw;
  bodycam.roll = 0; bodycam.gait = 0; bodycam.stepDist = 0; bodycam.impact = 0;
  bodycam.side = 0; bodycam.yawRate = 0; bodycam.gaitAmp = 0; bodycam.bobY = 0; bodycam.swayX = 0;
}

// Camera-hand steadiness preview. At full sanity (default 100) the handheld
// camera image keeps only 18% of the authored body shake (82% reduction). At
// sanity 0 the amplitude is 130% of the base rig — the hook for future sanity
// hand tremor. This factor is applied only through the camera-held progress,
// so normal walking without the camera keeps its original bodycam feel.
const CAMERA_SHAKE_AT_FULL_SANITY = 0.18;
function cameraShakeScale() {
  const sanity = Math.max(0, Math.min(100, Number(state.sanity) || 0)) / 100;
  return CAMERA_SHAKE_AT_FULL_SANITY + (1.30 - CAMERA_SHAKE_AT_FULL_SANITY) * (1 - sanity);
}
function cameraHeldShakeScale() {
  return camState.ready ? 1 - (1 - cameraShakeScale()) * camState.progress : 1;
}

// Body-worn camera kinematics: aim lags a little, chest rolls with strafing and looking,
// breathing never stops, and every footfall lands as a damped camera shock. The footfall
// phase runs on dry tile too (the old water-only eye bob never moved on dry land).
function updateBodycam(dt, t) {
  const active = state.mode === 'playing' && bodycam.enabled;
  const sp = active ? clamp(player.actualSpeed || 0, 0, 4.2) : 0;
  const moving = sp > 0.12;
  const stride = sp > 2.5 ? 1.06 : 0.74;
  if (moving) {
    bodycam.stepDist += sp * dt;
    bodycam.gait += (sp * dt / stride) * Math.PI;
    while (bodycam.stepDist >= stride) {
      bodycam.stepDist -= stride;
      bodycam.impact = Math.min(1.2, sp / 2.05) * (player.inWater ? 0.95 : 0.62);
    }
  } else if (active) {
    bodycam.stepDist = 0;
  }
  bodycam.impact *= Math.exp(-dt * 9.5);
  if (bodycam.enabled) {
    const dyaw = Math.atan2(Math.sin(player.yaw - bodycam.yaw), Math.cos(player.yaw - bodycam.yaw));
    bodycam.yaw += dyaw * (1 - Math.exp(-dt * 15.0));
    bodycam.pitch += (player.pitch - bodycam.pitch) * (1 - Math.exp(-dt * 18.0));
    bodycam.yawRate = Math.atan2(Math.sin(bodycam.yaw - bodycam.prevYaw), Math.cos(bodycam.yaw - bodycam.prevYaw)) / Math.max(dt, 0.001);
    bodycam.prevYaw = bodycam.yaw;
    const strafe = active ? ((isActionHeld('right') ? 1 : 0) - (isActionHeld('left') ? 1 : 0)) : 0;
    const shake = visualCfg.shake * cameraHeldShakeScale();  // visual setting × sanity steadiness while holding camera
    bodycam.side += (strafe * clamp(sp / 2.05, 0, 1.2) - bodycam.side) * (1 - Math.exp(-dt * 6.0));
    let rollTarget = (-bodycam.side * 0.022 - clamp(bodycam.yawRate, -2.2, 2.2) * 0.016 + Math.sin(bodycam.gait) * 0.006 * clamp(sp / 2.05, 0, 1.2)) * shake;
    rollTarget *= player.inWater ? 1.2 : 1.0;
    bodycam.roll += (rollTarget - bodycam.roll) * (1 - Math.exp(-dt * 5.5));
    const gaitAmp = clamp(sp / 2.05, 0, 1.25);
    bodycam.gaitAmp = gaitAmp;
    bodycam.swayX = Math.sin(bodycam.gait) * 0.012 * gaitAmp * shake;
    bodycam.bobY = (Math.sin(bodycam.gait * 2.0) * 0.014 * gaitAmp + bodycam.impact * 0.022 * (player.inWater ? 1.1 : 1.0)) * shake;
    bodycam.breath = Math.sin(t * 1.18);
    const rightX = Math.cos(bodycam.yaw), rightZ = -Math.sin(bodycam.yaw);
    camera.position.set(player.x + rightX * bodycam.swayX, player.eyeY + bodycam.bobY + bodycam.breath * 0.002 * shake, player.z + rightZ * bodycam.swayX);
    camera.rotation.set(
      bodycam.pitch + (Math.sin(t * 1.18) * 0.0010 + Math.sin(t * 0.61 + 0.4) * 0.0005 - bodycam.impact * 0.006) * shake,
      bodycam.yaw + (Math.sin(t * 0.37) * 0.0014 + Math.sin(t * 0.83 + 1.7) * 0.0006) * shake,
      bodycam.roll + Math.sin(t * 0.43) * 0.0012 * shake
    );
  } else {
    camera.position.set(player.x, player.eyeY, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
  }
  if (camera.fov !== bodycam.fov) { camera.fov = bodycam.fov; camera.updateProjectionMatrix(); }
}

function setViewFromPlayer() {
  camera.position.set(player.x, player.eyeY, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
}

// Runtime-only wading modeling: raise the three pool floors to −1.15 m with a new
// world-projected pool-mosaic plane per basin. Old deep floors / the lower two central
// steps are hidden underneath; the original .blend / GLB / Cycles renders stay untouched.
// One merged mesh = only one extra draw call, no extra textures.
function setupWadingGeometry() {
  const pos = [], nor = [], uvs = [], idx = [];
  const span = 0.15 * 4.0; // pool texture span: 4 × 15 cm mosaics, matches walk_export_glb.py MAT_TILE
  for (const p of POOLS) {
    const x0 = p.x - p.hw, x1 = p.x + p.hw, z0 = p.z - p.hd, z1 = p.z + p.hd;
    const y = WADE_FLOOR;
    const b = pos.length / 3;
    // CCW from above → +Y normal. u/v follow the original Blender box world projection.
    const corners = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];
    for (const [x, z] of corners) {
      pos.push(x, y, z);
      nor.push(0, 1, 0);
      uvs.push(x / span, -z / span);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, MATS['M_Tile_Pool_Blue_Mosaic']);
  m.name = 'WADE_RaisedPoolFloors';
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  m.frustumCulled = false;
  scene.add(m);
  wadingFloorMesh = m;
}

function spawnRipple(x, z, strength = 1, kind = 'step', vx = 0, vz = 0) {
  if (!waterMat) return false;
  const arr = waterMat.uniforms.uRipples.value;
  // Direction comes from the actual displacement of the wader; if that is too small
  // (e.g. the first frame of wading), fall back to velocity then facing.
  let dlen = Math.hypot(vx, vz);
  if (dlen < 0.02) { vx = player.vx; vz = player.vz; dlen = Math.hypot(vx, vz); }
  if (dlen < 0.02) { vx = -Math.sin(player.yaw); vz = -Math.cos(player.yaw); dlen = 1; }
  const dx = vx / dlen, dz = vz / dlen;
  let slot = 0;
  for (let i = 1; i < arr.length; i++) if (arr[i].z < arr[slot].z) slot = i;
  arr[slot].set(x, z, waterClock, clamp(strength, 0.05, 2.0));
  const phase = Math.random() * Math.PI * 2;
  waterMat.uniforms.uRippleDirs.value[slot].set(dx, dz, phase, 0.075 + Math.random() * 0.055);
  rippleStats.spawned++;
  rippleStats.last = {
    kind, x: +x.toFixed(2), z: +z.toFixed(2), strength: +strength.toFixed(2),
    at: +waterClock.toFixed(3), slot, dirX: +dx.toFixed(2), dirZ: +dz.toFixed(2), lobePhase: +phase.toFixed(2),
  };
  return true;
}

function renderReflection() {
  if (!waterMat || !reflRT) return;
  const v = reflScratch.v, upW = reflScratch.upW, mp = reflScratch.mp, md = reflScratch.md, mu = reflScratch.mu;
  waterGroup.visible = false; beamsGroup.visible = false; glowGroup.visible = false;
  waterClipPlane.constant = -WATER_Y;        // clip everything below the water plane
  reflCam.fov = camera.fov; reflCam.aspect = camera.aspect; reflCam.near = camera.near; reflCam.far = camera.far;
  reflCam.updateProjectionMatrix();
  camera.getWorldDirection(v);
  upW.set(0, 1, 0).applyQuaternion(camera.quaternion);
  mp.set(camera.position.x, 2 * WATER_Y - camera.position.y, camera.position.z);
  md.set(v.x, -v.y, v.z);
  mu.set(upW.x, -upW.y, upW.z);
  reflCam.position.copy(mp);
  reflCam.up.copy(mu);
  reflCam.lookAt(reflScratch.target.copy(mp).add(md));
  reflCam.updateMatrixWorld(true);
  textureMatrix.set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1);
  textureMatrix.multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
  waterMat.uniforms.uTextureMatrix.value.copy(textureMatrix);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(reflRT);
  renderer.render(scene, reflCam);
  renderer.setRenderTarget(prev);
  waterClipPlane.constant = 1000;
  waterGroup.visible = true; beamsGroup.visible = true; glowGroup.visible = true;
}

// Bodycam lens: main scene -> RGBA8 (MSAA) target -> one fullscreen pass.
// Barrel (action-cam) distortion + radial chromatic fringing + vignette + sensor grain,
// plus 4 cheap back-samples along the camera-turn vector for short motion smear.
// Tone mapping / sRGB remain the renderer's normal path (tGTarget holds the already
// tone-mapped linear image; the pass only encodes to the screen).
function setupLensPost() {
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    lensCfg.enabled = false; return;   // graceful direct-render fallback on old GPUs
  }
  lensRT = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: true, stencilBuffer: false, generateMipmaps: false, samples: 2,
  });
  lensRT.texture.generateMipmaps = false;
  lensRT.texture.colorSpace = THREE.NoColorSpace;
  // LCD live-view target: same final lens image, used as the camera screen texture.
  camState.viewRT = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
  });
  camState.viewRT.texture.generateMipmaps = false;
  camState.viewRT.texture.colorSpace = THREE.SRGBColorSpace;
  lensMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      tScene: { value: lensRT.texture }, uTime: { value: 0 },
      uDistort: { value: lensCfg.distort }, uChroma: { value: lensCfg.chroma },
      uVignette: { value: lensCfg.vignette }, uGrain: { value: lensCfg.grain },
      uBlur: { value: new THREE.Vector2() }, uBlurStrength: { value: lensCfg.blur }, uExposure: { value: lensCfg.exposure },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tScene;
      uniform float uTime, uDistort, uChroma, uVignette, uGrain, uBlurStrength, uExposure;
      uniform vec2 uBlur;
      varying vec2 vUv;
      float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
      float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
      vec2 warp(vec2 c) { return c / (1.0 + uDistort * dot(c, c)); }
      vec3 RRTAndODTFit(vec3 v) {
        vec3 a = v * (v + 0.0245786) - 0.000090537;
        vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
        return a / b;
      }
      vec3 acesFilmic(vec3 color) {
        const mat3 inputMat = mat3(
          vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
        const mat3 outputMat = mat3(
          vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
        color *= uExposure / 0.6;
        color = inputMat * color;
        color = RRTAndODTFit(color);
        color = outputMat * color;
        return clamp(color, 0.0, 1.0);
      }
      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float r2 = dot(c, c);
        vec2 w = warp(c);
        float ca = uChroma * (0.25 + r2);
        vec3 col = vec3(
          texture2D(tScene, 0.5 + warp(c * (1.0 + ca)) * 0.5).r,
          texture2D(tScene, 0.5 + w * 0.5).g,
          texture2D(tScene, 0.5 + warp(c * (1.0 - ca)) * 0.5).b
        );
        float bl = length(uBlur);
        if (bl > 0.00045) {
          vec3 sum = col;
          for (int i = 1; i <= 4; i++) {
            vec2 b = warp(c - uBlur * (float(i) / 4.0) * 2.0);
            sum += texture2D(tScene, 0.5 + b * 0.5).rgb;
          }
          col = mix(col, sum / 5.0, uBlurStrength);
        }
        // The scene target is linear HDR (renderer tone mapping/encoding applies only to
        // the default framebuffer). Reproduce the original ACES + exposure here, then add
        // the lens residue in display-linear space and encode through the normal chunk.
        col = acesFilmic(col);
        // Screen-space burn-in formerly painted by two CSS gradients over the canvas.
        // Those 8-bit alpha gradients produced persistent contour banding. Reproduce the
        // same vignette inside the HDR pass (before final encode + Bayer dithering), so
        // the gradient never passes through an undithered 8-bit CSS layer.
        float vscale = uVignette / 0.30;
        float topA = 0.58 * clamp((vUv.y - 0.82) / 0.18, 0.0, 1.0);
        float botA = 0.68 * clamp((0.22 - vUv.y) / 0.22, 0.0, 1.0);
        float rA = length(c) / (2.0 * 0.92);
        float atmoA = 0.48 * clamp((rA - 0.54) / 0.46, 0.0, 1.0);
        float rB = length(vec2(c.x / (2.0 * 0.98), c.y / (2.0 * 0.96)));
        float bodyA = min(0.42, 0.13 * clamp((rB - 0.55) / 0.22, 0.0, 1.0) + 0.29 * clamp((rB - 0.77) / 0.23, 0.0, 1.0));
        float burn = (1.0 - topA * vscale) * (1.0 - botA * vscale) * (1.0 - atmoA * vscale) * (1.0 - bodyA * vscale);
        col *= 1.0 - uVignette * smoothstep(0.18, 1.25, r2);
        col *= clamp(burn, 0.0, 1.0);
        float n = hash21(gl_FragCoord.xy + floor(uTime * 24.0) * vec2(17.3, 9.1)) - 0.5;
        col += n * uGrain * (0.55 + 0.45 * (1.0 - clamp(dot(col, vec3(0.2)), 0.0, 1.0)));
        gl_FragColor = vec4(max(col, 0.0), 1.0);
        #include <colorspace_fragment>
        // Ordered dither at the final 8-bit output; ±½ LSB is enough to break contour
        // bands without introducing a visible pattern.
        gl_FragColor.rgb = clamp(gl_FragColor.rgb + (bayer4(gl_FragCoord.xy) - 0.5) / 255.0, 0.0, 1.0);
      }`,
  });
  lensScene = new THREE.Scene();
  lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lensMat);
  quad.frustumCulled = false; quad.renderOrder = 1000;
  lensScene.add(quad);
}

// ── M2 handheld digital-camera viewmodel / live-view ───────────────────────
function updateCameraViewProjection() {
  if (!camState.viewCamera || !camState.screenSize) return;
  // FINAL (user clarification 2026-12-31 pass 3): realistic full-size camera
  // held close to the eye — the same large centred framing chosen originally.
  // There is NO opaque backdrop: wherever the camera body/glass does not cover
  // the viewport, the ordinary full first-person world is still visible behind
  // it. Only the LCD image itself is the clean, aspect-fit live feed.
  const aspect = Math.max(0.2, canvas.width / Math.max(1, canvas.height));
  const lcdAspect = camState.screenSize.x / Math.max(1e-6, camState.screenSize.y);
  let hfrac = 0.78;
  let wfrac = hfrac * lcdAspect / aspect;
  if (wfrac > 0.92) { const k = 0.92 / wfrac; wfrac = 0.92; hfrac *= k; }
  const viewH = camState.screenSize.y / hfrac;
  const viewW = viewH * aspect;
  const vc = camState.viewCamera;
  vc.top = viewH / 2; vc.bottom = -viewH / 2;
  vc.left = -viewW / 2; vc.right = viewW / 2;
  vc.updateProjectionMatrix();
  camState.viewHeight = viewH;
  camState.viewWidth = viewW;
  camState.screenRect = { left: (1 - wfrac) / 2, top: (1 - hfrac) / 2, width: wfrac, height: hfrac };
  camState.handOffset = { x: 0, y: 0 };
  camState.lcdAspect = lcdAspect;
  camState.eyeAspect = aspect;
  // The live feed keeps the naked-eye aspect INSIDE the 3:2 LCD (letterboxed).
  let imgWfrac = 1, imgHfrac = 1;
  if (aspect > lcdAspect) imgHfrac = lcdAspect / aspect;
  else if (aspect < lcdAspect) imgWfrac = aspect / lcdAspect;
  const sr = camState.screenRect;
  camState.imageRect = {
    left: sr.left + sr.width * (1 - imgWfrac) / 2,
    top: sr.top + sr.height * (1 - imgHfrac) / 2,
    width: sr.width * imgWfrac,
    height: sr.height * imgHfrac,
  };
  if (camState.screenMat) camState.screenMat.uniforms.uLcdAspect.value = lcdAspect;
  if (cameraFinder) {
    const ir = camState.imageRect;
    cameraFinder.style.left = (ir.left * 100).toFixed(3) + '%';
    cameraFinder.style.top = (ir.top * 100).toFixed(3) + '%';
    cameraFinder.style.width = (ir.width * 100).toFixed(3) + '%';
    cameraFinder.style.height = (ir.height * 100).toFixed(3) + '%';
  }
}
function setupCameraViewmodel(gltf) {
  const root = gltf.scene;
  root.rotation.y = Math.PI;  // rear LCD (and its live view) faces the player
  root.updateMatrixWorld(true);
  const screen = root.getObjectByName('GEO_Cam_Screen');
  if (!screen) { console.warn('[WALK] camera screen mesh missing'); return; }
  // Original screen primitive has no UVs (blank dark panel). Add a 0..1 UV from
  // its local bounds so the live-view / review RT can be mapped onto the LCD.
  const g = screen.geometry;
  g.computeBoundingBox();
  if (!g.attributes.uv) {
    const p = g.attributes.position, b = g.boundingBox, arr = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      // root.rotation.y = PI mirrors the screen in world X; flip U so the LCD
      // reads the same left-to-right orientation as the naked-eye camera.
      arr[i * 2] = 1 - (p.getX(i) - b.min.x) / Math.max(1e-6, b.max.x - b.min.x);
      arr[i * 2 + 1] = (p.getY(i) - b.min.y) / Math.max(1e-6, b.max.y - b.min.y);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(arr, 2));
    g.attributes.uv.needsUpdate = true;
  }
  // LCD shader: samples either the neutral live view RT or the still-review
  // CanvasTexture, fitting the media by aspect (letterbox) instead of stretching
  // it to the 3:2 glass. uBlack drives the 150 ms shutter blackout.
  const screenMat = new THREE.ShaderMaterial({
    uniforms: {
      tView: { value: camState.viewRT ? camState.viewRT.texture : null },
      uLcdAspect: { value: 1.5 }, uMediaAspect: { value: 1.5 }, uBlack: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float;
      uniform sampler2D tView; uniform float uLcdAspect, uMediaAspect, uBlack; varying vec2 vUv;
      void main() {
        if (uBlack > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        vec2 uv = vUv;
        if (uMediaAspect > uLcdAspect) {
          float f = uLcdAspect / uMediaAspect; float lo = (1.0 - f) * 0.5;
          if (vUv.y < lo || vUv.y > lo + f) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          uv.y = (vUv.y - lo) / f;
        } else {
          float f = uMediaAspect / uLcdAspect; float lo = (1.0 - f) * 0.5;
          if (vUv.x < lo || vUv.x > lo + f) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          uv.x = (vUv.x - lo) / f;
        }
        gl_FragColor = texture2D(tView, uv);
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide, depthTest: true, depthWrite: true, toneMapped: false,
  });
  screen.material = screenMat;
  // User correction (2026-12-31): the bezel/body should read as black gunmetal,
  // not light grey. Darken the PBR base multiplier, keep all maps/normal/roughness.
  root.traverse((o) => {
    if (!o.isMesh || o === screen) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m && m.isMeshStandardMaterial) m.color.setRGB(0.18, 0.19, 0.20);
    }
  });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(screen);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // Top of the whole held model (after Y rotation). The lowering slide uses this
  // plus a safe margin, so no half-visible camera is ever hidden mid-drop.
  const heldBox = new THREE.Box3().setFromObject(root);
  const modelTopY = heldBox.max.y;
  const vs = new THREE.Scene();
  // Pass 2 correction: NO full-screen backdrop. The camera is a held foreground
  // object in the lower-right; the normal first-person world stays visible around it.
  vs.add(root);
  vs.add(new THREE.HemisphereLight(0xe7f1e7, 0x101814, 0.08));
  const key = new THREE.DirectionalLight(0xf0f5ec, 0.25);
  key.position.set(center.x - 0.08, center.y + 0.12, center.z + 0.26);
  key.target.position.set(center.x, center.y, center.z);
  vs.add(key); vs.add(key.target);
  const fill = new THREE.PointLight(0xbad7c7, 0.03, 3.0, 2.0);
  fill.position.set(center.x + 0.14, center.y - 0.05, center.z + 0.18);
  vs.add(fill);
  const vc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  vc.position.set(center.x, center.y, center.z + 1.0);
  vc.lookAt(center.x, center.y, center.z);
  vc.updateProjectionMatrix();
  let tris = 0, meshes = 0;
  root.traverse((o) => { if (o.isMesh) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; o.frustumCulled = false; } });
  // Regression probe for the horizontal-mirror fix: the screen vertex at the
  // player's far right must sample U=1 (right edge of the live image), not U=0.
  let screenUAtWorldRight = null;
  {
    screen.updateMatrixWorld(true);
    const pp = g.attributes.position, uu = g.attributes.uv, vtx = new THREE.Vector3();
    let bestX = -Infinity;
    for (let i = 0; i < pp.count; i++) {
      vtx.fromBufferAttribute(pp, i).applyMatrix4(screen.matrixWorld);
      if (vtx.x > bestX) { bestX = vtx.x; screenUAtWorldRight = uu.getX(i); }
    }
  }
  camState.root = root; camState.viewScene = vs; camState.viewCamera = vc;
  camState.screenMesh = screen; camState.screenMat = screenMat;
  camState.screenCenter = center.clone(); camState.screenSize = size.clone(); camState.modelTopY = modelTopY;
  camState.asset = { tris: Math.round(tris), meshes, strapRemoved: true, textures: '1024', removedTris: 2016, sourceTris: 12290, hasScreenUV: true,
    bodyTintLinear: [0.18, 0.19, 0.20], screenUAtWorldRight: screenUAtWorldRight === null ? null : +screenUAtWorldRight.toFixed(4), opaqueBackdrop: false, centeredViewmodel: true, handheldForeground: false, cleanFeed: true };
  camState.ready = true;
  updateCameraViewProjection();
}

function syncCameraScreen(now) {
  if (!camState.screenMat) return;
  const hasShot = camState.shutterAt > 0;
  const black = hasShot && now < camState.shutterAt + CAMERA_SHUTTER_BLACKOUT;
  const reviewing = hasShot && now >= camState.shutterAt + CAMERA_SHUTTER_BLACKOUT && now < camState.reviewUntil;
  const u = camState.screenMat.uniforms;
  u.uBlack.value = black ? 1 : 0;
  if (reviewing && camState.reviewTexture) {
    u.tView.value = camState.reviewTexture;
    u.uMediaAspect.value = camState.reviewAspect || 1.5;
  } else {
    u.tView.value = camState.viewRT ? camState.viewRT.texture : null;
    u.uMediaAspect.value = camState.eyeAspect || 1.5;
  }
  const finderVisible = state.mode === 'playing' && camState.progress > 0.18 && !black && !reviewing;
  if (cameraFinder) cameraFinder.classList.toggle('visible', finderVisible);
  if (vfCount) vfCount.textContent = String(run.photoCount + 1).padStart(4, '0');
}

function updateCameraScreenTracking() {
  const base = camState.imageRect;
  if (!base || !camState.root || !camState.viewHeight || !camState.viewWidth) { camState.trackedImageRect = null; return; }
  const hx = camState.handOffset ? camState.handOffset.x : 0;
  const hy = camState.handOffset ? camState.handOffset.y : 0;
  const dx = (camState.root.position.x - hx) / camState.viewWidth;
  const dy = -(camState.root.position.y - hy) / camState.viewHeight;
  const iw = Math.max(1, window.innerWidth), ih = Math.max(1, window.innerHeight);
  let tracked = { left: base.left + dx, top: base.top + dy, width: base.width, height: base.height };
  // Once fully raised and at rest, snap the finder box to whole CSS pixels and
  // write px (not rounded percentages). 1 px grid/crosshair lines then rasterize
  // at the same subpixel phase every frame; no thickness shimmer.
  if (camState.progress === 1 && camState.vel === 0) {
    tracked = {
      left: Math.round(tracked.left * iw) / iw, top: Math.round(tracked.top * ih) / ih,
      width: Math.round(tracked.width * iw) / iw, height: Math.round(tracked.height * ih) / ih,
    };
  }
  camState.trackedImageRect = tracked;
  if (cameraFinder) {
    cameraFinder.style.left = (tracked.left * iw).toFixed(3) + 'px';
    cameraFinder.style.top = (tracked.top * ih).toFixed(3) + 'px';
    cameraFinder.style.width = (tracked.width * iw).toFixed(3) + 'px';
    cameraFinder.style.height = (tracked.height * ih).toFixed(3) + 'px';
  }
}

function syncCameraLensMask() {
  if (!bodycamLens) return;
  const ir = camState.trackedImageRect || camState.imageRect;
  if (state.mode === 'playing' && camState.progress > 0.18 && ir) {
    const x1 = Math.max(0, Math.min(1, ir.left)) * 100, x2 = Math.max(0, Math.min(1, ir.left + ir.width)) * 100;
    const y1 = Math.max(0, Math.min(1, ir.top)) * 100, y2 = Math.max(0, Math.min(1, ir.top + ir.height)) * 100;
    if (x2 - x1 > 0.05 && y2 - y1 > 0.05) {
      // Even-odd outer rect + tracked LCD image hole: the CSS grain / edge bleed
      // still covers the naked-eye view and camera body, never the LCD image.
      bodycamLens.style.clipPath = `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${x1.toFixed(3)}% ${y1.toFixed(3)}%, ${x1.toFixed(3)}% ${y2.toFixed(3)}%, ${x2.toFixed(3)}% ${y2.toFixed(3)}%, ${x2.toFixed(3)}% ${y1.toFixed(3)}%, ${x1.toFixed(3)}% ${y1.toFixed(3)}%)`;
    } else if (bodycamLens.style.clipPath && bodycamLens.style.clipPath !== 'none') bodycamLens.style.clipPath = 'none';
  } else if (bodycamLens.style.clipPath && bodycamLens.style.clipPath !== 'none') {
    bodycamLens.style.clipPath = 'none';
  }
}

function updateCameraProp(dt, now) {
  if (!camState.ready) return;
  const reviewingNow = now < camState.reviewUntil;
  const target = (state.mode === 'playing' && (camState.wantRaised || reviewingNow)) ? 1 : 0;
  // Critically damped spring instead of exponential following: the camera now
  // has a gentle accelerate/decelerate settle for BOTH raise and lower, with no
  // velocity jump on release and no final snap. Substep for frame-time spikes.
  const w = 12.5;
  let remain = Math.min(Math.max(dt, 0.0001), 0.1);
  while (remain > 0) {
    const h = Math.min(1 / 120, remain);
    camState.vel += ((target - camState.progress) * w * w - camState.vel * 2 * w) * h;
    camState.progress += camState.vel * h;
    remain -= h;
  }
  if (camState.progress < 0) { camState.progress = 0; if (camState.vel < 0) camState.vel = 0; }
  if (camState.progress > 1) { camState.progress = 1; if (camState.vel > 0) camState.vel = 0; }
  if (Math.abs(target - camState.progress) < 0.004 && Math.abs(camState.vel) < 0.08) { camState.progress = target; camState.vel = 0; }
  if (camState.root) {
    const p = camState.progress;
    const hx = camState.handOffset ? camState.handOffset.x : 0;
    const hy = camState.handOffset ? camState.handOffset.y : 0;
    // Slide the whole model fully below the viewport before progress reaches 0.
    // Account for the actual model top (not just the LCD): the old 0.9× viewH
    // drop left about half the camera visible until it was abruptly hidden.
    const vh = camState.viewHeight || 0.15;
    const viewBottom = camState.screenCenter ? camState.screenCenter.y - vh * 0.5 : -vh * 0.5;
    const modelTop = camState.modelTopY === undefined ? 0.091 : camState.modelTopY;
    camState.dropDistance = Math.max(0, modelTop - viewBottom) + vh * 0.06;
    // User correction (2026-12-31): the held camera no longer has a constant
    // sine "micro float". At full sanity it moved ±2.4/1.6 CSS px per frame,
    // making the 1 px viewfinder lines shimmer between 1 and 2 px thickness.
    // The camera now only moves during the raise/lower spring; the LCD content
    // still has the normal reduced breathing/gait sway.
    camState.root.position.x = hx;
    camState.root.position.y = hy - (1 - p) * camState.dropDistance;
    camState.cameraFullyBelowView = (camState.root.position.y + modelTop) < (viewBottom - 0.00001);
  }
  updateCameraScreenTracking();
  bodycam.fov = visualCfg.fov * (1 - (1 - CAMERA_FOV_RATIO) * camState.progress);
  // The bodycam CSS grain / edge fringing belongs to the NAKED-EYE view and must
  // stay on outside the LCD. A CSS clip-path punches only the LCD image hole out
  // of that overlay; the camera RT itself is already neutral.
  document.body.classList.remove('camera-view');
  syncCameraLensMask();
  syncCameraScreen(now);
}

function setCameraRaised(on) {
  if (!camState.ready || albumState.open || m3Card.open) return;
  if (on && state.mode !== 'playing') return;
  camState.wantRaised = !!on;
  if (on) audio.unlock();
}

function triggerCameraShutter() {
  if (!camState.ready || albumState.open || m3Card.open || state.mode !== 'playing' || !camState.wantRaised || camState.progress < 0.5) return;
  const now = performance.now();
  if (camState.captureQueued || now < camState.reviewUntil + 80) return;
  camState.captureQueued = true;
  audio.shutter();
}

function captureCameraPhoto(now) {
  // Pass 2 correction: the eye canvas now keeps its bodycam lens effects, so a
  // canvas snapshot would no longer match the clean LCD. Read back the clean
  // viewRT instead (raw sRGB RGBA, bottom-up), flip rows and make the JPEG.
  const rt = camState.viewRT;
  if (!rt || !rt.width || !rt.height) return;
  const w = rt.width, h = rt.height;
  const buf = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
  renderer.setRenderTarget(null);
  const src = document.createElement('canvas'); src.width = w; src.height = h;
  const sctx = src.getContext('2d');
  const image = sctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const from = (h - 1 - y) * w * 4;
    image.data.set(buf.subarray(from, from + w * 4), y * w * 4);
  }
  sctx.putImageData(image, 0, 0);
  const c = document.createElement('canvas'); c.width = 1200;
  c.height = Math.max(300, Math.round(1200 / Math.max(0.2, w / Math.max(1, h))));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h, 0, 0, c.width, c.height);
  let dataUrl = '';
  try { dataUrl = c.toDataURL('image/jpeg', 0.92); } catch (err) { /* readback failure must not break play */ }
  if (camState.reviewTexture) camState.reviewTexture.dispose();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  camState.reviewTexture = tex;
  camState.reviewAspect = c.width / Math.max(1, c.height);
  const photo = { index: camState.photos.length + 1, width: c.width, height: c.height, at: Date.now(), dataUrl, bytes: dataUrl.length };
  camState.photos.push(photo);
  camState.lastPhoto = photo;
  run.photoCount = camState.photos.length;
  guideMark('camera');
  // Start the 150 ms blackout NOW, after the synchronous pixels readback: on a
  // slow capture frame, the frame timestamp would already be >150 ms old and
  // the player would miss most/all of the shutter blackout.
  const shotAt = performance.now();
  camState.shutterAt = shotAt;
  camState.reviewUntil = shotAt + CAMERA_SHUTTER_BLACKOUT + CAMERA_REVIEW_MS;
  syncCameraScreen(shotAt);
  handleM3PhotoCaptured(photo);
}
function resetCameraProp(clearPhotos = false) {
  if (albumState.open) closeAlbum(false);
  camState.wantRaised = false;
  camState.captureQueued = false;
  camState.progress = 0;
  camState.vel = 0;
  camState.trackedImageRect = null;
  camState.shutterAt = -1e9;
  camState.reviewUntil = -1e9;
  if (camState.reviewTexture) { camState.reviewTexture.dispose(); camState.reviewTexture = null; }
  camState.reviewAspect = 1.5;
  if (camState.screenMat) {
    const su = camState.screenMat.uniforms;
    su.uBlack.value = 0;
    su.tView.value = camState.viewRT ? camState.viewRT.texture : null;
    su.uMediaAspect.value = camState.eyeAspect || 1.5;
  }
  if (cameraFinder) cameraFinder.classList.remove('visible');
  if (bodycamLens) bodycamLens.style.clipPath = 'none';
  document.body.classList.remove('camera-view');
  if (clearPhotos) { camState.photos.length = 0; camState.lastPhoto = null; run.photoCount = 0; }
  bodycam.fov = visualCfg.fov;
}

function renderCameraOverlay(now) {
  if (!camState.ready || camState.progress <= 0.001) return;
  if (camState.captureQueued) {
    camState.captureQueued = false;
    captureCameraPhoto(now);
  }
  syncCameraScreen(now);
  const prevClip = renderer.clippingPlanes;
  renderer.autoClear = false;
  renderer.clippingPlanes = [];
  renderer.setRenderTarget(null);
  renderer.clearDepth();
  renderer.render(camState.viewScene, camState.viewCamera);
  renderer.clippingPlanes = prevClip;
  renderer.autoClear = true;
}

// ── Photo album / playback (P while camera raised) ─────────────────────────
function albumPhotosNewestFirst() {
  return camState.photos.slice().sort((a, b) => (b.at - a.at) || (b.index - a.index));
}
function albumTwo(n) { return String(n).padStart(2, '0'); }
function albumDateTime(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${albumTwo(d.getMonth() + 1)}-${albumTwo(d.getDate())} ${albumTwo(d.getHours())}:${albumTwo(d.getMinutes())}:${albumTwo(d.getSeconds())}`;
}
function albumClock(ts) {
  const d = new Date(ts);
  return `${albumTwo(d.getHours())}:${albumTwo(d.getMinutes())}:${albumTwo(d.getSeconds())}`;
}
function albumFileName(p) {
  const d = new Date(p.at);
  return `LILAC_${d.getFullYear()}${albumTwo(d.getMonth() + 1)}${albumTwo(d.getDate())}_${albumTwo(d.getHours())}${albumTwo(d.getMinutes())}${albumTwo(d.getSeconds())}_${String(p.index).padStart(4, '0')}.jpg`;
}
function albumDataUrlBytes(dataUrl) {
  if (!dataUrl) return 0;
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  return Math.max(0, Math.floor(b64.length * 3 / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0));
}
function albumDataUrlToBlob(dataUrl) {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
  const mime = /^data:([^;]+)/.exec(dataUrl);
  return new Blob([bytes], { type: mime ? mime[1] : 'image/jpeg' });
}
function albumPageCountFor(n) { return Math.max(1, Math.ceil(n / 12)); }
function getAlbumState() {
  const photos = albumPhotosNewestFirst();
  const n = photos.length, pc = albumPageCountFor(n);
  const fp = n && albumState.focus >= 0 && albumState.focus < n ? photos[albumState.focus] : null;
  return {
    open: albumState.open, page: albumState.page, pageCount: pc, focusIndex: fp ? albumState.focus : -1, photoCount: n,
    focused: fp ? { index: fp.index, at: fp.at, width: fp.width, height: fp.height, bytes: albumDataUrlBytes(fp.dataUrl) } : null,
    saving: albumState.saving, directoryName: albumState.dirName || null,
    toast: albumToast ? albumToast.textContent : '', pickerSupported: typeof window.showDirectoryPicker === 'function',
  };
}

function renderAlbum() {
  if (!albumGrid) return;
  const photos = albumPhotosNewestFirst();
  const n = photos.length;
  const pc = albumPageCountFor(n);
  albumState.page = Math.max(0, Math.min(pc - 1, albumState.page));
  const start = albumState.page * 12;
  if (n === 0) albumState.focus = -1;
  else {
    if (albumState.focus < 0) albumState.focus = 0;
    albumState.focus = Math.max(0, Math.min(n - 1, albumState.focus));
    if (albumState.focus < start || albumState.focus >= start + 12) albumState.focus = start;
  }
  albumGrid.replaceChildren();
  for (let slot = 0; slot < 12; slot++) {
    const gi = start + slot, p = photos[gi];
    if (p) {
      const cell = document.createElement('button'); cell.type = 'button';
      cell.className = 'album-cell photo' + (gi === albumState.focus ? ' focused' : '');
      cell.dataset.photoIndex = String(p.index); cell.dataset.slot = String(slot);
      cell.setAttribute('aria-label', `照片 ${String(p.index).padStart(4, '0')}，${albumDateTime(p.at)}，${p.width}×${p.height}`);
      cell.setAttribute('aria-pressed', gi === albumState.focus ? 'true' : 'false');
      const img = document.createElement('img'); img.src = p.dataUrl; img.alt = ''; img.draggable = false; cell.appendChild(img);
      const no = document.createElement('span'); no.className = 'album-cell-no'; no.textContent = '#' + String(p.index).padStart(4, '0'); cell.appendChild(no);
      const tm = document.createElement('span'); tm.className = 'album-cell-time'; tm.textContent = albumClock(p.at); cell.appendChild(tm);
      cell.addEventListener('click', () => { albumState.focus = gi; renderAlbum(); });
      albumGrid.appendChild(cell);
    } else {
      const cell = document.createElement('div'); cell.className = 'album-cell empty'; cell.setAttribute('aria-hidden', 'true');
      const dash = document.createElement('span'); dash.textContent = '—'; cell.appendChild(dash); albumGrid.appendChild(cell);
    }
  }
  albumPageLabel.textContent = `${albumTwo(albumState.page + 1)} / ${albumTwo(pc)}`;
  albumCountLabel.textContent = `${n} 张照片`;
  albumPrevBtn.disabled = albumState.page <= 0;
  albumNextBtn.disabled = albumState.page >= pc - 1;
  albumDownloadBtn.disabled = !n || albumState.saving;
  albumCloseBtn.disabled = false;
  const fp = n ? photos[albumState.focus] : null;
  if (fp) {
    albumFocusInfo.textContent = `照片 #${String(fp.index).padStart(4, '0')}  ·  拍摄 ${albumDateTime(fp.at)}  ·  ${fp.width} × ${fp.height}  ·  ${(albumDataUrlBytes(fp.dataUrl) / 1024).toFixed(1)} KB`;
  } else {
    albumFocusInfo.textContent = '还没有照片 · 举起相机，按左键拍下第一张。';
  }
  albumEmpty.classList.toggle('hidden', n > 0);
}

function albumMoveFocus(dx, dy) {
  const photos = albumPhotosNewestFirst(); const n = photos.length; if (!n) return;
  const start = albumState.page * 12; const count = Math.min(12, n - start);
  if (albumState.focus < start || albumState.focus >= start + count) albumState.focus = start;
  const local = albumState.focus - start;
  const row = Math.floor(local / 4), col = local % 4;
  const nr = row + dy, nc = col + dx;
  if (nr < 0 || nr >= 3 || nc < 0 || nc >= 4) return;
  const idx = start + nr * 4 + nc;
  if (idx < start + count) { albumState.focus = idx; renderAlbum(); }
}
function albumGoPage(delta) {
  const photos = albumPhotosNewestFirst(); const n = photos.length; const pc = albumPageCountFor(n);
  const np = Math.max(0, Math.min(pc - 1, albumState.page + delta));
  if (np === albumState.page) return;
  albumState.page = np;
  albumState.focus = n ? np * 12 : -1;
  renderAlbum();
}
function albumKeyDown(e) {
  const code = e.code;
  const handledKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'PageUp', 'PageDown', 'Enter', 'NumpadEnter', 'Escape', bindings.album];
  if (e.repeat) { if (handledKeys.includes(code)) e.preventDefault(); return; }
  if (code === 'Escape' || code === bindings.album) { e.preventDefault(); if (!albumState.saving) closeAlbum(true); return; }
  if (albumState.saving) { if (handledKeys.includes(code)) e.preventDefault(); return; }
  if (code === 'ArrowLeft' || code === 'KeyA') { albumMoveFocus(-1, 0); e.preventDefault(); return; }
  if (code === 'ArrowRight' || code === 'KeyD') { albumMoveFocus(1, 0); e.preventDefault(); return; }
  if (code === 'ArrowUp' || code === 'KeyW') { albumMoveFocus(0, -1); e.preventDefault(); return; }
  if (code === 'ArrowDown' || code === 'KeyS') { albumMoveFocus(0, 1); e.preventDefault(); return; }
  if (code === 'KeyQ' || code === 'PageUp') { albumGoPage(-1); e.preventDefault(); return; }
  if (code === 'KeyE' || code === 'PageDown') { albumGoPage(1); e.preventDefault(); return; }
  if (code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); downloadFocusedAlbumPhoto(); return; }
}

function openAlbum() {
  if (albumState.open || m3Card.open || state.mode !== 'playing' || !camState.ready || !camState.wantRaised || camState.progress < 0.5) return false;
  if (performance.now() < camState.reviewUntil) return false;  // wait for the current shutter review to finish
  albumState.open = true;
  albumState.page = 0;
  albumState.focus = 0;
  hideM3Notice();
  guideMark('album');
  syncGuideUI();
  clearKeys();
  if (drag.id !== null) {
    try { canvas.releasePointerCapture(drag.id); } catch (err) { /* */ }
    drag.id = null; drag.moved = false; drag.total = 0; drag.shootCandidate = false;
    canvas.classList.remove('dragging');
  }
  player.vx = 0; player.vz = 0;
  albumState.hadLock = document.pointerLockElement === canvas;
  albumScreen.classList.remove('hidden');
  renderAlbum();
  if (albumState.hadLock) { try { document.exitPointerLock(); } catch (err) { /* */ } }
  audio.ui('tick');
  return true;
}

function closeAlbum(restore = true) {
  if (!albumState.open) return;
  albumState.open = false;
  albumScreen.classList.add('hidden');
  if (albumState.toastTimer) { clearTimeout(albumState.toastTimer); albumState.toastTimer = 0; }
  albumToast.classList.remove('show', 'ok', 'error');
  clearKeys();
  if (restore) {
    camState.wantRaised = true;  // P closes back to the raised camera, per questionnaire
    if (state.lockEnabled && albumState.hadLock) requestLock();
  }
  albumState.hadLock = false;
  syncGuideUI();
  audio.ui('tick');
}

function showAlbumToast(text, kind = '') {
  if (!albumToast) return;
  albumToast.textContent = text;
  albumToast.className = 'album-toast show' + (kind ? ' ' + kind : '');
  if (albumState.toastTimer) clearTimeout(albumState.toastTimer);
  albumState.toastTimer = setTimeout(() => { albumToast.classList.remove('show'); albumState.toastTimer = 0; }, 4200);
  if (!albumState.open) albumToast.classList.remove('show');
}

async function albumGetDirectory() {
  if (albumState.dirHandle) {
    try {
      const opts = { mode: 'readwrite' };
      let perm = typeof albumState.dirHandle.queryPermission === 'function' ? await albumState.dirHandle.queryPermission(opts) : 'granted';
      if (perm !== 'granted' && typeof albumState.dirHandle.requestPermission === 'function') perm = await albumState.dirHandle.requestPermission(opts);
      if (perm === 'granted') return albumState.dirHandle;
    } catch (err) { /* fall through and ask the player again */ }
    albumState.dirHandle = null; albumState.dirName = '';
  }
  const dir = await window.showDirectoryPicker({ id: 'lilac-cistern-album', mode: 'readwrite' });
  albumState.dirHandle = dir;
  albumState.dirName = (dir && dir.name) || '所选文件夹';
  return dir;
}
async function albumFreeFileName(dir, base) {
  let name = base, n = 2;
  while (true) {
    try { await dir.getFileHandle(name); }
    catch (err) { if (err && err.name === 'NotFoundError') return name; throw err; }
    name = base.replace(/\.jpg$/i, `_${n}.jpg`); n++;
  }
}

async function downloadFocusedAlbumPhoto() {
  if (!albumState.open || albumState.saving) return;
  const photos = albumPhotosNewestFirst();
  const p = photos[albumState.focus];
  if (!p) return;
  const fileName = albumFileName(p);
  const dataUrl = p.dataUrl;
  albumState.saving = true;
  renderAlbum();
  try {
    if (typeof window.showDirectoryPicker !== 'function') {
      // Graceful fallback for browsers without the File System Access API.
      const a = document.createElement('a'); a.href = dataUrl; a.download = fileName; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      showAlbumToast(`浏览器不支持自选文件夹，已交给默认下载：${fileName}`);
      return;
    }
    const dir = await albumGetDirectory();
    const blob = albumDataUrlToBlob(dataUrl);
    const finalName = await albumFreeFileName(dir, fileName);
    const fh = await dir.getFileHandle(finalName, { create: true });
    const writable = await fh.createWritable();
    await writable.write(blob);
    await writable.close();
    showAlbumToast(`已保存 · ${albumState.dirName || '所选文件夹'} / ${finalName}`, 'ok');
  } catch (err) {
    if (err && err.name === 'AbortError') showAlbumToast('已取消保存，未写入文件');
    else showAlbumToast('保存失败：' + (err && err.message ? err.message : '未知错误'), 'error');
  } finally {
    albumState.saving = false;
    if (albumState.open) renderAlbum();
  }
}

// Pre-render six 90° views from the middle of the hall while the loader is still up.
// Three.js uploads geometry / VAOs / texture mips and creates program variants lazily
// on first draw; without this, the first look toward a previously off-screen part of
// the merged scene could hitch for a frame. It uses a throwaway camera and never
// changes the player's view, quality budget or reflection timing.
function prewarmAllViews() {
  if (!renderer || !scene || !camera) return;
  const prevTarget = renderer.getRenderTarget();
  const wc = camera.clone();
  wc.fov = 90; wc.near = 0.05; wc.far = 90; wc.aspect = camera.aspect; wc.updateProjectionMatrix();
  const center = new THREE.Vector3(0, 2.2, 0);
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
  for (const d of dirs) {
    wc.position.copy(center);
    if (Math.abs(d[1]) > 0.5) wc.up.set(0, 0, -1); else wc.up.set(0, 1, 0);
    wc.lookAt(center.x + d[0], center.y + d[1], center.z + d[2]);
    wc.updateMatrixWorld(true);
    renderer.setRenderTarget(null);
    renderer.render(scene, wc);
  }
  renderer.setRenderTarget(prevTarget);
}

// ── resolution / quality ──────────────────────────────────────────────────
function applyResolution() {
  if (!renderer) return;
  const cfg = CFG[state.quality];
  const pr = Math.min(window.devicePixelRatio || 1, cfg.dprCap) * state.scale;
  const w = window.innerWidth, h = window.innerHeight;
  const wantW = Math.max(1, Math.floor(w * pr)), wantH = Math.max(1, Math.floor(h * pr));
  // Never call setPixelRatio/setSize unless something changed: assigning canvas.width
  // clears the drawing buffer. Resize requests are deferred to the top of the next
  // frame, where the buffer is resized and immediately redrawn in the same task.
  if (Math.abs(renderer.getPixelRatio() - pr) > 1e-6) renderer.setPixelRatio(pr);
  if (canvas.width !== wantW || canvas.height !== wantH) renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  if (reflRT) {
    const rw = Math.max(160, Math.round(canvas.width * cfg.reflection));
    const rh = Math.max(90, Math.round(canvas.height * cfg.reflection));
    if (reflRT.width !== rw || reflRT.height !== rh) reflRT.setSize(rw, rh);
  }
  if (lensRT && (lensRT.width !== canvas.width || lensRT.height !== canvas.height)) {
    lensRT.setSize(canvas.width, canvas.height);
  }
  if (camState.viewRT && (camState.viewRT.width !== canvas.width || camState.viewRT.height !== canvas.height)) {
    camState.viewRT.setSize(canvas.width, canvas.height);
  }
  updateCameraViewProjection();
  resReadout.textContent = canvas.width + '×' + canvas.height;
  scaleReadout.textContent = Math.round(state.scale * 100) + '%';
  resolutionApplies++;
}

function formatVisualValue(key, val) {
  switch (key) {
    case 'blur': return Number(val).toFixed(2);
    case 'distort': return Number(val).toFixed(3);
    case 'chroma': return Number(val).toFixed(4);
    case 'vignette': return Number(val).toFixed(2);
    case 'grain': return Number(val).toFixed(3);
    case 'exposure': return Number(val).toFixed(2);
    case 'fov': return Math.round(Number(val)) + '°';
    case 'shake': return Math.round(Number(val) * 100) + '%';
  }
  return String(val);
}

function readSavedVisual() {
  try {
    const raw = localStorage.getItem(VISUAL_STORAGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return null;
    const out = { ...VISUAL_DEFAULTS };
    if (typeof o.quality === 'string' && CFG[o.quality]) out.quality = o.quality;
    if (typeof o.adapt === 'boolean') out.adapt = o.adapt;
    if (o.flowerDetail === 'ultra' || o.flowerDetail === 'standard') out.flowerDetail = o.flowerDetail;
    if (o.grassDetail === 'extreme' || o.grassDetail === 'standard') out.grassDetail = o.grassDetail;
    for (const k of Object.keys(VISUAL_RANGES)) {
      const v = Number(o[k]);
      if (Number.isFinite(v)) out[k] = Math.min(VISUAL_RANGES[k][1], Math.max(VISUAL_RANGES[k][0], v));
    }
    return out;
  } catch (err) { return null; }
}

function loadVisualSettings() {
  const saved = readSavedVisual();
  if (saved) Object.assign(visualCfg, saved);
  // One-time migration from the old Game-tab location. New saves live in visualCfg.
  try {
    const rawVisual = localStorage.getItem(VISUAL_STORAGE_KEY), rawGame = localStorage.getItem(GAMEPLAY_STORAGE_KEY);
    const ov = rawVisual ? JSON.parse(rawVisual) : null, og = rawGame ? JSON.parse(rawGame) : null;
    if (og && (og.flowerDetail === 'ultra' || og.flowerDetail === 'standard') && !(ov && (ov.flowerDetail === 'ultra' || ov.flowerDetail === 'standard'))) visualCfg.flowerDetail = og.flowerDetail;
  } catch (err) { /* migration is best-effort */ }
  // Explicit URL test flags win over saved values (used by QA to pin quality/adaptation).
  if (CFG[PARAMS.get('q')]) visualCfg.quality = PARAMS.get('q');
  if (PARAMS.has('adapt')) visualCfg.adapt = PARAMS.get('adapt') !== '0';
  state.quality = visualCfg.quality;
  state.adaptOn = !!visualCfg.adapt;
  lensCfg.distort = visualCfg.distort;
  lensCfg.chroma = visualCfg.chroma;
  lensCfg.vignette = visualCfg.vignette;
  lensCfg.grain = visualCfg.grain;
  lensCfg.blur = visualCfg.blur;
  lensCfg.exposure = visualCfg.exposure;
  bodycam.fov = visualCfg.fov * (1 - (1 - CAMERA_FOV_RATIO) * camState.progress);
}

function saveVisualSettings() {
  visualCfg.quality = state.quality;
  visualCfg.adapt = !!state.adaptOn;
  try {
    localStorage.setItem(VISUAL_STORAGE_KEY, JSON.stringify(visualCfg));
    if (visualStatus) visualStatus.textContent = 'SETTINGS SAVED';
  } catch (err) {
    if (visualStatus) visualStatus.textContent = 'LOCAL STORAGE UNAVAILABLE';
  }
}

function syncVisualUI() {
  if (!visualRangeEls.length) return;
  for (const el of visualRangeEls) {
    const key = el.dataset.key;
    if (!key || !(key in VISUAL_RANGES)) continue;
    if (document.activeElement !== el) el.value = String(visualCfg[key]);
    const out = document.getElementById(el.id.replace(/Range$/, 'Out'));
    if (out) out.textContent = formatVisualValue(key, Number(el.value));
  }
  if (visualAdapt) visualAdapt.checked = !!state.adaptOn;
  if (visualAdaptText) visualAdaptText.textContent = state.adaptOn ? 'ON' : 'OFF';
  for (const b of flowerDetailButtons) {
    const on = b.dataset.flowerDetail === visualCfg.flowerDetail;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  for (const b of grassDetailButtons) {
    const on = b.dataset.grassDetail === visualCfg.grassDetail;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

// Applies all visual values to the live lens/bodycam cameras. Called after a slider
// releases (input is label-only) and on preset changes; never touches game state/progress.
function applyLensSettings() {
  lensCfg.distort = visualCfg.distort;
  lensCfg.chroma = visualCfg.chroma;
  lensCfg.vignette = visualCfg.vignette;
  lensCfg.grain = visualCfg.grain;
  lensCfg.blur = visualCfg.blur;
  lensCfg.exposure = visualCfg.exposure;
  bodycam.fov = visualCfg.fov;
  // CSS lens residue (SVG grain + edge falloff) must follow the same sliders, otherwise
  // zeroing 胶片颗粒/暗角 would still leave a visible fixed overlay.
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.style.setProperty('--visual-grain-scale', String(visualCfg.grain / VISUAL_DEFAULTS.grain));
  }
  if (lensMat) {
    const u = lensMat.uniforms;
    u.uDistort.value = lensCfg.distort;
    u.uChroma.value = lensCfg.chroma;
    u.uVignette.value = lensCfg.vignette;
    u.uGrain.value = lensCfg.grain;
    u.uBlurStrength.value = lensCfg.blur;
    u.uExposure.value = lensCfg.exposure;
  }
  if (camera && camera.fov !== bodycam.fov) {
    camera.fov = bodycam.fov;
    camera.updateProjectionMatrix();
  }
  if (reflCam && reflCam.fov !== bodycam.fov) {
    reflCam.fov = bodycam.fov;
    reflCam.updateProjectionMatrix();
  }
  syncVisualUI();
}

function resetVisualDefaults() {
  Object.assign(visualCfg, VISUAL_DEFAULTS);
  if (m3FlowerSets) applyM3FlowerDetail(visualCfg.flowerDetail);
  applyM3GrassVisibility();
  state.adaptOn = !!visualCfg.adapt;
  if (state.quality !== VISUAL_DEFAULTS.quality) {
    setQuality(VISUAL_DEFAULTS.quality);  // also resets blur to its preset default and saves
  } else {
    visualCfg.blur = VISUAL_DEFAULTS.blur;
    applyLensSettings();
    updateQualityUI();
    saveVisualSettings();
  }
  syncVisualUI();
  updateQualityUI();
  saveVisualSettings();
  if (visualStatus) visualStatus.textContent = 'DEFAULTS RESTORED';
}

function loadGameSettings() {
  try {
    const raw = localStorage.getItem(GAMEPLAY_STORAGE_KEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return;
    if (o.raiseMode === 'hold' || o.raiseMode === 'toggle') gameplayCfg.raiseMode = o.raiseMode;
    if (o.sprintMode === 'hold' || o.sprintMode === 'toggle') gameplayCfg.sprintMode = o.sprintMode;
    if (Number.isFinite(o.sensitivity)) gameplayCfg.sensitivity = Math.min(2, Math.max(0.25, Math.round(o.sensitivity * 100) / 100));
    gameplayCfg.invertY = !!o.invertY;
    if (o.flowerFeedback === 'toast' || o.flowerFeedback === 'card') gameplayCfg.flowerFeedback = o.flowerFeedback;
    if (typeof o.skipGuide === 'boolean') gameplayCfg.skipGuide = o.skipGuide;
  } catch (err) { /* defaults stay */ }
}
function saveGameSettings() {
  try { localStorage.setItem(GAMEPLAY_STORAGE_KEY, JSON.stringify(gameplayCfg)); } catch (err) { /* storage unavailable */ }
}
function loadKeyBindings() {
  try {
    const raw = localStorage.getItem(BINDINGS_STORAGE_KEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return;
    const used = new Set(), next = {};
    for (const a of ACTION_DEFS) {
      const c = o[a.id];
      if (typeof c !== 'string' || !c || c.length > 40 || c === 'Escape' || c === 'Unidentified' || used.has(c)) return;
      used.add(c); next[a.id] = c;
    }
    Object.assign(bindings, next);
  } catch (err) { /* defaults stay */ }
}
function saveKeyBindings() {
  try { localStorage.setItem(BINDINGS_STORAGE_KEY, JSON.stringify(bindings)); } catch (err) { /* storage unavailable */ }
}
function setKeyBindMessage(text, kind = '') {
  if (!keyBindMessage) return;
  keyBindMessage.textContent = text;
  keyBindMessage.className = 'key-bind-message' + (kind ? ' ' + kind : '');
}
function syncGameUI() {
  for (const b of gameRaiseModeButtons) {
    const on = b.dataset.raiseMode === gameplayCfg.raiseMode;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  for (const b of gameSprintModeButtons) {
    const on = b.dataset.sprintMode === gameplayCfg.sprintMode;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  if (gameSensRange) gameSensRange.value = String(gameplayCfg.sensitivity);
  if (gameSensOut) gameSensOut.textContent = gameplayCfg.sensitivity.toFixed(2) + '×';
  if (gameInvertY) gameInvertY.checked = !!gameplayCfg.invertY;
  if (gameInvertYText) gameInvertYText.textContent = gameplayCfg.invertY ? 'ON' : 'OFF';
  for (const b of flowerFeedbackButtons) {
    const on = b.dataset.flowerFeedback === gameplayCfg.flowerFeedback;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  if (skipGuideChk) skipGuideChk.checked = !!gameplayCfg.skipGuide;
  syncGuideUI();
}
function syncBindingUI() {
  if (!keyBindList) return;
  keyBindList.replaceChildren();
  for (const a of ACTION_DEFS) {
    const capturing = !!(keyCapture && keyCapture.actionId === a.id);
    const row = document.createElement('div'); row.className = 'key-bind-row' + (capturing ? ' capturing' : ''); row.dataset.action = a.id;
    const info = document.createElement('div'); info.className = 'key-bind-info';
    const name = document.createElement('span'); name.className = 'key-bind-action'; name.textContent = a.label;
    const desc = document.createElement('span'); desc.className = 'key-bind-desc'; desc.textContent = a.desc;
    info.append(name, desc);
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'key-bind-btn' + (capturing ? ' capturing' : '');
    btn.dataset.action = a.id;
    btn.setAttribute('aria-label', `修改「${a.label}」的键位；当前 ${keyLabelForCode(bindings[a.id])}`);
    const kbd = document.createElement('kbd'); kbd.textContent = capturing ? '按下新键…' : keyLabelForCode(bindings[a.id]);
    btn.appendChild(kbd); row.append(info, btn); keyBindList.appendChild(row);
  }
  if (keyBindCount) keyBindCount.textContent = `${ACTION_DEFS.length} 个动作`;
  if (albumCloseKey) albumCloseKey.textContent = keyLabelForCode(bindings.album);
  if (albumHint) albumHint.textContent = `方向键 / WASD 选片 · Q / E 或 PageUp / PageDown 翻页 · Enter 或点击“下载照片”保存到自选文件夹 · ${keyLabelForCode(bindings.album)} / Esc 返回相机`;
  syncGuideUI();
}
function syncGuideText() {
  if (!playGuide) return;
  if (guideMoveKeys) guideMoveKeys.textContent = ['forward', 'left', 'back', 'right'].map((id) => keyLabelForCode(bindings[id])).join(' ');
  if (guideCameraKey) guideCameraKey.textContent = keyLabelForCode(bindings.camera);
  if (guideCameraVerb) guideCameraVerb.textContent = gameplayCfg.raiseMode === 'toggle' ? '按一下举镜' : '按住举镜';
  if (guideShutterKey) guideShutterKey.textContent = keyLabelForCode(bindings.shutter);
  if (guideAlbumKey) guideAlbumKey.textContent = keyLabelForCode(bindings.album);
  const done = { move: !!guideState.moved, camera: !!guideState.camera, album: !!guideState.album };
  for (const key of Object.keys(guideSegEls)) guideSegEls[key].classList.toggle('done', !!done[key]);
}
function syncGuideUI() {
  if (!playGuide) return;
  syncGuideText();
  const show = state.mode === 'playing' && run.active && !albumState.open && !m3Card.open && !guideState.complete;
  playGuide.classList.toggle('visible', show);
  playGuide.setAttribute('aria-hidden', show ? 'false' : 'true');
  playGuide.dataset.done = String((guideState.moved ? 1 : 0) + (guideState.camera ? 1 : 0) + (guideState.album ? 1 : 0));
}
function resetGuideForRun() {
  guideState.moved = false; guideState.camera = false; guideState.album = false; guideState.complete = !!gameplayCfg.skipGuide; guideState.distance = 0;
  syncGuideUI();
}
function guideMark(kind) {
  if (!run.active || guideState.complete) return;
  let changed = false;
  if (kind === 'move' && !guideState.moved) { guideState.moved = true; changed = true; }
  else if (kind === 'camera' && !guideState.camera) { guideState.camera = true; changed = true; }
  else if (kind === 'album' && !guideState.album) { guideState.album = true; changed = true; }
  if (!changed) return;
  // User questionnaire: all three -> ticked, then the whole line fades out.
  if (guideState.moved && guideState.camera && guideState.album) guideState.complete = true;
  syncGuideUI();
}
// ── M3 runtime: distance-gated LCD reveal, two-flower photo verdict, feedback ──
function hideM3Notice() {
  if (m3NoticeTimer) { clearTimeout(m3NoticeTimer); m3NoticeTimer = 0; }
  if (m3Notice) m3Notice.classList.remove('visible');
}
function showM3Notice(text, kind = '', ms = 3200) {
  if (!m3Notice) return;
  m3Notice.textContent = text;
  m3Notice.className = 'm3-notice visible' + (kind ? ' ' + kind : '');
  if (m3NoticeTimer) clearTimeout(m3NoticeTimer);
  m3NoticeTimer = setTimeout(() => { m3Notice.classList.remove('visible'); m3NoticeTimer = 0; }, ms);
}
// Apply the per-flower visibility factor to every material (white petals / gold / bell ·
// leaf · stem) plus the glow, so the reveal is a true soft fade instead of a pop.
function syncM3Reveal(now = performance.now()) {
  m3GrassWindU.time.value = now * 0.001;
  if (!m3FlowerVisuals.lotus) return;
  for (let k = 0; k < M3_FLOWER_IDS.length; k++) {
    const id = M3_FLOWER_IDS[k], vis = m3FlowerVisuals[id]; if (!vis) continue;
    const f = m3FlowerVisibility[id] ?? 0;
    vis.group.visible = f > 0.001;
    for (const o of vis.mats) o.mat.opacity = o.base * f;
    const phase = k * 1.7;
    vis.glow.material.opacity = vis.glowBase * f * (0.86 + 0.14 * Math.sin(now * 0.0017 + phase));
    const sc = vis.glowScale * (0.97 + 0.045 * Math.sin(now * 0.00117 + phase));
    vis.glow.scale.set(sc, sc, 1);
  }
}
// Visibility rule (user 2027-01-01): each bloom only appears in the LCD inside a 10m
// radius; it fades in softly from 10m to 8.5m. Once it has actually been seen in the
// LCD (centre on-screen, unoccluded, at least half-revealed) it stays visible for the
// rest of this run — even after walking away. New runs reset both flags.
function m3UpdateFlowerVisibility(now) {
  if (!m3FlowerVisuals.lotus) return;
  camera.updateMatrixWorld(true);
  for (const id of M3_FLOWER_IDS) {
    const vis = m3FlowerVisuals[id], samples = m3FlowerSamplesLocal[id];
    if (!vis || !samples || !samples.length) continue;
    vis.group.updateMatrixWorld(true);
    m3TmpA.copy(samples[0]).applyMatrix4(vis.group.matrixWorld);
    const dist = m3TmpA.distanceTo(camera.position);
    let f = m3State.seenFlowers[id] ? 1 : clamp((M3_VISIBLE_RADIUS - dist) / M3_VISIBLE_FADE, 0, 1);
    if (!m3State.seenFlowers[id] && f >= M3_VISIBLE_SEEN_MIN && camState.progress > 0.5 && now >= camState.reviewUntil) {
      m3RayDir.copy(m3TmpA).applyMatrix4(camera.matrixWorldInverse);
      const inFront = m3RayDir.z < -0.05;
      m3TmpB.copy(m3TmpA).project(camera);
      if (inFront && Math.abs(m3TmpB.x) <= 1 && Math.abs(m3TmpB.y) <= 1 && !m3PointOccluded(m3TmpA, dist)) {
        m3State.seenFlowers[id] = true; f = 1;
      }
    }
    m3FlowerVisibility[id] = f;
  }
}
// Fast occlusion for M3: the 66 square piers, side walls, end walls and gallery piers
// have 2D collision footprints in COLLIDERS. A camera->sample segment that crosses a
// footprint is blocked. (A full-scene glTF raycast was 16 × ~10ms per photo and stalled
// the shutter for 150ms; this is the same wall/pier occlusion test in O(colliders).)
function m3SegmentHitsBox(ax, az, bx, bz, b) {
  const dx = bx - ax, dz = bz - az;
  let t0 = 0, t1 = 1;
  if (Math.abs(dx) < 1e-9) { if (ax < b.x0 || ax > b.x1) return false; }
  else {
    let a = (b.x0 - ax) / dx, c = (b.x1 - ax) / dx; if (a > c) { const q = a; a = c; c = q; }
    t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false;
  }
  if (Math.abs(dz) < 1e-9) { if (az < b.z0 || az > b.z1) return false; }
  else {
    let a = (b.z0 - az) / dz, c = (b.z1 - az) / dz; if (a > c) { const q = a; a = c; c = q; }
    t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false;
  }
  return t1 > 0.006 && t0 < 0.994;
}
function m3PointOccluded(point, distance) {
  const ax = camera.position.x, az = camera.position.z, bx = point.x, bz = point.z;
  for (let i = 0; i < COLLIDERS.length; i++) if (m3SegmentHitsBox(ax, az, bx, bz, COLLIDERS[i])) return true;
  return false;
}
function evaluateM3FlowerPhoto(variant = 'lotus') {
  const vis = m3FlowerVisuals[variant], samples = m3FlowerSamplesLocal[variant];
  if (!vis || !vis.group || !camera || !samples || !samples.length) return { success: false, reason: 'unavailable', variant };
  camera.updateMatrixWorld(true);
  vis.group.updateMatrixWorld(true);
  const total = samples.length, need = Math.ceil(total * M3_FLOWER_SAMPLES_THRESHOLD);
  let inside = 0, visible = 0, minY = Infinity, maxY = -Infinity, centerInside = false, centerVisible = false;
  for (let i = 0; i < total; i++) {
    m3TmpA.copy(samples[i]).applyMatrix4(vis.group.matrixWorld);
    const dist = m3TmpA.distanceTo(camera.position);
    m3RayDir.copy(m3TmpA).applyMatrix4(camera.matrixWorldInverse);
    const inFront = m3RayDir.z < -0.05;
    m3TmpB.copy(m3TmpA).project(camera);
    const inFrame = inFront && Math.abs(m3TmpB.x) <= 1 && Math.abs(m3TmpB.y) <= 1;
    if (inFront) { minY = Math.min(minY, m3TmpB.y); maxY = Math.max(maxY, m3TmpB.y); }
    if (i === 0) centerInside = inFrame;
    if (inFrame) {
      inside++;
      if (!m3PointOccluded(m3TmpA, dist)) { visible++; if (i === 0) centerVisible = true; }
    }
  }
  const heightFrac = Number.isFinite(minY) ? (maxY - minY) / 2 : 0;
  const visibility = m3FlowerVisibility[variant] ?? 0;
  const heightMin = variant === 'land' ? M3_LAND_FLOWER_HEIGHT_MIN : M3_FLOWER_HEIGHT_MIN;
  const success = visibility >= M3_VISIBLE_PHOTO_MIN && centerInside && centerVisible && heightFrac >= heightMin && visible >= need;
  let reason = '';
  if (!success) {
    if (visibility < M3_VISIBLE_PHOTO_MIN) {
      if (!centerInside) reason = 'out_of_frame';
      else if (visibility <= 0.001) reason = 'not_in_range';
      else reason = 'not_revealed';
    } else if (!centerInside) reason = 'out_of_frame';
    else if (heightFrac < heightMin) reason = 'too_far';
    else if (!centerVisible) reason = 'blocked';
    else reason = inside >= need ? 'blocked' : 'edge';
  }
  return { success, reason, height: +heightFrac.toFixed(3), heightMin, visible, inside, total, need, centerInside, centerVisible, variant, visibility: +visibility.toFixed(3) };
}
const M3_FAIL_TEXT = {
  blocked: '花身被挡住了 — 换个角度再拍',
  too_far: '太远了 — 再靠近一点',
  edge: '花身只露出一部分 — 调整构图再拍',
  not_revealed: '花还没有完全显形 — 再靠近一点',
};
function handleM3PhotoCaptured(photo) {
  const ff = m3State.foundFlowers;
  if (ff.lotus && ff.land) return;
  // Evaluate only the flowers not yet recorded; both accept any order. A single photo
  // that somehow contains both unfound flowers can record both at once.
  const verdicts = [];
  for (const id of M3_FLOWER_IDS) if (!ff[id]) verdicts.push(evaluateM3FlowerPhoto(id));
  if (!verdicts.length) return;
  const wins = verdicts.filter((v) => v.success);
  m3State.lastVerdict = { ...(wins[0] || verdicts[0]), at: Date.now(), verdicts: verdicts.map((v) => ({ ...v })) };
  if (wins.length) {
    for (const w of wins) { ff[w.variant] = true; m3State.seenFlowers[w.variant] = true; m3FlowerVisibility[w.variant] = 1; }
    const complete = ff.lotus && ff.land;
    m3State.flowerFound = complete;
    m3State.objective = complete ? '第一幕完成 · 已记录两朵发光花' : '已记录 1/2 朵 · 还有一朵发光花';
    const firstHint = ff.lotus ? '另一朵在北端的草里' : '另一朵藏在浮萍最密处';
    const toastText = complete ? '已记录 · 发光花 2/2  /  第一幕完成' : `已记录 · 发光花 1/2 · ${firstHint}`;
    const cardSub = complete ? '已记录 · 发光花 2/2 · 两朵发光花都已入册' : `已记录 · 发光花 1/2 · ${firstHint}`;
    m3State.pendingSuccess = { photo, mode: gameplayCfg.flowerFeedback, at: camState.reviewUntil + 30, complete, toastText, cardSub };
    m3State.pendingFailure = null;
    audio.m3Found();
    syncM3Reveal(performance.now());
  } else {
    const fail = verdicts.find((v) => M3_FAIL_TEXT[v.reason]);
    if (fail) {
      m3State.pendingFailure = { text: M3_FAIL_TEXT[fail.reason], at: camState.reviewUntil + 30 };
      audio.m3Fail();
    } else m3State.pendingFailure = null;
  }
}
function openM3Card(photo, complete = false, subtitle = '') {
  if (m3Card.open || !m3CardScreen || !photo) return;
  m3Card.open = true;
  m3Card.hadLock = document.pointerLockElement === canvas;
  if (m3CardImage) { m3CardImage.src = photo.dataUrl || ''; }
  if (m3CardTitle) m3CardTitle.textContent = complete ? '第一幕完成' : '已记录一朵发光花';
  if (m3CardSub) m3CardSub.textContent = subtitle || (complete ? '已记录 · 发光花 2/2' : '已记录 · 发光花 1/2 · 还有一朵');
  if (m3CardMeta) {
    const n = String(photo.index).padStart(4, '0');
    m3CardMeta.textContent = `胶片证据 #${n} · ${photo.width} × ${photo.height} · ${(albumDataUrlBytes(photo.dataUrl) / 1024).toFixed(1)} KB\n${albumDateTime(photo.at)}`;
  }
  m3CardScreen.classList.remove('hidden');
  hideM3Notice();
  clearKeys(); player.vx = 0; player.vz = 0;
  if (drag.id !== null) {
    try { canvas.releasePointerCapture(drag.id); } catch (err) { /* */ }
    drag.id = null; drag.moved = false; drag.total = 0; drag.shootCandidate = false; canvas.classList.remove('dragging');
  }
  if (m3Card.hadLock) { try { document.exitPointerLock(); } catch (err) { /* */ } }
  syncGuideUI();
  audio.ui('tick');
}
function closeM3Card(restore = true) {
  if (!m3Card.open) return;
  m3Card.open = false;
  m3CardScreen.classList.add('hidden');
  clearKeys();
  if (restore && state.lockEnabled && m3Card.hadLock) requestLock();
  m3Card.hadLock = false;
  syncGuideUI();
  audio.ui('tick');
}
function resetM3ForRun() {
  hideM3Notice();
  if (m3Card.open) closeM3Card(false);
  m3Card.hadLock = false;
  m3State.foundFlowers = { lotus: false, land: false };
  m3State.seenFlowers = { lotus: false, land: false };
  m3State.flowerFound = false; m3State.objective = '寻找两朵发出光芒的花'; m3State.objectiveShown = false;
  m3State.pendingSuccess = null; m3State.pendingFailure = null; m3State.lastVerdict = null;
  m3FlowerVisibility.lotus = 0; m3FlowerVisibility.land = 0;
  syncM3Reveal(performance.now());
  syncGuideUI();
}
function updateM3(dt, now) {
  if (!m3RevealScene) return;
  if (m3State.pendingSuccess && now >= m3State.pendingSuccess.at) {
    const p = m3State.pendingSuccess; m3State.pendingSuccess = null;
    if (p.mode === 'card') { openM3Card(p.photo, p.complete, p.cardSub); return; }
    showM3Notice(p.toastText || '已记录 · 发光花', 'success', 3400);
  }
  if (m3State.pendingFailure && now >= m3State.pendingFailure.at) {
    const f = m3State.pendingFailure; m3State.pendingFailure = null;
    showM3Notice(f.text, 'warn', 2600);
  }
  if (!m3State.objectiveShown) {
    m3State.objectiveShown = true;
    showM3Notice('目标：用相机找到两朵发光的花', '', 3800);
  }
  if (m3Card.open) return;
  m3UpdateFlowerVisibility(now);
  syncM3Reveal(now);
}
function getM3State() {
  return {
    foundFlowers: { ...m3State.foundFlowers }, seenFlowers: { ...m3State.seenFlowers },
    visibility: { lotus: +(m3FlowerVisibility.lotus || 0).toFixed(3), land: +(m3FlowerVisibility.land || 0).toFixed(3) },
    visibilityRadius: M3_VISIBLE_RADIUS, visibilityFade: M3_VISIBLE_FADE, photoVisibilityMin: M3_VISIBLE_PHOTO_MIN,
    flowerCount: Number(m3State.foundFlowers.lotus) + Number(m3State.foundFlowers.land), flowerTotal: 2,
    flowerFound: !!m3State.flowerFound, objective: m3State.objective, feedbackMode: gameplayCfg.flowerFeedback,
    flowerDetail: m3ActiveFlowerDetail, flowerDetailRequested: visualCfg.flowerDetail,
    flowerDetailAvailable: { standard: true, ultra: !!(m3FlowerSets && m3FlowerSets.ultra) },
    grassDetail: effectiveM3GrassDetail(), grassDetailRequested: visualCfg.grassDetail,
    grassDetailAvailable: { standard: true, extreme: true },
    grassExtreme: m3ExtremeStats ? { ...m3ExtremeStats } : null,
    notice: m3Notice && m3Notice.classList.contains('visible') ? m3Notice.textContent : '',
    cardOpen: !!m3Card.open, cardTitle: m3CardTitle && m3Card.open ? m3CardTitle.textContent : '',
    foliage: { ...m3FoliageStats }, lastVerdict: m3State.lastVerdict || null,
  };
}
function startKeyCapture(actionId) {
  if (!actionById[actionId]) return;
  keyCapture = { actionId };
  setKeyBindMessage(`请为「${actionById[actionId].label}」按下新键或鼠标键…  Esc 取消`);
  syncBindingUI();
}
function cancelKeyCapture(message = '') {
  keyCapture = null;
  syncBindingUI();
  if (message !== null) setKeyBindMessage(message, '');
}
function assignBindingCode(code) {
  if (!keyCapture) return;
  const action = actionById[keyCapture.actionId];
  if (!action) { keyCapture = null; syncBindingUI(); return; }
  if (code === 'Escape') { cancelKeyCapture('已取消键位设置'); return; }
  if (code === 'Unidentified') { setKeyBindMessage('不识别的按键，请再按一次；Esc 取消', 'error'); return; }
  const other = actionForCode(code);
  if (other && other.id !== action.id) {
    // User choice: reject conflicts, do not swap. Capture stays active for another try.
    setKeyBindMessage(`冲突：${keyLabelForCode(code)} 已是「${other.label}」的键位，未更改。请先改掉原动作，或按别的键。`, 'error');
    syncBindingUI();
    return;
  }
  bindings[action.id] = code;
  keyCapture = null;
  saveKeyBindings();
  syncBindingUI();
  setKeyBindMessage(`已绑定：「${action.label}」→ ${keyLabelForCode(code)}`, 'ok');
  audio.ui('tick');
}
function resetGameDefaults() {
  Object.assign(gameplayCfg, GAMEPLAY_DEFAULTS);
  gameplayInputState.runToggled = false;
  saveGameSettings(); syncGameUI();
  if (gameSaveNote) gameSaveNote.textContent = '已恢复默认游戏设置';
  audio.ui('tick');
}
function resetKeyBindings() {
  keyCapture = null;
  Object.assign(bindings, ACTION_DEFAULT_BINDINGS);
  saveKeyBindings(); syncBindingUI();
  setKeyBindMessage('键位已恢复默认', 'ok');
  audio.ui('tick');
}
function showSettingsTab(tab) {
  if (!['visual', 'game', 'keys'].includes(tab)) return;
  if (keyCapture) cancelKeyCapture('');
  settingsTab = tab;
  if (visualScreen) visualScreen.dataset.settingsTab = tab;
  for (const b of settingsTabButtons) {
    const on = b.dataset.settingsTab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  }
  for (const p of settingsPanels) p.hidden = p.dataset.settingsPanel !== tab;
  setKeyBindMessage('');
  if (tab === 'visual') {
    if (visualScroll) visualScroll.scrollTop = 0;
    syncVisualUI();
  } else if (tab === 'game') {
    syncGameUI();
  } else {
    syncBindingUI();
  }
  if (visualStatus) visualStatus.textContent = tab === 'visual' ? 'VISUAL / SAVED' : tab === 'game' ? 'GAME / SAVED' : 'KEYS / SAVED';
}
function openVisualSettings() {
  if (state.mode !== 'paused') return;
  if (diagDetails) diagDetails.open = false;
  hideAllScreens();
  visualScreen.classList.remove('hidden');
  showSettingsTab('visual');
  syncGameUI(); syncBindingUI();
  audio.ui('tick');
}
function closeVisualSettings() {
  if (state.mode !== 'paused' || visualScreen.classList.contains('hidden')) return;
  if (keyCapture) cancelKeyCapture('');
  hideAllScreens();
  pauseScreen.classList.remove('hidden');
  audio.ui('tick');
}

function updateQualityUI() {
  for (const b of qualityButtons) {
    const on = b.dataset.q === state.quality;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  qualityReadout.textContent = CFG[state.quality].label;
}

function setQuality(q, announce = true) {
  if (!CFG[q] || q === state.quality) return;
  state.quality = q;
  state.scale = 1.0;
  applyLightBudget();
  pendingResolution = true;
  // Per questionnaire: switching a quality preset resets motion blur to that preset's default.
  visualCfg.quality = q;
  visualCfg.blur = VISUAL_DEFAULTS.blur;
  lensCfg.blur = visualCfg.blur;
  applyLensSettings();
  saveVisualSettings();
  updateQualityUI();
  const now = performance.now();
  perf.ema = 16.7; perf.lastChange = now; perf.adjustAt = now + 2500;
  audio.ui('tick');
  if (announce) console.info('[WALK] quality ->', q);
}

function adjustQuality(now) {
  if (!state.adaptOn || state.mode !== 'playing') return;
  if (now < perf.adjustAt || now - state.startedAt < 4000) return;
  const cfg = CFG[state.quality];
  if (perf.ema > cfg.targetMs * 1.16 && state.scale > cfg.minScale + 1e-4) {
    state.scale = Math.max(cfg.minScale, state.scale - 0.05);
    perf.adjustAt = now + 1500;
    pendingResolution = true;
    console.info('[WALK] dynamic scale ->', state.scale.toFixed(2));
  }
  // Deliberately NO automatic upscaling. On high-refresh displays the old branch raised
  // the scale during cheap idle-looking frames, then dropped it again when a turn exposed
  // more shading — the resulting reallocations read as periodic judder. A downscale now
  // sticks; reload / manually reselect a quality preset to restore 1.00x.
}

// ── input + camera motion ─────────────────────────────────────────────────
function cameraActionPress() {
  if (!camState.ready || state.mode !== 'playing' || albumState.open) return;
  if (gameplayCfg.raiseMode === 'toggle') setCameraRaised(!camState.wantRaised);
  else setCameraRaised(true);
}
function pressAction(action, code) {
  if (!action) return;
  switch (action.id) {
    case 'forward': case 'back': case 'left': case 'right': keys[code] = true; break;
    case 'run':
      keys[code] = true;
      if (gameplayCfg.sprintMode === 'toggle') { gameplayInputState.runToggled = !gameplayInputState.runToggled; audio.ui('tick'); }
      break;
    case 'camera': cameraActionPress(); break;
    case 'shutter': triggerCameraShutter(); break;
    case 'album': openAlbum(); break;
    case 'mute': audio.unlock(); toggleAudio(); syncAudioUi(); break;
  }
}
function releaseAction(action, code) {
  keys[code] = false;
  if (action && action.id === 'camera' && gameplayCfg.raiseMode === 'hold') setCameraRaised(false);
}
function onKeyDown(e) {
  if (keyCapture) {
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape') { cancelKeyCapture('已取消键位设置'); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) { setKeyBindMessage('不支持 Ctrl / Alt / Meta 组合键；请按单个键盘键或鼠标键（Esc 取消）', 'error'); return; }
    assignBindingCode(e.code);
    return;
  }
  if (m3Card.open) {
    e.preventDefault();
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Escape') closeM3Card(true);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const code = e.code;
  // Esc leaves settings even when a slider/checkbox currently owns keyboard focus.
  if (code === 'Escape' && state.mode === 'paused' && !visualScreen.classList.contains('hidden')) { closeVisualSettings(); e.preventDefault(); return; }
  const tag = e.target && e.target.tagName ? e.target.tagName : '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) {
    // Range sliders keep browser arrow-key behavior; no gameplay shortcut leaks through.
    return;
  }
  if (albumState.open) { albumKeyDown(e); return; }
  if (state.mode === 'playing') {
    // Retry AudioContext resume on any trusted gameplay key as well as the start click;
    // headless/autoplay timing can otherwise leave the first resume pending.
    audio.unlock();
    const action = actionForCode(code);
    if (action) {
      if (e.repeat) { e.preventDefault(); return; }
      pressAction(action, code);
      e.preventDefault();
      return;
    }
    if (code === 'Escape') { pauseNow(); e.preventDefault(); return; }
    return;
  }
  if (state.mode === 'paused') {
    if (e.repeat) return;
    const action = actionForCode(code);
    if (action && action.id === 'mute') { audio.unlock(); toggleAudio(); syncAudioUi(); e.preventDefault(); return; }
    if (diagDetails && diagDetails.open && code === 'KeyR') { resetPlayer(); e.preventDefault(); }
  }
}
function onKeyUp(e) {
  const action = actionForCode(e.code);
  if (action) releaseAction(action, e.code); else keys[e.code] = false;
}
function clearKeys() { for (const k in keys) keys[k] = false; gameplayInputState.runToggled = false; }
let touchLook = false;

function bindEvents() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousedown', (e) => {
    if (!keyCapture) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.button >= 0 && e.button <= 2) assignBindingCode('Mouse' + e.button);
  }, true);
  window.addEventListener('blur', () => { clearKeys(); if (keyCapture) cancelKeyCapture('窗口失焦，已取消键位设置'); if (!albumState.open) setCameraRaised(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearKeys(); if (!albumState.open) setCameraRaised(false); } });

  enterBtn.addEventListener('click', () => { audio.unlock(); syncAudioUi(); startNewRun(true); enterBtn.blur(); });
  if (skipGuideChk) skipGuideChk.addEventListener('change', () => { gameplayCfg.skipGuide = !!skipGuideChk.checked; saveGameSettings(); syncGameUI(); });
  if (resumeBtn) resumeBtn.addEventListener('click', () => { audio.unlock(); syncAudioUi(); resumePlay(); resumeBtn.blur(); });
  if (restartBtn) restartBtn.addEventListener('click', () => { audio.unlock(); syncAudioUi(); startNewRun(state.lockEnabled); restartBtn.blur(); });
  if (titleBtn) titleBtn.addEventListener('click', () => { returnToTitle(); titleBtn.blur(); });
  if (endBtn) endBtn.addEventListener('click', () => { endExploration(); endBtn.blur(); });
  if (summaryRestartBtn) summaryRestartBtn.addEventListener('click', () => { audio.unlock(); syncAudioUi(); startNewRun(state.lockEnabled); summaryRestartBtn.blur(); });
  if (summaryTitleBtn) summaryTitleBtn.addEventListener('click', () => { returnToTitle(); summaryTitleBtn.blur(); });
  for (const b of qualityButtons) {
    b.addEventListener('click', () => { setQuality(b.dataset.q); b.blur(); });
  }
  if (audioToggle) audioToggle.addEventListener('click', () => {
    audio.unlock(); toggleAudio(); syncAudioUi(); audioToggle.blur();
  });
  if (visualSettingsBtn) visualSettingsBtn.addEventListener('click', () => { openVisualSettings(); visualSettingsBtn.blur(); });
  if (visualBackBtn) visualBackBtn.addEventListener('click', () => { closeVisualSettings(); visualBackBtn.blur(); });
  if (visualResetBtn) visualResetBtn.addEventListener('click', () => { resetVisualDefaults(); visualResetBtn.blur(); });
  for (const b of settingsTabButtons) b.addEventListener('click', () => { showSettingsTab(b.dataset.settingsTab); audio.ui('tick'); });
  for (const b of gameRaiseModeButtons) b.addEventListener('click', () => {
    if (b.dataset.raiseMode !== 'hold' && b.dataset.raiseMode !== 'toggle') return;
    gameplayCfg.raiseMode = b.dataset.raiseMode; saveGameSettings(); syncGameUI();
    if (gameSaveNote) gameSaveNote.textContent = '举镜模式已保存 · 松开 / 按下切换'; audio.ui('tick'); b.blur();
  });
  for (const b of gameSprintModeButtons) b.addEventListener('click', () => {
    if (b.dataset.sprintMode !== 'hold' && b.dataset.sprintMode !== 'toggle') return;
    gameplayCfg.sprintMode = b.dataset.sprintMode; gameplayInputState.runToggled = false; saveGameSettings(); syncGameUI();
    if (gameSaveNote) gameSaveNote.textContent = '奔跑方式已保存'; audio.ui('tick'); b.blur();
  });
  for (const b of flowerFeedbackButtons) b.addEventListener('click', () => {
    if (b.dataset.flowerFeedback !== 'toast' && b.dataset.flowerFeedback !== 'card') return;
    gameplayCfg.flowerFeedback = b.dataset.flowerFeedback; saveGameSettings(); syncGameUI();
    if (gameSaveNote) gameSaveNote.textContent = gameplayCfg.flowerFeedback === 'card' ? '照片确认卡片已保存 · 出现时探索时间冻结' : '轻量确认条已保存'; audio.ui('tick'); b.blur();
  });
  for (const b of flowerDetailButtons) b.addEventListener('click', () => {
    if (b.dataset.flowerDetail !== 'ultra' && b.dataset.flowerDetail !== 'standard') return;
    const actual = setM3FlowerDetail(b.dataset.flowerDetail); syncVisualUI();
    if (visualStatus) visualStatus.textContent = actual === 'ultra' ? 'FLORA · ULTRA SAVED' : 'FLORA · STANDARD SAVED'; audio.ui('tick'); b.blur();
  });
  for (const b of grassDetailButtons) b.addEventListener('click', () => {
    if (b.dataset.grassDetail !== 'extreme' && b.dataset.grassDetail !== 'standard') return;
    const actual = setM3GrassDetail(b.dataset.grassDetail); syncVisualUI();
    if (visualStatus) visualStatus.textContent = actual === 'extreme' ? 'GRASS · EXTREME SAVED' : 'GRASS · STANDARD SAVED'; audio.ui('tick'); b.blur();
  });
  if (gameSensRange) {
    gameSensRange.addEventListener('input', () => {
      if (gameSensOut) gameSensOut.textContent = Number(gameSensRange.value).toFixed(2) + '×';
    });
    gameSensRange.addEventListener('change', () => {
      const v = Number(gameSensRange.value);
      if (!Number.isFinite(v)) return;
      gameplayCfg.sensitivity = Math.min(2, Math.max(0.25, Math.round(v * 100) / 100));
      saveGameSettings(); syncGameUI();
      if (gameSaveNote) gameSaveNote.textContent = '鼠标灵敏度已保存'; audio.ui('tick');
    });
  }
  if (gameInvertY) gameInvertY.addEventListener('change', () => {
    gameplayCfg.invertY = gameInvertY.checked; saveGameSettings(); syncGameUI();
    if (gameSaveNote) gameSaveNote.textContent = '垂直视角反转已保存'; audio.ui('tick');
  });
  if (gameResetBtn) gameResetBtn.addEventListener('click', () => { resetGameDefaults(); gameResetBtn.blur(); });
  if (keyBindList) keyBindList.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('.key-bind-btn') : null;
    if (!b) return;
    audio.ui('tick'); startKeyCapture(b.dataset.action);
  });
  if (keyResetBtn) keyResetBtn.addEventListener('click', () => { resetKeyBindings(); keyResetBtn.blur(); });
  if (albumPrevBtn) albumPrevBtn.addEventListener('click', () => albumGoPage(-1));
  if (albumNextBtn) albumNextBtn.addEventListener('click', () => albumGoPage(1));
  if (albumDownloadBtn) albumDownloadBtn.addEventListener('click', () => { downloadFocusedAlbumPhoto(); });
  if (albumCloseBtn) albumCloseBtn.addEventListener('click', () => closeAlbum(true));
  if (m3CardCloseBtn) m3CardCloseBtn.addEventListener('click', () => closeM3Card(true));
  if (visualAdapt) visualAdapt.addEventListener('change', () => {
    state.adaptOn = visualAdapt.checked;
    visualCfg.adapt = state.adaptOn;
    syncVisualUI();
    saveVisualSettings();
  });
  for (const el of visualRangeEls) {
    el.addEventListener('input', () => {
      const key = el.dataset.key;
      const out = document.getElementById(el.id.replace(/Range$/, 'Out'));
      if (out) out.textContent = formatVisualValue(key, Number(el.value));
    });
    // Questionnaire choice: release to commit. While dragging only the readout changes.
    el.addEventListener('change', () => {
      const key = el.dataset.key;
      const v = Number(el.value);
      if (!(key in VISUAL_RANGES) || !Number.isFinite(v)) return;
      visualCfg[key] = Math.min(VISUAL_RANGES[key][1], Math.max(VISUAL_RANGES[key][0], v));
      applyLensSettings();
      saveVisualSettings();
      syncVisualUI();
    });
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'playing' || state.pointerLocked || albumState.open || m3Card.open || keyCapture) return;
    audio.unlock();
    const isMouse = e.pointerType === 'mouse';
    const code = 'Mouse' + e.button;
    const act = isMouse ? actionForCode(code) : null;
    const leftShutter = isMouse && e.button === 0 && act && act.id === 'shutter';
    if (act && !leftShutter) {
      pressAction(act, code);
      if (albumState.open) { e.preventDefault(); return; }
      if (e.button !== 0) { e.preventDefault(); return; }
    }
    if (isMouse && e.button !== 0) { e.preventDefault(); return; }
    drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY;
    drag.moved = false; drag.total = 0; drag.shootCandidate = !!(leftShutter && camState.wantRaised && camState.progress > 0.35);
    canvas.classList.add('dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (albumState.open || m3Card.open || drag.id === null || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.total += Math.hypot(dx, dy);
    if (drag.total > 6) drag.moved = true;
    const s = 0.0030 * gameplayCfg.sensitivity * (1 - 0.35 * camState.progress);
    applyLookDeltaPx(dx, dy, s);
  });
  function endPointer(e) {
    if (drag.id === null) return;
    const shoot = drag.shootCandidate && !drag.moved && e.type === 'pointerup' && state.mode === 'playing' && camState.wantRaised;
    try { canvas.releasePointerCapture(drag.id); } catch (err) { /* */ }
    drag.id = null; drag.moved = false; drag.total = 0; drag.shootCandidate = false;
    canvas.classList.remove('dragging');
    if (shoot) triggerCameraShutter();
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // Pointer-locked mouse buttons don't pass through the canvas pointer handler.
  window.addEventListener('mousedown', (e) => {
    if (state.mode !== 'playing' || !state.pointerLocked || albumState.open || m3Card.open || keyCapture) return;
    const action = actionForCode('Mouse' + e.button);
    if (!action) return;
    pressAction(action, 'Mouse' + e.button);
    e.preventDefault();
  }, true);
  window.addEventListener('mouseup', (e) => {
    if (albumState.open || m3Card.open || keyCapture) return;
    const action = actionForCode('Mouse' + e.button);
    if (action) releaseAction(action, 'Mouse' + e.button);
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('mousemove', (e) => {
    if (!state.pointerLocked || state.mode !== 'playing' || albumState.open || keyCapture) return;
    if (performance.now() - (state.pointerLockedAt || 0) < LOOK_GUARD.lockSettleMs) return;
    const s = 0.0020 * gameplayCfg.sensitivity * (1 - 0.35 * camState.progress);
    applyLookDeltaPx(e.movementX || 0, e.movementY || 0, s);
  });

  document.addEventListener('pointerlockchange', () => {
    state.pointerLocked = document.pointerLockElement === canvas;
    state.pointerLockedAt = state.pointerLocked ? performance.now() : 0;
    if (state.pointerLocked) {
      state.everLocked = true;
      if (state.mode === 'paused') resumeWithoutRequest();
    } else if (state.mode === 'playing' && state.lockEnabled && !albumState.open && !m3Card.open) {
      clearKeys(); showPaused();
    }
  });
  document.addEventListener('pointerlockerror', () => { state.everLocked = state.everLocked || false; });

  window.addEventListener('resize', () => {
    pendingResolution = true;
  });
}

function resetPlayer() {
  player.x = START.x; player.z = START.z; player.yaw = START.yaw; player.pitch = START.pitch;
  player.vx = 0; player.vz = 0;
  const g = groundHeightAt(player.x, player.z);
  player.groundY = g; player.floorY = g; player.depth = Math.max(0, WATER_Y - g);
  player.inWater = player.depth > 0.06; player.eyeY = g + EYE;
  player.gaitPhase = 0; player.wadeAcc = 0; player.wadeSide = 1;
  wake.x = player.x; wake.z = player.z; wake.strength = 0; wake.dx = 0; wake.dz = -1;
  player.actualSpeed = 0;
  resetBodycam();
  if (camState && camState.ready) resetCameraProp(false);
  audio.resetMotion();
  audio.ui('tick');
  updateHud(performance.now(), true);
}

function formatTimecode(ms, frames = true) {
  const total = Math.max(0, +(ms || 0));
  const sec = Math.floor(total / 1000), ss = sec % 60, mm = Math.floor(sec / 60) % 60, hh = Math.floor(sec / 3600);
  const ff = Math.min(23, Math.floor((total % 1000) / 1000 * 24));
  return frames ? `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}` : `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function hideAllScreens() {
  for (const el of [intro, pauseScreen, summaryScreen, visualScreen, albumScreen]) el.classList.add('hidden');
}

function setBodyModeUi(mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
  document.body.classList.toggle('playing', mode === 'playing');
}

function beginRunStats() {
  run.active = true;
  run.startedAt = performance.now();
  run.elapsedMs = 0;
  run.endedAt = 0;
  run.photoCount = 0;
  resetCameraProp(true);
  resetGuideForRun();
  resetM3ForRun();
}

// New run from the title button / restart: fresh position, camera, audio and timer.
function startNewRun(lock = true) {
  if (!state.ready) return;
  resetPlayer();
  beginRunStats();
  state.lockEnabled = !!lock;
  // Re-assert resume() after the reset work, still inside the original click task.
  audio.unlock();
  enterWalk();
}

function enterWalk() {
  if (!state.ready) return;
  if (!run.active) beginRunStats();
  setBodyModeUi('playing');
  hideAllScreens();
  clearKeys();
  syncGuideUI();
  state.startedAt = performance.now();
  perf.ema = 16.7; perf.adjustAt = state.startedAt + 2500;
  audio.resetMotion();
  audio.setPlaying(true);
  audio.setPauseMusic(false);
  audio.preloadWade();
  audio.ui('enter');
  if (state.lockEnabled) requestLock();
}
function requestLock() {
  if (document.pointerLockElement === canvas) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => { /* drag fallback remains available */ });
  } catch (err) { /* older browsers / no pointer lock */ }
}
function resumeWithoutRequest() {
  if (state.mode !== 'paused') return;
  setBodyModeUi('playing');
  hideAllScreens();
  syncGuideUI();
  audio.setPlaying(true);
  audio.setPauseMusic(false);
}
function showPaused() {
  if (!state.ready || state.mode === 'summary' || state.mode === 'title') return;
  hideM3Notice();
  if (m3Card.open) closeM3Card(false);
  setBodyModeUi('paused');
  resetCameraProp(false);
  clearKeys();
  audio.setPlaying(false);
  audio.setPauseMusic(true);
  audio.resetMotion();
  audio.ui('pause');
  hideAllScreens();
  pauseScreen.classList.remove('hidden');
  if (diagDetails) diagDetails.open = false;
  if (pauseTimecode) pauseTimecode.textContent = formatTimecode(run.elapsedMs);
  syncGuideUI();
}

function resumePlay() {
  if (state.mode !== 'paused') return;
  setBodyModeUi('playing');
  hideAllScreens();
  clearKeys();
  syncGuideUI();
  audio.setPlaying(true);
  audio.setPauseMusic(false);
  if (state.lockEnabled) requestLock();
}

function fillSummary() {
  const t = formatTimecode(run.elapsedMs, false);
  if (summaryTime) summaryTime.textContent = formatTimecode(run.elapsedMs);
  if (summaryTimeInline) summaryTimeInline.textContent = t;
  if (summaryPhotos) summaryPhotos.textContent = String(run.photoCount);
  if (summaryStatus) summaryStatus.textContent = m3State.flowerFound ? '第一幕完成 · 已记录两朵发光花' : (m3State.foundFlowers.lotus || m3State.foundFlowers.land ? '第一幕未完成 · 已记录 1/2 朵发光花' : '第一幕未完成');
}

function endExploration() {
  if (state.mode !== 'paused') return;
  hideM3Notice();
  if (m3Card.open) closeM3Card(false);
  const hadLock = document.pointerLockElement === canvas;
  run.active = false;
  run.endedAt = performance.now();
  fillSummary();
  setBodyModeUi('summary');
  if (hadLock) { try { document.exitPointerLock(); } catch (err) { /* */ } }
  clearKeys();
  audio.setPlaying(false);
  audio.setPauseMusic(false);
  audio.resetMotion();
  hideAllScreens();
  syncGuideUI();
  summaryScreen.classList.remove('hidden');
  audio.ui('pause');
}

function returnToTitle() {
  state.mode = 'title';
  document.body.classList.remove('playing');
  document.body.dataset.mode = 'title';
  if (document.pointerLockElement === canvas) { try { document.exitPointerLock(); } catch (err) { /* */ } }
  clearKeys();
  audio.setPlaying(false);
  audio.setPauseMusic(false);
  audio.resetMotion();
  run.active = false; run.elapsedMs = 0; run.endedAt = 0; run.photoCount = 0;
  resetM3ForRun();
  resetCameraProp(true);
  hideAllScreens();
  syncGuideUI();
  intro.classList.remove('hidden');
  resetPlayer();
  audio.ui('tick');
}
function syncAudioUi() {
  const st = audio.getState();
  if (audioLabel) audioLabel.textContent = st.muted ? 'SFX OFF' : 'SFX ON';
  if (audioToggle) {
    audioToggle.classList.toggle('muted', st.muted);
    audioToggle.setAttribute('aria-pressed', st.muted ? 'true' : 'false');
    audioToggle.title = st.muted ? '声音已静音 · 点击或按 M 恢复（含暂停菜单极淡背景乐）' : '声音开启 · 点击或按 M 静音（脚步 / 水声 / 回声 + 暂停菜单极淡背景乐）';
    audioToggle.setAttribute('aria-label', st.muted ? '恢复音效' : '静音所有音效');
  }
  if (echoReadout) {
    const txt = 'ECHO · ' + st.label;
    if (echoReadout.textContent !== txt) echoReadout.textContent = txt;
  }
}
function toggleAudio() {
  const muted = audio.toggleMuted();
  if (!muted) audio.ui('tick');
  syncAudioUi();
  return muted;
}

function updatePlayer(dt) {
  // All gameplay actions come from the customizable bindings table. Arrow keys are
  // no longer a fixed movement/turn fallback (they remain legal binding choices).
  const f = (isActionHeld('forward') ? 1 : 0) - (isActionHeld('back') ? 1 : 0);
  const s = (isActionHeld('right') ? 1 : 0) - (isActionHeld('left') ? 1 : 0);
  const len = Math.hypot(f, s) || 1;
  // Wading is drag-limited: exponential depth resistance (gallery 0.40 m ≈ 69 % speed,
  // pools 1.07 m ≈ 37 %) plus a lower acceleration / longer glide in the deeper water.
  const depth0 = Math.max(0, WATER_Y - groundHeightAt(player.x, player.z));
  const running = gameplayCfg.sprintMode === 'toggle' ? gameplayInputState.runToggled : isActionHeld('run');
  const speed = (running ? 3.3 : 2.05) * Math.exp(-0.92 * depth0) * (1 - 0.40 * camState.progress);
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  const tvx = ((-sy * f) + (cy * s)) / len * speed;
  const tvz = ((-cy * f) + (-sy * s)) / len * speed;
  const k = 1 - Math.exp(-dt * (9.0 / (1 + 2.0 * depth0)));
  player.vx += (tvx - player.vx) * k;
  player.vz += (tvz - player.vz) * k;
  if (!f && !s) { const d = Math.exp(-dt * (11 / (1 + 2.6 * depth0))); player.vx *= d; player.vz *= d; }
  const oldX = player.x, oldZ = player.z;
  let blocked = false;
  if (Math.abs(player.vx) + Math.abs(player.vz) > 0.0005) blocked = moveWithCollisions(player.vx * dt, player.vz * dt);
  const moved = Math.hypot(player.x - oldX, player.z - oldZ);
  if (run.active && !guideState.moved) {
    guideState.distance += moved;
    if (guideState.distance >= GUIDE_MOVE_DISTANCE) guideMark('move');
  }
  const actualSpeed = moved / Math.max(dt, 0.001);
  player.actualSpeed = actualSpeed;
  const ground = groundHeightAt(player.x, player.z);
  const depth = Math.max(0, WATER_Y - ground);
  const inWater = depth > 0.06;
  const wasInWater = player.inWater;
  if (inWater && !wasInWater && moved > 0.0002) {
    spawnRipple(player.x, player.z, 1.6, 'enter', player.vx, player.vz);
    audio.splash(clamp(0.7 + depth * 0.45, 0.7, 1.2), 0);
  }
  if (moved > 0.0005 && inWater) {
    const stride = actualSpeed > 2.5 ? 1.06 : 0.74;
    player.wadeAcc += moved;
    if (player.wadeAcc >= stride) {
      player.wadeAcc %= stride;
      player.wadeSide = -player.wadeSide;
      const fx = player.x + Math.cos(player.yaw) * player.wadeSide * 0.10;
      const fz = player.z - Math.sin(player.yaw) * player.wadeSide * 0.10;
      spawnRipple(fx, fz, 0.80 + 0.40 * clamp(depth / WADE_DEPTH, 0, 1), 'step', player.vx, player.vz);
    }
    player.gaitPhase += (moved / stride) * Math.PI;
  } else if (!inWater) {
    player.wadeAcc = 0;
  }
  player.inWater = inWater; player.groundY = ground; player.floorY = ground; player.depth = depth;
  // Continuous wake: follow the actual displacement direction while wading, then
  // ease the strength in fast and out slowly so stopping leaves a brief trailing eddy.
  if (inWater && moved > 0.00001 && actualSpeed > 0.08) {
    const invMoved = 1 / Math.max(moved, 1e-6);
    const ndx = (player.x - oldX) * invMoved, ndz = (player.z - oldZ) * invMoved;
    // Rotate along the shortest arc (linear-lerp + normalize gets stuck at a 180°
    // reversal); capped at 14 rad/s so quick direction changes still ease into place.
    const wakeAngle = Math.atan2(wake.dx, wake.dz);
    const targetAngle = Math.atan2(ndx, ndz);
    let deltaAngle = Math.atan2(Math.sin(targetAngle - wakeAngle), Math.cos(targetAngle - wakeAngle));
    deltaAngle = clamp(deltaAngle, -dt * 14.0, dt * 14.0);
    wake.dx = Math.sin(wakeAngle + deltaAngle); wake.dz = Math.cos(wakeAngle + deltaAngle);
  }
  const wakeTarget = inWater ? clamp(actualSpeed / 1.25, 0, 1) * clamp(depth / 0.35, 0.35, 1) : 0;
  wake.strength += (wakeTarget - wake.strength) * (1 - Math.exp(-dt * (wakeTarget > wake.strength ? 9.0 : 2.6)));
  wake.x = player.x; wake.z = player.z;
  // Float the eye a few centimetres with each undulating stride; dry walking stays steady.
  const bobAmp = inWater ? Math.min(0.038, 0.012 + depth * 0.022) * clamp(actualSpeed / 0.65, 0, 1) : 0;
  const bob = Math.sin(player.gaitPhase * 2.0) * bobAmp;
  const eyeTarget = ground + EYE + bob;
  player.eyeY += (eyeTarget - player.eyeY) * (1 - Math.exp(-dt * 7.5));
  audio.motion(moved, dt, actualSpeed, surfaceAt(player.x, player.z));
  if (blocked && (f || s)) audio.bump(clamp(speed / 2.05, 0.45, 1.15));
  player.yaw = Math.atan2(Math.sin(player.yaw), Math.cos(player.yaw));
}

function updateHud(now, force = false) {
  if (!force && now - perf.lastHud < 110) return;
  perf.lastHud = now;
  if (state.mode === 'paused' && pauseTimecode) pauseTimecode.textContent = formatTimecode(run.elapsedMs);
  zoneReadout.textContent = zoneName(player.x, player.z);
  coordReadout.textContent = `X ${player.x >= 0 ? '+' : '−'}${Math.abs(player.x).toFixed(2)} · Z ${player.z >= 0 ? '+' : '−'}${Math.abs(player.z).toFixed(2)}`;
  const heading = ((-player.yaw / DEG) % 360 + 360) % 360;
  const card = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];
  headingReadout.textContent = `${card} ${String(Math.round(heading) % 360).padStart(3, '0')}°`;
  if (echoReadout) {
    const txt = 'ECHO · ' + audio.profileLabel();
    if (echoReadout.textContent !== txt) echoReadout.textContent = txt;
  }
  if (wadeReadout) {
    const txt = player.depth > 0.035 ? `WADE ${player.depth.toFixed(2)} m` : 'DRY DECK';
    if (wadeReadout.textContent !== txt) wadeReadout.textContent = txt;
  }
  if (now - perf.lastHudPerf > 260) {
    perf.lastHudPerf = now;
    fpsReadout.textContent = String(Math.round(clamp(1000 / Math.max(perf.ema, 0.1), 0, 999)));
  }
}

// Draw the M3 camera-only reveal scene on top of an existing world colour+depth
// target WITHOUT clearing it. Depth from the world pass is kept, so the glowing
// flower/pollen stays behind pillars, railings and walls in the LCD.
function renderM3RevealOverlay(target) {
  if (!m3RevealScene || !target) return;
  const prevAutoClear = renderer.autoClear;
  renderer.autoClear = false;
  renderer.setRenderTarget(target);
  renderer.render(m3RevealScene, camera);
  renderer.autoClear = prevAutoClear;
  renderer.setRenderTarget(null);
}

// ── frame loop ─────────────────────────────────────────────────────────────
function frame(now) {
  requestAnimationFrame(frame);
  if (!state.ready) return;
  // Apply any requested canvas / reflection resize at the top of the frame, so the
  // freshly cleared backbuffer is redrawn before the compositor can show a black frame.
  if (pendingResolution) { pendingResolution = false; applyResolution(); }
  if (!perf.last) perf.last = now;
  let raw = (now - perf.last) / 1000;
  perf.last = now;
  if (!(raw > 0)) raw = 0.001;
  if (raw > 0.25) raw = 0.25;
  const dt = Math.min(raw, 0.10);
  const t = now / 1000;
  waterClock = t;
  const albumFrozen = albumState.open;
  const m3Frozen = albumFrozen || m3Card.open;
  if (state.mode === 'playing' && !m3Frozen) run.elapsedMs += dt * 1000;
  if (!m3Frozen) updateCameraProp(dt, now);
  audio.update(dt, zoneName(player.x, player.z), state.mode === 'playing' && !m3Frozen);
  if (state.mode === 'playing' && !m3Frozen) updatePlayer(dt);
  if (!m3Frozen) updateBodycam(dt, t);
  if (state.mode === 'playing' && !m3Frozen) updateM3(dt, now);
  waterMat.uniforms.uTime.value = t;
  waterMat.uniforms.uWake.value.set(wake.x, wake.z, wake.dx, wake.dz);
  waterMat.uniforms.uWakeStrength.value = wake.strength;
  // Animate the pool-bottom caustic web very slowly (emissiveMap UV offset); this
  // adds life to transmitted bottom light without any extra draw call.
  if (tileTex.caustic) {
    tileTex.caustic.offset.x = (Math.sin(t * 0.07) * 0.0018 + t * 0.0011) % 1;
    tileTex.caustic.offset.y = (Math.cos(t * 0.052) * 0.0015 + t * 0.0008) % 1;
    tileTex.caustic.updateMatrix();
  }
  renderer.info.reset();
  // Reflection cadence is back to the original every-frame redraw. Both experimental
  // caches caused turning judder: the half-rate throttle alternated heavy/light frames
  // and stepped the reflection, while the static-only cache let the adaptive-resolution
  // EMA see an artificially cheap idle load, then drop/raise the internal scale when
  // looking around. Batching optimizations stay; reflection timing does not vary.
  renderReflection();
  reflectionFrame++;
  if (lensMat && lensCfg.enabled) {
    const dy = Math.atan2(Math.sin(bodycam.yaw - lensPrev.yaw), Math.cos(bodycam.yaw - lensPrev.yaw));
    const dp = bodycam.pitch - lensPrev.pitch;
    lensPrev.yaw = bodycam.yaw; lensPrev.pitch = bodycam.pitch;
    let bx = clamp(-dy * 0.50, -0.028, 0.028);
    let by = clamp(dp * 0.60, -0.028, 0.028);
    lensPrev.blurX += (bx - lensPrev.blurX) * 0.6;
    lensPrev.blurY += (by - lensPrev.blurY) * 0.6;
    lensMat.uniforms.uBlur.value.set(lensPrev.blurX, lensPrev.blurY);
    lensMat.uniforms.uTime.value = t;
    lensMat.uniforms.uDistort.value = lensCfg.distort;
    lensMat.uniforms.uChroma.value = lensCfg.chroma;
    renderer.setRenderTarget(lensRT);
    renderer.render(scene, camera);
    const cleanCamView = !!(camState.ready && camState.progress > 0.001 && camState.viewRT);
    if (cleanCamView) {
      // M3 ordering: draw the ordinary eye view FIRST (lensRT still has no flower).
      // Then add the camera-only reveal layer to lensRT against the existing depth,
      // and finally apply the neutral lens pass to viewRT. The main frame never sees
      // the flower/clues; the LCD and captured JPEG do.
      renderer.setRenderTarget(null);
      renderer.render(lensScene, lensCam);
      renderM3RevealOverlay(lensRT);
      // User correction: the camera LCD should show the unmodified scene with
      // the same aspect as the naked eye — no barrel warp, edge chroma, grain,
      // vignette or motion smear. Keep only the exposure/ACES tone curve.
      const U = lensMat.uniforms;
      const prev = { distort: U.uDistort.value, chroma: U.uChroma.value, vignette: U.uVignette.value, grain: U.uGrain.value, blurStrength: U.uBlurStrength.value, bx: U.uBlur.value.x, by: U.uBlur.value.y };
      U.uDistort.value = 0; U.uChroma.value = 0; U.uVignette.value = 0; U.uGrain.value = 0;
      U.uBlurStrength.value = 0; U.uBlur.value.set(0, 0);
      renderer.setRenderTarget(camState.viewRT);
      renderer.render(lensScene, lensCam);
      U.uDistort.value = prev.distort; U.uChroma.value = prev.chroma; U.uVignette.value = prev.vignette; U.uGrain.value = prev.grain;
      U.uBlurStrength.value = prev.blurStrength; U.uBlur.value.set(prev.bx, prev.by);
      camState.feedClean = { distortion: 0, chroma: 0, vignette: 0, grain: 0, motionBlur: 0, exposure: lensCfg.exposure };
      renderer.setRenderTarget(null);
    } else {
      camState.feedClean = null;
      renderer.setRenderTarget(null);
      renderer.render(lensScene, lensCam);
    }
  } else {
    const cleanCamView = !!(camState.ready && camState.progress > 0.001 && camState.viewRT);
    camState.feedClean = cleanCamView ? { distortion: 0, chroma: 0, vignette: 0, grain: 0, motionBlur: 0, exposure: lensCfg.exposure } : null;
    // Fallback path: main eye view first, then base LCD render + camera-only overlay.
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    if (cleanCamView) {
      renderer.setRenderTarget(camState.viewRT);
      renderer.render(scene, camera);
      renderM3RevealOverlay(camState.viewRT);
      renderer.setRenderTarget(null);
    }
  }
  renderCameraOverlay(now);
  perf.stats.calls = renderer.info.render.calls;
  perf.stats.triangles = renderer.info.render.triangles;
  if (raw < 0.11) {
    perf.ema += (raw * 1000 - perf.ema) * 0.07;
    adjustQuality(now);
  }
  updateHud(now);
}

// ── debug / QA + measurement hooks ─────────────────────────────────────────
function getState() {
  return {
    ready: state.ready, mode: state.mode, quality: state.quality, scale: state.scale,
    game: { mode: state.mode, runActive: run.active, elapsedMs: Math.round(run.elapsedMs), photos: run.photoCount,
      objective: m3State.objective,
      screens: { title: !intro.classList.contains('hidden'), pause: !pauseScreen.classList.contains('hidden'), summary: !summaryScreen.classList.contains('hidden'), visual: !visualScreen.classList.contains('hidden'), album: !albumScreen.classList.contains('hidden') },
      diagnosticsOpen: !!(diagDetails && diagDetails.open), timecode: formatTimecode(run.elapsedMs), summaryTime: summaryTime ? summaryTime.textContent : null },
    menu: { pauseButtons: [resumeBtn, restartBtn, titleBtn, endBtn].filter(Boolean).map((b) => b.id), visualEntry: visualSettingsBtn ? visualSettingsBtn.id : null,
      summaryButtons: [summaryRestartBtn, summaryTitleBtn].filter(Boolean).map((b) => b.id), pauseTitle: $('#pauseTitle') ? $('#pauseTitle').textContent : null },

    adaptOn: state.adaptOn, sanity: state.sanity, visual: { ...visualCfg, quality: state.quality, adapt: !!state.adaptOn }, pointerLocked: state.pointerLocked, everLocked: state.everLocked,
    controls: { raiseMode: gameplayCfg.raiseMode, sprintMode: gameplayCfg.sprintMode, sensitivity: gameplayCfg.sensitivity, invertY: !!gameplayCfg.invertY, flowerFeedback: gameplayCfg.flowerFeedback, skipGuide: !!gameplayCfg.skipGuide, runToggled: !!gameplayInputState.runToggled, bindings: { ...bindings } },
    settings: { tab: settingsTab, capturing: keyCapture ? keyCapture.actionId : null },
    guide: { visible: !!(playGuide && playGuide.classList.contains('visible')), moved: !!guideState.moved, camera: !!guideState.camera, album: !!guideState.album, complete: !!guideState.complete, distance: +guideState.distance.toFixed(2) },
    m3: getM3State(),
    album: getAlbumState(),
    camera: camState.ready ? {
      ready: true, progress: +camState.progress.toFixed(3), raised: camState.wantRaised, reviewing: performance.now() < camState.reviewUntil,
      blackout: performance.now() < camState.shutterAt + CAMERA_SHUTTER_BLACKOUT && performance.now() >= camState.shutterAt,
      photos: camState.photos.length, lastPhoto: camState.lastPhoto ? { index: camState.lastPhoto.index, width: camState.lastPhoto.width, height: camState.lastPhoto.height, at: camState.lastPhoto.at, bytes: camState.lastPhoto.bytes } : null,
      targetFov: +bodycam.fov.toFixed(2), asset: camState.asset, screenRect: camState.screenRect,
      imageRect: camState.imageRect || null, eyeAspect: camState.eyeAspect || null, lcdAspect: camState.lcdAspect || null,
      feedClean: camState.progress > 0.001 ? camState.feedClean : null,
      cssLensOverlayHidden: document.body.classList.contains('camera-view'),
      cssLensOverlayMasked: !!(bodycamLens && bodycamLens.style.clipPath && bodycamLens.style.clipPath !== 'none'),
      trackedImageRect: camState.trackedImageRect || camState.imageRect || null, raiseVelocity: +camState.vel.toFixed(3), handShakeScale: +cameraHeldShakeScale().toFixed(3),
      dropDistance: +(camState.dropDistance || 0).toFixed(4), cameraFullyBelowView: !!camState.cameraFullyBelowView,
      finderVisible: !!(cameraFinder && cameraFinder.classList.contains('visible')), viewfinderLayout: camState.viewCamera ? { top: camState.viewCamera.top, bottom: camState.viewCamera.bottom, left: camState.viewCamera.left, right: camState.viewCamera.right } : null,
      speedFactor: +(1 - 0.40 * camState.progress).toFixed(3), lookFactor: +(1 - 0.35 * camState.progress).toFixed(3),
    } : { ready: false, progress: 0, raised: false, reviewing: false, photos: 0, lastPhoto: null, finderVisible: false, handShakeScale: 1 },
    lockEnabled: state.lockEnabled,
    pos: { x: +player.x.toFixed(3), z: +player.z.toFixed(3) }, eyeY: +player.eyeY.toFixed(3),
    wading: {
      groundY: +player.groundY.toFixed(3), floorY: +player.floorY.toFixed(3), depth: +player.depth.toFixed(3),
      inWater: player.inWater, eyeAboveWater: +(player.eyeY - WATER_Y).toFixed(3),
      gaitPhase: +player.gaitPhase.toFixed(3), wadeAcc: +player.wadeAcc.toFixed(3),
      floorRaisedTo: WADE_FLOOR, poolDepthM: +WADE_DEPTH.toFixed(2), galleryFloor: GALLERY_FLOOR,
      gaitBobAmpMax: 0.038, ripplesSpawned: rippleStats.spawned, lastRipple: rippleStats.last,
      speedFactorAtCurrentDepth: +Math.exp(-0.92 * player.depth).toFixed(3),
      raisedFloorMesh: wadingFloorMesh ? wadingFloorMesh.name : null,
    },
    yaw: +player.yaw.toFixed(4), pitch: +player.pitch.toFixed(4),
    yawDeg: +(player.yaw / DEG).toFixed(2), pitchDeg: +(player.pitch / DEG).toFixed(2),
    lens: lensMat ? { enabled: lensCfg.enabled, distort: lensCfg.distort, chroma: lensCfg.chroma, vignette: lensCfg.vignette, grain: lensCfg.grain, blur: lensCfg.blur, exposure: lensCfg.exposure, target: [lensRT.width, lensRT.height], lastBlur: [+lensPrev.blurX.toFixed(4), +lensPrev.blurY.toFixed(4)], pipeline: lensCfg.enabled ? 'HalfFloat MSAA2 RT -> ACES + barrel distortion + radial CA + HDR burn-in vignette + grain + turn smear + Bayer dither -> canvas' : 'disabled: direct scene render' } : null,
    bodycam: { enabled: bodycam.enabled, fov: +camera.fov.toFixed(1), yaw: +bodycam.yaw.toFixed(4), pitch: +bodycam.pitch.toFixed(4), roll: +bodycam.roll.toFixed(4),
      lookLagYawDeg: +(Math.atan2(Math.sin(player.yaw - bodycam.yaw), Math.cos(player.yaw - bodycam.yaw)) / DEG).toFixed(2),
      lookLagPitchDeg: +((player.pitch - bodycam.pitch) / DEG).toFixed(2), gaitAmp: +bodycam.gaitAmp.toFixed(3), bobY: +bodycam.bobY.toFixed(4),
      swayX: +bodycam.swayX.toFixed(4), impact: +bodycam.impact.toFixed(3), yawRate: +bodycam.yawRate.toFixed(3), breath: +bodycam.breath.toFixed(3), targetFov: bodycam.fov },
    zone: zoneName(player.x, player.z), heading: headingReadout.textContent,
    buffer: [canvas.width, canvas.height], pixelRatio: renderer ? renderer.getPixelRatio() : null,
    reflection: reflRT ? [reflRT.width, reflRT.height] : null,
    fps: Math.round(1000 / Math.max(perf.ema, 0.1)), frameMs: +perf.ema.toFixed(2),
    render: { ...perf.stats }, lightsVisible: countVisibleLights(),
    gpu: state.gpu, drawMeshObjects: gltf ? countMeshes(gltf.scene) : 0,
    resolution: { applies: resolutionApplies, pending: pendingResolution },
    optimization: {
      haloInstances: glowGroup.userData.haloCount || 0, haloMeshes: glowGroup.children.length,
      beamMeshes: beamsGroup.children.length, waterMeshes: waterMeshes.length, waterMaterials: waterMats.length,
      reflectionPolicy: 'every frame (no pose cache; no half-rate)',
      reflectionFramesScheduled: reflectionFrame,
      adaptiveUpscale: false, allViewPrewarm: true,
    },
    depthBias: Object.keys(MATS).filter((k) => MATS[k].polygonOffset).map((k) => ({
      material: k, factor: MATS[k].polygonOffsetFactor, units: MATS[k].polygonOffsetUnits,
    })),
    materials: {
      palette: 'gallery-mint-unified-v2',
      tileBaseHex: '#BAC4B9 -> #ACB8AD, grout #717D73 (same as gallery tile); darks = gallery teal #174848 -> #1D5150',
      tileFamilyCount: 8,
      tileMaterialCount: Object.keys(MATS).filter((k) => k.startsWith('M_Tile_')).length,
      tileMaps: { albedo: '1024 sRGB', normal: '512 linear', roughness: '512 linear' },
      steelBrushed: !!(MATS['M_Steel_DullBrushed'].map && MATS['M_Steel_DullBrushed'].normalMap && MATS['M_Steel_DullBrushed'].roughnessMap),
      paintDetail: !!(MATS['M_PaintedPipe_Teal'].normalMap && MATS['M_PaintedPipe_Teal'].roughnessMap && MATS['M_Enamel_NightSlate'].normalMap && MATS['M_Enamel_NightSlate'].roughnessMap),
      emissiveMottle: Object.keys(MATS).filter((k) => k.startsWith('M_Emit_')).every((k) => !!(MATS[k].map && MATS[k].map === tileTex.misc.mottle)),
      envSource: 'cam04_4k.jpg (flooded gallery PMREM)',
      envMapIntensityBase: ENV_MULT,
      exposure: +renderer.toneMappingExposure.toFixed(2),
      fogHex: '#' + scene.fog.color.getHexString(),
      lightColors: [hemiLight.color.getHexString(), keyLight.color.getHexString(), wellLights[0].color.getHexString(), wellLights[5].color.getHexString(), galleryLights[0].color.getHexString()],
      backgroundHex: '#' + scene.background.getHexString(),
    },
    water: {
      surfaces: POOLS.length + 2, meshCount: waterMeshes.length, materialCount: waterMats.length,
      depthsM: waterMats.map((m) => +m.uniforms.uDepth.value.toFixed(2)),
      fresnelF0: 0.025,
      fresnelExponent: 5, normalSlopeRms: 0.067, rippleDistort: +waterMat.uniforms.uDistort.value.toFixed(2),
      absorptionPerM: waterMat.uniforms.uAbsorb.value,
      causticOffset: tileTex.caustic ? [+tileTex.caustic.offset.x.toFixed(5), +tileTex.caustic.offset.y.toFixed(5)] : null,
      reflection: reflRT ? [reflRT.width, reflRT.height] : null,
      rippleShader: { slots: RIPPLE_SLOTS, amp: 0.95, decayPerS: RIPPLE_DECAY, lifeS: RIPPLE_LIFE, fadeOutS: RIPPLE_FADE,
        speedMps: RIPPLE_SPEED, bandStartM: RIPPLE_BAND0, bandGrowthMps: RIPPLE_BAND_GROWTH, waveRadPerM: 32, crestGlintGain: 0.022,
        directional: true, lobeBoost: 0.085, wake: { armFlare: 0.27, armLengthM: 2.95, centreStrip: true, bowWave: true },
        stepStrength: '0.80 + 0.40×(depth/1.07)', entryStrength: 1.6, entrySplashAudio: 'audio.splash(0.7+.45×depth)' },
      wake: { active: wake.strength > 0.001, x: +wake.x.toFixed(2), z: +wake.z.toFixed(2), dx: +wake.dx.toFixed(3), dz: +wake.dz.toFixed(3), strength: +wake.strength.toFixed(3) },
      ripples: (waterMat ? waterMat.uniforms.uRipples.value : []).map((v, i) => {
        const rd = waterMat.uniforms.uRippleDirs.value[i];
        const age = v.w > 0.001 ? +(waterClock - v.z).toFixed(2) : null;
        return { slot: i, x: +v.x.toFixed(2), z: +v.y.toFixed(2), startedAt: +v.z.toFixed(3), strength: +v.w.toFixed(2),
          dirX: +rd.x.toFixed(2), dirZ: +rd.y.toFixed(2), lobePhase: +rd.z.toFixed(2), irregularity: +rd.w.toFixed(3),
          age, active: age !== null && age >= 0 && age < RIPPLE_LIFE };
      }),
      refractionMethod: 'flat-basin Beer-Lambert depth approximation; no screen-space refraction',
    },
    audio: audio.getState(),
    qualityCfg: CFG[state.quality], errors: consoleErrors || [],
  };
}
let consoleErrors = [];
function countMeshes(root) { let n = 0; root.traverse((o) => { if (o.isMesh) n++; }); return n; }
function teleport(x, z, yaw, pitch) {
  player.x = x; player.z = z; player.vx = 0; player.vz = 0;
  const g = groundHeightAt(x, z);
  player.groundY = g; player.floorY = g; player.depth = Math.max(0, WATER_Y - g);
  player.inWater = player.depth > 0.06; player.eyeY = g + EYE;
  player.gaitPhase = 0; player.wadeAcc = 0; player.wadeSide = 1;
  wake.x = player.x; wake.z = player.z; wake.strength = 0; wake.dx = 0; wake.dz = -1;
  audio.resetMotion();
  if (typeof yaw === 'number') player.yaw = yaw;
  if (typeof pitch === 'number') player.pitch = pitch;
  player.actualSpeed = 0;
  resetBodycam();
  updateHud(performance.now(), true);
  setViewFromPlayer();
}
function benchmark(seconds = 3.0) {
  const prev = state.adaptOn; state.adaptOn = false;
  return new Promise((resolve) => {
    const deltas = []; let last = 0; const start = performance.now();
    function step(now) {
      if (last) deltas.push(now - last);
      last = now;
      if (now - start < seconds * 1000) requestAnimationFrame(step);
      else {
        state.adaptOn = prev;
        const ds = deltas.slice().sort((a, b) => a - b);
        const pct = (p) => ds[Math.min(ds.length - 1, Math.floor(ds.length * p))] || 0;
        const avg = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
        resolve({
          seconds: +((now - start) / 1000).toFixed(2), frames: deltas.length,
          fps: +(1000 / avg).toFixed(1), avgMs: +avg.toFixed(2), p50Ms: +pct(0.5).toFixed(2),
          p95Ms: +pct(0.95).toFixed(2), p99Ms: +pct(0.99).toFixed(2), maxMs: +Math.max(...deltas).toFixed(2),
          quality: state.quality, scale: state.scale, buffer: [canvas.width, canvas.height],
          render: { ...perf.stats }, lightsVisible: countVisibleLights(),
        });
      }
    }
    requestAnimationFrame(step);
  });
}
function enterNoLock() { state.lockEnabled = false; enterWalk(); }
function pauseNow() {
  if (state.mode === 'playing') {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    else showPaused();
  }
}

window.Walkthrough = {
  get ready() { return state.ready; },
  getState, teleport, setQuality, benchmark, enterNoLock, pauseNow, resetPlayer,
  startNewRun, resumePlay, endExploration, returnToTitle, showPaused, resetVisualDefaults,
  settings: { open: openVisualSettings, close: closeVisualSettings, setTab: showSettingsTab, resetGame: resetGameDefaults, resetKeys: resetKeyBindings },
  m3: { state: getM3State, evaluatePhoto: (variant = 'lotus') => evaluateM3FlowerPhoto(variant), flowerPositions: { lotus: [M3_FLOWER_POS.x, M3_FLOWER_POS.y, M3_FLOWER_POS.z], land: [M3_LAND_FLOWER_POS.x, M3_LAND_FLOWER_POS.y, M3_LAND_FLOWER_POS.z] }, flowerPosition: [M3_FLOWER_POS.x, M3_FLOWER_POS.y, M3_FLOWER_POS.z], flowerCenters: () => { const o = {}; for (const id of M3_FLOWER_IDS) { const v = m3FlowerVisuals[id]; v.group.updateMatrixWorld(true); o[id] = m3FlowerSamplesLocal[id][0].clone().applyMatrix4(v.group.matrixWorld).toArray(); } return o; }, getFieldConfig: getM3FieldConfig, setFieldRadius: setM3FieldRadius, setFlowerDetail: setM3FlowerDetail, flowerDetail: () => ({ active: m3ActiveFlowerDetail, requested: visualCfg.flowerDetail, available: { standard: true, ultra: !!(m3FlowerSets && m3FlowerSets.ultra) } }), setGrassDetail: setM3GrassDetail, grassDetail: () => ({ active: effectiveM3GrassDetail(), requested: visualCfg.grassDetail, built: m3ExtremeGrassBuilt, stats: m3ExtremeStats ? { ...m3ExtremeStats } : null }) },
  album: { open: openAlbum, close: () => closeAlbum(true), downloadFocused: downloadFocusedAlbumPhoto, state: getAlbumState },
  camera: {
    get photos() { return camState.photos.map((p) => ({ index: p.index, width: p.width, height: p.height, at: p.at, bytes: p.bytes })); },
    getPhotoData(i) { return camState.photos[i] ? camState.photos[i].dataUrl : null; },
    setRaised: setCameraRaised, shoot: triggerCameraShutter,
    get resolution() { return camState.viewRT ? [camState.viewRT.width, camState.viewRT.height] : null; },
  },
  setAdapt(on) { state.adaptOn = !!on; },
  setSanity(v) { state.sanity = Math.max(0, Math.min(100, Number(v) || 0)); return state.sanity; },
  debug: { get waterMat() { return waterMat; }, get waterMats() { return waterMats; }, get reflRT() { return reflRT; }, get reflCam() { return reflCam; }, get waterGroup() { return waterGroup; }, get beamsGroup() { return beamsGroup; }, get tileTex() { return tileTex; }, get wadingFloorMesh() { return wadingFloorMesh; }, spawnRipple, groundHeightAt, waterDepthAt },
  audio,
  enter() { state.lockEnabled = true; enterWalk(); },
  get three() { return { scene, camera, renderer, gltf }; },
};

// ── boot ───────────────────────────────────────────────────────────────────
async function boot() {
  try {
    const originalError = console.error.bind(console);
    console.error = (...args) => { consoleErrors.push(args.map(String).join(' ')); originalError(...args); };
    window.addEventListener('error', (e) => consoleErrors.push(String(e.message)));
    loadVisualSettings();
    loadGameSettings();
    loadKeyBindings();
    syncVisualUI();
    syncGameUI();
    syncBindingUI();
    updateQualityUI();
    syncAudioUi();
    if (matchMedia('(pointer: coarse)').matches) {
      const n = document.querySelector('.intro-note');
      if (n) n.textContent = '此原型需要桌面键盘 + 鼠标行走；触屏目前只支持点按钮与拖动环顾。';
    }
    bindEvents();
    setLoader(3, '初始化 WebGL2 实时渲染器');
    initRenderer();
    applyLensSettings();
    await loadAssets();
    setLoader(82, '烘焙世界投影 UV · 分配实时材质');
    createMaterials();
    setupLights();
    buildBeams();
    buildHalos();
    setupWater();
    setupWadingGeometry();
    setupM3();
    setLoader(95, '编译着色器 · 预备第一帧');
    applyResolution();
    updateQualityUI();
    resetPlayer();
    state.lastFrame = 0; perf.last = 0;
    try { renderer.compile(scene, camera); } catch (err) { console.warn('compile', err); }
    try {
      setLoader(96, '预暖全向视角 · 上传几何与材质缓存');
      prewarmAllViews();
    } catch (err) { console.warn('prewarm', err); }
    try {
      setLoader(98, '预构建音频图 · 解码涉水采样（首击前完成）');
      audio.prewarm();
      audio.preloadWade();
      audio.preloadPauseMusic();
    } catch (err) { console.warn('audio prewarm', err); }
    state.ready = true; state.startedAt = performance.now();
    requestAnimationFrame(frame);
    setLoader(100, '池厅已就绪 · READY');
    document.documentElement.dataset.walkReady = '1';
    window.__LILAC_WALK_READY__ = true;
    // Slow network can trip the pre-module boot watchdog after 180 s; a late
    // successful boot must remove that stale error overlay (user report 2027-01-01).
    if (errorPanel) errorPanel.hidden = true;
    setTimeout(() => { loader.classList.add('done'); }, 260);
    setTimeout(() => { loader.style.display = 'none'; }, 1300);
    console.info('[WALK] ready', { gpu: state.gpu, tri: perf.stats.triangles, calls: perf.stats.calls });
  } catch (err) {
    showError(err);
  }
}

boot();
