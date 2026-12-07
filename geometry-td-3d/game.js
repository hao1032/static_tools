import * as THREE from './three.module.js';

/* =========================================================================
   几何矩阵 · 3D 塔防
   -------------------------------------------------------------------------
   浮空晶体战场 / 四类阵列(各 3 级) / 十四种几何敌人 / 二十波 / 自动指挥官
   离线单页 Three.js r160 实现，无外部网络请求。

   章节：
     1. 常量与工具          2. 音频              3. 渲染器 / 相机 / 灯光
     4. 地形 / 路径 / 门 / 核心  5. 基座         6. 阵列(塔)网格
     7. 敌人网格            8. 特效               9. 战斗与波次
    10. AI 指挥官          11. HUD               12. 流程控制
    13. 输入               14. 存档               15. 主循环
   ========================================================================= */

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rand = (a, b) => a + (b - a) * Math.random();
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const damp = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt);
const $ = id => document.getElementById(id);
// 确定性二维哈希（用于逐实例颜色 / 高度变化）
function h2(x, y) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const SLOW_COLOR = new THREE.Color(0x9fd4ff);

/* =========================================================================
   1. 常量与数据
   ========================================================================= */

// 四类阵列：属性 / 外观随等级变化
const TOWERS = {
  pulse: {
    name: '脉冲棱柱', short: '脉冲', glyph: '△', color: 0x4de8ff, tone: '#4de8ff',
    cost: [70, 90, 140], damage: [13, 20, 30], range: [5.2, 5.8, 6.4], rate: [.55, .48, .4],
    air: true, desc: '高频能量弹，稳定输出，可攻击飞行单位。'
  },
  cannon: {
    name: '重炮立方', short: '重炮', glyph: '□', color: 0xff78c8, tone: '#ff78c8',
    cost: [120, 150, 210], damage: [42, 68, 102], range: [6.2, 6.8, 7.4], rate: [2.6, 2.4, 2.2],
    splash: [1.6, 1.9, 2.2], air: false, desc: '范围爆炸炮弹，群体清场；无法攻击飞行单位。'
  },
  frost: {
    name: '霜棱锥', short: '冰霜', glyph: '◇', color: 0xa886ff, tone: '#a886ff',
    cost: [100, 130, 180], damage: [18, 27, 39], range: [5.6, 6.1, 6.6], rate: [1.8, 1.6, 1.4],
    chain: [2, 3, 4], slow: [.45, .55, .65], slowT: [1.4, 1.8, 2.2], air: true,
    desc: '寒霜弹链锁多名敌人，并大幅减速。'
  },
  laser: {
    name: '聚焦棱镜', short: '激光', glyph: '⬡', color: 0xffc266, tone: '#ffc266',
    cost: [130, 170, 240], damage: [30, 48, 70], range: [6.6, 7.2, 7.8], rate: [1.25, 1.08, .92],
    air: true, desc: '聚焦光束，对单体目标造成高额持续伤害。'
  }
};
const TOWER_KEYS = Object.keys(TOWERS);

// 十四种几何敌人：飞行 / 护甲 / 分裂 / 加速 / 治疗 / 召唤 / 护盾 / Boss
const ENEMIES = {
  cube:      { name: '方体兵', color: 0x6fa8ff, hp: 52, spd: 1.7, bounty: 9, geo: 'box', scale: 1.0 },
  splitling: { name: '裂片', color: 0xff9a6b, hp: 20, spd: 2.35, bounty: 4, geo: 'box', scale: .58 },
  tetra:     { name: '迅捷四面体', color: 0xffe07a, hp: 34, spd: 2.9, bounty: 8, geo: 'tetra', scale: .9 },
  octa:      { name: '装甲八面体', color: 0xb08cff, hp: 150, spd: 1.1, bounty: 18, geo: 'octa', scale: 1.05, armor: .28 },
  sphere:    { name: '浮空球体', color: 0x5ff0c8, hp: 48, spd: 2.2, bounty: 11, geo: 'sphere', scale: .95, fly: true },
  split:     { name: '分裂立方', color: 0xff9a6b, hp: 72, spd: 1.5, bounty: 14, geo: 'box', scale: 1.15, mech: 'split', splitType: 'splitling', splitCount: 2 },
  healer:    { name: '治疗菱柱', color: 0x6dffb8, hp: 62, spd: 1.2, bounty: 16, geo: 'octa', scale: 1.0, mech: 'heal' },
  summoner:  { name: '召唤棱台', color: 0xff78c8, hp: 92, spd: 1.0, bounty: 22, geo: 'icosa', scale: 1.05, mech: 'summon' },
  haste:     { name: '加速锥体', color: 0x7af0ff, hp: 40, spd: 1.35, bounty: 10, geo: 'tetra', scale: .85, mech: 'haste' },
  shield:    { name: '护盾十二面体', color: 0xcdff5f, hp: 132, spd: 1.0, bounty: 20, geo: 'dodeca', scale: 1.0, mech: 'shield' },
  boss1:     { name: '相位主宰', color: 0xff6b6b, hp: 900, spd: .8, bounty: 220, geo: 'icosa', scale: 2.0, armor: .2, boss: true },
  twin:      { name: '双子星', color: 0xffc266, hp: 520, spd: .9, bounty: 150, geo: 'octa', scale: 1.7, boss: true, mech: 'split', splitType: 'octa', splitCount: 2 },
  final:     { name: '终焉晶核', color: 0xff4de8, hp: 1700, spd: .7, bounty: 600, geo: 'dodeca', scale: 2.2, armor: .2, boss: true, fly: true, mech: 'shield' }
};

const GRID = { w: 15, h: 11, cell: 2.0 };
const ROUTE_NODES = [
  [-7, -4], [-4, -4], [-4, -1], [-1, -1], [-1, 3], [2, 3], [2, 0], [5, 0], [5, 4], [7, 4]
];
const MAX_WAVE = 20;
const SAVE_KEY = 'geometry3d.saves';

/* 全局游戏状态 */
const S = {
  started: false, paused: false, speed: 1, auto: true, sound: true,
  lives: 20, gold: 220, kills: 0, wave: 0, nextIn: 7,
  phase: 'idle', queue: [], waveT: 0, boss: false,
  selectedKind: 'pulse', selectedPad: -1, hoverPad: -1,
  towers: [], enemies: [], shots: [], effects: [],
  aiT: 2, hudT: 0, hurtT: 0, gainT: 0, time: 0
};

// 存档（最佳波次 / 击杀 / 能量 / 核心 + 累计击杀 + 静音）
const SAVES = loadSaves();

/* =========================================================================
   2. 音频（WebAudio 合成，无外部资源）
   ========================================================================= */
let AC = null;
function ac() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, dur = .08, type = 'sine', vol = .06, slide = 0) {
  if (!S.sound) return;
  try {
    const c = ac(), t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur);
  } catch (e) { /* 浏览器未授权时静默 */ }
}
function noise(dur = .18, vol = .08) {
  if (!S.sound) return;
  try {
    const c = ac(), t = c.currentTime;
    const n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; g.gain.value = vol;
    src.connect(g); g.connect(c.destination);
    src.start(t);
  } catch (e) {}
}
const SFX = {
  click: () => tone(520, .05, 'sine', .04),
  build: () => { tone(660, .12, 'sine', .07); tone(990, .14, 'sine', .05); },
  upgrade: () => { tone(760, .12, 'sine', .07); tone(1140, .16, 'sine', .06); },
  sell: () => tone(320, .12, 'sine', .06),
  deny: () => tone(140, .12, 'square', .05),
  shoot_pulse: () => tone(520, .06, 'square', .03, -140),
  shoot_cannon: () => { tone(220, .1, 'square', .05, -80); noise(.12, .04); },
  shoot_frost: () => tone(760, .06, 'sine', .03, 120),
  shoot_laser: () => tone(980, .08, 'sawtooth', .03),
  boom: () => { noise(.22, .08); tone(150, .18, 'sawtooth', .06, -70); },
  death: () => tone(620, .07, 'triangle', .05),
  bossDeath: () => { noise(.4, .12); tone(130, .4, 'sawtooth', .09, -60); },
  leak: () => { tone(120, .22, 'sawtooth', .08, -40); },
  wave: () => tone(420, .28, 'sawtooth', .08),
  boss: () => { tone(180, .4, 'sawtooth', .1, -40); tone(90, .5, 'square', .07, -20); },
  win: () => { tone(660, .4, 'sine', .09); tone(880, .5, 'sine', .09); },
  lose: () => { tone(110, .5, 'sawtooth', .1, -30); },
  heal: () => tone(520, .12, 'sine', .04, 140)
};

/* =========================================================================
   3. 渲染器 / 场景 / 相机 / 灯光
   ========================================================================= */
const viewport = $('viewport');
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04070f);
scene.fog = new THREE.FogExp2(0x04070f, .011);

const camera = new THREE.PerspectiveCamera(46, 1, .1, 320);
const cam = { theta: -.72, phi: .96, radius: 38, ty: 0 };       // 当前（平滑后）
const camGoal = { theta: -.72, phi: .96, radius: 38, ty: 0 };   // 目标

function updateCamera() {
  const sp = Math.sin(cam.phi);
  camera.position.set(
    cam.theta === 0 && cam.phi === 0 ? 0 : cam.radius * sp * Math.sin(cam.theta),
    cam.radius * Math.cos(cam.phi),
    cam.radius * sp * Math.cos(cam.theta)
  );
  camera.position.y += cam.ty;
  camera.lookAt(0, 0, 0);
}

// 光照：半球 + 主方向光 + 边光 + 核心光 + 门光
scene.add(new THREE.HemisphereLight(0x9ec8ff, 0x0a1020, 1.1));
const keyLight = new THREE.DirectionalLight(0xcfe6ff, 1.4);
keyLight.position.set(10, 26, 14);
scene.add(keyLight);
const rimLight = new THREE.PointLight(0x4de8ff, 110, 46);
rimLight.position.set(-10, 8, -8);
scene.add(rimLight);
const coreLight = new THREE.PointLight(0xffc266, 90, 30);
scene.add(coreLight);
const portalLight = new THREE.PointLight(0x4de8ff, 70, 26);
scene.add(portalLight);

/* 星空背景 */
function makeStars() {
  const n = 650, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 90 + Math.random() * 160;
    const th = Math.random() * TAU, ph = Math.acos(rand(-.2, 1));
    pos[i * 3] = r * Math.sin(ph) * Math.sin(th);
    pos[i * 3 + 1] = r * Math.cos(ph);
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.cos(th);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0x8fb6ff, size: .55, sizeAttenuation: true, transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending });
  const stars = new THREE.Points(g, m);
  scene.add(stars);
  return stars;
}
const stars = makeStars();

function resize() {
  const bar = document.querySelector('.site-topbar');
  if (bar) document.documentElement.style.setProperty('--stage-top', bar.offsetHeight + 'px');
  const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
document.addEventListener('fullscreenchange', resize);
resize();

/* 共享发光贴图（sprite 用） */
function makeGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.25, 'rgba(255,255,255,.55)');
  g.addColorStop(.6, 'rgba(255,255,255,.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const GLOW_TEX = makeGlowTexture();
function glowSprite(color, size = 1, opacity = .7) {
  const m = new THREE.SpriteMaterial({ map: GLOW_TEX, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); return s;
}

/* =========================================================================
   4. 地形 / 路径 / 传送门 / 能量核心
   ========================================================================= */
function keyOf(x, z) { return x + ',' + z; }
function expandRoute(nodes) {
  const out = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    let [x, z] = nodes[i];
    const [nx, nz] = nodes[i + 1];
    const sx = Math.sign(nx - x), sz = Math.sign(nz - z);
    while (x !== nx || z !== nz) { out.push([x, z]); x += sx; z += sz; }
  }
  out.push(nodes[nodes.length - 1].slice());
  return out;
}
const ROUTE = expandRoute(ROUTE_NODES);
const routeSet = new Set(ROUTE.map(([x, z]) => keyOf(x, z)));
const worldOf = (x, z) => new THREE.Vector3(x * GRID.cell, 0, z * GRID.cell);

// 共享几何体（避免重复创建）
const TILE_GEO = new THREE.BoxGeometry(GRID.cell * .9, .3, GRID.cell * .9);
const SHARD_GEO = new THREE.TetrahedronGeometry(.4);

function makePlatform() {
  const cells = [];
  for (let z = -5; z <= 5; z++) for (let x = -7; x <= 7; x++) cells.push([x, z]);

  const groundCells = cells.filter(([x, z]) => !routeSet.has(keyOf(x, z)));
  const tileMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .5, roughness: .55, vertexColors: false });
  const tiles = new THREE.InstancedMesh(TILE_GEO, tileMat, groundCells.length);
  const pathMat = new THREE.MeshStandardMaterial({
    color: 0x8fe9ff, emissive: 0x0d8fb8, emissiveIntensity: .85, metalness: .45, roughness: .35
  });
  const paths = new THREE.InstancedMesh(TILE_GEO, pathMat, ROUTE.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  groundCells.forEach(([x, z], i) => {
    const p = worldOf(x, z);
    const h = Math.sin(x * 1.7 + z * 2.3) * .06 + Math.sin(x * .6 - z * 1.1) * .05;
    m.makeTranslation(p.x, -.3 + h, p.z);
    tiles.setMatrixAt(i, m);
    // 逐实例颜色微差，营造晶体层次
    const b = .75 + (h2(x, z) - .5) * .22;
    col.setRGB(.05 * b, .09 * b, .16 * b);
    tiles.setColorAt(i, col);
  });
  ROUTE.forEach(([x, z], i) => {
    const p = worldOf(x, z);
    m.makeTranslation(p.x, -.16, p.z);
    paths.setMatrixAt(i, m);
  });
  tiles.instanceMatrix.needsUpdate = true;
  if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
  paths.instanceMatrix.needsUpdate = true;
  scene.add(tiles, paths);

  // 底部支撑板 + 下悬晶体
  const under = new THREE.Mesh(
    new THREE.BoxGeometry(GRID.w * GRID.cell + 2, .7, GRID.h * GRID.cell + 2),
    new THREE.MeshStandardMaterial({ color: 0x060d1c, metalness: .35, roughness: .9 })
  );
  under.position.y = -.78;
  scene.add(under);
  const underGlow = new THREE.Mesh(
    new THREE.BoxGeometry(GRID.w * GRID.cell + 2.2, .12, GRID.h * GRID.cell + 2.2),
    new THREE.MeshBasicMaterial({ color: 0x123a5a, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  underGlow.position.y = -.42;
  scene.add(underGlow);

  // 外围装饰晶体（漂浮碎石）
  const rocks = [];
  for (let i = 0; i < 46; i++) {
    const g = Math.random() < .5 ? SHARD_GEO : new THREE.OctahedronGeometry(.5);
    const mat = new THREE.MeshStandardMaterial({
      color: pick([0x1b3a5e, 0x253f6b, 0x14314f, 0x3a2a63]),
      emissive: pick([0x0d2a44, 0x1a1244]), emissiveIntensity: .6, metalness: .6, roughness: .35
    });
    const r = new THREE.Mesh(g, mat);
    const a = Math.random() * TAU, dist = 17 + Math.random() * 9;
    r.position.set(Math.cos(a) * dist, -1 + Math.random() * 6, Math.sin(a) * dist);
    r.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    r.scale.setScalar(rand(.5, 1.8));
    r.userData = { spin: rand(-.4, .4), bob: Math.random() * TAU, bobA: rand(.15, .5), baseY: r.position.y };
    scene.add(r); rocks.push(r);
  }
  return { tiles, rocks };
}
const platform = makePlatform();

// 路径曲线 + 发光管
const curvePoints = ROUTE.map(([x, z]) => { const p = worldOf(x, z); p.y = .04; return p; });
const pathCurve = new THREE.CatmullRomCurve3(curvePoints, false, 'catmullrom', .22);
const PATH_LEN = pathCurve.getLength();

function makePathGlow() {
  const outer = new THREE.Mesh(
    new THREE.TubeGeometry(pathCurve, 300, .55, 8, false),
    new THREE.MeshBasicMaterial({ color: 0x2bd2ff, transparent: true, opacity: .18, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const inner = new THREE.Mesh(
    new THREE.TubeGeometry(pathCurve, 300, .17, 8, false),
    new THREE.MeshBasicMaterial({ color: 0xc9f8ff, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(outer, inner);
  return { outer, inner };
}
const pathGlow = makePathGlow();

// 沿路径流动的"能量脉冲"
const flowSparks = [];
function makeFlowSparks() {
  for (let i = 0; i < 14; i++) {
    const s = glowSprite(0x4de8ff, .5, .8);
    s.userData = { t: i / 14 };
    scene.add(s); flowSparks.push(s);
  }
}
makeFlowSparks();

// 传送门
let portalGroup, portalRing, portalDisc, portalBeam, portalGlow;
function makePortal() {
  const p = curvePoints[0].clone();
  portalGroup = new THREE.Group(); portalGroup.position.copy(p);
  portalRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.05, .1, 12, 48),
    new THREE.MeshStandardMaterial({ color: 0x4de8ff, emissive: 0x4de8ff, emissiveIntensity: 1.7, metalness: .4, roughness: .2 })
  );
  portalRing.rotation.y = Math.PI / 2; portalRing.position.y = 1.1;
  portalDisc = new THREE.Mesh(
    new THREE.CircleGeometry(.92, 32),
    new THREE.MeshBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
  );
  portalDisc.rotation.y = Math.PI / 2; portalDisc.position.y = 1.1;
  portalBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(.06, .06, 2.4, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x8fe9ff, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  portalBeam.position.y = 1.1;
  portalGlow = glowSprite(0x4de8ff, 4.2, .5); portalGlow.position.y = 1.1;
  portalGroup.add(portalRing, portalDisc, portalBeam, portalGlow);
  scene.add(portalGroup);
  portalLight.position.set(p.x, 1.8, p.z);
}
makePortal();

// 能量核心
let coreMesh, coreRings = [], coreHalo, coreGroup;
function makeCore() {
  const p = curvePoints[curvePoints.length - 1].clone();
  coreGroup = new THREE.Group(); coreGroup.position.copy(p);
  coreMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(.85, 0),
    new THREE.MeshStandardMaterial({ color: 0xffc266, emissive: 0xff8a3c, emissiveIntensity: 1.4, metalness: .7, roughness: .2 })
  );
  coreMesh.position.y = 1.15;
  coreHalo = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xff9a4d, transparent: true, opacity: .09, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  coreHalo.position.y = 1.15;
  coreGroup.add(coreMesh, coreHalo);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.3 + i * .16, .045, 8, 56),
      new THREE.MeshBasicMaterial({ color: i === 0 ? 0xffc266 : 0xff8a3c, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.x = Math.PI / 2.6 + i * .7;
    ring.rotation.y = i * 1.1;
    ring.position.y = 1.15;
    ring.userData = { ax: Math.PI / 2.6 + i * .7, sp: .5 + i * .22 };
    coreGroup.add(ring); coreRings.push(ring);
  }
  const glow = glowSprite(0xffb35c, 5, .6); glow.position.y = 1.15;
  coreGroup.add(glow);
  scene.add(coreGroup);
  coreLight.position.set(p.x, 2.6, p.z);
}
makeCore();

/* =========================================================================
   5. 建造基座
   ========================================================================= */
const pads = [];
const hitTargets = [];
function dropHit(obj) {
  const i = hitTargets.indexOf(obj);
  if (i >= 0) hitTargets.splice(i, 1);
}
function makePads() {
  const near = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  const seen = new Set();
  for (const [x, z] of ROUTE) {
    for (const [dx, dz] of near) {
      const c = [x + dx, z + dz];
      const k = keyOf(c[0], c[1]);
      if (c[0] < -7 || c[0] > 7 || c[1] < -5 || c[1] > 5 || routeSet.has(k) || seen.has(k)) continue;
      seen.add(k);
      pads.push({ x: c[0], z: c[1], pos: worldOf(c[0], c[1]), tower: null, group: null, ring: null, disc: null });
    }
  }
  // 基座之间保持间距
  const chosen = [];
  for (const p of pads) {
    if (chosen.every(q => Math.hypot(q.x - p.x, q.z - p.z) >= 1.9)) chosen.push(p);
    if (chosen.length >= 20) break;
  }
  pads.length = 0; pads.push(...chosen);

  pads.forEach((pad, i) => {
    const g = new THREE.Group(); g.position.copy(pad.pos);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(.82, .82, .14, 6),
      new THREE.MeshStandardMaterial({ color: 0x0e1c30, emissive: 0x0b4a60, emissiveIntensity: .7, metalness: .7, roughness: .35 })
    );
    base.userData.padIndex = i;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(.76, .04, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = .1;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(.66, 6),
      new THREE.MeshBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: .08, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
    );
    disc.rotation.x = -Math.PI / 2; disc.position.y = .085;
    g.add(base, ring, disc);
    g.position.y = .08;
    pad.group = g; pad.ring = ring; pad.disc = disc;
    scene.add(g);
    hitTargets.push(base);
  });
}
makePads();

/* =========================================================================
   6. 阵列（塔）网格
   ========================================================================= */
function outline(geo, color, opacity = .35) {
  return new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity })
  );
}

function towerGeometry(kind, level) {
  const s = 1 + level * .14;
  if (kind === 'pulse') return new THREE.CylinderGeometry(.44 * s, .55 * s, 1.2 * s, 3);
  if (kind === 'cannon') return new THREE.BoxGeometry(.9 * s, .9 * s, .9 * s);
  if (kind === 'frost') return new THREE.TetrahedronGeometry(.72 * s);
  return new THREE.OctahedronGeometry(.66 * s);
}

function makeTowerMesh(kind, level, padIndex) {
  const def = TOWERS[kind];
  const g = new THREE.Group();
  const geo = towerGeometry(kind, level);
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: def.color, emissive: def.color, emissiveIntensity: .4 + level * .24,
    metalness: .72, roughness: .2
  }));
  body.position.y = .86 + level * .05;
  body.userData.padIndex = padIndex;
  const edge = outline(geo, 0xffffff, .3 + level * .09);
  edge.position.copy(body.position);
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(.2, .34, .5, 6),
    new THREE.MeshStandardMaterial({ color: 0x22334c, metalness: .8, roughness: .3 })
  );
  stem.position.y = .36;

  // 炮塔（重炮/激光）的可瞄准部件
  let barrel = null;
  if (kind === 'cannon') {
    const barrelGeo = new THREE.CylinderGeometry(.14, .18, .8, 8);
    barrelGeo.rotateX(Math.PI / 2);   // 轴向沿 +Z，便于 yaw 瞄准
    barrel = new THREE.Mesh(
      barrelGeo,
      new THREE.MeshStandardMaterial({ color: 0x22334c, metalness: .85, roughness: .3 })
    );
    barrel.position.set(0, body.position.y + .1, .55 * (1 + level * .14));
  } else if (kind === 'laser') {
    const barrelGeo = new THREE.ConeGeometry(.16, .55, 6);
    barrelGeo.rotateX(Math.PI / 2);
    barrel = new THREE.Mesh(
      barrelGeo,
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 1.3, metalness: .6, roughness: .2 })
    );
    barrel.position.set(0, body.position.y + .05, .5 * (1 + level * .14));
  }

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(.7 + level * .06, .028, 6, 40),
    new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2; ring.position.y = .24;

  // 高等级环绕碎片
  const orbiters = [];
  const orbCount = level === 0 ? 0 : (level === 1 ? 2 : 4);
  for (let i = 0; i < orbCount; i++) {
    const o = new THREE.Mesh(
      new THREE.TetrahedronGeometry(.11 + level * .03),
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 1.2, metalness: .5, roughness: .3 })
    );
    o.userData = { ang: (i / orbCount) * TAU, r: .85 + level * .12, sp: 1.4 };
    scene.add(o); orbiters.push(o);
  }

  const glow = glowSprite(def.color, 2.6, .5); glow.position.y = .9;
  g.add(stem, body, edge, ring, glow);
  if (barrel) g.add(barrel);
  g.position.y = .08;
  g.userData = { spin: body, edge, ring, orbiters, barrel, padIndex, muzzle: new THREE.Vector3(0, body.position.y + .1, 0) };
  hitTargets.push(body);
  scene.add(g);
  return g;
}

/* =========================================================================
   7. 敌人网格
   ========================================================================= */
function enemyGeometry(def) {
  const geo = def.geo;
  if (geo === 'box') return new THREE.BoxGeometry(.62, .62, .62);
  if (geo === 'tetra') return new THREE.TetrahedronGeometry(.5);
  if (geo === 'octa') return new THREE.OctahedronGeometry(.54);
  if (geo === 'sphere') return new THREE.SphereGeometry(.42, 16, 12);
  if (geo === 'icosa') return new THREE.IcosahedronGeometry(.78, 0);
  if (geo === 'dodeca') return new THREE.DodecahedronGeometry(.6, 0);
  return new THREE.BoxGeometry(.62, .62, .62);
}

function makeEnemyMesh(type, hpMul) {
  const def = ENEMIES[type];
  const g = new THREE.Group();
  const geo = enemyGeometry(def);
  const s = def.scale;
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: def.color, emissive: def.color, emissiveIntensity: def.boss ? 1.1 : .55,
    metalness: .6, roughness: .26
  }));
  body.scale.setScalar(s);
  const edge = outline(geo, 0xffffff, def.boss ? .6 : .36);
  edge.scale.setScalar(s);
  g.add(body, edge);

  // Boss 环绕环
  const rings = [];
  if (def.boss) {
    for (let i = 0; i < 2; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(.9 * s + i * .14, .05, 8, 48),
        new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      r.rotation.x = Math.PI / 2.6 + i * .9;
      g.add(r); rings.push(r);
    }
  }
  // 护盾光环（护盾单位 / 受护盾增益时显示）
  const shieldRing = new THREE.Mesh(
    new THREE.RingGeometry(.7 * s, .82 * s, 24),
    new THREE.MeshBasicMaterial({ color: 0xcdff5f, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
  );
  shieldRing.rotation.x = -Math.PI / 2;
  shieldRing.visible = false;
  g.add(shieldRing);

  // 血条
  const bw = def.boss ? 1.9 : .98;
  const barBg = new THREE.Mesh(
    new THREE.PlaneGeometry(bw, .1),
    new THREE.MeshBasicMaterial({ color: 0x1a1020, depthTest: false, transparent: true, opacity: .92 })
  );
  const barFg = new THREE.Mesh(
    new THREE.PlaneGeometry(bw, .1),
    new THREE.MeshBasicMaterial({ color: def.boss ? 0xff6b6b : 0x6dffb8, depthTest: false })
  );
  const by = def.boss ? 1.95 * s + .4 : 1.15 * s;
  barBg.position.y = by; barFg.position.y = by;
  barBg.renderOrder = 20; barFg.renderOrder = 21;
  g.add(barBg, barFg);

  const glow = glowSprite(def.color, def.boss ? 4.4 : 2.2, def.boss ? .6 : .45);
  glow.position.y = .4 * s;
  g.add(glow);

  g.userData = { body, edge, barBg, barFg, barW: bw, shieldRing, rings, glow };
  scene.add(g);
  return g;
}

/* =========================================================================
   8. 特效
   ========================================================================= */
const PART_GEO = new THREE.TetrahedronGeometry(.11);
const RING_GEO = new THREE.TorusGeometry(.45, .04, 6, 40);
const SMOKE_GEO = new THREE.SphereGeometry(.12, 6, 6);

function spawnParts(pos, color, n = 10, scale = 1) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(PART_GEO, m);
    mesh.position.copy(pos);
    mesh.scale.setScalar(rand(.6, 1.4) * (0.6 + scale * .4));
    scene.add(mesh);
    S.effects.push({
      kind: 'part', obj: mesh, life: rand(.4, .85), max: .85,
      vel: new THREE.Vector3(rand(-2.6, 2.6), rand(.8, 3.6), rand(-2.6, 2.6)).multiplyScalar(scale),
      spin: rand(-6, 6)
    });
  }
}
function shockwave(pos, color, size = 1.6) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(RING_GEO, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.copy(pos); mesh.position.y = .4;
  mesh.scale.setScalar(.2);
  scene.add(mesh);
  S.effects.push({ kind: 'ring', obj: mesh, life: .5, max: .5, from: .2, grow: size * 2.4 });
}
function beamCylinder(a, b, color, life = .14, radius = .05) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(radius, radius, len, 6, 1, true);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.copy(a).addScaledVector(dir, .5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  scene.add(mesh);
  S.effects.push({ kind: 'beam', obj: mesh, life, max: life, ownGeo: true });
}
function lightning(a, b, color, life = .22) {
  const segs = 5, pts = [a.clone()];
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length(), n = dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  for (let i = 1; i < segs; i++) {
    const p = a.clone().addScaledVector(n, (len * i) / segs).addScaledVector(side, rand(-.35, .35));
    p.y += rand(-.3, .3);
    pts.push(p);
  }
  pts.push(b.clone());
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(line);
  S.effects.push({ kind: 'beam', obj: line, life, max: life, ownGeo: true });
}
function smoke(pos, color = 0x8899aa, n = 5) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .3, depthWrite: false });
    const mesh = new THREE.Mesh(SMOKE_GEO, m);
    mesh.position.copy(pos);
    scene.add(mesh);
    S.effects.push({
      kind: 'smoke', obj: mesh, life: rand(.8, 1.5), max: 1.5, size: rand(.5, 1),
      vel: new THREE.Vector3(rand(-.6, .6), rand(.4, 1.2), rand(-.6, .6))
    });
  }
}
function flash(pos, color, size = .8) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(SMOKE_GEO, m);
  mesh.position.copy(pos); mesh.scale.setScalar(.2);
  scene.add(mesh);
  S.effects.push({ kind: 'ring', obj: mesh, life: .18, max: .18, from: .2, grow: size * 2.5 });
}

function removeEffect(fx) {
  scene.remove(fx.obj);
  if (fx.obj.geometry && fx.ownGeo) fx.obj.geometry.dispose();
  if (fx.obj.material) fx.obj.material.dispose();
  const i = S.effects.indexOf(fx);
  if (i >= 0) S.effects.splice(i, 1);
}
function updateEffects(dt) {
  for (const fx of [...S.effects]) {
    fx.life -= dt;
    if (fx.life <= 0) { removeEffect(fx); continue; }
    const k = clamp(fx.life / fx.max, 0, 1);
    if (fx.kind === 'part') {
      fx.vel.y -= 6.5 * dt;
      fx.obj.position.addScaledVector(fx.vel, dt);
      fx.obj.rotation.x += fx.spin * dt;
      fx.obj.rotation.y += fx.spin * 1.3 * dt;
      fx.obj.material.opacity = k;
    } else if (fx.kind === 'ring') {
      const s = fx.from + (1 - k) * fx.grow;
      fx.obj.scale.setScalar(s);
      fx.obj.material.opacity = k * .8;
    } else if (fx.kind === 'beam') {
      fx.obj.material.opacity = k;
    } else if (fx.kind === 'smoke') {
      fx.vel.y += 1.1 * dt;
      fx.obj.position.addScaledVector(fx.vel, dt);
      fx.obj.material.opacity = k * .32;
      fx.obj.scale.setScalar(fx.size * (1 + (1 - k) * 2));
    }
  }
}

/* 屏幕震动 */
const FX = { shake: 0, shakeX: 0, shakeY: 0 };
function addShake(v) { FX.shake = Math.min(1.3, FX.shake + v); }

/* =========================================================================
   9. 战斗与波次
   ========================================================================= */
function buildWave(n) {
  const q = [];
  const add = (t, type, hpMul) => q.push({ t, type, hpMul });
  const boss = n % 5 === 0;
  const count = boss ? 8 + Math.floor(n * 1.2) : 5 + Math.floor(n * 1.9);
  let t = 0;
  const gap = () => Math.max(.38, 1.15 - n * .02) * rand(.8, 1.22);
  for (let i = 0; i < count; i++) {
    let type = 'cube';
    if (n >= 2 && i % 4 === 1) type = 'tetra';
    if (n >= 3 && i % 5 === 2) type = 'sphere';
    if (n >= 4 && i % 5 === 3) type = 'octa';
    if (n >= 5 && i % 6 === 4) type = 'split';
    if (n >= 6 && i % 7 === 5) type = 'haste';
    if (n >= 7 && i % 8 === 6) type = 'healer';
    if (n >= 8 && i % 9 === 7) type = 'shield';
    if (n >= 9 && i % 9 === 8) type = 'summoner';
    add(t, type, 1 + n * .08);
    t += gap();
  }
  if (boss) {
    if (n === 20) add(t + 1.4, 'final', 1 + n * .05);
    else if (n === 10) { add(t + 1.1, 'twin', 1 + n * .06); add(t + 1.9, 'twin', 1 + n * .06); }
    else { add(t + 1.1, 'boss1', 1 + n * .1); if (n >= 15) add(t + 2.1, 'boss1', 1 + n * .1); }
  }
  q.sort((a, b) => a.t - b.t);
  return q;
}

function startWave(early = false) {
  if (S.phase !== 'prep' || !S.started) return;
  if (early && S.nextIn > .4) {
    const bonus = Math.ceil(S.nextIn * 3);
    S.gold += bonus;
    tip('提前召唤奖励 <b>◆' + bonus + '</b>');
    S.gainT = .4;
  }
  S.wave++;
  S.boss = S.wave % 5 === 0;
  S.queue = buildWave(S.wave);
  S.waveT = 0;
  S.phase = 'spawning';
  banner(S.boss ? '第 ' + S.wave + ' 波 · 首领来袭' : '第 ' + S.wave + ' 波', S.boss, 2.4);
  S.boss ? SFX.boss() : SFX.wave();
  lastGold = -1;
}

function spawnEnemy(o) {
  const def = ENEMIES[o.type];
  const mesh = makeEnemyMesh(o.type, o.hpMul);
  const hp = def.hp * o.hpMul;
  const e = {
    type: o.type, def, mesh, hp, maxHp: hp, t: 0, age: 0,
    baseSpd: def.spd, bounty: Math.round(def.bounty * (1 + (o.hpMul - 1) * .25)),
    slowT: 0, slowF: 1, shieldT: 0, mechT: rand(.6, 1.4), hpMul: o.hpMul, dead: false
  };
  S.enemies.push(e);
}

function spawnFrom(pos, t, type, hpMul) {
  const def = ENEMIES[type];
  const mesh = makeEnemyMesh(type, hpMul);
  const hp = def.hp * hpMul;
  const e = {
    type, def, mesh, hp, maxHp: hp, t: clamp(t + rand(-.015, .015), 0, .99), age: 0,
    baseSpd: def.spd, bounty: Math.round(def.bounty * (1 + (hpMul - 1) * .25)),
    slowT: 0, slowF: 1, shieldT: 0, mechT: rand(.6, 1.4), hpMul, dead: false
  };
  S.enemies.push(e);
}

function removeEnemy(e) {
  const i = S.enemies.indexOf(e);
  if (i >= 0) S.enemies.splice(i, 1);
  scene.remove(e.mesh);
  e.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
}

function enemyArmor(e) {
  let a = e.def.armor || 0;
  if (e.shieldT > 0) a = Math.max(a, .45);
  return a;
}

function damage(e, amount, slow = 0, slowT = 0) {
  if (e.dead) return;
  const real = amount * (1 - enemyArmor(e));
  e.hp -= real;
  if (slow > 0) { e.slowF = Math.min(e.slowF, 1 - slow); e.slowT = Math.max(e.slowT, slowT); }
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  S.gold += e.bounty;
  S.kills++;
  const p = e.mesh.position.clone();
  spawnParts(p, e.def.color, e.def.boss ? 26 : 10, e.def.boss ? 1.7 : .9);
  shockwave(p, e.def.color, e.def.boss ? 2.4 : 1.2);
  if (e.def.boss) { addShake(1); smoke(p, 0x667788, 8); SFX.bossDeath(); }
  else { SFX.death(); }
  removeEnemy(e);
  lastGold = -1;

  // 分裂机制
  if (e.def.mech === 'split' && e.def.splitType) {
    for (let i = 0; i < (e.def.splitCount || 0); i++) {
      spawnFrom(p, e.t, e.def.splitType, e.hpMul * .5);
    }
  }
}

function towerStats(t) { return TOWERS[t.kind]; }

function buildTower(pad, kind) {
  if (pad.tower || S.gold < TOWERS[kind].cost[0]) { SFX.deny(); return false; }
  S.gold -= TOWERS[kind].cost[0];
  const t = { kind, level: 0, pad, cd: 0, kills: 0, spent: TOWERS[kind].cost[0], mesh: makeTowerMesh(kind, 0, pads.indexOf(pad)) };
  t.mesh.position.copy(pad.pos); t.mesh.position.y = .08;
  pad.tower = t;
  S.towers.push(t);
  pad.ring.material.color.setHex(TOWERS[kind].color);
  pad.disc.material.color.setHex(TOWERS[kind].color);
  shockwave(pad.pos, TOWERS[kind].color, 1.5);
  spawnParts(pad.pos.clone().add(new THREE.Vector3(0, .6, 0)), TOWERS[kind].color, 10, .8);
  SFX.build();
  S.auto = false;
  lastGold = -1;
  refreshPanel();
  return true;
}

function upgradeTower(pad) {
  const t = pad.tower;
  if (!t || t.level >= 2) return;
  const cost = TOWERS[t.kind].cost[t.level + 1];
  if (S.gold < cost) { SFX.deny(); return; }
  S.gold -= cost; t.spent += cost; t.level++;
  disposeTower(t);
  t.mesh = makeTowerMesh(t.kind, t.level, pads.indexOf(pad));
  t.mesh.position.copy(pad.pos); t.mesh.position.y = .08;
  shockwave(pad.pos, TOWERS[t.kind].color, 2);
  spawnParts(pad.pos.clone().add(new THREE.Vector3(0, 1, 0)), TOWERS[t.kind].color, 14, 1);
  SFX.upgrade();
  S.auto = false;
  lastGold = -1;
  refreshPanel();
}

function disposeTower(t) {
  scene.remove(t.mesh);
  dropHit(t.mesh.userData.body);
  for (const o of t.mesh.userData.orbiters) {
    scene.remove(o);
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  }
  t.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
}

function sellTower(pad) {
  const t = pad.tower;
  if (!t) return;
  const refund = Math.round(t.spent * .6);
  S.gold += refund;
  disposeTower(t);
  S.towers.splice(S.towers.indexOf(t), 1);
  pad.tower = null;
  pad.ring.material.color.setHex(0x4de8ff);
  pad.disc.material.color.setHex(0x4de8ff);
  shockwave(pad.pos, 0xff9a6b, 1.4);
  SFX.sell();
  S.auto = false;
  lastGold = -1;
  refreshPanel();
}

function nearestTarget(t) {
  const d = towerStats(t);
  const range = d.range[t.level];
  let best = null;
  for (const e of S.enemies) {
    if (e.dead) continue;
    if (e.def.fly && !d.air) continue;
    const dx = e.mesh.position.x - t.mesh.position.x;
    const dz = e.mesh.position.z - t.mesh.position.z;
    if (dx * dx + dz * dz > range * range) continue;
    if (!best || e.t > best.t) best = e;   // 最深入者优先
  }
  return best;
}

function fire(t, target) {
  const d = TOWERS[t.kind], lv = t.level;
  const origin = t.mesh.position.clone().add(new THREE.Vector3(0, 1.15, 0));
  const aim = new THREE.Vector3().subVectors(target.mesh.position, t.mesh.position);
  aim.y = 0;
  if (aim.lengthSq() > .001 && t.mesh.userData.barrel) {
    t.mesh.userData.barrel.rotation.y = Math.atan2(aim.x, aim.z);
  }
  if (t.kind === 'laser') {
    beamCylinder(origin, target.mesh.position.clone().add(new THREE.Vector3(0, .5, 0)), d.color, .16, .06);
    flash(target.mesh.position.clone().add(new THREE.Vector3(0, .4, 0)), d.color, .5);
    damage(target, d.damage[lv]);
    SFX.shoot_laser();
  } else {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(t.kind === 'cannon' ? .22 : .14, 10, 8),
      new THREE.MeshBasicMaterial({ color: d.color, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.position.copy(origin);
    scene.add(mesh);
    S.shots.push({
      mesh, target, speed: t.kind === 'cannon' ? 17 : 28,
      damage: d.damage[lv], splash: d.splash ? d.splash[lv] : 0,
      chain: d.chain ? d.chain[lv] : 0, slow: d.slow ? d.slow[lv] : 0,
      slowT: d.slowT ? d.slowT[lv] : 0, color: d.color, kind: t.kind
    });
    SFX[t.kind === 'cannon' ? 'shoot_cannon' : (t.kind === 'frost' ? 'shoot_frost' : 'shoot_pulse')]();
  }
  flash(origin, d.color, .5);
}

function removeShot(s) {
  const i = S.shots.indexOf(s);
  if (i >= 0) S.shots.splice(i, 1);
  scene.remove(s.mesh);
  s.mesh.geometry.dispose(); s.mesh.material.dispose();
}

function hitShot(s) {
  const p = s.mesh.position.clone();
  if (s.splash) {
    spawnParts(p, s.color, 18, 1.2);
    shockwave(p, s.color, s.splash * 1.5);
    smoke(p, 0x667788, 6);
    addShake(.35);
    for (const e of [...S.enemies]) {
      if (e.dead || e.def.fly) continue;
      if (e.mesh.position.distanceTo(p) <= s.splash) damage(e, s.damage);
    }
    SFX.boom();
  } else {
    damage(s.target, s.damage, s.slow, s.slowT);
    if (s.chain) {
      let from = s.target.mesh.position.clone();
      let count = 0;
      for (const e of [...S.enemies]) {
        if (e.dead || e === s.target || count >= s.chain - 1) continue;
        if (e.mesh.position.distanceTo(from) > 3.4) continue;
        lightning(from.clone().add(new THREE.Vector3(0, .5, 0)), e.mesh.position.clone().add(new THREE.Vector3(0, .5, 0)), s.color, .28);
        damage(e, s.damage * .6, s.slow, s.slowT);
        from = e.mesh.position.clone();
        count++;
      }
    } else {
      spawnParts(p, s.color, 5, .5);
    }
  }
}

/* =========================================================================
   10. AI 指挥官
   ========================================================================= */
function autoThink(dt) {
  if (!S.auto || !S.started) return;
  S.aiT -= dt;
  if (S.aiT > 0) return;
  S.aiT = 1.3;

  // 决定是否优先防空
  const airThreat = S.enemies.some(e => !e.dead && e.def.fly);

  const limit = Math.min(16, 3 + Math.floor(S.wave * .7));
  if (S.towers.length < limit) {
    const empty = pads.filter(p => !p.tower);
    if (!empty.length) return;
    const affordable = TOWER_KEYS.filter(k => S.gold >= TOWERS[k].cost[0] + 30);
    if (!affordable.length) return;
    let kind;
    if (airThreat && affordable.includes('pulse')) kind = 'pulse';
    else if (airThreat && affordable.includes('frost')) kind = 'frost';
    else if (affordable.includes('pulse') && Math.random() < .4) kind = 'pulse';
    else kind = pick(affordable);
    // 优先选择靠近路径中段、且覆盖缺口最大的基座
    empty.sort((a, b) => {
      const near = p => Math.min(...S.towers.map(t => Math.hypot(t.pad.x - p.x, t.pad.z - p.z)));
      return near(b) - near(a);
    });
    const pad = empty[0];
    buildTower(pad, kind);
    S.auto = true;   // buildTower 会置 false，这里恢复
  } else {
    const candidates = S.towers.filter(t => t.level < 2 && S.gold >= TOWERS[t.kind].cost[t.level + 1] + 45);
    if (candidates.length) {
      const t = pick(candidates);
      const cost = TOWERS[t.kind].cost[t.level + 1];
      S.gold -= cost; t.spent += cost; t.level++;
      disposeTower(t);
      t.mesh = makeTowerMesh(t.kind, t.level, pads.indexOf(t.pad));
      t.mesh.position.copy(t.pad.pos); t.mesh.position.y = .08;
      shockwave(t.pad.pos, TOWERS[t.kind].color, 1.7);
      SFX.upgrade();
      S.auto = true;
      lastGold = -1;
    }
  }
  refreshPanel();
}

/* =========================================================================
   11. HUD
   ========================================================================= */
const el = {
  lives: $('lives'), gold: $('gold'), wave: $('wave'), kills: $('kills'), best: $('best'),
  callBtn: $('callBtn'), callTitle: $('callTitle'), callSub: $('callSub'), waveFill: $('waveFill'),
  auto: $('autoBtn'), speed: $('speedBtn'), pause: $('pauseBtn'), sound: $('soundBtn'),
  banner: $('banner'), tip: $('tip'), buildBar: $('buildBar'),
  selPanel: $('selPanel'), selTitle: $('selTitle'), selDesc: $('selDesc'),
  selStats: $('selStats'), selActions: $('selActions'),
  intro: $('intro'), end: $('endModal'), endTitle: $('endTitle'), endDesc: $('endDesc'), endTag: $('endTag'), endStats: $('endStats'),
  helpBtn: $('helpBtn'), help: $('helpModal'), introFoes: $('introFoes')
};

let bannerTimer = 0, tipTimer = 0, lastGold = -1;
function banner(text, big = false, danger = false, dur = 2.2) {
  el.banner.textContent = text;
  el.banner.classList.toggle('big', big);
  el.banner.classList.toggle('danger', danger);
  el.banner.classList.add('show');
  bannerTimer = dur;
}
function tip(text, dur = 3.4) {
  el.tip.replaceChildren();
  let bold = false;
  for (const part of String(text).split(/(<b>|<\/b>)/)) {
    if (part === '<b>') { bold = true; continue; }
    if (part === '</b>') { bold = false; continue; }
    if (!part) continue;
    if (bold) { const b = document.createElement('b'); b.textContent = part; el.tip.appendChild(b); }
    else el.tip.appendChild(document.createTextNode(part));
  }
  el.tip.classList.add('show');
  tipTimer = dur;
}
function button(label, className, onClick, disabled = false, tone) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = className; b.textContent = label; b.disabled = disabled;
  if (tone) b.style.setProperty('--tone', tone);
  b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
  return b;
}

function buildBar() {
  el.buildBar.replaceChildren();
  TOWER_KEYS.forEach((kind, i) => {
    const d = TOWERS[kind];
    const b = button('', 'build-btn' + (S.selectedKind === kind ? ' active' : ''), () => {
      S.selectedKind = kind; SFX.click();
      tip(`已选择 <b>${d.name}</b> · ${d.desc}`);
      [...el.buildBar.children].forEach((x, j) => x.classList.toggle('active', j === i));
      refreshPanel();
    });
    b.dataset.cost = d.cost[0];
    b.style.setProperty('--tone', d.tone);
    const kbd = document.createElement('kbd'); kbd.textContent = String(i + 1);
    const glyph = document.createElement('span'); glyph.className = 'glyph'; glyph.textContent = d.glyph;
    const name = document.createElement('span'); name.className = 'name'; name.textContent = d.short;
    const cost = document.createElement('span'); cost.className = 'cost'; cost.textContent = '◆ ' + d.cost[0];
    const dmg = document.createElement('span'); dmg.className = 'dmg'; dmg.textContent = '伤 ' + d.damage[0] + ' · 距 ' + d.range[0].toFixed(1);
    b.append(kbd, glyph, name, cost, dmg);
    b.classList.toggle('poor', S.gold < d.cost[0]);
    el.buildBar.appendChild(b);
  });
}

function refreshPanel() {
  const pad = pads[S.selectedPad];
  if (!pad) { el.selPanel.classList.add('hidden'); return; }
  el.selPanel.classList.remove('hidden');
  el.selActions.replaceChildren();
  el.selStats.replaceChildren();

  const stat = (label, value) => {
    const s = document.createElement('span');
    s.textContent = label + ' ';
    const b = document.createElement('b'); b.textContent = value;
    s.appendChild(b); el.selStats.appendChild(s);
  };
  const addAct = (label, fn, disabled, primary, tone, cost) => {
    const b = button(label, 'act' + (primary ? ' primary' : ''), fn, disabled, tone);
    if (cost !== undefined) b.dataset.cost = cost;
    el.selActions.appendChild(b);
    return b;
  };

  if (pad.tower) {
    const t = pad.tower, d = TOWERS[t.kind], lv = t.level;
    el.selTitle.textContent = d.name + ' · Lv.' + (lv + 1);
    el.selDesc.textContent = d.desc;
    stat('伤害', d.damage[lv]); stat('射程', d.range[lv].toFixed(1));
    stat('间隔', d.rate[lv].toFixed(2) + 's'); stat('击破', t.kills);
    if (d.splash) stat('爆炸', d.splash[lv].toFixed(1));
    if (d.chain) stat('连锁', d.chain[lv] + ' 目标');
    if (d.slow) stat('减速', Math.round(d.slow[lv] * 100) + '%');
    if (lv < 2) {
      const cost = d.cost[lv + 1];
      addAct('升级 ◆' + cost, () => upgradeTower(pad), S.gold < cost, true, d.tone, cost);
    } else addAct('已满级', () => {}, true, false);
    const refund = Math.round(t.spent * .6);
    addAct('出售 ◆' + refund, () => sellTower(pad), false, false, '#ff9a6b');
    addAct('关闭', () => { S.selectedPad = -1; refreshPanel(); }, false, false);
  } else {
    const d = TOWERS[S.selectedKind];
    el.selTitle.textContent = '建造阵列';
    el.selDesc.textContent = d.desc;
    stat('伤害', d.damage[0]); stat('射程', d.range[0].toFixed(1));
    stat('间隔', d.rate[0].toFixed(2) + 's');
    if (d.air) stat('对空', '可攻击');
    TOWER_KEYS.forEach(kind => {
      const def = TOWERS[kind];
      addAct(def.short + ' ◆' + def.cost[0], () => buildTower(pad, kind), S.gold < def.cost[0], kind === S.selectedKind, def.tone, def.cost[0]);
    });
    addAct('关闭', () => { S.selectedPad = -1; refreshPanel(); }, false, false);
  }
}

function syncAffordability() {
  for (const b of el.buildBar.children) {
    const cost = Number(b.dataset.cost || 0);
    if (cost) b.classList.toggle('poor', S.gold < cost);
  }
  for (const b of el.selActions.children) {
    const cost = Number(b.dataset.cost || 0);
    if (cost) b.disabled = S.gold < cost;
  }
}

function updateHUD(dt) {
  bannerTimer = Math.max(0, bannerTimer - dt);
  if (!bannerTimer) el.banner.classList.remove('show');
  tipTimer = Math.max(0, tipTimer - dt);
  if (!tipTimer) el.tip.classList.remove('show');
  S.gainT = Math.max(0, S.gainT - dt);

  S.hudT -= dt;
  if (S.hudT > 0) return;
  S.hudT = .1;

  el.lives.textContent = S.lives;
  el.gold.textContent = Math.floor(S.gold);
  el.wave.textContent = S.wave + '/' + MAX_WAVE;
  el.kills.textContent = S.kills;
  el.best.textContent = SAVES.bestWave || 0;
  el.lives.parentElement.classList.toggle('hurt', S.hurtT > 0);
  el.gold.parentElement.classList.toggle('gain', S.gainT > 0);

  if (S.phase === 'idle') {
    el.callTitle.textContent = '准备部署';
    el.callSub.textContent = '完成开场指引后开始';
    el.callBtn.disabled = true;
    el.callBtn.classList.remove('ready');
  } else if (S.phase === 'prep') {
    el.callTitle.textContent = S.wave ? '下一波倒计时' : '准备部署';
    el.callSub.textContent = Math.ceil(S.nextIn) + ' 秒后开战 · 点击提前召唤';
    el.callBtn.disabled = false;
    el.callBtn.classList.add('ready');
    el.waveFill.style.width = (100 * (1 - S.nextIn / 7)) + '%';
  } else if (S.phase === 'spawning' || S.phase === 'fighting') {
    el.callTitle.textContent = S.boss ? '首领进攻中' : '第 ' + S.wave + ' 波进攻中';
    el.callSub.textContent = (S.queue.length + S.enemies.length) + ' 个几何体在场';
    el.callBtn.disabled = true;
    el.callBtn.classList.remove('ready');
    el.waveFill.style.width = '100%';
  } else {
    el.callTitle.textContent = '战斗结束';
    el.callSub.textContent = '重新部署以再次挑战';
    el.callBtn.disabled = true;
    el.callBtn.classList.remove('ready');
  }

  el.auto.classList.toggle('active', S.auto);
  el.auto.textContent = S.auto ? '自动指挥' : '手动指挥';
  el.speed.textContent = S.speed + '×';
  el.speed.classList.toggle('active', S.speed > 1);
  el.pause.textContent = S.paused ? '继续' : '暂停';
  el.pause.classList.toggle('active', S.paused);
  el.sound.textContent = S.sound ? '♪ 开' : '♪ 关';
  el.sound.classList.toggle('off', !S.sound);

  if (Math.floor(S.gold) !== lastGold) lastGold = Math.floor(S.gold);
  syncAffordability();
}

/* =========================================================================
   12. 流程控制
   ========================================================================= */
function reset() {
  for (const e of [...S.enemies]) removeEnemy(e);
  for (const s of [...S.shots]) removeShot(s);
  for (const fx of [...S.effects]) removeEffect(fx);
  for (const p of pads) {
    if (p.tower) { disposeTower(p.tower); p.tower = null; p.ring.material.color.setHex(0x4de8ff); p.disc.material.color.setHex(0x4de8ff); }
  }
  S.towers.length = 0;
  S.lives = 20; S.gold = 220; S.kills = 0; S.wave = 0;
  S.nextIn = 7; S.phase = 'prep'; S.queue = []; S.boss = false;
  S.selectedPad = -1; S.selectedKind = 'pulse'; S.auto = true;
  S.paused = false; S.speed = 1; S.aiT = 2; S.hurtT = 0;
  lastGold = -1;
  el.end.classList.add('hidden');
  buildBar(); refreshPanel();
  banner('重新部署完成', false, false, 1.8);
}

function updateBest() {
  if (S.wave > (SAVES.bestWave || 0)) SAVES.bestWave = S.wave;
  if (S.kills > (SAVES.bestKills || 0)) SAVES.bestKills = S.kills;
  if (Math.floor(S.gold) > (SAVES.bestGold || 0)) SAVES.bestGold = Math.floor(S.gold);
  if (S.lives > (SAVES.bestLives || 0)) SAVES.bestLives = S.lives;
  SAVES.totalKills = (SAVES.totalKills || 0) + S.kills;
  saveSaves();
}

function gameOver(win) {
  S.phase = 'over';
  updateBest();
  el.endTag.textContent = win ? '防御成功' : '战报';
  el.endTitle.textContent = win ? '矩阵守住了' : '核心失守';
  el.endDesc.textContent = win
    ? `你击破了 ${S.kills} 个几何体，完成全部 ${MAX_WAVE} 波防守。`
    : `坚持到第 ${S.wave} 波，击破 ${S.kills} 个几何体。调整阵列，再来一次。`;
  el.endStats.replaceChildren();
  const es = (label, val) => { const s = document.createElement('span'); s.textContent = label + ' '; const b = document.createElement('b'); b.textContent = val; s.appendChild(b); el.endStats.appendChild(s); };
  es('最佳波次', SAVES.bestWave || 0);
  es('单局击破', SAVES.bestKills || 0);
  es('累计击破', SAVES.totalKills || 0);
  es('历史最高能量', SAVES.bestGold || 0);
  el.end.classList.remove('hidden');
  win ? SFX.win() : SFX.lose();
  addShake(1);
}

/* =========================================================================
   13. 输入
   ========================================================================= */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pickPad(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height * 2 - 1));
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(hitTargets, false);
  for (const h of hits) {
    let o = h.object;
    while (o && o.userData.padIndex === undefined) o = o.parent;
    if (o) return o.userData.padIndex;
  }
  return -1;
}

const pointers = new Map();
let drag = null, pinch = 0;
const elCanvas = renderer.domElement;
elCanvas.addEventListener('pointerdown', e => {
  if (!S.started) return;
  elCanvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0 };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = Math.hypot(a.x - b.x, a.y - b.y);
    drag = null;
  }
});
elCanvas.addEventListener('pointermove', e => {
  if (pointers.size === 0) { S.hoverPad = pickPad(e.clientX, e.clientY); return; }
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) camGoal.radius = clamp(camGoal.radius * pinch / d, 16, 60);
    pinch = d;
    return;
  }
  if (drag) {
    drag.moved += Math.abs(dx) + Math.abs(dy);
    camGoal.theta -= dx * .006;
    camGoal.phi = clamp(camGoal.phi - dy * .005, .3, 1.36);
  } else if (pointers.size === 1) {
    S.hoverPad = pickPad(e.clientX, e.clientY);
  }
});
function pointerUp(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const wasDrag = drag && drag.moved > 6;
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = 0;
  if (pointers.size === 0) drag = null;
  if (!wasDrag && pointers.size === 0) {
    const i = pickPad(e.clientX, e.clientY);
    if (i >= 0) {
      S.selectedPad = i;
      const pad = pads[i];
      if (!pad.tower) tip('已选中基座 · 点击面板中的阵列建造');
      else tip('已选中 <b>' + TOWERS[pad.tower.kind].name + '</b> · Lv.' + (pad.tower.level + 1));
      refreshPanel();
      SFX.click();
    } else { S.selectedPad = -1; refreshPanel(); }
  }
}
elCanvas.addEventListener('pointerup', pointerUp);
elCanvas.addEventListener('pointercancel', pointerUp);
elCanvas.addEventListener('pointerleave', () => { S.hoverPad = -1; });
elCanvas.addEventListener('wheel', e => {
  e.preventDefault();
  camGoal.radius = clamp(camGoal.radius * (e.deltaY > 0 ? 1.09 : .91), 16, 60);
}, { passive: false });
elCanvas.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', e => {
  if (!S.started) {
    if (e.key === 'Enter' || e.code === 'Space') startGame();
    return;
  }
  if (e.key >= '1' && e.key <= '4') {
    S.selectedKind = TOWER_KEYS[+e.key - 1];
    buildBar(); refreshPanel(); SFX.click();
    tip(`已选择 <b>${TOWERS[S.selectedKind].name}</b>`);
  } else if (e.code === 'Space') { e.preventDefault(); startWave(true); }
  else if (e.key === 'p' || e.key === 'P') togglePause();
  else if (e.key === 'Tab') { e.preventDefault(); cycleSpeed(); }
  else if (e.key === 'm' || e.key === 'M') toggleSound();
  else if (e.key === 'h' || e.key === 'H') el.help.classList.remove('hidden');
  else if (e.key === 'Escape') { S.selectedPad = -1; refreshPanel(); el.help.classList.add('hidden'); }
});

function togglePause() {
  if (!S.started || S.phase === 'over') return;
  S.paused = !S.paused;
  SFX.click();
  if (S.paused) banner('已暂停', false, false, 1.2);
}
function cycleSpeed() {
  S.speed = S.speed % 3 + 1;
  SFX.click();
}
function toggleSound() {
  S.sound = !S.sound;
  SAVES.muted = !S.sound;
  saveSaves();
  if (S.sound) SFX.click();
}
function startGame() {
  el.intro.classList.add('hidden');
  S.started = true; S.phase = 'prep';
  banner('防御协议已启动', false, false, 2);
  SFX.build();
}

el.callBtn.addEventListener('click', () => startWave(true));
el.auto.addEventListener('click', () => { S.auto = !S.auto; S.aiT = .4; SFX.click(); tip(S.auto ? '自动指挥官已接管' : '已切换为手动指挥'); });
el.speed.addEventListener('click', cycleSpeed);
el.pause.addEventListener('click', togglePause);
el.sound.addEventListener('click', toggleSound);
el.helpBtn.addEventListener('click', () => el.help.classList.remove('hidden'));
$('closeHelp').addEventListener('click', () => el.help.classList.add('hidden'));
$('closeSel').addEventListener('click', () => { S.selectedPad = -1; refreshPanel(); });
$('startBtn').addEventListener('click', startGame);
$('restartBtn').addEventListener('click', reset);

/* 图鉴摘要（开场面板） */
function fillIntro() {
  const mechs = ['飞行', '装甲', '分裂', '加速', '治疗', '召唤', '护盾', 'Boss'];
  const b = document.createElement('b'); b.textContent = '敌军图鉴：';
  el.introFoes.replaceChildren(b, document.createTextNode(mechs.join(' · ') + ' —— 每 5 波首领来袭，第 20 波迎战终焉晶核。'));
}
fillIntro();

/* =========================================================================
   14. 存档
   ========================================================================= */
function loadSaves() {
  try {
    const o = JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
    if (typeof o.muted === 'boolean') S.sound = !o.muted;
    return o;
  } catch (e) { return {}; }
}
function saveSaves() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVES)); } catch (e) {}
}

/* =========================================================================
   15. 主循环
   ========================================================================= */
let ambientT = 0;

function update(dt) {
  S.time += dt;
  S.hurtT = Math.max(0, S.hurtT - dt);

  if (S.phase === 'prep') {
    S.nextIn -= dt;
    if (S.nextIn <= 0) startWave(false);
  }

  if (S.phase === 'spawning') {
    S.waveT += dt;
    while (S.queue.length && S.queue[0].t <= S.waveT) spawnEnemy(S.queue.shift());
    if (!S.queue.length) S.phase = 'fighting';
  }

  autoThink(dt);

  // 敌人移动 + 机制
  for (const e of [...S.enemies]) {
    if (e.dead) continue;
    e.age += dt;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowF = 1; }
    if (e.shieldT > 0) e.shieldT -= dt;

    let spd = e.baseSpd;
    if (e.def.mech === 'haste') spd = e.baseSpd * Math.min(2.3, 1 + e.age * .55);
    e.t += dt * spd * e.slowF / PATH_LEN;

    if (e.t >= 1) {
      e.dead = true;
      S.lives = Math.max(0, S.lives - (e.def.boss ? 5 : 1));
      S.hurtT = .6;
      const end = curvePoints[curvePoints.length - 1];
      shockwave(end, 0xff6b6b, 2.2);
      spawnParts(end, 0xff6b6b, 12, 1);
      addShake(.4);
      SFX.leak();
      removeEnemy(e);
      if (S.lives <= 0) { gameOver(false); return; }
      continue;
    }

    // 机制计时
    if (e.def.mech) {
      e.mechT -= dt;
      if (e.mechT <= 0) {
        if (e.def.mech === 'heal') {
          e.mechT = 2.6;
          let healed = false;
          for (const o of S.enemies) {
            if (o.dead || o === e || o.hp >= o.maxHp) continue;
            if (o.mesh.position.distanceTo(e.mesh.position) <= 3.0) {
              o.hp = Math.min(o.maxHp, o.hp + 14);
              healed = true;
            }
          }
          if (healed) { shockwave(e.mesh.position, 0x6dffb8, 1.3); SFX.heal(); }
        } else if (e.def.mech === 'summon') {
          e.mechT = 4.2;
          spawnFrom(e.mesh.position, e.t, 'cube', e.hpMul * .6);
          shockwave(e.mesh.position, 0xff78c8, 1.2);
        } else if (e.def.mech === 'shield') {
          e.mechT = 3.2;
          for (const o of S.enemies) {
            if (o.dead) continue;
            if (o.mesh.position.distanceTo(e.mesh.position) <= 3.0) o.shieldT = 2.2;
          }
          shockwave(e.mesh.position, 0xcdff5f, 1.6);
        }
      }
    }

    const p = pathCurve.getPointAt(clamp(e.t, 0, 1));
    p.y = e.def.fly ? 1.7 + Math.sin(ambientT * 3 + e.t * 24) * .22 : .6;
    // 非飞行单位轻微横向漂移
    if (!e.def.fly) { p.x += Math.sin(ambientT * 2 + e.t * 31) * .06; p.z += Math.cos(ambientT * 2.3 + e.t * 29) * .06; }
    e.mesh.position.copy(p);
    const ud = e.mesh.userData;
    ud.body.rotation.y += dt * (e.def.boss ? .6 : 1.8);
    ud.body.rotation.x += dt * (e.def.boss ? .3 : 1.1);
    ud.edge.rotation.copy(ud.body.rotation);
    ud.shieldRing.visible = e.shieldT > 0 || e.def.mech === 'shield';
    // 减速时变蓝
    const slowK = e.slowF < 1 ? .6 : 0;
    ud.body.material.color.setHex(e.def.color);
    if (slowK) ud.body.material.color.lerp(SLOW_COLOR, slowK);
    // 血条
    const ratio = clamp(e.hp / e.maxHp, 0, 1);
    ud.barFg.scale.x = ratio;
    ud.barFg.position.x = -(1 - ratio) * ud.barW / 2;
    ud.barBg.quaternion.copy(camera.quaternion);
    ud.barFg.quaternion.copy(camera.quaternion);
  }

  // 塔攻击
  for (const t of S.towers) {
    t.cd -= dt;
    if (t.cd > 0) continue;
    const target = nearestTarget(t);
    if (!target) continue;
    fire(t, target);
    t.cd = TOWERS[t.kind].rate[t.level];
  }

  // 弹道
  for (const s of [...S.shots]) {
    if (s.target.dead) { removeShot(s); continue; }
    const to = s.target.mesh.position.clone().add(new THREE.Vector3(0, .5, 0));
    const dir = to.sub(s.mesh.position);
    const dist = dir.length();
    if (dist < s.speed * dt || dist < .35) {
      hitShot(s);
      removeShot(s);
    } else {
      s.mesh.position.addScaledVector(dir.normalize(), s.speed * dt);
    }
  }

  // 波次结束
  if ((S.phase === 'fighting' || S.phase === 'spawning') && !S.enemies.length && !S.queue.length) {
    if (S.wave >= MAX_WAVE) { gameOver(true); return; }
    const bonus = 45 + S.wave * 8;
    S.gold += bonus;
    S.gainT = .4;
    S.phase = 'prep';
    S.nextIn = 7;
    banner(S.boss ? '首领已击破 · 关隘稳固' : '波次肃清 · +◆' + bonus, false, false, 2.2);
    SFX.wave();
    lastGold = -1;
  }
}

function animateScene(dt) {
  ambientT += dt;
  const t = ambientT;

  // 星空缓慢旋转
  stars.rotation.y += dt * .012;
  stars.rotation.x += dt * .004;

  // 相机平滑
  cam.theta = damp(cam.theta, camGoal.theta, 9, dt);
  cam.phi = damp(cam.phi, camGoal.phi, 9, dt);
  cam.radius = damp(cam.radius, camGoal.radius, 8, dt);
  updateCamera();

  // 屏幕震动
  FX.shake = Math.max(0, FX.shake - dt * 2.8);
  const sh = FX.shake * FX.shake;
  FX.shakeX = Math.sin(t * 31.7) * sh * .18;
  FX.shakeY = Math.cos(t * 27.3) * sh * .14;
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
  camera.position.addScaledVector(right, FX.shakeX).addScaledVector(up, FX.shakeY);

  // 传送门
  portalRing.rotation.z += dt * .9;
  portalDisc.material.opacity = .18 + Math.sin(t * 2.4) * .08;
  portalBeam.material.opacity = .28 + Math.sin(t * 3.1) * .12;
  portalLight.intensity = 65 + Math.sin(t * 2.8) * 18;
  portalGlow.scale.setScalar(4.2 + Math.sin(t * 2) * .6);

  // 核心
  coreMesh.rotation.y += dt * .55;
  coreMesh.rotation.x += dt * .2;
  coreHalo.scale.setScalar(1 + Math.sin(t * 2.2) * .09);
  coreLight.intensity = 85 + Math.sin(t * 3.1) * 20;
  for (const r of coreRings) { r.rotation.z += dt * r.userData.sp; }

  // 路径流动火花
  for (const s of flowSparks) {
    s.userData.t += dt * .16;
    if (s.userData.t >= 1) s.userData.t -= 1;
    const p = pathCurve.getPointAt(clamp(s.userData.t, 0, 1));
    p.y = .35 + Math.sin(s.userData.t * TAU * 3) * .1;
    s.position.copy(p);
  }

  // 漂浮碎石
  for (const r of platform.rocks) {
    r.rotation.y += dt * r.userData.spin;
    r.position.y = r.userData.baseY + Math.sin(t * .7 + r.userData.bob) * r.userData.bobA;
  }

  // 基座
  for (const p of pads) {
    p.ring.rotation.z += dt * (p.tower ? .5 : .2);
    const sel = pads[S.selectedPad] === p, hov = pads[S.hoverPad] === p;
    p.disc.material.opacity = (sel ? .34 : hov ? .2 : .08) + Math.sin(t * 2 + p.x) * .02;
    p.ring.material.opacity = sel || hov ? .95 : .75;
  }

  // 塔动画
  for (const tw of S.towers) {
    const ud = tw.mesh.userData;
    ud.spin.rotation.y += dt * (tw.kind === 'laser' ? 1.9 : .8);
    ud.edge.rotation.copy(ud.spin.rotation);
    ud.ring.rotation.z += dt * 1.3;
    for (const o of ud.orbiters) {
      o.userData.ang += dt * o.userData.sp;
      const a = o.userData.ang;
      o.position.set(
        tw.mesh.position.x + Math.cos(a) * o.userData.r,
        tw.mesh.position.y + 1.2 + Math.sin(a * 2) * .12,
        tw.mesh.position.z + Math.sin(a) * o.userData.r
      );
      o.rotation.x += dt * 2; o.rotation.y += dt * 3;
    }
  }

  // 敌人 Boss 环绕环
  for (const e of S.enemies) {
    if (e.dead) continue;
    const ud = e.mesh.userData;
    for (const r of ud.rings) r.rotation.z += dt * 1.2;
    ud.glow.scale.setScalar(e.def.boss ? 4.4 + Math.sin(t * 3) * .5 : 2.2 + Math.sin(t * 3 + e.t) * .2);
  }

  updateEffects(dt);
}

buildBar();
refreshPanel();
updateCamera();

// 调试入口（可选）
window.__gtd = { S, pads, camera, renderer, scene, pickPad, startWave, buildTower, upgradeTower, sellTower };

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  dt = Math.min(.05, Math.max(0, dt));
  if (S.started && !S.paused && S.phase !== 'over') update(dt * S.speed);
  animateScene(dt);
  updateHUD(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
