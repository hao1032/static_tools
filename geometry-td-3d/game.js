import * as THREE from './three.module.js';

/* 几何矩阵 · 3D 塔防
   单页 Three.js 实现：浮空网格 / 四类阵列 / 六种几何敌人 / 20 波 / 自动指挥官 */

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + (b - a) * Math.random();
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const $ = id => document.getElementById(id);

const TOWERS = {
  pulse: {
    name: '脉冲棱柱', short: '脉冲', glyph: '△', color: 0x4de8ff, tone: '#4de8ff',
    cost: [70, 90, 140], damage: [13, 20, 30], range: [5.2, 5.8, 6.4], rate: [.55, .48, .4],
    air: true, desc: '高频能量弹，稳定输出，可攻击飞行单位。'
  },
  cannon: {
    name: '重炮立方', short: '重炮', glyph: '□', color: 0xff78c8, tone: '#ff78c8',
    cost: [110, 140, 200], damage: [40, 65, 98], range: [6.2, 6.8, 7.4], rate: [2.4, 2.2, 2.0],
    splash: [1.5, 1.8, 2.1], air: false, desc: '范围爆炸炮弹，群体清场利器；无法攻击飞行单位。'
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

const ENEMIES = {
  cube: { name: '方体兵', color: 0x6fa8ff, hp: 48, spd: 1.75, bounty: 9, geo: 'box' },
  tetra: { name: '迅捷四面体', color: 0xffe07a, hp: 30, spd: 2.85, bounty: 7, geo: 'tetra' },
  octa: { name: '装甲八面体', color: 0xb08cff, hp: 135, spd: 1.15, bounty: 17, geo: 'octa', armor: .28 },
  sphere: { name: '浮空球体', color: 0x5ff0c8, hp: 44, spd: 2.25, bounty: 11, geo: 'sphere', fly: true },
  icosa: { name: '核心守卫', color: 0xff6b6b, hp: 780, spd: .85, bounty: 200, geo: 'icosa', armor: .2, boss: true }
};

const GRID = { w: 15, h: 11, cell: 2.15 };
const ROUTE_NODES = [
  [-7, -4], [-4, -4], [-4, -1], [-1, -1], [-1, 3], [2, 3], [2, 0], [5, 0], [5, 4], [7, 4]
];
const MAX_WAVE = 20;

const S = {
  started: false, paused: false, speed: 1, auto: true, sound: true,
  lives: 20, gold: 220, kills: 0, wave: 0, nextIn: 6.5,
  phase: 'idle', queue: [], waveT: 0, boss: false,
  selectedKind: 'pulse', selectedPad: -1,
  towers: [], enemies: [], shots: [], effects: [],
  aiT: 2, hudT: 0, hurtT: 0, time: 0
};

/* ───────────────────────── 场景 ───────────────────────── */

const viewport = $('viewport');
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050914);
scene.fog = new THREE.FogExp2(0x050914, .014);

const camera = new THREE.PerspectiveCamera(46, 1, .1, 300);
const cam = { theta: -.72, phi: .92, radius: 35, target: new THREE.Vector3(0, 0, 0) };

function updateCamera() {
  const sp = Math.sin(cam.phi);
  camera.position.set(
    cam.target.x + cam.radius * sp * Math.sin(cam.theta),
    cam.target.y + cam.radius * Math.cos(cam.phi),
    cam.target.z + cam.radius * sp * Math.cos(cam.theta)
  );
  camera.lookAt(cam.target);
}

scene.add(new THREE.HemisphereLight(0x9ec8ff, 0x0a1020, 1.15));
const keyLight = new THREE.DirectionalLight(0xcfe6ff, 1.35);
keyLight.position.set(8, 22, 12);
scene.add(keyLight);
const rimLight = new THREE.PointLight(0x4de8ff, 90, 32);
rimLight.position.set(-8, 6, -6);
scene.add(rimLight);
const coreLight = new THREE.PointLight(0xffc266, 70, 24);
scene.add(coreLight);

function resize() {
  const bar = document.querySelector('.site-topbar');
  if (bar) document.documentElement.style.setProperty('--stage-top', bar.offsetHeight + 'px');
  const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
document.addEventListener('fullscreenchange', resize);
resize();

/* ───────────────────────── 地形 / 路径 / 基座 ───────────────────────── */

function keyOf(x, z) { return x + ',' + z; }
function expandRoute(nodes) {
  const out = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    let [x, z] = nodes[i];
    const [nx, nz] = nodes[i + 1];
    const sx = Math.sign(nx - x), sz = Math.sign(nz - z);
    while (x !== nx || z !== nz) {
      out.push([x, z]);
      x += sx; z += sz;
    }
  }
  out.push(nodes[nodes.length - 1].slice());
  return out;
}
const ROUTE = expandRoute(ROUTE_NODES);
const routeSet = new Set(ROUTE.map(([x, z]) => keyOf(x, z)));
const worldOf = (x, z) => new THREE.Vector3(x * GRID.cell, 0, z * GRID.cell);

function makePlatform() {
  const cells = [];
  for (let z = -5; z <= 5; z++) for (let x = -7; x <= 7; x++) cells.push([x, z]);

  const tileGeo = new THREE.BoxGeometry(GRID.cell * .94, .28, GRID.cell * .94);
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x111d33, metalness: .55, roughness: .55 });
  const pathMat = new THREE.MeshStandardMaterial({
    color: 0x123a4c, emissive: 0x0d7f9b, emissiveIntensity: .55, metalness: .5, roughness: .4
  });
  const normalCells = cells.filter(([x, z]) => !routeSet.has(keyOf(x, z)));
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, normalCells.length);
  const paths = new THREE.InstancedMesh(tileGeo, pathMat, ROUTE.length);
  const m = new THREE.Matrix4();
  normalCells.forEach(([x, z], i) => {
    const p = worldOf(x, z);
    const y = -.24 + Math.sin(x * 1.7 + z * 2.3) * .035;
    m.makeTranslation(p.x, y, p.z); tiles.setMatrixAt(i, m);
  });
  ROUTE.forEach(([x, z], i) => {
    const p = worldOf(x, z);
    m.makeTranslation(p.x, -.16, p.z); paths.setMatrixAt(i, m);
  });
  tiles.instanceMatrix.needsUpdate = true;
  paths.instanceMatrix.needsUpdate = true;
  scene.add(tiles, paths);

  const grid = new THREE.GridHelper(GRID.w * GRID.cell, GRID.w, 0x1e5f7a, 0x12283f);
  grid.position.y = -.45;
  grid.material.transparent = true;
  grid.material.opacity = .38;
  scene.add(grid);

  const under = new THREE.Mesh(
    new THREE.BoxGeometry(GRID.w * GRID.cell + 1.2, .6, GRID.h * GRID.cell + 1.2),
    new THREE.MeshStandardMaterial({ color: 0x081224, metalness: .3, roughness: .9 })
  );
  under.position.y = -.75;
  scene.add(under);
}

makePlatform();

const curvePoints = ROUTE.map(([x, z]) => {
  const p = worldOf(x, z); p.y = .12; return p;
});
const pathCurve = new THREE.CatmullRomCurve3(curvePoints, false, 'catmullrom', .22);
const PATH_LEN = pathCurve.getLength();

function makePathGlow() {
  const outer = new THREE.Mesh(
    new THREE.TubeGeometry(pathCurve, 260, .5, 8, false),
    new THREE.MeshBasicMaterial({ color: 0x2bd2ff, transparent: true, opacity: .2, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const inner = new THREE.Mesh(
    new THREE.TubeGeometry(pathCurve, 260, .16, 8, false),
    new THREE.MeshBasicMaterial({ color: 0xbdf6ff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(outer, inner);
}
makePathGlow();

let portalRing;
function makePortal() {
  const p = curvePoints[0].clone();
  const group = new THREE.Group();
  group.position.copy(p);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(.95, .09, 10, 40),
    new THREE.MeshStandardMaterial({ color: 0x4de8ff, emissive: 0x4de8ff, emissiveIntensity: 1.6, metalness: .4, roughness: .2 })
  );
  ring.rotation.y = Math.PI / 2;
  ring.position.y = 1;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(.85, 32),
    new THREE.MeshBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: .18, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
  );
  disc.rotation.y = Math.PI / 2;
  disc.position.y = 1;
  group.add(ring, disc);
  portalRing = ring;
  scene.add(group);
}
makePortal();

let coreMesh, coreRing, coreHalo;
function makeCore() {
  const p = curvePoints[curvePoints.length - 1].clone();
  const group = new THREE.Group();
  group.position.copy(p);
  coreMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(.82, 0),
    new THREE.MeshStandardMaterial({ color: 0xffc266, emissive: 0xff8a3c, emissiveIntensity: 1.3, metalness: .7, roughness: .2 })
  );
  coreMesh.position.y = 1.05;
  coreRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, .05, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xffc266, transparent: true, opacity: .75, blending: THREE.AdditiveBlending })
  );
  coreRing.rotation.x = Math.PI / 2.6;
  coreRing.position.y = 1.05;
  coreHalo = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xff9a4d, transparent: true, opacity: .08, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  coreHalo.position.y = 1.05;
  group.add(coreMesh, coreRing, coreHalo);
  coreLight.position.set(p.x, 2.2, p.z);
  scene.add(group);
}
makeCore();

const pads = [];
const hitTargets = [];
function dropHit(obj) {
  const i = hitTargets.indexOf(obj);
  if (i >= 0) hitTargets.splice(i, 1);
}
function makePads() {
  const near = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1]];
  const seen = new Set();
  for (const [x, z] of ROUTE) {
    for (const [dx, dz] of near) {
      const c = [x + dx, z + dz];
      const k = keyOf(c[0], c[1]);
      if (c[0] < -7 || c[0] > 7 || c[1] < -5 || c[1] > 5 || routeSet.has(k) || seen.has(k)) continue;
      seen.add(k);
      pads.push({ x: c[0], z: c[1], pos: worldOf(c[0], c[1]), tower: null, group: null, ring: null });
    }
  }
  // 保证基座之间不拥挤
  const chosen = [];
  for (const p of pads) {
    if (chosen.every(q => Math.hypot(q.x - p.x, q.z - p.z) >= 2)) chosen.push(p);
    if (chosen.length >= 18) break;
  }
  pads.length = 0;
  pads.push(...chosen);

  pads.forEach((pad, i) => {
    const g = new THREE.Group();
    g.position.copy(pad.pos);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(.78, .78, .12, 6),
      new THREE.MeshStandardMaterial({ color: 0x0e1c30, emissive: 0x0b4a60, emissiveIntensity: .6, metalness: .7, roughness: .35 })
    );
    base.userData.padIndex = i;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(.72, .035, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: .7 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .09;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(.62, 6),
      new THREE.MeshBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: .07, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = .08;
    g.add(base, ring, disc);
    g.position.y = .1;
    pad.group = g;
    pad.ring = ring;
    pad.disc = disc;
    scene.add(g);
    hitTargets.push(base);
  });
}
makePads();

/* ───────────────────────── 几何体构造 ───────────────────────── */

function outline(geo, color, opacity = .32) {
  return new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity })
  );
}

function towerGeometry(kind, level) {
  const s = 1 + level * .12;
  if (kind === 'pulse') return new THREE.CylinderGeometry(.42 * s, .5 * s, 1.15 * s, 3);
  if (kind === 'cannon') return new THREE.BoxGeometry(.85 * s, .85 * s, .85 * s);
  if (kind === 'frost') return new THREE.TetrahedronGeometry(.68 * s);
  return new THREE.OctahedronGeometry(.62 * s);
}

function makeTowerMesh(kind, level, padIndex) {
  const def = TOWERS[kind];
  const g = new THREE.Group();
  const geo = towerGeometry(kind, level);
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: def.color, emissive: def.color, emissiveIntensity: .35 + level * .22,
    metalness: .72, roughness: .22
  }));
  body.position.y = .82 + level * .04;
  body.userData.padIndex = padIndex;
  const edge = outline(geo, 0xffffff, .3 + level * .08);
  edge.position.copy(body.position);
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(.2, .32, .45, 6),
    new THREE.MeshStandardMaterial({ color: 0x22334c, metalness: .8, roughness: .3 })
  );
  stem.position.y = .34;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(.68 + level * .05, .025, 6, 32),
    new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: .85, blending: THREE.AdditiveBlending })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = .22;
  g.add(stem, body, edge, ring);
  g.position.y = .12;
  g.userData = { spin: body, ring, padIndex };
  hitTargets.push(body);
  scene.add(g);
  return g;
}

function enemyGeometry(def, boss) {
  if (def.geo === 'box') return new THREE.BoxGeometry(.62, .62, .62);
  if (def.geo === 'tetra') return new THREE.TetrahedronGeometry(.48);
  if (def.geo === 'octa') return new THREE.OctahedronGeometry(.52);
  if (def.geo === 'sphere') return new THREE.SphereGeometry(.4, 16, 12);
  return new THREE.IcosahedronGeometry(boss ? 1.18 : .75, 0);
}

function makeEnemyMesh(type, hpMul) {
  const def = ENEMIES[type];
  const g = new THREE.Group();
  const geo = enemyGeometry(def, def.boss);
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: def.color, emissive: def.color, emissiveIntensity: def.boss ? 1 : .5,
    metalness: .6, roughness: .28
  }));
  const edge = outline(geo, 0xffffff, def.boss ? .55 : .34);
  g.add(body, edge);

  const barBg = new THREE.Mesh(
    new THREE.PlaneGeometry(def.boss ? 1.7 : .95, .1),
    new THREE.MeshBasicMaterial({ color: 0x1a1020, depthTest: false, transparent: true, opacity: .9 })
  );
  const barFg = new THREE.Mesh(
    new THREE.PlaneGeometry(def.boss ? 1.7 : .95, .1),
    new THREE.MeshBasicMaterial({ color: def.boss ? 0xff6b6b : 0x6dffb8, depthTest: false })
  );
  barBg.position.y = def.boss ? 1.8 : 1.1;
  barFg.position.y = barBg.position.y;
  barBg.renderOrder = 20; barFg.renderOrder = 21;
  g.add(barBg, barFg);
  g.userData = { body, edge, barBg, barFg, barW: def.boss ? 1.7 : .95 };
  scene.add(g);
  return g;
}

/* ───────────────────────── 音效 ───────────────────────── */

let audio = null;
function beep(freq, dur = .08, type = 'sine', vol = .06) {
  if (!S.sound) return;
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* 浏览器未授权时静默 */ }
}

/* ───────────────────────── HUD ───────────────────────── */

const el = {
  lives: $('lives'), gold: $('gold'), wave: $('wave'), kills: $('kills'),
  callBtn: $('callBtn'), callTitle: $('callTitle'), callSub: $('callSub'), waveFill: $('waveFill'),
  auto: $('autoBtn'), speed: $('speedBtn'), pause: $('pauseBtn'), sound: $('soundBtn'),
  banner: $('banner'), tip: $('tip'), buildBar: $('buildBar'),
  selPanel: $('selPanel'), selTitle: $('selTitle'), selDesc: $('selDesc'),
  selStats: $('selStats'), selActions: $('selActions'),
  intro: $('intro'), end: $('endModal'), endTitle: $('endTitle'), endDesc: $('endDesc'), endTag: $('endTag'),
  helpBtn: $('helpBtn'), help: $('helpModal')
};

let bannerTimer = 0, tipTimer = 0;
function banner(text, big = false, dur = 2.2) {
  el.banner.textContent = text;
  el.banner.classList.toggle('big', big);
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
    if (bold) {
      const b = document.createElement('b');
      b.textContent = part;
      el.tip.appendChild(b);
    } else el.tip.appendChild(document.createTextNode(part));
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
      S.selectedKind = kind; tip(`已选择 <b>${d.name}</b> · ${d.desc}`);
      [...el.buildBar.children].forEach((x, j) => x.classList.toggle('active', j === i));
      refreshPanel();
    });
    b.dataset.cost = d.cost[0];
    b.style.setProperty('--tone', d.tone);
    const kbd = document.createElement('kbd'); kbd.textContent = String(i + 1);
    const glyph = document.createElement('span'); glyph.className = 'glyph'; glyph.textContent = d.glyph;
    const name = document.createElement('span'); name.className = 'name'; name.textContent = d.short;
    const cost = document.createElement('span'); cost.className = 'cost'; cost.textContent = '◆ ' + d.cost[0];
    b.append(kbd, glyph, name, cost);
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
    if (d.chain) stat('连锁', d.chain[lv]);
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
    stat('射程', d.range[0].toFixed(1)); stat('伤害', d.damage[0]);
    TOWER_KEYS.forEach(kind => {
      const def = TOWERS[kind];
      addAct(def.short + ' ◆' + def.cost[0], () => buildTower(pad, kind), S.gold < def.cost[0], kind === S.selectedKind, def.tone, def.cost[0]);
    });
    addAct('关闭', () => { S.selectedPad = -1; refreshPanel(); }, false, false);
  }
}

let lastGold = -1;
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

  S.hudT -= dt;
  if (S.hudT > 0) return;
  S.hudT = .1;
  el.lives.textContent = S.lives;
  el.gold.textContent = Math.floor(S.gold);
  el.wave.textContent = S.wave + '/' + MAX_WAVE;
  el.kills.textContent = S.kills;
  el.lives.parentElement.classList.toggle('hurt', S.hurtT > 0);

  if (S.phase === 'prep') {
    el.callTitle.textContent = S.wave ? '下一波倒计时' : '准备部署';
    el.callSub.textContent = Math.ceil(S.nextIn) + ' 秒后开战 · 点击提前召唤';
    el.callBtn.disabled = false;
    el.waveFill.style.width = (100 * (1 - S.nextIn / 7)) + '%';
  } else if (S.phase === 'spawning' || S.phase === 'fighting') {
    el.callTitle.textContent = S.boss ? '首领进攻中' : '第 ' + S.wave + ' 波进攻中';
    el.callSub.textContent = (S.queue.length + S.enemies.length) + ' 个几何体在场';
    el.callBtn.disabled = true;
    el.waveFill.style.width = '100%';
  } else {
    el.callTitle.textContent = '战斗结束';
    el.callSub.textContent = '重新部署以再次挑战';
    el.callBtn.disabled = true;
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

/* ───────────────────────── 战斗逻辑 ───────────────────────── */

function buildWave(n) {
  const q = [];
  const count = 5 + Math.floor(n * 1.9);
  let t = 0;
  for (let i = 0; i < count; i++) {
    let type = 'cube';
    if (n >= 2 && i % 4 === 1) type = 'tetra';
    if (n >= 4 && i % 5 === 2) type = 'octa';
    if (n >= 3 && i % 6 === 3) type = 'sphere';
    q.push({ t, type, hpMul: 1 + n * .085 });
    t += Math.max(.42, 1.18 - n * .025) * rand(.82, 1.2);
  }
  const boss = n % 5 === 0;
  if (boss) q.push({ t: t + 1.4, type: 'icosa', hpMul: 1 + n * .12 });
  q.sort((a, b) => a.t - b.t);
  return q;
}

function startWave(early = false) {
  if (S.phase !== 'prep' || !S.started) return;
  if (early && S.nextIn > .4) {
    const bonus = Math.ceil(S.nextIn * 3);
    S.gold += bonus;
    tip('提前召唤奖励 <b>◆' + bonus + '</b>');
  }
  S.wave++;
  S.boss = S.wave % 5 === 0;
  S.queue = buildWave(S.wave);
  S.waveT = 0;
  S.phase = 'spawning';
  banner(S.boss ? '第 ' + S.wave + ' 波 · 首领来袭' : '第 ' + S.wave + ' 波', S.boss, 2.4);
  beep(S.boss ? 180 : 420, .28, 'sawtooth', .08);
  lastGold = -1;
}

function spawnEnemy(o) {
  const def = ENEMIES[o.type];
  const mesh = makeEnemyMesh(o.type, o.hpMul);
  const hp = def.hp * o.hpMul;
  const e = {
    type: o.type, def, mesh, hp, maxHp: hp, t: 0,
    spd: def.spd, bounty: Math.round(def.bounty * (1 + (o.hpMul - 1) * .25)),
    slowT: 0, slowF: 1, dead: false
  };
  S.enemies.push(e);
}

function removeEnemy(e) {
  const i = S.enemies.indexOf(e);
  if (i >= 0) S.enemies.splice(i, 1);
  scene.remove(e.mesh);
  e.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
}

function damage(e, amount, slow = 0, slowT = 0) {
  if (e.dead) return;
  const real = amount * (1 - (e.def.armor || 0));
  e.hp -= real;
  if (slow > 0) { e.slowF = Math.min(e.slowF, 1 - slow); e.slowT = Math.max(e.slowT, slowT); }
  if (e.hp <= 0) {
    e.dead = true;
    S.gold += e.bounty;
    S.kills++;
    burst(e.mesh.position, e.def.color, e.def.boss ? 22 : 9, e.def.boss ? 1.6 : .8);
    beep(e.def.boss ? 130 : 620, e.def.boss ? .4 : .07, 'triangle', .05);
    removeEnemy(e);
    lastGold = -1;
  }
}

function towerStats(t) { const d = TOWERS[t.kind]; return d; }

function buildTower(pad, kind) {
  if (pad.tower || S.gold < TOWERS[kind].cost[0]) { beep(140, .12, 'square', .05); return false; }
  S.gold -= TOWERS[kind].cost[0];
  const t = {
    kind, level: 0, pad, cd: 0, kills: 0,
    spent: TOWERS[kind].cost[0], mesh: makeTowerMesh(kind, 0, pads.indexOf(pad))
  };
  t.mesh.position.copy(pad.pos); t.mesh.position.y = .12;
  pad.tower = t;
  S.towers.push(t);
  pad.ring.material.color.setHex(TOWERS[kind].color);
  pad.disc.material.color.setHex(TOWERS[kind].color);
  pulse(pad.pos, TOWERS[kind].color, 1.6);
  beep(760, .12, 'sine', .07);
  S.auto = false;
  lastGold = -1;
  refreshPanel();
  return true;
}

function upgradeTower(pad) {
  const t = pad.tower;
  if (!t || t.level >= 2) return;
  const cost = TOWERS[t.kind].cost[t.level + 1];
  if (S.gold < cost) { beep(140, .12, 'square', .05); return; }
  S.gold -= cost; t.spent += cost; t.level++;
  scene.remove(t.mesh);
  dropHit(t.mesh.userData.body);
  t.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  t.mesh = makeTowerMesh(t.kind, t.level, pads.indexOf(pad));
  t.mesh.position.copy(pad.pos); t.mesh.position.y = .12;
  pulse(pad.pos, TOWERS[t.kind].color, 2);
  beep(880, .14, 'sine', .07);
  S.auto = false;
  lastGold = -1;
  refreshPanel();
}

function sellTower(pad) {
  const t = pad.tower;
  if (!t) return;
  const refund = Math.round(t.spent * .6);
  S.gold += refund;
  scene.remove(t.mesh);
  dropHit(t.mesh.userData.body);
  t.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  S.towers.splice(S.towers.indexOf(t), 1);
  pad.tower = null;
  pad.ring.material.color.setHex(0x4de8ff);
  pad.disc.material.color.setHex(0x4de8ff);
  pulse(pad.pos, 0xff9a6b, 1.5);
  beep(320, .12, 'sine', .06);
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
    if (!best || e.t > best.t) best = e;
  }
  return best;
}

function fire(t, target) {
  const d = TOWERS[t.kind], lv = t.level;
  const origin = t.mesh.position.clone().add(new THREE.Vector3(0, 1.1, 0));
  if (t.kind === 'laser') {
    beam(origin, target.mesh.position.clone().add(new THREE.Vector3(0, .5, 0)), d.color, .16);
    damage(target, d.damage[lv]);
    beep(980, .07, 'sawtooth', .025);
  } else {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(t.kind === 'cannon' ? .2 : .13, 10, 8),
      new THREE.MeshBasicMaterial({ color: d.color, blending: THREE.AdditiveBlending })
    );
    mesh.position.copy(origin);
    scene.add(mesh);
    S.shots.push({
      mesh, target, speed: t.kind === 'cannon' ? 18 : 26,
      damage: d.damage[lv], splash: d.splash ? d.splash[lv] : 0,
      chain: d.chain ? d.chain[lv] : 0, slow: d.slow ? d.slow[lv] : 0,
      slowT: d.slowT ? d.slowT[lv] : 0, color: d.color, source: t
    });
    beep(t.kind === 'cannon' ? 220 : 520, .06, 'square', .03);
  }
}

function autoThink(dt) {
  if (!S.auto || !S.started) return;
  S.aiT -= dt;
  if (S.aiT > 0) return;
  S.aiT = 1.5;
  const limit = Math.min(14, 3 + Math.floor(S.wave * .7));
  if (S.towers.length < limit) {
    const empty = pads.filter(p => !p.tower);
    if (!empty.length) return;
    const affordable = TOWER_KEYS.filter(k => S.gold >= TOWERS[k].cost[0] + 25);
    if (!affordable.length) return;
    const kind = affordable.includes('pulse') && Math.random() < .45 ? 'pulse' : pick(affordable);
    // 优先选择靠近路径中段、尚未被覆盖的基座
    empty.sort((a, b) => {
      const near = p => Math.min(...S.towers.map(t => Math.hypot(t.pad.x - p.x, t.pad.z - p.z)));
      return near(b) - near(a);
    });
    const pad = empty[0];
    S.gold -= TOWERS[kind].cost[0];
    const t = {
      kind, level: 0, pad, cd: 0, kills: 0,
      spent: TOWERS[kind].cost[0], mesh: makeTowerMesh(kind, 0, pads.indexOf(pad))
    };
    t.mesh.position.copy(pad.pos); t.mesh.position.y = .12;
    pad.tower = t; S.towers.push(t);
    pad.ring.material.color.setHex(TOWERS[kind].color);
    pad.disc.material.color.setHex(TOWERS[kind].color);
    pulse(pad.pos, TOWERS[kind].color, 1.4);
    lastGold = -1;
  } else {
    const candidates = S.towers.filter(t => t.level < 2 && S.gold >= TOWERS[t.kind].cost[t.level + 1] + 40);
    if (candidates.length) {
      const t = pick(candidates);
      const cost = TOWERS[t.kind].cost[t.level + 1];
      S.gold -= cost; t.spent += cost; t.level++;
      scene.remove(t.mesh);
      dropHit(t.mesh.userData.body);
      t.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      t.mesh = makeTowerMesh(t.kind, t.level, pads.indexOf(t.pad));
      t.mesh.position.copy(t.pad.pos); t.mesh.position.y = .12;
      pulse(t.pad.pos, TOWERS[t.kind].color, 1.8);
      lastGold = -1;
    }
  }
  refreshPanel();
}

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

  for (const e of [...S.enemies]) {
    if (e.dead) continue;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowF = 1; }
    e.t += dt * e.spd * e.slowF / PATH_LEN;
    if (e.t >= 1) {
      e.dead = true;
      S.lives = Math.max(0, S.lives - (e.def.boss ? 5 : 1));
      S.hurtT = .6;
      pulse(curvePoints[curvePoints.length - 1], 0xff6b6b, 2.4);
      beep(120, .22, 'sawtooth', .08);
      removeEnemy(e);
      if (S.lives <= 0) { gameOver(false); return; }
      continue;
    }
    const p = pathCurve.getPointAt(clamp(e.t, 0, 1));
    p.y = e.def.fly ? 1.55 + Math.sin(S.time * 4 + e.t * 20) * .18 : .55;
    e.mesh.position.copy(p);
    e.mesh.userData.body.rotation.y += dt * (e.def.boss ? .5 : 1.6);
    e.mesh.userData.edge.rotation.copy(e.mesh.userData.body.rotation);
    const ratio = clamp(e.hp / e.maxHp, 0, 1);
    const bar = e.mesh.userData;
    bar.barFg.scale.x = ratio;
    bar.barFg.position.x = -(1 - ratio) * bar.barW / 2;
    bar.barBg.quaternion.copy(camera.quaternion);
    bar.barFg.quaternion.copy(camera.quaternion);
  }

  for (const t of S.towers) {
    t.cd -= dt;
    if (t.cd > 0) continue;
    const target = nearestTarget(t);
    if (!target) continue;
    fire(t, target);
    t.cd = TOWERS[t.kind].rate[t.level];
  }

  for (const s of [...S.shots]) {
    if (s.target.dead) { removeShot(s); continue; }
    const to = s.target.mesh.position.clone().add(new THREE.Vector3(0, .45, 0));
    const dir = to.sub(s.mesh.position);
    const dist = dir.length();
    if (dist < s.speed * dt || dist < .35) {
      hitShot(s);
      removeShot(s);
    } else {
      s.mesh.position.addScaledVector(dir.normalize(), s.speed * dt);
    }
  }

  if ((S.phase === 'fighting' || S.phase === 'spawning') && !S.enemies.length && !S.queue.length) {
    if (S.wave >= MAX_WAVE) { gameOver(true); return; }
    const bonus = 45 + S.wave * 8;
    S.gold += bonus;
    S.phase = 'prep';
    S.nextIn = 7;
    banner(S.boss ? '首领已击破 · 关隘稳固' : '波次肃清 · +◆' + bonus, false, 2.2);
    beep(680, .2, 'sine', .06);
    lastGold = -1;
  }
}

function hitShot(s) {
  const p = s.mesh.position.clone();
  if (s.splash) {
    burst(p, s.color, 16, 1.2);
    pulse(p, s.color, s.splash * 1.6);
    for (const e of [...S.enemies]) {
      if (e.dead) continue;
      if (e.mesh.position.distanceTo(p) <= s.splash) damage(e, s.damage);
    }
    beep(180, .16, 'sawtooth', .05);
  } else {
    damage(s.target, s.damage, s.slow, s.slowT);
    if (s.chain) {
      let from = s.target.mesh.position.clone();
      let count = 0;
      for (const e of [...S.enemies]) {
        if (e.dead || e === s.target || count >= s.chain - 1) continue;
        if (e.mesh.position.distanceTo(from) > 3.2) continue;
        beam(from.clone().add(new THREE.Vector3(0, .5, 0)), e.mesh.position.clone().add(new THREE.Vector3(0, .5, 0)), s.color, .28);
        damage(e, s.damage * .6, s.slow, s.slowT);
        from = e.mesh.position.clone();
        count++;
      }
    } else burst(p, s.color, 5, .5);
  }
}

function removeShot(s) {
  const i = S.shots.indexOf(s);
  if (i >= 0) S.shots.splice(i, 1);
  scene.remove(s.mesh);
  s.mesh.geometry.dispose(); s.mesh.material.dispose();
}

/* ───────────────────────── 特效 ───────────────────────── */

function burst(pos, color, n = 8, scale = .7) {
  for (let i = 0; i < n; i++) {
    const mesh = new THREE.Mesh(
      new THREE.TetrahedronGeometry(.09 + Math.random() * .1),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.position.copy(pos);
    scene.add(mesh);
    S.effects.push({
      obj: mesh, life: .45 + Math.random() * .35, max: .8,
      vel: new THREE.Vector3(rand(-2.4, 2.4), rand(.6, 3.2), rand(-2.4, 2.4)).multiplyScalar(scale),
      kind: 'burst'
    });
  }
}
function pulse(pos, color, size = 1.5) {
  const mesh = new THREE.Mesh(
    new THREE.TorusGeometry(.4, .035, 6, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.copy(pos); mesh.position.y = .3;
  scene.add(mesh);
  S.effects.push({ obj: mesh, life: .6, max: .6, size, kind: 'pulse' });
}
function beam(a, b, color, life = .15) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  scene.add(line);
  S.effects.push({ obj: line, life, max: life, kind: 'beam' });
}
function updateEffects(dt) {
  for (const fx of [...S.effects]) {
    fx.life -= dt;
    const k = clamp(fx.life / fx.max, 0, 1);
    if (fx.kind === 'burst') {
      fx.vel.y -= dt * 5;
      fx.obj.position.addScaledVector(fx.vel, dt);
      fx.obj.rotation.x += dt * 5; fx.obj.rotation.y += dt * 6;
      fx.obj.material.opacity = k;
    } else if (fx.kind === 'pulse') {
      const s = 1 + (1 - k) * fx.size * 2.4;
      fx.obj.scale.setScalar(s);
      fx.obj.material.opacity = k * .8;
    } else fx.obj.material.opacity = k;
    if (fx.life <= 0) {
      scene.remove(fx.obj);
      fx.obj.geometry.dispose(); fx.obj.material.dispose();
      S.effects.splice(S.effects.indexOf(fx), 1);
    }
  }
}

function animateScene(dt) {
  const t = S.time;
  portalRing.rotation.z += dt * .8;
  coreMesh.rotation.y += dt * .5;
  coreMesh.rotation.x += dt * .18;
  coreRing.rotation.z += dt * .6;
  coreHalo.scale.setScalar(1 + Math.sin(t * 2.2) * .08);
  coreLight.intensity = 65 + Math.sin(t * 3) * 12;
  for (const p of pads) {
    p.ring.rotation.z += dt * (p.tower ? .5 : .18);
    p.disc.material.opacity = (p === pads[S.selectedPad] ? .3 : .07) + Math.sin(t * 2 + p.x) * .02;
  }
  for (const tw of S.towers) {
    tw.mesh.userData.spin.rotation.y += dt * (tw.kind === 'laser' ? 1.8 : .7);
    tw.mesh.userData.ring.rotation.z += dt * 1.2;
  }
  updateEffects(dt);
}

/* ───────────────────────── 流程控制 ───────────────────────── */

function reset() {
  for (const e of S.enemies) removeEnemy(e);
  for (const s of [...S.shots]) removeShot(s);
  for (const fx of S.effects) {
    scene.remove(fx.obj); fx.obj.geometry.dispose(); fx.obj.material.dispose();
  }
  S.effects.length = 0;
  for (const p of pads) {
    if (p.tower) {
      scene.remove(p.tower.mesh);
      dropHit(p.tower.mesh.userData.body);
      p.tower = null;
      p.ring.material.color.setHex(0x4de8ff);
    }
  }
  S.towers.length = 0;
  S.lives = 20; S.gold = 220; S.kills = 0; S.wave = 0;
  S.nextIn = 6.5; S.phase = 'prep'; S.queue = []; S.boss = false;
  S.selectedPad = -1; S.selectedKind = 'pulse'; S.auto = true;
  S.paused = false; S.speed = 1; S.aiT = 2; S.hurtT = 0;
  lastGold = -1;
  el.end.classList.add('hidden');
  buildBar(); refreshPanel();
  banner('重新部署完成', false, 1.8);
}

function gameOver(win) {
  S.phase = 'over';
  el.endTag.textContent = win ? '防御成功' : '战报';
  el.endTitle.textContent = win ? '矩阵守住了' : '核心失守';
  el.endDesc.textContent = win
    ? `你击破了 ${S.kills} 个几何体，完成全部 ${MAX_WAVE} 波防守。`
    : `坚持到第 ${S.wave} 波，击破 ${S.kills} 个几何体。调整阵列，再来一次。`;
  el.end.classList.remove('hidden');
  beep(win ? 880 : 110, .5, win ? 'sine' : 'sawtooth', .09);
}

/* ───────────────────────── 输入 ───────────────────────── */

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
renderer.domElement.addEventListener('pointerdown', e => {
  if (!S.started) return;
  renderer.domElement.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0 };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = Math.hypot(a.x - b.x, a.y - b.y);
    drag = null;
  }
});
renderer.domElement.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) cam.radius = clamp(cam.radius * pinch / d, 18, 58);
    pinch = d;
    return;
  }
  if (drag) {
    drag.moved += Math.abs(dx) + Math.abs(dy);
    cam.theta -= dx * .006;
    cam.phi = clamp(cam.phi - dy * .005, .32, 1.32);
    updateCamera();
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
      if (!pad.tower) tip(`已选中基座 · 点击面板中的阵列建造`);
      refreshPanel();
      beep(520, .05, 'sine', .03);
    } else { S.selectedPad = -1; refreshPanel(); }
  }
}
renderer.domElement.addEventListener('pointerup', pointerUp);
renderer.domElement.addEventListener('pointercancel', pointerUp);
renderer.domElement.addEventListener('wheel', e => {
  e.preventDefault();
  cam.radius = clamp(cam.radius * (e.deltaY > 0 ? 1.09 : .91), 18, 58);
  updateCamera();
}, { passive: false });
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', e => {
  if (!S.started) return;
  if (e.key >= '1' && e.key <= '4') {
    S.selectedKind = TOWER_KEYS[+e.key - 1];
    buildBar(); refreshPanel();
    tip(`已选择 <b>${TOWERS[S.selectedKind].name}</b>`);
  } else if (e.code === 'Space') { e.preventDefault(); startWave(true); }
  else if (e.key === 'p' || e.key === 'P') togglePause();
  else if (e.key === 'Tab') { e.preventDefault(); cycleSpeed(); }
  else if (e.key === 'm' || e.key === 'M') toggleSound();
  else if (e.key === 'Escape') { S.selectedPad = -1; refreshPanel(); el.help.classList.add('hidden'); }
});

function togglePause() {
  if (!S.started || S.phase === 'over') return;
  S.paused = !S.paused;
  beep(S.paused ? 260 : 520, .08, 'sine', .05);
}
function cycleSpeed() {
  S.speed = S.speed % 3 + 1;
  beep(500 + S.speed * 90, .06, 'sine', .04);
}
function toggleSound() {
  S.sound = !S.sound;
  if (S.sound) beep(720, .08, 'sine', .05);
}

el.callBtn.addEventListener('click', () => startWave(true));
el.auto.addEventListener('click', () => { S.auto = !S.auto; S.aiT = .4; tip(S.auto ? '自动指挥官已接管' : '已切换为手动指挥'); });
el.speed.addEventListener('click', cycleSpeed);
el.pause.addEventListener('click', togglePause);
el.sound.addEventListener('click', toggleSound);
el.helpBtn.addEventListener('click', () => el.help.classList.remove('hidden'));
$('closeHelp').addEventListener('click', () => el.help.classList.add('hidden'));
$('closeSel').addEventListener('click', () => { S.selectedPad = -1; refreshPanel(); });
$('startBtn').addEventListener('click', () => {
  el.intro.classList.add('hidden');
  S.started = true; S.phase = 'prep';
  banner('防御协议已启动', false, 2);
  beep(660, .16, 'sine', .07);
});
$('restartBtn').addEventListener('click', reset);

/* ───────────────────────── 主循环 ───────────────────────── */

buildBar();
refreshPanel();
updateCamera();

window.__gtd = { S, pads, camera, renderer, scene, pickPad, startWave, buildTower, upgradeTower, sellTower };

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  dt = Math.min(.05, Math.max(0, dt));
  if (S.started && !S.paused) update(dt * S.speed);
  animateScene(dt);
  updateHUD(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
