/* ============================================================
   几何矩阵 · 3D 塔防
   抽象霓虹几何：多面体阵列 / 发光晶体构造体 / 浮空六边形晶格 / 能量沟槽
   ============================================================ */
import * as THREE from './three.module.js';

const PI = Math.PI, TAU = PI * 2, SQRT3 = Math.sqrt(3);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const pick = arr => arr[(Math.random() * arr.length) | 0];
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeOutBack = t => { t = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const $ = s => document.querySelector(s);
const css = hex => '#' + hex.toString(16).padStart(6, '0');
const UP = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();

/* ------------------------------------------------------------
   存档
   ------------------------------------------------------------ */
const STORE = 'geometry-td-3d.v1';
const save = { bestWave: 0, bestKills: 0, muted: false, field: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) { /* 忽略损坏存档 */ }
function persist() { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* 隐私模式忽略 */ } }

/* ------------------------------------------------------------
   Web Audio 合成音效
   ------------------------------------------------------------ */
const Sound = {
  ctx: null, master: null, muted: !!save.muted,
  init() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.32;
    this.master.connect(this.ctx.destination);
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  setMuted(m) {
    this.muted = m; save.muted = m; persist();
    if (this.master) this.master.gain.value = m ? 0 : 0.32;
  },
  tone(f, dur = .15, vol = .25, type = 'sine', f2 = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + .05);
  },
  noise(dur = .25, vol = .25, cutoff = 1400, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay, n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const flt = this.ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = cutoff;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(flt); flt.connect(g); g.connect(this.master);
    src.start(t0);
  },
  shoot(kind) {
    if (kind === 'lance') this.tone(880, .08, .12, 'square', 300);
    else if (kind === 'mortar') { this.tone(160, .25, .3, 'triangle', 60); this.noise(.12, .12, 600); }
    else if (kind === 'resonance') { this.tone(1200, .12, .14, 'sawtooth', 1800); this.tone(1800, .1, .08, 'sine', 2400, .04); }
    else if (kind === 'laser') this.tone(300, .1, .06, 'sawtooth', 420);
  },
  hit() { this.tone(500, .05, .06, 'square', 200); },
  explode(big) { this.noise(big ? .6 : .35, big ? .5 : .3, big ? 500 : 900); this.tone(90, big ? .5 : .3, .35, 'sine', 30); },
  death() { this.tone(640, .14, .12, 'triangle', 120); this.noise(.1, .1, 2500); },
  build() { this.tone(440, .12, .2, 'triangle', 880); this.tone(880, .14, .15, 'sine', 1320, .08); },
  upgrade() { [660, 880, 1320].forEach((f, i) => this.tone(f, .16, .18, 'triangle', f * 1.5, i * .07)); },
  sell() { this.tone(600, .1, .15, 'triangle', 200); },
  leak() { this.tone(220, .35, .35, 'sawtooth', 60); this.noise(.3, .2, 400); },
  wave() { this.tone(330, .3, .2, 'triangle', 660); this.tone(495, .4, .15, 'sine', 990, .12); },
  boss() { this.tone(80, .9, .45, 'sawtooth', 40); this.noise(.8, .3, 300); },
  pulse() { this.tone(200, .3, .2, 'square', 1400); },
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, .5, .2, 'triangle', null, i * .12)); },
  lose() { [300, 240, 180, 120].forEach((f, i) => this.tone(f, .6, .25, 'sawtooth', f * .8, i * .15)); },
};

/* ------------------------------------------------------------
   阵列定义（5 类 × 3 级）
   ------------------------------------------------------------ */
const TOWERS = [
  { id: 'lance', name: '棱镜速射', short: '速射', color: 0x35e6ff, cost: 90, shape: 'octa', key: '1',
    trait: '单体速射 · 优先攻击最前方目标',
    desc: '旋转的八面体核心驱动多轨弹臂，高射速点杀。对付无装甲的集群与高速单位效率极高。',
    levels: [
      { dmg: 9, rate: 3.4, range: 3.6 },
      { dmg: 16, rate: 4.0, range: 4.0, cost: 90 },
      { dmg: 28, rate: 4.8, range: 4.5, cost: 170 },
    ] },
  { id: 'mortar', name: '裂变矩阵', short: '爆裂', color: 0xff8a3c, cost: 140, shape: 'dodeca', key: '2',
    trait: '范围爆炸 · 对护盾双倍伤害',
    desc: '十二面体反应堆抛射裂变弹，落点范围溅射。是蜂群、分裂体与护盾体的克星。',
    levels: [
      { dmg: 36, rate: .7, range: 4.2, splash: 1.4 },
      { dmg: 64, rate: .75, range: 4.6, splash: 1.75, cost: 135 },
      { dmg: 112, rate: .8, range: 5.0, splash: 2.1, cost: 250 },
    ] },
  { id: 'resonance', name: '谐振棱镜', short: '谐振', color: 0xb46bff, cost: 120, shape: 'icosa', key: '3',
    trait: '连锁闪电 · 命中减速',
    desc: '双环谐振腔释放链式电弧，在多个构造体间跳跃并施加减速。与范围伤害配合效果拔群。',
    levels: [
      { dmg: 13, rate: 1.4, range: 3.8, chain: 3, slow: .4, slowDur: 1.6 },
      { dmg: 22, rate: 1.6, range: 4.2, chain: 4, slow: .5, slowDur: 2.0, cost: 125 },
      { dmg: 38, rate: 1.8, range: 4.6, chain: 5, slow: .6, slowDur: 2.4, cost: 225 },
    ] },
  { id: 'beacon', name: '增益信标', short: '增益', color: 0x58ff9b, cost: 110, shape: 'tetra', key: '4',
    trait: '光环 · 提升邻塔攻速与伤害',
    desc: '向上的光柱为周围阵列注入谐波，提升其攻速与伤害。不攻击，但让整条防线脱胎换骨。',
    levels: [
      { range: 3.2, as: .2, dmg: .15 },
      { range: 3.5, as: .32, dmg: .25, cost: 110 },
      { range: 3.8, as: .48, dmg: .42, cost: 195 },
    ] },
  { id: 'laser', name: '相位激光', short: '激光', color: 0xff4fd8, shape: 'hex', key: '5', cost: 170,
    trait: '持续激光 · 无视装甲 · 锁定相位体',
    desc: '二十面体相位核心持续输出高能光束，无视装甲；命中相位体后使其 3 秒内无法相位闪避。',
    levels: [
      { dps: 28, range: 5.2 },
      { dps: 50, range: 5.8, cost: 180 },
      { dps: 88, range: 6.4, cost: 300 },
    ] },
];
const TOWER_BY_ID = Object.fromEntries(TOWERS.map(t => [t.id, t]));

/* ------------------------------------------------------------
   敌人定义（14 种常规 + 4 Boss），全部为多面体构造
   ------------------------------------------------------------ */
const P = (g, p, c, o = {}) => Object.assign({ g, p, c }, o);
const W = (g, p, c, o = {}) => Object.assign({ g, p, c, wire: 1 }, o);

const ENEMIES = {
  drifter: { name: '游标体', role: 'basic', shape: 'octa', color: 0xff4f7b, hp: 70, speed: 2.0, bounty: 8, dmg: 1, size: .5,
    weak: '没有特殊抗性，任意阵列都能高效处理', intro: '最基础的几何构造体，沿能量沟槽匀速前进。',
    parts: [P('octa,0.36', [0, 0, 0], 0xff4f7b, { spin: [0, 1.3, .35] }), W('octa,0.56', [0, 0, 0], 0xff9cb4, { spin: [0, -.7, 0] })] },
  helix: { name: '螺旋翼', role: 'fly', shape: 'tetra', color: 0xffd23f, hp: 60, speed: 2.6, bounty: 9, dmg: 1, size: .5, flying: 1,
    weak: '飞行：无视沟槽直线突进，减速效果减半；相位激光射程最远，最适合拦截',
    intro: '飞行构造体，越过沟槽直取核心。',
    parts: [P('tetra,0.3', [0, 0, 0], 0xffd23f, { spin: [0, 2.2, 0] }), P('tetra,0.2', [.5, 0, 0], 0xfff0a0, { spin: [0, 0, 11] }), P('tetra,0.2', [-.5, 0, 0], 0xfff0a0, { spin: [0, 0, -11] }), P('torus,0.62,0.025', [0, -.12, 0], 0xffd23f, { r: [PI / 2, 0, 0] })] },
  bastion: { name: '棱甲体', role: 'armor', shape: 'cube', color: 0x9fd8ff, hp: 150, speed: 1.5, bounty: 12, dmg: 1, size: .6, armor: 6,
    weak: '装甲 6：每发投射物被削减 6 点；相位激光无视装甲',
    intro: '外覆十二面体晶甲的重装构造体，小口径火力很难击穿。',
    parts: [P('cube,0.5', [0, 0, 0], 0x9fd8ff, { r: [.6, .8, 0], spin: [0, .35, 0] }), W('dodeca,0.72', [0, 0, 0], 0xd8f3ff, { spin: [0, -.3, 0] }), P('hex,0.18,0.1', [0, .45, 0], 0x5aa7ff, { spin: [0, 1.2, 0] }), P('hex,0.18,0.1', [0, -.45, 0], 0x5aa7ff, { spin: [0, -1.2, 0] })] },
  aegis: { name: '谐盾体', role: 'shield', shape: 'icosa', color: 0x3fe0ff, hp: 110, speed: 1.7, bounty: 13, dmg: 1, size: .55, shield: { hp: 90, regen: 25, delay: 3.5 },
    weak: '护盾 90：先吸收伤害并可再生；裂变矩阵对护盾双倍伤害',
    intro: '外层谐振护罩可持续再生，需要爆发火力一次击穿。',
    parts: [P('icosa,0.3', [0, 0, 0], 0x3fe0ff, { spin: [0, 1, 0] }), W('ico1,0.62', [0, 0, 0], 0x9df4ff, { spin: [0, .5, .3] }), P('torus,0.5,0.03', [0, 0, 0], 0x3fe0ff, { r: [PI / 2, 0, 0], spin: [1, 0, 0] })] },
  schism: { name: '裂殖体', role: 'special', shape: 'octa', color: 0xff8a3c, hp: 120, speed: 1.8, bounty: 12, dmg: 1, size: .55, split: { count: 2, scale: .7, hpMul: .4 },
    weak: '死亡分裂为两个小体；裂变矩阵的范围伤害可同时清理分体',
    intro: '两个反向旋转的八面体在死亡时会裂开。',
    parts: [P('octa,0.28', [0, .24, 0], 0xff8a3c, { spin: [0, 2, 0] }), P('octa,0.28', [0, -.24, 0], 0xffb070, { spin: [0, -2, 0] }), W('octa,0.62', [0, 0, 0], 0xffd0a0, { spin: [0, .6, 0] })] },
  regenerator: { name: '再生体', role: 'special', shape: 'dodeca', color: 0x4dffa6, hp: 160, speed: 1.6, bounty: 14, dmg: 1, size: .55, regen: 7,
    weak: '每秒回复 7 点生命；用裂变矩阵 / 相位激光的高爆发一次击穿',
    intro: '环绕的修复环让它持续再生，拖延只会更糟。',
    parts: [P('dodeca,0.36', [0, 0, 0], 0x4dffa6, { spin: [0, .5, 0] }), P('torus,0.52,0.03', [0, 0, 0], 0xbdffdc, { r: [PI / 2 + .3, 0, 0], spin: [1.4, 0, 0] }), P('tetra,0.12', [0, 0, 0], 0x4dffa6, { orbit: [.6, 1.6, 0, 0] })] },
  strobe: { name: '频闪体', role: 'special', shape: 'tetra', color: 0xfff06a, hp: 100, speed: 2.2, bounty: 14, dmg: 1, size: .5, haste: { r: 2.4, mult: 1.35 },
    weak: '加速光环：周围敌人提速 35%；谐振棱镜的减速可以抵消',
    intro: '高频闪烁的四面体，会带动周围的构造体一起加速。',
    parts: [P('tetra,0.34', [0, 0, 0], 0xfff06a, { spin: [0, 2.5, 0] }), P('tetra,0.12', [0, 0, 0], 0xfff8c0, { orbit: [.62, 3, 0, 0] }), P('tetra,0.12', [0, 0, 0], 0xfff8c0, { orbit: [.62, 3, 2.1, 0] }), P('tetra,0.12', [0, 0, 0], 0xfff8c0, { orbit: [.62, 3, 4.2, 0] }), W('torus,0.62,0.025', [0, 0, 0], 0xfff06a, { r: [PI / 2, 0, 0], spin: [0, 0, 1] })] },
  summoner: { name: '召唤体', role: 'special', shape: 'icosa', color: 0xc46bff, hp: 180, speed: 1.4, bounty: 16, dmg: 1, size: .6, summon: { type: 'drifter', interval: 6, count: 2 },
    weak: '每 6 秒召唤 2 个游标体；增益信标强化邻塔，集中火力优先击破',
    intro: '顶部六棱柱持续生成小型构造体。',
    parts: [P('icosa,0.38', [0, 0, 0], 0xc46bff, { spin: [0, .9, 0] }), P('hex,0.2,0.5', [0, .6, 0], 0xe2c2ff, { spin: [0, 1.5, 0] }), P('tetra,0.14', [0, 0, 0], 0xc46bff, { orbit: [.72, -1.2, 0, .3] }), P('tetra,0.14', [0, 0, 0], 0xc46bff, { orbit: [.72, -1.2, 2.1, .3] }), P('tetra,0.14', [0, 0, 0], 0xc46bff, { orbit: [.72, -1.2, 4.2, .3] })] },
  phaser: { name: '相位体', role: 'special', shape: 'octa', color: 0x7df9ff, hp: 130, speed: 1.9, bounty: 15, dmg: 1, size: .5, phase: { cd: 4, dur: 1.2 },
    weak: '周期性相位闪避，投射物无法命中；相位激光命中后使其 3 秒内无法相位',
    intro: '拉长的八面体在实相与虚相间切换。',
    parts: [P('octa,0.32', [0, 0, 0], 0x7df9ff, { s: [1, 1.7, 1], spin: [0, 1.8, 0] }), W('cube,0.8', [0, 0, 0], 0xc8fdff, { spin: [0, .9, .4] })] },
  refractor: { name: '折射体', role: 'special', shape: 'cube', color: 0xa6b8ff, hp: 150, speed: 1.7, bounty: 15, dmg: 1, size: .55, deflect: .35,
    weak: '35% 几率偏转单体投射物；裂变矩阵的爆炸与激光不受影响',
    intro: '高速旋转的外壳会偏转弹道。',
    parts: [P('cube,0.42', [0, 0, 0], 0xa6b8ff, { r: [PI / 4, PI / 4, 0], spin: [0, .6, 0] }), W('octa,0.9', [0, 0, 0], 0xdbe4ff, { spin: [0, 3.5, 0] })] },
  pulsar: { name: '脉冲体', role: 'special', shape: 'dodeca', color: 0xff9f1c, hp: 170, speed: 1.5, bounty: 16, dmg: 1, size: .55, pulse: { interval: 7, r: 2.8, dur: 1.6 },
    weak: '电磁脉冲使 2.8 格内阵列瘫痪 1.6 秒；相位激光可在脉冲范围外持续输出',
    intro: '双环脉冲发生器，会周期性瘫痪附近的阵列。',
    parts: [P('dodeca,0.38', [0, 0, 0], 0xff9f1c, { spin: [0, .8, 0] }), P('torus,0.62,0.03', [0, 0, 0], 0xffd08a, { r: [PI / 2, 0, 0], spin: [1.1, 0, 0] }), P('torus,0.62,0.03', [0, 0, 0], 0xffd08a, { r: [0, 0, PI / 2], spin: [0, 1.1, 0] })] },
  siphon: { name: '掠能体', role: 'fast', shape: 'tetra', color: 0xff5e3a, hp: 70, speed: 2.9, bounty: 10, dmg: 3, size: .5,
    weak: '高速冲核，撞核扣除 3 点；谐振棱镜减速 + 棱镜速射拦截',
    intro: '锥形高速体，一旦突破就是 3 点核心损伤。',
    parts: [P('cone,0.28,0.7', [0, 0, 0], 0xff5e3a, { r: [PI / 2, 0, 0] }), P('torus,0.34,0.03', [0, 0, -.15], 0xffb09a, { r: [PI / 2, 0, 0], spin: [0, 0, 5] }), P('tetra,0.1', [0, 0, 0], 0xff5e3a, { orbit: [.48, 4, 0, 0] }), P('tetra,0.1', [0, 0, 0], 0xff5e3a, { orbit: [.48, 4, PI, 0] })] },
  cluster: { name: '晶簇', role: 'swarm', shape: 'tetra', color: 0xff4fd8, hp: 36, speed: 2.5, bounty: 4, dmg: 1, size: .32,
    weak: '成群出现；裂变矩阵的范围伤害最有效',
    intro: '微小但数量庞大，单独点杀得不偿失。',
    parts: [P('tetra,0.22', [0, 0, 0], 0xff4fd8, { spin: [0, 3, 0] }), W('tetra,0.34', [0, 0, 0], 0xffb0ee, { spin: [0, -2, 0] })] },
  titan: { name: '巨构体', role: 'heavy', shape: 'dodeca', color: 0xc0ccd8, hp: 900, speed: 1.0, bounty: 40, dmg: 2, size: .9, armor: 10,
    weak: '重装甲 10；相位激光无视装甲，增益信标提升整体输出',
    intro: '缓慢推进的巨型构造体，装甲极厚。',
    parts: [P('dodeca,0.7', [0, 0, 0], 0xc0ccd8, { spin: [0, .25, 0] }), W('cube,1.05', [0, 0, 0], 0xffffff, { spin: [0, -.2, 0] }), P('cube,0.22', [0, .8, 0], 0x6f8aa8, { r: [0, PI / 4, 0] }), P('cube,0.22', [0, -.8, 0], 0x6f8aa8, { r: [0, PI / 4, 0] }), P('cube,0.22', [.8, 0, 0], 0x6f8aa8, { r: [PI / 4, 0, 0] }), P('cube,0.22', [-.8, 0, 0], 0x6f8aa8, { r: [PI / 4, 0, 0] })] },

  /* ---- Boss ---- */
  sovereign: { name: '主宰多面体', role: 'boss', shape: 'star', color: 0xff3b6b, hp: 3200, speed: .95, bounty: 150, dmg: 5, size: 1.2, boss: 1, armor: 4,
    summon: { type: 'drifter', interval: 5, count: 3 }, haste: { r: 3, mult: 1.3 }, enrage: 1,
    weak: 'Boss：周期召唤游标体，半血后狂暴加速；增益信标 + 裂变矩阵清理召唤物',
    intro: '第五波首领：旋转的多层多面体主宰。',
    parts: [P('ico1,0.85', [0, 0, 0], 0xff3b6b, { spin: [0, .6, 0] }), W('dodeca,1.3', [0, 0, 0], 0xffb0c0, { spin: [0, -.35, 0] }), P('torus,1.4,0.05', [0, 0, 0], 0xff6b90, { r: [PI / 2, 0, 0], spin: [1.2, 0, 0] }), P('torus,1.4,0.05', [0, 0, 0], 0xff6b90, { r: [0, 0, PI / 2], spin: [0, 0, -1.2] }), P('octa,0.18', [0, 0, 0], 0xffd0da, { orbit: [1.7, 1.4, 0, .3] }), P('octa,0.18', [0, 0, 0], 0xffd0da, { orbit: [1.7, 1.4, 2.1, .3] }), P('octa,0.18', [0, 0, 0], 0xffd0da, { orbit: [1.7, 1.4, 4.2, .3] })] },
  tesseract: { name: '超立方领主', role: 'boss', shape: 'star', color: 0x5ad1ff, hp: 5200, speed: 1.0, bounty: 200, dmg: 5, size: 1.2, boss: 1,
    shield: { hp: 220, regen: 40, delay: 4 }, phase: { cd: 5, dur: 1.0 }, teleport: { interval: 5, dist: 3.5 },
    weak: 'Boss：相位闪避 + 周期跃迁 + 再生护盾；相位激光锁定可阻止相位，裂变矩阵破盾',
    intro: '第十波首领：嵌套立方体，会向前跃迁。',
    parts: [P('cube,0.6', [0, 0, 0], 0x5ad1ff, { spin: [0, .7, 0] }), W('cube,1.0', [0, 0, 0], 0xc8f1ff, { r: [.6, .5, 0], spin: [0, -.9, .3] }), W('cube,1.4', [0, 0, 0], 0x7d8cff, { r: [0, .8, 0], spin: [.3, .5, 0] }), P('octa,0.18', [0, 0, 0], 0xd8f6ff, { orbit: [1.8, 1.6, 0, 0] }), P('octa,0.18', [0, 0, 0], 0xd8f6ff, { orbit: [1.8, 1.6, PI / 2, 0] }), P('octa,0.18', [0, 0, 0], 0xd8f6ff, { orbit: [1.8, 1.6, PI, 0] }), P('octa,0.18', [0, 0, 0], 0xd8f6ff, { orbit: [1.8, 1.6, PI * 1.5, 0] })] },
  citadel: { name: '棱堡核心', role: 'boss', shape: 'star', color: 0xffc93d, hp: 8200, speed: .85, bounty: 260, dmg: 5, size: 1.25, boss: 1, armor: 12, regen: 15,
    summon: { type: 'cluster', interval: 6, count: 4 }, pulse: { interval: 6, r: 3, dur: 1.5 },
    weak: 'Boss：重装甲 + 再生 + 召唤晶簇 + 脉冲；相位激光无视装甲，远距离阵列更安全',
    intro: '第十五波首领：移动棱堡，装甲与再生兼备。',
    parts: [P('hex,0.9,1.2', [0, 0, 0], 0xffc93d, { spin: [0, .4, 0] }), P('dodeca,0.7', [0, .95, 0], 0xffe9a0, { spin: [0, -.8, 0] }), P('tetra,0.3', [0, -1.0, 0], 0xffc93d, { r: [PI, 0, 0] }), P('torus,1.3,0.05', [0, 0, 0], 0xffe9a0, { r: [PI / 2, 0, 0], spin: [1, 0, 0] }), W('icosa,1.5', [0, 0, 0], 0xffffff, { spin: [0, .3, 0] })] },
  singularity: { name: '奇点巨构', role: 'boss', shape: 'star', color: 0xff4fd8, hp: 14000, speed: 1.0, bounty: 400, dmg: 8, size: 1.3, boss: 1, armor: 6, regen: 12,
    shield: { hp: 320, regen: 50, delay: 4 }, haste: { r: 3.5, mult: 1.3 }, summon: { type: 'helix', interval: 7, count: 4 }, phase: { cd: 6, dur: .8 },
    weak: '终局 Boss：护盾、相位、加速光环、召唤俱全；三级相位激光 + 增益信标是破局关键',
    intro: '最终首领：所有机制叠加的奇点构造体。',
    parts: [P('sphere,0.5', [0, 0, 0], 0xffffff, { ei: 2.2, rough: .1, coat: 1 }), P('ico1,0.8', [0, 0, 0], 0xff4fd8, { op: .55, spin: [0, 1.2, 0] }), W('octa,1.5', [0, 0, 0], 0xff8ae6, { spin: [0, -.8, 0] }), W('icosa,1.9', [0, 0, 0], 0x8a7bff, { spin: [.5, .6, 0] }), P('torus,1.6,0.05', [0, 0, 0], 0x5ad1ff, { r: [PI / 2, 0, 0], spin: [1.4, 0, 0] }), P('torus,1.6,0.05', [0, 0, 0], 0x5ad1ff, { r: [0, 0, PI / 2], spin: [0, 0, -1.4] })] },
};
const BOSS_BY_WAVE = { 5: 'sovereign', 10: 'tesseract', 15: 'citadel', 20: 'singularity' };

/* ------------------------------------------------------------
   战场（5 种风格：配色 / 沟槽布局 / 敌人配比）
   ------------------------------------------------------------ */
const ISLAND_ROWS = [[4, 8], [2, 10], [1, 11], [0, 12], [0, 12], [0, 12], [0, 12], [0, 12], [1, 11], [2, 10], [4, 8]];

const FIELDS = [
  { name: '青蓝矩阵', desc: '螺旋沟槽，均衡配比，适合熟悉机制。', bg: 0x03070f, accent: 0x1fa8ff, accent2: 0x3fe0ff, block: 0x0e1526, nebula: [0x1560ff, 0x00c8ff],
    path: [[1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3], [9, 3], [9, 4], [9, 5], [9, 6], [9, 7], [9, 8], [8, 8], [7, 8], [6, 8], [5, 8], [4, 8], [3, 8], [3, 7], [3, 6], [3, 5], [3, 4], [4, 4], [5, 4], [6, 4], [7, 4], [8, 4], [8, 5], [8, 6], [7, 6], [6, 6], [5, 6], [5, 5], [6, 5]],
    pads: [[4, 2], [6, 2], [8, 2], [2, 5], [2, 6], [2, 7], [10, 3], [10, 4], [10, 5], [10, 6], [10, 7], [4, 9], [6, 9], [8, 9], [5, 7], [6, 7], [4, 7], [7, 5], [4, 5], [4, 6], [7, 7]],
    pool: { basic: ['drifter'], fast: ['siphon'], swarm: ['cluster'], armor: ['bastion'], shield: ['aegis'], fly: ['helix'], special: ['schism', 'strobe', 'phaser', 'refractor'], heavy: ['titan'] } },
  { name: '绯红晶格', desc: '装甲与重装构造体居多，需要穿甲火力。', bg: 0x0b0307, accent: 0xff4a3c, accent2: 0xffb03c, block: 0x1a0d14, nebula: [0xff3a2a, 0xff8a3c],
    path: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2], [7, 3], [7, 4], [7, 5], [6, 5], [5, 5], [4, 5], [3, 5], [2, 5], [2, 6], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7], [7, 7], [8, 7], [9, 7], [10, 7], [10, 8], [10, 9], [9, 9], [8, 9]],
    pads: [[3, 1], [5, 1], [7, 1], [4, 3], [6, 3], [8, 3], [6, 4], [8, 4], [8, 5], [5, 6], [7, 6], [3, 6], [1, 6], [1, 5], [3, 8], [5, 8], [7, 8], [9, 8], [11, 8], [11, 7], [7, 9]],
    pool: { basic: ['drifter', 'bastion'], fast: ['siphon'], swarm: ['cluster'], armor: ['bastion', 'refractor'], shield: ['aegis', 'bastion'], fly: ['helix'], special: ['refractor', 'pulsar', 'schism'], heavy: ['titan'] } },
  { name: '翡翠谐振', desc: '再生、召唤与蜂群横行，范围伤害与减速是关键。', bg: 0x030c08, accent: 0x2dffa8, accent2: 0x5ad1ff, block: 0x0b1a14, nebula: [0x18b86a, 0x2dffa8],
    path: [[2, 8], [2, 7], [2, 6], [2, 5], [2, 4], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3], [9, 3], [10, 3], [10, 4], [10, 5], [10, 6], [10, 7], [9, 7], [8, 7], [7, 7], [6, 7], [5, 7], [4, 7], [3, 7], [3, 6], [3, 5], [4, 5], [5, 5], [6, 5]],
    pads: [[1, 7], [1, 6], [1, 5], [1, 4], [1, 3], [2, 2], [4, 2], [6, 2], [8, 2], [4, 4], [6, 4], [8, 4], [9, 5], [9, 6], [9, 4], [11, 4], [11, 5], [11, 6], [11, 7], [9, 8], [7, 8], [5, 8], [3, 8], [2, 9], [6, 6], [7, 6], [4, 6]],
    pool: { basic: ['drifter', 'regenerator'], fast: ['siphon', 'strobe'], swarm: ['cluster'], armor: ['bastion'], shield: ['aegis'], fly: ['helix', 'summoner'], special: ['regenerator', 'summoner', 'schism'], heavy: ['titan'] } },
  { name: '紫晶虚空', desc: '相位、护盾与飞行单位密集，激光锁定价值极高。', bg: 0x07040f, accent: 0xb46bff, accent2: 0xff4fd8, block: 0x140d22, nebula: [0x7a2bff, 0xff4fd8],
    path: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1], [9, 2], [9, 3], [8, 3], [7, 3], [6, 3], [5, 3], [4, 3], [3, 3], [2, 3], [2, 4], [2, 5], [3, 5], [4, 5], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5], [10, 5], [10, 6], [10, 7], [9, 7], [8, 7], [7, 7], [6, 7], [5, 7], [4, 7], [3, 7], [3, 8], [3, 9], [4, 9], [5, 9], [6, 9], [7, 9]],
    pads: [[3, 2], [5, 2], [7, 2], [8, 2], [6, 2], [4, 2], [10, 3], [10, 4], [1, 4], [1, 5], [3, 4], [5, 4], [7, 4], [9, 4], [11, 5], [11, 6], [11, 7], [9, 8], [7, 8], [5, 8], [2, 9], [4, 10], [6, 10], [8, 8], [6, 8], [4, 8]],
    pool: { basic: ['drifter', 'phaser'], fast: ['siphon'], swarm: ['cluster'], armor: ['refractor'], shield: ['aegis'], fly: ['helix', 'phaser'], special: ['phaser', 'aegis', 'helix'], heavy: ['titan'] } },
  { name: '金色奇点', desc: '环形沟槽直逼核心，加速与脉冲体频繁出没。', bg: 0x0a0803, accent: 0xffc93d, accent2: 0xff7a1c, block: 0x1a150a, nebula: [0xffa01c, 0xffd23f],
    path: [[2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3], [8, 4], [8, 5], [8, 6], [8, 7], [7, 7], [6, 7], [5, 7], [4, 7], [4, 6], [4, 5], [4, 4], [5, 4], [6, 4]],
    pads: [[3, 2], [4, 2], [5, 2], [6, 2], [7, 2], [9, 3], [9, 4], [9, 5], [9, 6], [9, 7], [8, 8], [6, 8], [4, 8], [3, 7], [3, 6], [3, 5], [3, 4], [2, 4], [1, 3], [5, 5], [7, 5], [5, 6], [6, 6], [7, 6]],
    pool: { basic: ['drifter', 'strobe'], fast: ['siphon', 'strobe'], swarm: ['cluster'], armor: ['pulsar'], shield: ['aegis'], fly: ['helix'], special: ['pulsar', 'siphon', 'refractor'], heavy: ['titan'] } },
];

/* ------------------------------------------------------------
   波次表：[角色, 数量, 间隔秒, 延迟秒]
   ------------------------------------------------------------ */
const WAVE_PLAN = [
  [['basic', 6, 1.1, 0]],
  [['basic', 8, .9, 0], ['fast', 2, 1.2, 6]],
  [['basic', 6, .8, 0], ['armor', 3, 1.6, 3], ['swarm', 6, .4, 8]],
  [['fly', 6, .9, 0], ['basic', 8, .8, 3]],
  [['boss', 1, 0, 2], ['basic', 6, 1.2, 0]],
  [['shield', 5, 1.4, 0], ['basic', 10, .6, 2], ['swarm', 8, .35, 9]],
  [['armor', 6, 1.3, 0], ['special', 4, 2, 4], ['fast', 4, .8, 10]],
  [['fly', 8, .7, 0], ['shield', 4, 1.5, 5], ['special', 3, 2.5, 8]],
  [['swarm', 20, .3, 0], ['basic', 10, .7, 2], ['armor', 4, 1.8, 10]],
  [['boss', 1, 0, 3], ['fly', 6, 1, 0], ['armor', 4, 2, 1]],
  [['armor', 8, 1.1, 0], ['shield', 6, 1.3, 3], ['special', 5, 1.6, 8]],
  [['fly', 10, .6, 0], ['fast', 8, .6, 4], ['special', 4, 2, 6]],
  [['heavy', 2, 6, 0], ['swarm', 24, .25, 2], ['shield', 6, 1.4, 8]],
  [['basic', 16, .5, 0], ['special', 8, 1.2, 3], ['armor', 6, 1.4, 6]],
  [['boss', 1, 0, 3], ['special', 6, 1.5, 0], ['shield', 8, 1, 2]],
  [['armor', 10, 1, 0], ['fly', 12, .5, 4], ['heavy', 2, 8, 2]],
  [['swarm', 30, .2, 0], ['shield', 8, 1.2, 3], ['special', 8, 1, 5]],
  [['fly', 14, .45, 0], ['armor', 10, .9, 3], ['special', 10, .9, 5], ['heavy', 2, 9, 1]],
  [['basic', 20, .4, 0], ['heavy', 3, 6, 2], ['shield', 10, 1, 4], ['special', 10, .8, 6]],
  [['boss', 1, 0, 4], ['special', 10, 1, 0], ['armor', 10, .9, 2], ['fly', 12, .5, 5]],
];
const TOTAL_WAVES = WAVE_PLAN.length;
const hpMul = w => 1 + (w - 1) * 0.12 + Math.max(0, w - 10) * 0.05;
const bountyMul = w => (1 + w * 0.025) * 0.85;

/* 地图校验（开发期自检，有问题在控制台警告） */
function neighbors(c, r) {
  return r & 1
    ? [[c + 1, r], [c - 1, r], [c + 1, r - 1], [c, r - 1], [c + 1, r + 1], [c, r + 1]]
    : [[c + 1, r], [c - 1, r], [c, r - 1], [c - 1, r - 1], [c, r + 1], [c - 1, r + 1]];
}
const inIsland = (c, r) => { const row = ISLAND_ROWS[r]; return !!row && c >= row[0] && c <= row[1]; };
(function validateMaps() {
  FIELDS.forEach(f => {
    const key = (c, r) => c + ',' + r;
    const pathSet = new Set(f.path.map(([c, r]) => key(c, r)));
    f.path.forEach(([c, r], i) => {
      if (!inIsland(c, r)) console.warn(`[地图 ${f.name}] 沟槽 ${c},${r} 不在岛上`);
      if (i && !neighbors(...f.path[i - 1]).some(([nc, nr]) => nc === c && nr === r)) console.warn(`[地图 ${f.name}] 沟槽断裂于 ${c},${r}`);
    });
    f.pads.forEach(([c, r]) => {
      if (!inIsland(c, r)) console.warn(`[地图 ${f.name}] 基座 ${c},${r} 不在岛上`);
      if (pathSet.has(key(c, r))) console.warn(`[地图 ${f.name}] 基座 ${c},${r} 与沟槽重叠`);
      if (!neighbors(c, r).some(([nc, nr]) => pathSet.has(key(nc, nr)))) console.warn(`[地图 ${f.name}] 基座 ${c},${r} 不邻接沟槽`);
    });
  });
})();

/* 六边形格 → 世界坐标（奇数行右移 0.5） */
const cellPos = (c, r, y = 0, out = new THREE.Vector3()) => out.set(SQRT3 * (c + 0.5 * (r & 1) - 6), y, 1.5 * (r - 5));
/* ------------------------------------------------------------
   渲染基础
   ------------------------------------------------------------ */
const canvas = $('#gl');
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, .1, 260);
const cam = { target: new THREE.Vector3(0, .4, 0), az: .4, el: 1.0, dist: 27, tAz: .4, tEl: 1.0, tDist: 27 };
let shake = 0;

function resize() {
  const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  particles.setScale();
}
const topbar = $('.site-topbar');
const syncTop = () => document.documentElement.style.setProperty('--game-top', (topbar ? topbar.offsetHeight : 0) + 'px');
new ResizeObserver(() => { syncTop(); resize(); }).observe(document.body);
window.addEventListener('resize', resize);

/* ---------- 纹理 / 几何 / 材质缓存 ---------- */
function makeGlowTexture(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(.2, 'rgba(255,255,255,.75)');
  grd.addColorStop(.5, 'rgba(255,255,255,.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const glowTex = makeGlowTexture();

const geoCache = new Map();
function G(name) {
  let g = geoCache.get(name);
  if (g) return g;
  const a = name.split(',');
  const k = a[0], r = parseFloat(a[1]) || 1, p = parseFloat(a[2]), q = parseFloat(a[3]);
  switch (k) {
    case 'tetra': g = new THREE.TetrahedronGeometry(r); break;
    case 'octa': g = new THREE.OctahedronGeometry(r); break;
    case 'cube': g = new THREE.BoxGeometry(r, p || r, q || r); break;
    case 'icosa': g = new THREE.IcosahedronGeometry(r, 0); break;
    case 'ico1': g = new THREE.IcosahedronGeometry(r, 1); break;
    case 'dodeca': g = new THREE.DodecahedronGeometry(r); break;
    case 'hex': g = new THREE.CylinderGeometry(r, r, p || r, 6); break;
    case 'torus': g = new THREE.TorusGeometry(r, p || .05, 8, 48); break;
    case 'sphere': g = new THREE.SphereGeometry(r, 20, 14); break;
    case 'ring': g = new THREE.RingGeometry(r, p || 1, 64); break;
    case 'cone': g = new THREE.ConeGeometry(r, p || r, 6); break;
    case 'disc': g = new THREE.CircleGeometry(r, 48); break;
    case 'cyl': g = new THREE.CylinderGeometry(r, p || r, q || r, 8); break;
    case 'plane': g = new THREE.PlaneGeometry(r, p || r); break;
    default: g = new THREE.BoxGeometry(r, r, r);
  }
  geoCache.set(name, g);
  return g;
}
const edgeCache = new Map();
function EG(geo, thresh = 20) {
  const key = geo.uuid + ':' + thresh;
  let e = edgeCache.get(key);
  if (!e) { e = new THREE.EdgesGeometry(geo, thresh); edgeCache.set(key, e); }
  return e;
}
const matCache = new Map();
function bodyMat(spec) {
  const key = `${spec.c}|${spec.e || 0}|${spec.ei ?? .7}|${spec.metal ?? .45}|${spec.rough ?? .25}|${spec.coat ?? .7}|${spec.op ?? 1}`;
  if (!spec.own) { const m = matCache.get(key); if (m) return m; }
  const m = new THREE.MeshPhysicalMaterial({
    color: spec.c, emissive: spec.e || spec.c, emissiveIntensity: spec.ei ?? .7,
    metalness: spec.metal ?? .45, roughness: spec.rough ?? .25,
    clearcoat: spec.coat ?? .7, clearcoatRoughness: .18,
    transparent: spec.op !== undefined && spec.op < 1, opacity: spec.op ?? 1,
    flatShading: true, envMapIntensity: .7,
  });
  if (!spec.own) matCache.set(key, m);
  return m;
}
const edgeMatCache = new Map();
function edgeMat(color, opacity = .9) {
  const key = color + '|' + opacity;
  let m = edgeMatCache.get(key);
  if (!m) { m = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false }); edgeMatCache.set(key, m); }
  return m;
}
const pickMat = new THREE.MeshBasicMaterial({ visible: false });

/* ---------- 多面体部件构造 ---------- */
function newGroup() { const g = new THREE.Group(); g.userData.anim = []; return g; }
function setAnim(obj, spec, parent) {
  const a = {};
  if (spec.spin) a.spin = spec.spin;
  if (spec.orbit) { a.orbit = spec.orbit; }
  if (spec.bob) { a.bob = spec.bob; a.baseY = obj.position.y; }
  if (spec.pulse) { a.pulse = spec.pulse; a.baseScale = obj.scale.x; }
  if (a.spin || a.orbit || a.bob || a.pulse) { obj.userData.anim = a; parent.userData.anim && parent.userData.anim.push(obj); }
}
function place(obj, spec) {
  if (spec.p) obj.position.set(spec.p[0], spec.p[1], spec.p[2]);
  if (spec.r) obj.rotation.set(spec.r[0], spec.r[1], spec.r[2]);
  if (spec.s) obj.scale.set(spec.s[0], spec.s[1], spec.s[2]);
}
/** 实体多面体 + 发光描边 */
function solid(parent, spec) {
  const geo = G(spec.g);
  const mesh = new THREE.Mesh(geo, bodyMat(spec));
  place(mesh, spec);
  mesh.castShadow = spec.shadow !== false;
  if (spec.edge !== 0) mesh.add(new THREE.LineSegments(EG(geo, spec.et ?? 20), edgeMat(spec.edge || 0xffffff, spec.eo ?? .85)));
  parent.add(mesh);
  setAnim(mesh, spec, parent);
  return mesh;
}
/** 纯线框多面体 */
function wire(parent, spec) {
  const geo = G(spec.g);
  const l = new THREE.LineSegments(EG(geo, spec.et ?? 20), edgeMat(spec.c, spec.eo ?? .95));
  place(l, spec);
  parent.add(l);
  setAnim(l, spec, parent);
  return l;
}
function buildParts(parent, parts) {
  const out = [];
  for (const spec of parts) out.push(spec.wire ? wire(parent, spec) : solid(parent, spec));
  return out;
}
function animateGroup(g, t, dt, k = 1) {
  const arr = g.userData.anim;
  if (!arr) return;
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i], a = o.userData.anim;
    if (a.spin) { o.rotation.x += a.spin[0] * dt * k; o.rotation.y += a.spin[1] * dt * k; o.rotation.z += a.spin[2] * dt * k; }
    if (a.orbit) { const ang = t * a.orbit[1] + a.orbit[2]; o.position.set(Math.cos(ang) * a.orbit[0], a.orbit[3] || 0, Math.sin(ang) * a.orbit[0]); }
    if (a.bob) o.position.y = a.baseY + Math.sin(t * a.bob[1] + (a.bob[2] || 0)) * a.bob[0];
    if (a.pulse) o.scale.setScalar(a.baseScale * (1 + Math.sin(t * a.pulse[0]) * a.pulse[1]));
  }
}
/** 加色光晕 sprite */
function halo(parent, color, size, opacity = .5, y = 0) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(size, size, 1); s.position.y = y; s.renderOrder = 12;
  parent.add(s);
  return s;
}
const tmpColor = new THREE.Color();

/* ------------------------------------------------------------
   特效池：粒子 / 碎片 / 冲击环 / 闪光 / 电弧 / 飘字
   ------------------------------------------------------------ */
class Particles {
  constructor(max) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.baseA = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const g = this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol); g.setAttribute('aSize', this.aSize); g.setAttribute('aAlpha', this.aAlpha);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: glowTex }, uScale: { value: 600 } },
      vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aAlpha; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){ vC = aColor; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uTex; varying vec3 vC; varying float vA;
        void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vC * (0.6 + t.rgb), t.a * vA); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Points(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
    scene.add(this.mesh);
  }
  setScale() { this.mat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * PI / 360)); }
  spawn(x, y, z, vx, vy, vz, life, size, color, alpha = 1, drag = 1.5, grav = 0) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.life[i] = this.maxLife[i] = life; this.size[i] = size; this.alpha[i] = this.baseA[i] = alpha; this.drag[i] = drag; this.grav[i] = grav;
  }
  kill(i) {
    const j = --this.n, i3 = i * 3, j3 = j * 3;
    if (i === j) return;
    for (let k = 0; k < 3; k++) { this.pos[i3 + k] = this.pos[j3 + k]; this.vel[i3 + k] = this.vel[j3 + k]; this.col[i3 + k] = this.col[j3 + k]; }
    this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.size[i] = this.size[j]; this.alpha[i] = this.alpha[j]; this.baseA[i] = this.baseA[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
  }
  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); n--; i--; continue; }
      const i3 = i * 3, dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3 + 1] -= this.grav[i] * dt;
      this.vel[i3] *= dr; this.vel[i3 + 1] *= dr; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const u = this.life[i] / this.maxLife[i];
      this.alpha[i] = this.baseA[i] * u;
      this.size[i] *= 1 - 0.5 * dt / this.maxLife[i];
    }
    this.geo.setDrawRange(0, n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = true;
  }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}
const particles = new Particles(6000);

function burst(p, color, count, speed, size, life, o = {}) {
  tmpColor.set(color);
  const up = o.up || 0, drag = o.drag ?? 1.6, grav = o.grav ?? 0, alpha = o.alpha ?? 1, spread = o.spread ?? 1;
  for (let i = 0; i < count; i++) {
    const th = Math.random() * TAU, ph = Math.acos(rand(-1, 1)), s = speed * rand(.3, 1);
    particles.spawn(p.x + rand(-spread, spread) * .1, p.y + rand(-spread, spread) * .1, p.z + rand(-spread, spread) * .1,
      Math.sin(ph) * Math.cos(th) * s, Math.cos(ph) * s + up, Math.sin(ph) * Math.sin(th) * s,
      life * rand(.5, 1.1), size * rand(.6, 1.4), tmpColor, alpha, drag, grav);
  }
}

/** 碎片（四面体 / 八面体）实例池 */
class ShardPool {
  constructor(geo, count) {
    this.count = count; this.cursor = 0;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.items = Array.from({ length: count }, () => ({ life: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, rvx: 0, rvy: 0, rvz: 0, s: 1 }));
    tmpM.makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, tmpM);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    scene.add(this.mesh);
  }
  spawn(p, color, vel, scale, life) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.count;
    const it = this.items[i];
    it.life = it.max = life; it.px = p.x; it.py = p.y; it.pz = p.z;
    it.vx = vel.x; it.vy = vel.y; it.vz = vel.z; it.s = scale;
    it.rx = rand(TAU); it.ry = rand(TAU); it.rz = rand(TAU); it.rvx = rand(-6, 6); it.rvy = rand(-6, 6); it.rvz = rand(-6, 6);
    tmpColor.set(color);
    this.mesh.setColorAt(i, tmpColor);
    this.dirtyColor = true;
  }
  update(dt) {
    const m = this.mesh;
    for (let i = 0; i < this.count; i++) {
      const it = this.items[i];
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { tmpM.makeScale(0, 0, 0); m.setMatrixAt(i, tmpM); continue; }
      it.vy -= 9 * dt;
      it.px += it.vx * dt; it.py += it.vy * dt; it.pz += it.vz * dt;
      if (it.py < .08) { it.py = .08; it.vy = -it.vy * .35; it.vx *= .6; it.vz *= .6; it.rvx *= .5; it.rvy *= .5; }
      it.rx += it.rvx * dt; it.ry += it.rvy * dt; it.rz += it.rvz * dt;
      const u = it.life / it.max, s = it.s * Math.min(1, u * 2.5);
      tmpE.set(it.rx, it.ry, it.rz); tmpQ.setFromEuler(tmpE);
      tmpM.compose(tmpV.set(it.px, it.py, it.pz), tmpQ, tmpV2.set(s, s, s));
      m.setMatrixAt(i, tmpM);
    }
    m.instanceMatrix.needsUpdate = true;
    if (this.dirtyColor) { m.instanceColor.needsUpdate = true; this.dirtyColor = false; }
  }
  clear() { this.items.forEach(it => it.life = 0); tmpM.makeScale(0, 0, 0); for (let i = 0; i < this.count; i++) this.mesh.setMatrixAt(i, tmpM); this.mesh.instanceMatrix.needsUpdate = true; }
}
const shardsT = new ShardPool(G('tetra,0.16'), 220);
const shardsO = new ShardPool(G('octa,0.13'), 160);
function shatter(p, color, count, power, scale = 1) {
  for (let i = 0; i < count; i++) {
    const th = Math.random() * TAU, ph = rand(.2, 1.3), s = power * rand(.35, 1);
    const v = tmpV2.set(Math.sin(ph) * Math.cos(th) * s, Math.cos(ph) * s + power * .3, Math.sin(ph) * Math.sin(th) * s);
    (i & 1 ? shardsT : shardsO).spawn(p, color, v, scale * rand(.7, 1.4), rand(1.2, 2.4));
  }
}

/** 冲击环 */
class RingPool {
  constructor(count) {
    this.items = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(G('ring,0.82,1'), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -PI / 2; m.visible = false; m.renderOrder = 15;
      scene.add(m);
      this.items.push({ m, life: 0, max: 1, r0: 0, r1: 1, op: 1, vertical: false });
    }
    this.cursor = 0;
  }
  spawn(p, color, r0, r1, dur, opacity = .9, vertical = false) {
    const it = this.items[this.cursor]; this.cursor = (this.cursor + 1) % this.items.length;
    it.life = it.max = dur; it.r0 = r0; it.r1 = r1; it.op = opacity; it.vertical = vertical;
    it.m.position.copy(p); it.m.visible = true; it.m.material.color.set(color); it.m.material.opacity = opacity;
    it.m.rotation.set(vertical ? 0 : -PI / 2, 0, 0);
    it.m.scale.setScalar(r0);
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.m.visible = false; continue; }
      const u = 1 - it.life / it.max, r = lerp(it.r0, it.r1, easeOut(u));
      it.m.scale.setScalar(r);
      it.m.material.opacity = it.op * (1 - u);
    }
  }
  clear() { this.items.forEach(it => { it.life = 0; it.m.visible = false; }); }
}
const rings = new RingPool(24);

/** 闪光（炮口 / 爆炸光球） */
class FlashPool {
  constructor(count) {
    this.items = [];
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.visible = false; s.renderOrder = 16;
      scene.add(s);
      this.items.push({ s, life: 0, max: 1, size: 1, grow: 1, op: 1 });
    }
    this.cursor = 0;
  }
  spawn(p, color, size, dur, grow = 1.6, opacity = 1) {
    const it = this.items[this.cursor]; this.cursor = (this.cursor + 1) % this.items.length;
    it.life = it.max = dur; it.size = size; it.grow = grow; it.op = opacity;
    it.s.position.copy(p); it.s.visible = true; it.s.material.color.set(color); it.s.material.opacity = opacity; it.s.scale.setScalar(size);
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.s.visible = false; continue; }
      const u = 1 - it.life / it.max;
      it.s.scale.setScalar(it.size * lerp(1, it.grow, u));
      it.s.material.opacity = it.op * (1 - u) * (1 - u);
    }
  }
  clear() { this.items.forEach(it => { it.life = 0; it.s.visible = false; }); }
}
const flashes = new FlashPool(48);

/** 链式电弧 */
class BoltPool {
  constructor(count, maxPts) {
    this.items = [];
    for (let i = 0; i < count; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxPts * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setDrawRange(0, 0);
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      l.visible = false; l.frustumCulled = false; l.renderOrder = 18;
      scene.add(l);
      this.items.push({ l, life: 0, max: .22 });
    }
    this.maxPts = maxPts; this.cursor = 0;
  }
  spawn(pts, color) {
    const it = this.items[this.cursor]; this.cursor = (this.cursor + 1) % this.items.length;
    const arr = it.l.geometry.attributes.position.array;
    let n = 0;
    for (let i = 0; i < pts.length - 1 && n < this.maxPts - 8; i++) {
      const a = pts[i], b = pts[i + 1];
      const sub = 5;
      for (let k = 0; k <= sub && n < this.maxPts; k++) {
        const u = k / sub, j = (k === 0 || k === sub) ? 0 : .22;
        arr[n * 3] = lerp(a.x, b.x, u) + rand(-j, j); arr[n * 3 + 1] = lerp(a.y, b.y, u) + rand(-j, j); arr[n * 3 + 2] = lerp(a.z, b.z, u) + rand(-j, j);
        n++;
      }
    }
    it.l.geometry.setDrawRange(0, n);
    it.l.geometry.attributes.position.needsUpdate = true;
    it.l.material.color.set(color); it.l.material.opacity = 1; it.l.visible = true;
    it.life = it.max;
    // 电弧火花
    tmpColor.set(color);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      particles.spawn(p.x, p.y, p.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), .35, .22, tmpColor, .9, 2, 0);
    }
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.l.visible = false; continue; }
      it.l.material.opacity = it.life / it.max;
    }
  }
  clear() { this.items.forEach(it => { it.life = 0; it.l.visible = false; }); }
}
const bolts = new BoltPool(14, 160);

/** DOM 飘字 */
const floats = {
  el: $('#floats'), pool: [],
  spawn(p, text, cls = '') {
    let f = this.pool.find(x => x.life <= 0);
    if (!f) {
      if (this.pool.length >= 40) return;
      const d = document.createElement('div'); d.className = 'ft'; this.el.appendChild(d);
      f = { d, life: 0, pos: new THREE.Vector3(), off: rand(-20, 20) }; this.pool.push(f);
    }
    f.d.textContent = text; f.d.className = 'ft ' + cls; f.life = f.max = 1.1; f.pos.copy(p); f.off = rand(-22, 22);
    f.d.style.opacity = 1;
  },
  update(dt) {
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const f of this.pool) {
      if (f.life <= 0) { if (f.d.style.opacity !== '0') f.d.style.opacity = 0; continue; }
      f.life -= dt;
      const u = 1 - f.life / f.max;
      tmpV.copy(f.pos).project(camera);
      f.d.style.transform = `translate(${((tmpV.x * .5 + .5) * w + f.off).toFixed(1)}px, ${((-tmpV.y * .5 + .5) * h - 30 - u * 46).toFixed(1)}px)`;
      f.d.style.opacity = String(clamp(f.life / f.max * 1.6, 0, 1));
    }
  },
  clear() { this.pool.forEach(f => { f.life = 0; f.d.style.opacity = 0; }); },
};
/* ------------------------------------------------------------
   全局灯光 / 星空 / 环境
   ------------------------------------------------------------ */
const own = m => { m.userData.own = true; return m; };
const hemi = new THREE.HemisphereLight(0x7fa6ff, 0x05070c, .7);
scene.add(hemi);
const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
keyLight.position.set(10, 24, 8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
Object.assign(keyLight.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 2, far: 70 });
keyLight.shadow.bias = -0.0005; keyLight.shadow.normalBias = .03;
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x1fa8ff, 2.0);
rimLight.position.set(-14, 9, -12);
scene.add(rimLight);
const roamA = new THREE.PointLight(0x1fa8ff, 40, 18, 2), roamB = new THREE.PointLight(0x3fe0ff, 35, 18, 2);
scene.add(roamA, roamB);

(function stars() {
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const th = Math.random() * TAU, ph = Math.acos(rand(-.35, 1)), r = rand(60, 120);
    pos[i * 3] = Math.sin(ph) * Math.cos(th) * r; pos[i * 3 + 1] = Math.cos(ph) * r; pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ size: 1.1, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xdcebff, fog: false });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = -1;
  scene.add(p);
})();

function makeEnv(def) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#0b1a3a'); grd.addColorStop(.42, '#070b18'); grd.addColorStop(.5, css(def.accent)); grd.addColorStop(.56, '#06080f'); grd.addColorStop(1, '#020308');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 6; i++) {
    const x = rand(0, 256), y = rand(10, 60), r = rand(18, 40);
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    const col = i % 2 ? def.accent2 : def.accent;
    rg.addColorStop(0, css(col)); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = .9; g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromEquirectangular(tex);
  pm.dispose(); tex.dispose();
  envRT = rt;
  return rt.texture;
}

const h2 = (x, y) => { let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/* ------------------------------------------------------------
   战场搭建
   ------------------------------------------------------------ */
const fieldGroup = new THREE.Group();
scene.add(fieldGroup);
let field = null, envRT = null;

function clearField() {
  fieldGroup.traverse(o => {
    if (o.material && o.material.userData.own) o.material.dispose();
    if (o.geometry && o.geometry.userData.own) o.geometry.dispose();
  });
  fieldGroup.clear();
  if (envRT) { envRT.dispose(); envRT = null; }
  scene.environment = null;
  field = null;
}

function buildField(idx) {
  clearField();
  const def = FIELDS[idx];
  scene.background = new THREE.Color(def.bg);
  scene.fog = new THREE.FogExp2(def.bg, .013);
  scene.environment = makeEnv(def);
  rimLight.color.set(def.accent); roamA.color.set(def.accent); roamB.color.set(def.accent2);

  /* 星云 */
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, color: def.nebula[i % 2], transparent: true, opacity: rand(.22, .38), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    const th = rand(TAU), r = rand(55, 80);
    s.position.set(Math.cos(th) * r, rand(6, 40), Math.sin(th) * r);
    const sc = rand(45, 90); s.scale.set(sc, sc, 1); s.renderOrder = -1;
    fieldGroup.add(s);
  }
  /* 地平线辉光：岛下方的巨大柔光，增强浮空纵深 */
  const horizon = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, color: def.accent, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
  horizon.position.set(0, -26, -6); horizon.scale.set(90, 60, 1); horizon.renderOrder = -2;
  fieldGroup.add(horizon);

  /* 浮空六边形平台（实例化） */
  const cells = [];
  ISLAND_ROWS.forEach(([c0, c1], r) => { for (let c = c0; c <= c1; c++) cells.push([c, r]); });
  const key = (c, r) => c + ',' + r;
  const pathSet = new Set(def.path.map(([c, r]) => key(c, r)));
  const blockGeo = new THREE.CylinderGeometry(.93, .93, 1, 6); blockGeo.userData.own = true;
  const blockMat = own(new THREE.MeshStandardMaterial({ color: new THREE.Color(def.block).multiplyScalar(1.5), metalness: .5, roughness: .38, flatShading: true, envMapIntensity: .9 }));
  const blocks = new THREE.InstancedMesh(blockGeo, blockMat, cells.length);
  blocks.receiveShadow = true; blocks.castShadow = true;
  const underMat = own(new THREE.MeshBasicMaterial({ color: new THREE.Color(def.accent).multiplyScalar(.5) }));
  const unders = new THREE.InstancedMesh(blockGeo, underMat, cells.length);
  const plateGeo = new THREE.CylinderGeometry(.72, .72, .05, 6); plateGeo.userData.own = true;
  const plateMat = own(new THREE.MeshStandardMaterial({ color: 0x06080f, emissive: def.accent, emissiveIntensity: .16, roughness: .35, metalness: .3 }));
  const plates = new THREE.InstancedMesh(plateGeo, plateMat, def.path.length);
  const depthOf = new Map();
  const outline = [];
  let pi = 0;
  tmpQ.identity();
  cells.forEach(([c, r], i) => {
    const p = cellPos(c, r);
    const isPath = pathSet.has(key(c, r));
    const rim = neighbors(c, r).filter(([nc, nr]) => inIsland(nc, nr)).length < 6;
    const depth = isPath ? .9 : rim ? 1.6 + h2(c, r) * 1.2 : .8 + h2(c, r) * .5;
    depthOf.set(key(c, r), depth);
    tmpM.compose(tmpV.set(p.x, -depth / 2, p.z), tmpQ, tmpV2.set(1, depth, 1)); blocks.setMatrixAt(i, tmpM);
    blocks.setColorAt(i, tmpColor.set(def.block).multiplyScalar(.8 + h2(c + 7, r + 3) * .4));
    tmpM.compose(tmpV.set(p.x, -.16, p.z), tmpQ, tmpV2.set(1, .04, 1)); unders.setMatrixAt(i, tmpM);
    if (isPath) { tmpM.compose(tmpV.set(p.x, .025, p.z), tmpQ, tmpV2.set(1, 1, 1)); plates.setMatrixAt(pi++, tmpM); }
    neighbors(c, r).forEach(([nc, nr]) => {
      if (inIsland(nc, nr)) return;
      const np = cellPos(nc, nr);
      const ang = Math.atan2(np.x - p.x, np.z - p.z);
      const k = ((Math.round(ang / (PI / 3) - .5) % 6) + 6) % 6;
      const a0 = k * PI / 3, a1 = (k + 1) * PI / 3;
      const x0 = p.x + .93 * Math.sin(a0), z0 = p.z + .93 * Math.cos(a0), x1 = p.x + .93 * Math.sin(a1), z1 = p.z + .93 * Math.cos(a1);
      outline.push(x0, .01, z0, x1, .01, z1, x0, -depth, z0, x1, -depth, z1, x0, .01, z0, x0, -depth, z0);
    });
  });
  blocks.instanceColor.needsUpdate = true;
  const og = new THREE.BufferGeometry(); og.userData.own = true;
  og.setAttribute('position', new THREE.BufferAttribute(new Float32Array(outline), 3));
  const ol = new THREE.LineSegments(og, own(new THREE.LineBasicMaterial({ color: def.accent2, transparent: true, opacity: .75, toneMapped: false })));
  fieldGroup.add(blocks, unders, plates, ol);

  /* 底部龙骨 + 底光 */
  const keelGeo = new THREE.ConeGeometry(5.2, 6, 6); keelGeo.userData.own = true;
  const keel = new THREE.Mesh(keelGeo, own(new THREE.MeshStandardMaterial({ color: def.block, metalness: .6, roughness: .4, flatShading: true })));
  keel.rotation.x = PI; keel.position.y = -3.6; keel.scale.set(1.25, 1, 1);
  keel.add(new THREE.LineSegments(EG(keelGeo), edgeMat(def.accent, .45)));
  fieldGroup.add(keel);
  const underLight = new THREE.PointLight(def.accent, 30, 16, 2);
  underLight.position.y = -3;
  fieldGroup.add(underLight);

  /* 能量沟槽：曲线 + 管 + 流光 */
  const start = cellPos(...def.path[0]), second = cellPos(...def.path[1]);
  const dir = tmpV.copy(start).sub(second).setY(0).normalize();
  const portalPos = start.clone().addScaledVector(dir, 1.8).setY(.9);
  const corePos = cellPos(...def.path[def.path.length - 1]);
  const curvePts = [portalPos.clone(), ...def.path.map(([c, r]) => cellPos(c, r, .1)), corePos.clone().setY(.1)];
  const curve = new THREE.CatmullRomCurve3(curvePts, false, 'catmullrom', .5);
  const length = curve.getLength();
  const tubeGeo = new THREE.TubeGeometry(curve, 260, .16, 6, false); tubeGeo.userData.own = true;
  const tube = new THREE.Mesh(tubeGeo, own(new THREE.MeshBasicMaterial({ color: def.accent2, toneMapped: false })));
  const glowGeo = new THREE.TubeGeometry(curve, 200, .4, 6, false); glowGeo.userData.own = true;
  const tubeGlow = new THREE.Mesh(glowGeo, own(new THREE.MeshBasicMaterial({ color: def.accent, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false })));
  tubeGlow.renderOrder = 4;
  fieldGroup.add(tubeGlow, tube);
  const dotMat = own(new THREE.SpriteMaterial({ map: glowTex, color: def.accent2, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
  const dots = [];
  for (let i = 0; i < 36; i++) { const s = new THREE.Sprite(dotMat); s.scale.setScalar(.6); s.renderOrder = 6; fieldGroup.add(s); dots.push(s); }
  const samples = [];
  for (let i = 0; i < 64; i++) samples.push(curve.getPointAt(i / 63));

  /* 传送门 */
  const portal = newGroup();
  portal.position.copy(portalPos);
  portal.lookAt(second.x, .9, second.z);
  solid(portal, { g: 'torus,1.15,0.1', c: 0x0d1424, e: def.accent2, ei: 1.4, metal: .6, rough: .3, edge: def.accent2, eo: .9 });
  const portalRing = solid(portal, { g: 'torus,0.78,0.05', c: def.accent, ei: 1.8, edge: 0, own: 1 });
  const disc = new THREE.Mesh(G('disc,1.0'), own(new THREE.MeshBasicMaterial({ color: def.accent, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
  disc.position.z = -.03; portal.add(disc);
  const vortex = newGroup(); vortex.rotation.x = PI / 2; portal.add(vortex);
  for (let i = 0; i < 10; i++) solid(vortex, { g: 'tetra,0.1', c: def.accent2, ei: 2, edge: 0, shadow: false, orbit: [1.15, 1.4, i * TAU / 10, 0] });
  const vn = 140, vpos = new Float32Array(vn * 3);
  const vgeo = new THREE.BufferGeometry(); vgeo.userData.own = true;
  vgeo.setAttribute('position', new THREE.BufferAttribute(vpos, 3).setUsage(THREE.DynamicDrawUsage));
  const vortexPts = new THREE.Points(vgeo, own(new THREE.PointsMaterial({ size: .17, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: def.accent2 })));
  vortexPts.frustumCulled = false; portal.add(vortexPts);
  const portalLight = new THREE.PointLight(def.accent2, 35, 10, 2);
  portalLight.position.z = .8; portal.add(portalLight);
  halo(portal, def.accent, 4.5, .35);
  fieldGroup.add(portal);

  /* 核心：多层旋转晶体 */
  const core = newGroup();
  core.position.copy(corePos);
  solid(core, { g: 'hex,0.95,0.45', p: [0, .22, 0], c: 0x0d1424, e: def.accent, ei: .15, metal: .7, rough: .3, edge: def.accent, eo: .6 });
  const coreRing = solid(core, { g: 'torus,0.8,0.04', p: [0, .46, 0], r: [PI / 2, 0, 0], c: def.accent2, ei: 1.5, edge: 0, own: 1 });
  const crystal = solid(core, { g: 'icosa,0.55', p: [0, 1.35, 0], c: 0xffffff, e: def.accent2, ei: 1.5, metal: .1, rough: .15, coat: 1, edge: 0xffffff, eo: .7, spin: [0, .8, 0], own: 1 });
  solid(core, { g: 'torus,1.0,0.045', p: [0, 1.35, 0], r: [PI / 2 + .45, 0, 0], c: def.accent2, ei: 1.2, edge: 0, spin: [0, 1.2, 0] });
  solid(core, { g: 'torus,1.25,0.04', p: [0, 1.35, 0], r: [PI / 2 - .5, 0, PI / 3], c: def.accent, ei: 1.0, edge: 0, spin: [0, -.8, 0] });
  wire(core, { g: 'octa,1.4', p: [0, 1.35, 0], c: def.accent2, spin: [0, -.6, .2] });
  for (let i = 0; i < 6; i++) solid(core, { g: 'octa,0.11', c: 0xffffff, e: def.accent2, ei: 2.2, edge: 0, shadow: false, orbit: [1.6, .9, i * TAU / 6, 1.35] });
  const beamGeo = new THREE.CylinderGeometry(.14, .5, 4.5, 6, 1, true); beamGeo.userData.own = true;
  const coreBeam = new THREE.Mesh(beamGeo, own(new THREE.MeshBasicMaterial({ color: def.accent2, transparent: true, opacity: .09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
  coreBeam.position.y = 3.3; core.add(coreBeam);
  halo(core, def.accent2, 3.8, .5, 1.35);
  const coreLight = new THREE.PointLight(def.accent2, 50, 14, 2);
  coreLight.position.y = 1.8; core.add(coreLight);
  fieldGroup.add(core);

  /* 基座 */
  const pads = [];
  def.pads.forEach(([c, r], i) => {
    const pos = cellPos(c, r);
    const g = newGroup(); g.position.copy(pos);
    solid(g, { g: 'hex,0.56,0.3', p: [0, .14, 0], c: 0x0c1220, e: def.accent, ei: .1, metal: .75, rough: .32, edge: def.accent, eo: .55 });
    const ring = solid(g, { g: 'torus,0.44,0.03', p: [0, .3, 0], r: [PI / 2, 0, 0], c: def.accent, ei: .9, edge: 0, shadow: false, own: 1 });
    const socket = solid(g, { g: 'octa,0.16', p: [0, .58, 0], c: def.accent2, ei: .9, edge: 0xffffff, eo: .6, shadow: false, spin: [0, 2.2, 0], bob: [.08, 2.2, 0] });
    const pick = new THREE.Mesh(new THREE.CylinderGeometry(.85, .85, 1.8, 6), pickMat);
    pick.position.y = .7; pick.visible = false; g.add(pick);
    const pad = { id: i, pos, group: g, ring, socket, pick, tower: null, hover: 0 };
    pick.userData.pad = pad;
    fieldGroup.add(g);
    pads.push(pad);
  });

  /* 周边浮空碎片 */
  for (let i = 0; i < 18; i++) {
    const th = i / 18 * TAU + rand(.3), r = rand(13, 18), s = rand(.25, .75);
    const geo = i % 3 ? 'hex,1,1' : 'tetra,1';
    const m = solid(fieldGroup, { g: geo, c: def.block, e: def.accent, ei: .12, metal: .6, rough: .4, edge: def.accent, eo: .35, spin: [rand(-.3, .3), rand(-.4, .4), rand(-.3, .3)], bob: [rand(.2, .5), rand(.4, .9), rand(TAU)], shadow: false });
    m.position.set(Math.cos(th) * r, rand(-7.5, -2.5), Math.sin(th) * r);
    m.scale.set(s, s * rand(.5, 1.2), s);
  }

  field = { def, idx, curve, length, samples, portalPos, corePos, pads, dots, portal, portalRing, disc, vpos, vgeo, vortexPts, core, coreRing, crystal, coreLight, coreBeam, underLight, flyLen: portalPos.distanceTo(corePos) };
  state.fieldIdx = idx;
  return field;
}

/* 环境动画（传送门涡流 / 核心旋转 / 流光 / 游走灯） */
function ambient(dt, t) {
  if (!field) return;
  animateGroup(field.portal, t, dt);
  animateGroup(field.core, t, dt);
  fieldGroup.children.forEach(o => { if (o.userData.anim && o.userData.anim.length && o !== field.portal && o !== field.core) animateGroup(o, t, dt); });
  field.portalRing.material.emissiveIntensity = 1.6 + Math.sin(t * 3) * .5;
  field.disc.material.opacity = .2 + Math.sin(t * 2.3) * .08;
  field.portal.rotation.z = Math.sin(t * .5) * .08;
  const pulse = .5 + .5 * Math.sin(t * 2.2);
  field.coreLight.intensity = 40 + pulse * 30;
  field.crystal.material.emissiveIntensity = 1.3 + pulse * .9;
  field.coreRing.material.emissiveIntensity = 1.2 + pulse * .8;
  field.coreBeam.material.opacity = .06 + pulse * .05;
  const vp = field.vpos;
  for (let i = 0; i < 140; i++) {
    const f = i / 140;
    const ang = t * 1.8 + f * TAU * 4;
    const rad = .25 + .95 * ((f * 7 + t * .22) % 1);
    vp[i * 3] = Math.cos(ang) * rad; vp[i * 3 + 1] = Math.sin(ang) * rad; vp[i * 3 + 2] = Math.sin(t * 3 + i) * .08;
  }
  field.vgeo.attributes.position.needsUpdate = true;
  field.dots.forEach((s, i) => {
    const u = (t * .1 + i / field.dots.length) % 1;
    field.curve.getPointAt(u, s.position); s.position.y += .15;
    const tw = .5 + .5 * Math.sin(t * 4 + i);
    s.scale.setScalar(.35 + tw * .45);
  });
  roamA.position.set(Math.cos(t * .35) * 9, 4.5 + Math.sin(t * .7), Math.sin(t * .35) * 9);
  roamB.position.set(Math.cos(-t * .27 + 2) * 11, 5.5 + Math.cos(t * .5), Math.sin(-t * .27 + 2) * 11);
  roamA.intensity = 30 + 15 * Math.sin(t * 1.3); roamB.intensity = 28 + 14 * Math.cos(t * 1.1);
  keyLight.position.set(Math.cos(t * .08) * 18, 24, Math.sin(t * .08) * 14 + 6);
  // 环境尘埃
  if (Math.random() < .75) {
    tmpColor.set(field.def.accent2);
    particles.spawn(rand(-11, 11), rand(0, 4), rand(-8, 8), rand(-.1, .1), rand(.12, .4), rand(-.1, .1), rand(2.5, 4.5), .14 + Math.random() * .1, tmpColor, .3, 0, 0);
  }
  if (Math.random() < .3) {
    tmpColor.set(field.def.accent);
    const th = rand(TAU);
    particles.spawn(Math.cos(th) * rand(10, 13), rand(-5, -1), Math.sin(th) * rand(7, 9.5), 0, rand(.3, .7), 0, rand(2, 3.5), .2, tmpColor, .35, 0, 0);
  }
}
/* ------------------------------------------------------------
   游戏状态
   ------------------------------------------------------------ */
const state = {
  phase: 'menu', wave: 0, coreHp: 20, coreMax: 20, energy: 260, kills: 0, speed: 1, paused: false, auto: true,
  time: 0, countdown: 25, countdownMax: 25, waveClock: 0, queue: [], waveTotal: 0, nextComp: [], seen: new Set(),
  fieldIdx: 0, selectedPad: null, buildSel: null, hoverPad: null, auraT: 0, hasteT: 0, over: false,
};
const towers = [], enemies = [];
const tmpV3 = new THREE.Vector3(), tmpV4 = new THREE.Vector3();
const distXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/* 射程环 / 预览幽灵 */
const rangeGroup = new THREE.Group(); rangeGroup.visible = false; rangeGroup.renderOrder = 14; scene.add(rangeGroup);
const rangeRing = new THREE.Mesh(G('ring,0.965,1'), own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
const rangeDisc = new THREE.Mesh(G('disc,1'), own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
rangeRing.rotation.x = rangeDisc.rotation.x = -PI / 2; rangeRing.position.y = rangeDisc.position.y = .14;
rangeGroup.add(rangeRing, rangeDisc);
const ghost = newGroup(); ghost.visible = false; scene.add(ghost);
const ghostHex = wire(ghost, { g: 'hex,0.56,0.3', p: [0, .14, 0], c: 0xffffff, eo: .6 });
const ghostCore = wire(ghost, { g: 'octa,0.4', p: [0, .9, 0], c: 0xffffff, spin: [0, 2, 0] });
function showRange(pos, range, color) {
  rangeGroup.visible = true;
  rangeGroup.position.set(pos.x, 0, pos.z);
  rangeGroup.scale.setScalar(range);
  rangeRing.material.color.set(color); rangeDisc.material.color.set(color);
}
function hideRange() { rangeGroup.visible = false; }
function showGhost(pad, color) {
  ghost.visible = true; ghost.position.copy(pad.pos);
  ghostHex.material.color.set(color); ghostCore.material.color.set(color);
}
// 线框材质是共享缓存的，幽灵需要独立材质
ghostHex.material = own(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .7, toneMapped: false }));
ghostCore.material = own(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, toneMapped: false }));

/* ------------------------------------------------------------
   阵列：模型
   ------------------------------------------------------------ */
function buildTowerModel(tw) {
  const def = tw.def, lvl = tw.lvl, c = def.color, k = 1 + lvl * .12;
  const g = newGroup(); // 作为基座组的子节点，局部坐标即基座中心
  solid(g, { g: 'hex,0.56,0.3', p: [0, .14, 0], c: 0x0c1220, e: c, ei: .15, metal: .75, rough: .3, edge: c, eo: .85 });
  const ring = solid(g, { g: 'torus,0.5,0.028', p: [0, .31, 0], r: [PI / 2, 0, 0], c, ei: 1.2, edge: 0, shadow: false, own: 1 });
  if (lvl >= 1) solid(g, { g: 'hex,0.42,0.16', p: [0, .38, 0], c: 0x111a2c, e: c, ei: .2, metal: .7, rough: .3, edge: c, eo: .6 });
  if (lvl >= 2) solid(g, { g: 'hex,0.3,0.14', p: [0, .51, 0], c: 0x111a2c, e: c, ei: .25, metal: .7, rough: .3, edge: c, eo: .6 });
  const baseY = .31 + lvl * .13;
  const head = newGroup(); head.position.y = baseY; head.rotation.order = 'YXZ'; g.add(head);
  const muzzle = new THREE.Object3D();
  const parts = {};
  switch (def.id) {
    case 'lance': {
      solid(head, { g: `octa,${(.26 * k).toFixed(3)}`, p: [0, .5, 0], c: c, ei: 1.0, metal: .2, rough: .2, coat: 1, edge: 0xffffff, eo: .5, spin: [0, 2.8, 0] });
      const armG = parts.arms = newGroup(); armG.position.y = .5; head.add(armG);
      solid(armG, { g: `torus,${(.44 * k).toFixed(3)},0.02`, r: [PI / 2, 0, 0], c, ei: .8, edge: 0, shadow: false });
      const n = 2 + lvl;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU;
        solid(armG, { g: 'tetra,0.14', p: [Math.cos(a) * .44 * k, 0, Math.sin(a) * .44 * k], c: 0x0e1424, e: c, ei: 1.8, metal: .5, rough: .3, edge: c, eo: .9, r: [0, -a, 0] });
      }
      muzzle.position.set(.44 * k, 0, 0); armG.add(muzzle);
      if (lvl >= 1) wire(head, { g: 'octa,0.5', p: [0, .5, 0], c, spin: [0, -1.3, 0] });
      if (lvl >= 2) wire(head, { g: 'icosa,0.64', p: [0, .5, 0], c, spin: [.4, 1, 0] });
      break;
    }
    case 'mortar': {
      solid(head, { g: `dodeca,${(.4 * k).toFixed(3)}`, p: [0, .45, 0], c: 0x1a1f2c, e: c, ei: .9, metal: .55, rough: .3, edge: c, eo: .95, spin: [0, .5, 0] });
      const bg = parts.barrel = newGroup(); bg.position.y = .5; bg.rotation.x = -.55; head.add(bg);
      solid(bg, { g: `hex,${(.2 * k).toFixed(3)},0.6`, p: [0, 0, .3], r: [PI / 2, 0, 0], c: 0x0e1424, e: c, ei: .3, metal: .7, rough: .3, edge: c, eo: .85 });
      solid(bg, { g: `torus,${(.2 * k).toFixed(3)},0.035`, p: [0, 0, .62], c, ei: 1.5, edge: 0 });
      muzzle.position.set(0, 0, .66); bg.add(muzzle);
      if (lvl >= 1) solid(head, { g: `torus,${(.58 * k).toFixed(3)},0.035`, p: [0, .45, 0], r: [PI / 2 + .3, 0, 0], c, ei: 1.1, edge: 0, spin: [0, 1.1, 0] });
      if (lvl >= 2) wire(head, { g: `dodeca,${(.74 * k).toFixed(3)}`, p: [0, .45, 0], c, spin: [0, -.4, 0] });
      break;
    }
    case 'resonance': {
      solid(head, { g: 'octa,0.28', p: [0, .75, 0], s: [1, 2.3, 1], c: 0xe6dcff, e: c, ei: 1.3, metal: .15, rough: .12, coat: 1, edge: 0xffffff, eo: .45, spin: [0, .9, 0] });
      for (let j = 0; j <= lvl; j++) solid(head, { g: `torus,${((.46 + j * .1) * k).toFixed(3)},0.03`, p: [0, .75, 0], r: [PI / 2 + .45, 0, j * PI / 3], c, ei: 1.2, edge: 0, spin: [0, (j % 2 ? -1.3 : 1.3) - j * .2, 0] });
      muzzle.position.set(0, 1.35, 0); head.add(muzzle);
      if (lvl >= 2) wire(head, { g: 'icosa,0.72', p: [0, .75, 0], c, spin: [.3, -.8, 0] });
      break;
    }
    case 'beacon': {
      solid(head, { g: `cone,${(.34 * k).toFixed(3)},0.45`, p: [0, .22, 0], c: 0x0e1424, e: c, ei: .45, metal: .7, rough: .3, edge: c, eo: .9 });
      const pillarGeo = new THREE.CylinderGeometry(.07, .34, 3.8, 6, 1, true); pillarGeo.userData.own = true;
      const pillar = new THREE.Mesh(pillarGeo, own(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .13 + lvl * .03, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      pillar.position.y = 2.3; head.add(pillar); parts.pillar = pillar;
      wire(head, { g: 'icosa,0.26', p: [0, 1.0, 0], c, spin: [0, 1.5, 0], bob: [.1, 2, 0] });
      solid(head, { g: 'octa,0.1', p: [0, 1.0, 0], c: 0xffffff, e: c, ei: 2.5, edge: 0, bob: [.1, 2, 0], spin: [0, -3, 0] });
      const n = 2 + lvl * 2;
      for (let i = 0; i < n; i++) solid(head, { g: 'tetra,0.09', c, ei: 2, edge: 0, shadow: false, orbit: [.55 + lvl * .06, 1.6, i * TAU / n, .55] });
      muzzle.position.set(0, 1, 0); head.add(muzzle);
      break;
    }
    case 'laser': {
      solid(head, { g: `icosa,${(.28 * k).toFixed(3)}`, p: [0, .5, 0], c: c, ei: 1.0, metal: .2, rough: .2, coat: 1, edge: 0xffffff, eo: .6, spin: [0, 1.4, 0] });
      const len = .8 + lvl * .18, n = lvl >= 1 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const x = n === 2 ? (i ? .15 : -.15) : 0;
        solid(head, { g: `hex,0.08,${len.toFixed(3)}`, p: [x, .5, .3 + len / 2], r: [PI / 2, 0, 0], c: 0x0e1424, e: c, ei: .35, metal: .7, rough: .3, edge: c, eo: .85 });
        solid(head, { g: 'octa,0.13', p: [x, .5, .3 + len + .06], c, ei: 2, edge: 0 });
      }
      muzzle.position.set(0, .5, .3 + len + .12); head.add(muzzle);
      if (lvl >= 2) wire(head, { g: 'icosa,0.52', p: [0, .5, 0], c, spin: [0, -1.1, 0] });
      const beamGeo = new THREE.CylinderGeometry(.05, .05, 1, 6, 1, true); beamGeo.userData.own = true;
      const beam = new THREE.Mesh(beamGeo, own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })));
      const beamGlow = new THREE.Mesh(beamGeo, own(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false })));
      beam.visible = beamGlow.visible = false; beam.renderOrder = 17; beamGlow.renderOrder = 16;
      scene.add(beam, beamGlow); parts.beam = beam; parts.beamGlow = beamGlow;
      break;
    }
  }
  const hl = halo(g, c, (def.id === 'beacon' ? 2.4 : 1.5) + lvl * .4, .35, baseY + .5);
  return { group: g, head, muzzle, ring, halo: hl, parts };
}

/* ------------------------------------------------------------
   阵列：逻辑
   ------------------------------------------------------------ */
const towerStats = tw => tw.def.levels[tw.lvl];
function manualAction() {
  if (state.auto) { state.auto = false; syncAutoBtn(); tip('已接管指挥权 · AI 指挥关闭（可重新开启）', 3); }
}
function buildTower(pad, def, byAI = false) {
  if (pad.tower || state.energy < def.cost || state.phase === 'over' || state.phase === 'won') return false;
  if (!byAI) manualAction();
  state.energy -= def.cost;
  const tw = { def, lvl: 0, pad, invested: def.cost, cd: rand(.2, .6), buffAS: 0, buffDmg: 0, stunT: 0, target: null, anim: 0, flashT: 0, laserAcc: 0, laserT: 0, pulseT: .3, model: null };
  tw.model = buildTowerModel(tw);
  tw.model.group.scale.setScalar(.05);
  pad.group.add(tw.model.group);
  pad.socket.visible = false; pad.tower = tw;
  towers.push(tw);
  const p = tmpV4.copy(pad.pos); p.y = .4;
  rings.spawn(p, def.color, .3, 1.6, .6, .8); rings.spawn(p, 0xffffff, .1, 1, .35, .6, true);
  burst(p, def.color, 30, 3.5, .3, .7, { up: 2.5 });
  shatter(p, def.color, 6, 2.5, .6);
  flashes.spawn(p, def.color, 1.4, .3);
  shake += .08;
  Sound.build();
  if (state.selectedPad === pad) renderPadPanel();
  return true;
}
function disposeTowerModel(tw) {
  const m = tw.model;
  tw.pad.group.remove(m.group);
  m.group.traverse(o => {
    if (o.isSprite) o.material.dispose();
    else if (o.material && o.material.userData.own) o.material.dispose();
    if (o.geometry && o.geometry.userData.own) o.geometry.dispose();
  });
  if (m.parts.beam) {
    scene.remove(m.parts.beam, m.parts.beamGlow);
    m.parts.beam.material.dispose(); m.parts.beamGlow.material.dispose(); m.parts.beam.geometry.dispose();
  }
}
function upgradeTower(tw, byAI = false) {
  if (tw.lvl >= 2) return false;
  const cost = tw.def.levels[tw.lvl + 1].cost;
  if (state.energy < cost) return false;
  if (!byAI) manualAction();
  state.energy -= cost; tw.invested += cost; tw.lvl++;
  disposeTowerModel(tw);
  tw.model = buildTowerModel(tw); tw.model.group.scale.setScalar(.6); tw.anim = .35;
  tw.pad.group.add(tw.model.group);
  const p = tmpV4.copy(tw.pad.pos); p.y = .6;
  rings.spawn(p, tw.def.color, .3, 2, .6, .9); rings.spawn(p, 0xffffff, .1, 1.4, .4, .7, true);
  burst(p, 0xffffff, 24, 3, .26, .6, { up: 3 });
  burst(p, tw.def.color, 20, 2, .3, .8, { up: 2 });
  shatter(p, tw.def.color, 6, 3, .7);
  flashes.spawn(p, tw.def.color, 1.8, .35);
  Sound.upgrade();
  if (state.selectedPad === tw.pad) renderPadPanel();
  return true;
}
function sellTower(tw, byAI = false) {
  if (!byAI) manualAction();
  const refund = Math.round(tw.invested * .6);
  state.energy += refund;
  const p = tmpV4.copy(tw.pad.pos); p.y = .6;
  disposeTowerModel(tw);
  tw.pad.tower = null; tw.pad.socket.visible = true;
  towers.splice(towers.indexOf(tw), 1);
  shatter(p, tw.def.color, 12, 3.5, .8);
  burst(p, tw.def.color, 24, 3, .3, .6, { up: 2 });
  rings.spawn(p, 0xff8a3c, .2, 1.3, .45, .7);
  floats.spawn(p, '+' + refund, '');
  Sound.sell();
  if (state.selectedPad === tw.pad) renderPadPanel();
}
function updateAuras() {
  for (const t of towers) { t.buffAS = 0; t.buffDmg = 0; }
  const beacons = towers.filter(t => t.def.id === 'beacon');
  if (!beacons.length) return;
  for (const t of towers) {
    if (t.def.id === 'beacon') continue;
    for (const b of beacons) {
      const st = towerStats(b);
      if (distXZ(t.pad.pos, b.pad.pos) <= st.range) { t.buffAS = Math.min(.7, t.buffAS + st.as); t.buffDmg = Math.min(.8, t.buffDmg + st.dmg); }
    }
  }
}
function acquire(tw, range, cluster = false, splash = 0) {
  let best = null, bs = -1;
  const px = tw.pad.pos.x, pz = tw.pad.pos.z;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.pos.x - px, e.pos.z - pz);
    if (d > range + e.def.size) continue;
    let s = e.t;
    if (cluster) { let n = 0; for (const o of enemies) if (o.alive && o.pos.distanceTo(e.pos) <= splash + o.def.size) n++; s = n * 1000 + e.t; }
    if (s > bs) { bs = s; best = e; }
  }
  return best;
}
function aim(head, tw, e, pitch) {
  const dx = e.pos.x - tw.pad.pos.x, dz = e.pos.z - tw.pad.pos.z;
  head.rotation.y = Math.atan2(dx, dz);
  if (pitch) {
    const dy = e.pos.y - (tw.pad.pos.y + head.position.y + .5);
    head.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
  }
}
function hideBeam(tw) {
  const b = tw.model.parts.beam; if (!b) return;
  b.visible = tw.model.parts.beamGlow.visible = false;
}
function updateTower(tw, dt) {
  const m = tw.model, def = tw.def;
  if (tw.anim < 1) { tw.anim = Math.min(1, tw.anim + dt * 2.4); m.group.scale.setScalar(Math.max(.05, easeOutBack(tw.anim))); }
  animateGroup(m.group, state.time, dt);
  const st = towerStats(tw);
  if (def.id === 'beacon') {
    tw.pulseT -= dt;
    if (tw.pulseT <= 0) { tw.pulseT = 1.4; rings.spawn(tmpV4.copy(tw.pad.pos).setY(.4), def.color, .3, st.range, 1.3, .28); }
    m.ring.material.emissiveIntensity = 1.2 + Math.sin(state.time * 3) * .5;
    if (m.parts.pillar) m.parts.pillar.rotation.y += dt * .5;
    return;
  }
  if (tw.stunT > 0) {
    tw.stunT -= dt; m.ring.material.emissiveIntensity = .12; hideBeam(tw);
    if (tw.stunT <= 0) { m.muzzle.getWorldPosition(tmpV4); flashes.spawn(tmpV4, 0xffffff, 1.2, .25); }
    return;
  }
  if (tw.flashT > 0) tw.flashT -= dt;
  m.ring.material.emissiveIntensity = .9 + (tw.flashT > 0 ? 1.6 : 0) + tw.buffAS * 1.5;
  tw.cd -= dt;
  const rate = st.rate * (1 + tw.buffAS);
  if (def.id === 'laser') {
    let e = tw.target;
    if (!e || !e.alive || distXZ(e.pos, tw.pad.pos) > st.range + e.def.size) e = tw.target = acquire(tw, st.range);
    if (e) { aim(m.head, tw, e, true); fireLaser(tw, e, dt); } else hideBeam(tw);
    return;
  }
  const e = acquire(tw, st.range, def.id === 'mortar', st.splash || 0);
  if (e) {
    aim(m.head, tw, e, false);
    if (tw.cd <= 0) { tw.cd = 1 / rate; tw.flashT = .1; fire(tw, e, st); }
  }
  if (m.parts.arms) m.parts.arms.rotation.y += dt * (4 + (tw.flashT > 0 ? 10 : 0));
}
function fire(tw, e, st) {
  const c = tw.def.color, dmg = st.dmg * (1 + tw.buffDmg);
  const mp = tw.model.muzzle.getWorldPosition(tmpV4).clone();
  switch (tw.def.id) {
    case 'lance':
      spawnBolt(mp, e, dmg, c); flashes.spawn(mp, c, .55, .1); Sound.shoot('lance');
      break;
    case 'mortar': {
      const ft = Math.hypot(e.pos.x - mp.x, e.pos.z - mp.z) / 9 + .35;
      const tp = tmpV.copy(e.pos).addScaledVector(e.vel, ft); tp.y = .1;
      spawnShell(mp, tp, dmg, st.splash, c); flashes.spawn(mp, c, 1, .16); Sound.shoot('mortar'); shake += .04;
      break;
    }
    case 'resonance': {
      const chain = [e]; let cur = e;
      for (let i = 1; i < st.chain; i++) {
        let bst = null, bd = 5.8;
        for (const o of enemies) { if (!o.alive || chain.includes(o)) continue; const d = o.pos.distanceToSquared(cur.pos); if (d < bd) { bd = d; bst = o; } }
        if (!bst) break; chain.push(bst); cur = bst;
      }
      const pts = [mp, ...chain.map(o => o.pos.clone().setY(o.pos.y + .1))];
      bolts.spawn(pts, c);
      chain.forEach((o, i) => {
        const dealt = damageEnemy(o, dmg * Math.pow(.85, i), 'energy');
        if (dealt > 0) {
          if (o.alive) { o.slowT = Math.max(o.slowT, st.slowDur * (o.def.flying ? .5 : 1)); o.slowAmt = Math.max(o.slowAmt, st.slow); }
          flashes.spawn(o.pos, c, .7, .16);
        }
      });
      flashes.spawn(mp, 0xffffff, .6, .12);
      Sound.shoot('resonance');
      break;
    }
  }
}
function fireLaser(tw, e, dt) {
  const st = towerStats(tw), m = tw.model;
  const mp = m.muzzle.getWorldPosition(tmpV);
  const tp = tmpV2.copy(e.pos); tp.y += .05;
  const d = tmpV3.copy(tp).sub(mp); const len = Math.max(.01, d.length()); d.normalize();
  const beam = m.parts.beam, glow = m.parts.beamGlow;
  beam.visible = glow.visible = true;
  beam.position.copy(mp).addScaledVector(d, len / 2);
  beam.quaternion.setFromUnitVectors(UP, d);
  const wob = 1 + Math.sin(state.time * 40) * .35;
  beam.scale.set(wob, len, wob);
  glow.position.copy(beam.position); glow.quaternion.copy(beam.quaternion);
  glow.scale.set(3.6 + wob, len, 3.6 + wob);
  if (e.def.phase) { e.lockT = 3; if (e.phaseT > 0) { e.phaseT = 0; e.body.visible = true; } }
  tw.laserAcc += st.dps * (1 + tw.buffDmg) * dt;
  tw.laserT -= dt;
  if (tw.laserT <= 0) {
    tw.laserT = .1;
    damageEnemy(e, tw.laserAcc, 'laser'); tw.laserAcc = 0;
    if (Math.random() < .35) Sound.shoot('laser');
  }
  if (Math.random() < .6) flashes.spawn(tp, 0xffffff, .4, .12);
  burst(tp, tw.def.color, 1, 2.5, .16, .25, { drag: 3 });
}
/* ------------------------------------------------------------
   弹道
   ------------------------------------------------------------ */
class ProjectilePool {
  constructor(geo, color, count, kind) {
    this.kind = kind; this.items = []; this.cursor = 0;
    const mat = own(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      if (kind === 'bolt') mesh.scale.set(.55, .55, 2.2);
      mesh.visible = false;
      halo(mesh, color, kind === 'bolt' ? .8 : 1.1, .9);
      scene.add(mesh);
      this.items.push({ mesh, on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, target: null, dmg: 0, splash: 0, color, trail: 0, start: new THREE.Vector3(), end: new THREE.Vector3(), t: 0, dur: 1, h: 1 });
    }
  }
  get() {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[(this.cursor + i) % this.items.length];
      if (!it.on) { this.cursor = (this.cursor + i + 1) % this.items.length; it.on = true; it.mesh.visible = true; return it; }
    }
    return null;
  }
  clear() { this.items.forEach(it => { it.on = false; it.mesh.visible = false; }); }
}
const boltPool = new ProjectilePool(G('octa,0.14'), TOWER_BY_ID.lance.color, 70, 'bolt');
const shellPool = new ProjectilePool(G('sphere,0.2'), TOWER_BY_ID.mortar.color, 40, 'shell');
function spawnBolt(from, target, dmg, color) {
  const it = boltPool.get(); if (!it) return;
  it.pos.copy(from); it.target = target; it.dmg = dmg; it.life = 2.2; it.trail = 0;
  it.vel.copy(target.pos).sub(from).normalize().multiplyScalar(18);
  it.mesh.position.copy(from);
}
function spawnShell(from, to, dmg, splash, color) {
  const it = shellPool.get(); if (!it) return;
  it.start.copy(from); it.end.copy(to); it.t = 0; it.dmg = dmg; it.splash = splash;
  it.dur = Math.hypot(to.x - from.x, to.z - from.z) / 9 + .35;
  it.h = 1.6 + it.dur * 1.2; it.trail = 0;
  it.mesh.position.copy(from);
}
const expV = new THREE.Vector3();
function explode(p, dmg, splash, color) {
  expV.copy(p); expV.y = Math.max(.15, expV.y);
  rings.spawn(expV, color, .2, splash, .5, .9);
  rings.spawn(expV, 0xffffff, .1, splash * .6, .3, .7);
  flashes.spawn(expV, color, 1.3 + splash * .4, .3, 2.2);
  burst(expV, color, 36, 4.5 + splash, .32, .7, { up: 1.5, grav: 2 });
  burst(expV, 0xffffff, 10, 2, .2, .3);
  shatter(expV, color, 8, 4 + splash, .8);
  shake += .12 + splash * .08;
  Sound.explode(false);
  for (const e of [...enemies]) if (e.alive && e.pos.distanceTo(expV) <= splash + e.def.size) damageEnemy(e, dmg, 'blast');
}
function updateProjectiles(dt) {
  for (const it of boltPool.items) {
    if (!it.on) continue;
    it.life -= dt;
    const tg = it.target;
    if (tg && tg.alive) it.vel.copy(tg.pos).sub(it.pos).normalize().multiplyScalar(18);
    it.pos.addScaledVector(it.vel, dt);
    it.mesh.position.copy(it.pos);
    if (tg && tg.alive) it.mesh.lookAt(tg.pos);
    it.trail -= dt;
    if (it.trail <= 0) { it.trail = .02; tmpColor.set(it.color); particles.spawn(it.pos.x, it.pos.y, it.pos.z, rand(-.4, .4), rand(-.4, .4), rand(-.4, .4), .32, .28, tmpColor, .9, 3, 0); }
    if (tg && tg.alive && it.pos.distanceTo(tg.pos) < tg.def.size + .35) {
      if (tg.def.deflect && Math.random() < tg.def.deflect) {
        flashes.spawn(it.pos, 0xa6b8ff, 1, .2); burst(it.pos, 0xa6b8ff, 8, 3, .2, .35); Sound.hit();
      } else {
        damageEnemy(tg, it.dmg, 'kinetic');
        burst(it.pos, it.color, 6, 3, .2, .35); Sound.hit();
      }
      it.on = false; it.mesh.visible = false; continue;
    }
    if (it.life <= 0) { it.on = false; it.mesh.visible = false; }
  }
  for (const it of shellPool.items) {
    if (!it.on) continue;
    it.t += dt / it.dur;
    const u = Math.min(1, it.t);
    it.pos.lerpVectors(it.start, it.end, u); it.pos.y += Math.sin(PI * u) * it.h;
    it.mesh.position.copy(it.pos);
    it.mesh.rotation.x += dt * 6; it.mesh.rotation.y += dt * 4;
    it.trail -= dt;
    if (it.trail <= 0) { it.trail = .03; tmpColor.set(it.color); particles.spawn(it.pos.x, it.pos.y, it.pos.z, rand(-.3, .3), rand(-.3, .3), rand(-.3, .3), .4, .3, tmpColor, .9, 3, 0); }
    if (u >= 1) { explode(it.end, it.dmg, it.splash, it.color); it.on = false; it.mesh.visible = false; }
  }
}
/* ------------------------------------------------------------
   敌人：生成 / 机制 / 受击 / 死亡
   ------------------------------------------------------------ */
function spawnEnemy(type, t0 = 0, o = {}) {
  const def = ENEMIES[type];
  const group = newGroup(), body = newGroup();
  group.add(body);
  buildParts(body, def.parts);
  const hl = halo(group, def.color, def.size * 2.8, .42);
  const sc = o.scale || 1;
  group.scale.setScalar(sc);
  scene.add(group);
  const e = {
    type, def, group, body, hl, alive: true, scale: sc, mini: !!o.mini,
    hp: def.hp * hpMul(state.wave) * (o.hpMul || 1), speed: def.speed * (1 + (state.wave - 1) * .012),
    t: t0, side: rand(-.3, .3), wig: rand(TAU), pos: new THREE.Vector3(), vel: new THREE.Vector3(),
    slowT: 0, slowAmt: 0, phaseT: 0, phaseCd: def.phase ? def.phase.cd * rand(.6, 1) : 0, lockT: 0,
    summonCd: def.summon ? def.summon.interval * .6 : 0, pulseCd: def.pulse ? def.pulse.interval * .7 : 0, tpCd: def.teleport ? def.teleport.interval * .8 : 0,
    shield: 0, maxShield: 0, shieldT: 0, hasteMult: 1, enraged: false, flash: 0, bar: null, tpFx: false,
  };
  e.maxHp = e.hp;
  if (def.shield) e.maxShield = e.shield = def.shield.hp * hpMul(state.wave);
  enemies.push(e);
  if (!o.mini && !state.seen.has(type)) {
    state.seen.add(type);
    tip(`<b>新敌人 · ${def.name}</b>　${def.intro}<br><span class="weak">弱点：${def.weak}</span>`, 7.5);
  }
  if (def.boss && !o.mini) {
    Sound.boss(); shake += .6;
    tip(`<b>Boss 来袭 · ${def.name}</b>　${def.intro}<br><span class="weak">弱点：${def.weak}</span>`, 8);
    rings.spawn(field.portalPos, def.color, .3, 5, 1, .8, true);
    burst(field.portalPos, def.color, 60, 6, .4, 1);
  }
  return e;
}
function placeEnemy(e, dt) {
  const def = e.def, f = field;
  const prev = tmpV.copy(e.pos);
  if (def.flying) {
    tmpV2.lerpVectors(f.portalPos, f.corePos, e.t);
    tmpV2.y = 2.6 + Math.sin(e.t * 14 + e.wig) * .3;
    tmpV3.copy(f.corePos).sub(f.portalPos).setY(0).normalize();
    tmpV2.x += -tmpV3.z * Math.sin(e.t * 6 + e.wig) * .9;
    tmpV2.z += tmpV3.x * Math.sin(e.t * 6 + e.wig) * .9;
  } else {
    f.curve.getPointAt(e.t, tmpV2);
    f.curve.getTangentAt(e.t, tmpV3);
    tmpV2.x += -tmpV3.z * e.side; tmpV2.z += tmpV3.x * e.side;
    tmpV2.y = .45 + def.size * .9 + Math.sin(state.time * 3 + e.wig) * .12;
  }
  e.pos.copy(tmpV2);
  if (dt > 0) e.vel.copy(e.pos).sub(prev).divideScalar(dt);
  e.group.position.copy(e.pos);
  if (e.vel.lengthSq() > 1e-6) e.body.lookAt(tmpV3.copy(e.pos).add(e.vel));
}
function updateEnemy(e, dt) {
  const def = e.def;
  if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowAmt = 0; }
  if (e.lockT > 0) e.lockT -= dt;
  if (e.flash > 0) e.flash -= dt;
  if (e.shield < e.maxShield) { e.shieldT -= dt; if (e.shieldT <= 0) e.shield = Math.min(e.maxShield, e.shield + def.shield.regen * dt); }
  if (def.regen && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + def.regen * dt * (1 + state.wave * .04));
  if (def.phase) {
    if (e.phaseT > 0) {
      e.phaseT -= dt;
      e.body.visible = Math.sin(state.time * 45) > -.4;
      if (e.phaseT <= 0) { e.body.visible = true; burst(e.pos, def.color, 10, 2, .25, .4); }
    } else {
      e.phaseCd -= dt;
      if (e.phaseCd <= 0 && e.lockT <= 0) {
        e.phaseT = def.phase.dur; e.phaseCd = def.phase.cd;
        burst(e.pos, 0xffffff, 14, 2.5, .25, .5);
        rings.spawn(e.pos, def.color, .2, 1.6, .4, .7, true);
        Sound.pulse();
      }
    }
  }
  if (def.summon && e.t < .92) {
    e.summonCd -= dt;
    if (e.summonCd <= 0) {
      e.summonCd = def.summon.interval;
      for (let i = 0; i < def.summon.count; i++) { const s = spawnEnemy(def.summon.type, Math.max(0, e.t - .012 * i), { scale: .8, hpMul: .7, mini: true }); s.side = e.side + rand(-.5, .5); placeEnemy(s, 0); }
      burst(e.pos, def.color, 20, 3, .3, .6);
      flashes.spawn(e.pos, def.color, 1.6, .3);
    }
  }
  if (def.pulse) {
    e.pulseCd -= dt;
    if (e.pulseCd <= 0) {
      e.pulseCd = def.pulse.interval;
      rings.spawn(tmpV4.copy(e.pos).setY(.15), def.color, .2, def.pulse.r, .6, .85);
      rings.spawn(tmpV4, 0xffffff, .1, def.pulse.r * .7, .4, .5);
      flashes.spawn(e.pos, def.color, 1.8, .3);
      Sound.pulse();
      for (const tw of towers) {
        if (tw.def.id === 'beacon') continue;
        if (distXZ(tw.pad.pos, e.pos) <= def.pulse.r) { tw.stunT = def.pulse.dur; burst(tw.model.muzzle.getWorldPosition(tmpV4), 0xff9f1c, 8, 2, .2, .4); }
      }
    }
  }
  if (def.teleport) {
    e.tpCd -= dt;
    if (e.tpCd <= 0) { e.tpCd = def.teleport.interval; burst(e.pos, def.color, 24, 3, .3, .5); flashes.spawn(e.pos, def.color, 2.2, .3); e.t = Math.min(.97, e.t + def.teleport.dist / field.length); e.tpFx = true; }
  }
  if (def.enrage && !e.enraged && e.hp < e.maxHp * .5) {
    e.enraged = true; e.hl.material.opacity = .9;
    rings.spawn(e.pos, def.color, .3, 4, .8, .9, true);
    tip(`<b>${def.name} 进入狂暴</b>　移动速度大幅提升！`, 3.5);
    Sound.boss(); shake += .4;
  }
  const spd = e.speed * e.hasteMult * (e.enraged ? 1.5 : 1) * (e.slowT > 0 ? 1 - e.slowAmt : 1);
  e.t += spd * dt / (def.flying ? field.flyLen : field.length);
  if (e.t >= 1) { coreHit(e); return; }
  placeEnemy(e, dt);
  if (e.tpFx) { e.tpFx = false; burst(e.pos, def.color, 24, 3, .3, .5); flashes.spawn(e.pos, 0xffffff, 2, .3); }
  animateGroup(e.body, state.time, dt, e.enraged ? 2 : 1);
  e.group.scale.setScalar(e.scale * (1 + (e.flash > 0 ? .18 * e.flash / .12 : 0)));
  e.hl.material.opacity = (e.phaseT > 0 ? .9 : .42) * (1 + .25 * Math.sin(state.time * 5 + e.wig));
  updateBar(e);
}
/** 伤害：返回实际造成的伤害（0 = 未命中 / 被吸收） */
function damageEnemy(e, amount, type) {
  if (!e.alive) return 0;
  if (e.phaseT > 0 && type !== 'laser') return 0;
  let dmg = amount;
  if (e.def.armor && type !== 'laser' && type !== 'energy') dmg = Math.max(amount * .15, dmg - e.def.armor * (type === 'blast' ? .5 : 1));
  if (e.shield > 0) {
    const absorb = Math.min(e.shield, dmg * (type === 'blast' ? 2 : 1));
    e.shield -= absorb; e.shieldT = e.def.shield.delay; dmg = Math.max(0, dmg - absorb);
    if (Math.random() < .5) burst(e.pos, 0x3fe0ff, 3, 2.5, .18, .3);
    if (e.shield <= 0) { rings.spawn(e.pos, 0x3fe0ff, .3, 1.8, .45, .8, true); burst(e.pos, 0x3fe0ff, 18, 3.5, .25, .5); Sound.pulse(); floats.spawn(e.pos, '护盾破裂', 'dmg'); }
  }
  if (dmg <= 0) return 0;
  e.hp -= dmg; e.flash = .12;
  if (e.hp <= 0) killEnemy(e);
  return dmg;
}
function killEnemy(e) {
  if (!e.alive) return;
  e.alive = false;
  const def = e.def, boss = !!def.boss;
  const bounty = Math.round(def.bounty * bountyMul(state.wave) * (e.mini ? .5 : 1));
  state.kills++; state.energy += bounty;
  const p = e.pos;
  shatter(p, def.color, boss ? 42 : 10 + Math.round(def.size * 8), boss ? 7 : 4, boss ? 2 : 1);
  burst(p, def.color, boss ? 90 : 26, boss ? 6.5 : 3.5, boss ? .5 : .3, boss ? 1.3 : .6, { grav: 1 });
  burst(p, 0xffffff, boss ? 30 : 8, boss ? 4 : 2, .22, .35);
  rings.spawn(tmpV4.copy(p).setY(.12), def.color, .2, boss ? 4.5 : 1.7, boss ? .9 : .45, .85);
  rings.spawn(p, 0xffffff, .1, boss ? 2.6 : 1.1, .35, .6, true);
  flashes.spawn(p, def.color, boss ? 5 : 1.4, boss ? .5 : .3, 2.2);
  floats.spawn(p, '+' + bounty, boss ? 'boss' : '');
  Sound.death();
  if (boss) { Sound.explode(true); shake += .9; tip(`<b>${def.name} 已被瓦解</b>　+${bounty} 能量`, 3); }
  else if (Math.random() < .3) Sound.explode(false);
  if (def.split) for (let i = 0; i < def.split.count; i++) {
    const s = spawnEnemy('drifter', Math.max(0, e.t - .01), { scale: def.split.scale, hpMul: def.split.hpMul, mini: true });
    s.side = e.side + (i ? .45 : -.45); s.speed *= 1.15; placeEnemy(s, 0);
  }
  removeEnemy(e);
}
function removeEnemy(e) {
  scene.remove(e.group);
  e.hl.material.dispose();
  if (e.bar) { e.bar.fg.material.dispose(); if (e.bar.sg) e.bar.sg.material.dispose(); }
  const i = enemies.indexOf(e);
  if (i >= 0) enemies.splice(i, 1);
}
function coreHit(e) {
  const def = e.def;
  state.coreHp = Math.max(0, state.coreHp - def.dmg);
  const p = tmpV4.copy(field.corePos); p.y = 1.4;
  burst(p, 0xff3b5c, 40, 5, .35, .8, { grav: 1.5 });
  rings.spawn(p, 0xff3b5c, .3, 3, .6, .9, true);
  flashes.spawn(p, 0xff3b5c, 2.5, .35);
  floats.spawn(p, '-' + def.dmg, 'core');
  shake += .55;
  Sound.leak();
  const h = $('#hurt'); h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 90);
  removeEnemy(e);
  if (state.coreHp <= 0) gameOver(false);
}
/* 生命 / 护盾条（面向相机的双层面片） */
const barBgMat = own(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .65, depthWrite: false }));
function ensureBar(e) {
  if (e.bar) return;
  const w = Math.max(.7, e.def.size * 1.5), h = e.def.boss ? .1 : .07;
  const g = newGroup(); g.position.y = e.def.size * 1.7 + .75;
  const bg = new THREE.Mesh(G(`plane,${w},${h + .04}`), barBgMat);
  const fg = new THREE.Mesh(G(`plane,${w - .04},${h}`), own(new THREE.MeshBasicMaterial({ color: e.def.color, toneMapped: false, depthWrite: false })));
  fg.position.z = .004; fg.renderOrder = 31; bg.renderOrder = 30;
  g.add(bg, fg);
  e.bar = { g, fg, sg: null, w: w - .04 };
  if (e.maxShield > 0) {
    const sg = new THREE.Mesh(G(`plane,${w - .04},${h * .5}`), own(new THREE.MeshBasicMaterial({ color: 0x3fe0ff, toneMapped: false, depthWrite: false })));
    sg.position.set(0, h * .8 + .02, .004); sg.renderOrder = 31; g.add(sg); e.bar.sg = sg;
  }
  g.visible = false;
  e.group.add(g);
}
function updateBar(e) {
  const show = e.hp < e.maxHp - .5 || e.shield < e.maxShield - .5;
  if (show && !e.bar) ensureBar(e);
  if (!e.bar) return;
  e.bar.g.visible = show;
  if (!show) return;
  const f = clamp(e.hp / e.maxHp, 0, 1);
  e.bar.fg.scale.x = Math.max(.001, f); e.bar.fg.position.x = -(1 - f) * e.bar.w / 2;
  if (e.bar.sg) { const sf = clamp(e.shield / e.maxShield, 0, 1); e.bar.sg.scale.x = Math.max(.001, sf); e.bar.sg.position.x = -(1 - sf) * e.bar.w / 2; }
  e.bar.g.quaternion.copy(camera.quaternion);
}
function updateHaste() {
  const hasters = enemies.filter(e => e.alive && e.def.haste && (!e.def.enrage || e.enraged));
  for (const e of enemies) {
    let m = 1;
    for (const h of hasters) if (h !== e && e.pos.distanceTo(h.pos) <= h.def.haste.r) m = Math.max(m, h.def.haste.mult);
    e.hasteMult = m;
  }
}
/* ------------------------------------------------------------
   波次 / 经济
   ------------------------------------------------------------ */
function prepareWave(n) {
  const plan = WAVE_PLAN[n - 1], pool = field.def.pool, comp = [];
  for (const [role, count, interval, delay] of plan) {
    const type = role === 'boss' ? BOSS_BY_WAVE[n] : pick(pool[role] || pool.basic);
    comp.push({ type, count, interval, delay });
  }
  state.nextComp = comp;
}
function callWave() {
  if (state.phase !== 'build' || state.paused) return;
  const bonus = Math.round(state.countdown * 2);
  if (bonus > 0) { state.energy += bonus; floats.spawn(tmpV4.copy(field.corePos).setY(2.6), `提前召唤 +${bonus}`, ''); }
  state.curComp = state.nextComp;
  state.wave++;
  state.phase = 'wave'; state.waveClock = 0;
  const q = [];
  for (const g of state.curComp) for (let i = 0; i < g.count; i++) q.push({ type: g.type, at: g.delay + i * g.interval });
  q.sort((a, b) => a.at - b.at);
  state.queue = q; state.waveTotal = q.length;
  Sound.wave();
  renderWaveBox();
}
function endWave() {
  const bonus = 30 + state.wave * 6;
  state.energy += bonus;
  recordBest();
  if (state.wave >= TOTAL_WAVES) { gameOver(true); return; }
  state.phase = 'build';
  state.countdownMax = state.countdown = clamp(14 + state.wave, 14, 26);
  prepareWave(state.wave + 1);
  tip(`第 ${state.wave} 波清除　<b>+${bonus} 能量</b>　下一波倒计时开始`, 3.5);
  renderWaveBox();
}
function recordBest() {
  if (state.wave > save.bestWave) save.bestWave = state.wave;
  if (state.kills > save.bestKills) save.bestKills = state.kills;
  persist();
}
function gameOver(won) {
  if (state.phase === 'over' || state.phase === 'won') return;
  state.phase = won ? 'won' : 'over';
  recordBest();
  closePadPanel(); hideRange(); ghost.visible = false;
  if (won) Sound.win(); else Sound.lose();
  $('#endTag').textContent = won ? '矩阵守住了' : '战报';
  $('#endTitle').textContent = won ? '二十波全部瓦解 · 矩阵完整' : '核心被瓦解';
  $('#endDesc').textContent = won
    ? '所有几何构造体都已被分解为碎片。试试其他战场风格，或挑战更少的手动干预。'
    : `防线在第 ${state.wave} 波被突破。查看敌人弱点提示、升级关键阵列，或在前期多铺塔。`;
  $('#endStats').innerHTML = `<div><span>抵达波次</span><b>${state.wave}</b></div><div><span>击破</span><b>${state.kills}</b></div><div><span>最佳波次</span><b>${save.bestWave}</b></div><div><span>最多击破</span><b>${save.bestKills}</b></div>`;
  $('#endModal').classList.remove('hidden');
}
function clearAll() {
  for (const tw of [...towers]) { disposeTowerModel(tw); tw.pad.tower = null; tw.pad.socket.visible = true; }
  towers.length = 0;
  for (const e of [...enemies]) removeEnemy(e);
  boltPool.clear(); shellPool.clear(); particles.clear(); shardsT.clear(); shardsO.clear(); rings.clear(); flashes.clear(); bolts.clear(); floats.clear();
}
function startGame(idx) {
  if (!field || field.idx !== idx) buildField(idx);
  clearAll();
  Object.assign(state, { phase: 'build', wave: 0, coreHp: 20, coreMax: 20, energy: 260, kills: 0, speed: 1, paused: false, countdown: 25, countdownMax: 25, waveClock: 0, queue: [], waveTotal: 0, curComp: [], seen: new Set(), selectedPad: null, buildSel: null, hoverPad: null });
  state.auto = true;
  save.field = idx; persist();
  prepareWave(1);
  $('#intro').classList.add('hidden'); $('#endModal').classList.add('hidden'); $('#helpModal').classList.add('hidden');
  closePadPanel(); hideRange(); ghost.visible = false;
  cam.tAz = cam.az = .4; cam.tEl = cam.el = 1.0; cam.tDist = cam.dist = 27;
  syncAutoBtn(); syncSpeedBtn(); syncPauseBtn(); syncSoundBtn();
  renderBuildBar(true); renderWaveBox(); updateHUD();
  $('#hint').classList.remove('fade');
  setTimeout(() => $('#hint').classList.add('fade'), 9000);
  tip('AI 指挥官已接管布防　·　任何手动建造 / 升级 / 出售都会接管指挥权', 5);
}

/* ------------------------------------------------------------
   AI 指挥官
   ------------------------------------------------------------ */
const AI = {
  t: 1.5,
  coverage(pad, range = 3.8) {
    let s = 0;
    for (const sp of field.samples) { const dx = sp.x - pad.pos.x, dz = sp.z - pad.pos.z; if (dx * dx + dz * dz < range * range) s++; }
    return s;
  },
  tick(dt) {
    if (!state.auto || state.phase === 'over' || state.phase === 'won' || state.phase === 'menu') return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = .9;
    const energy = state.energy, counts = { lance: 0, mortar: 0, resonance: 0, beacon: 0, laser: 0 };
    towers.forEach(t => counts[t.def.id]++);
    const empty = field.pads.filter(p => !p.tower);
    const w = state.wave + 1;
    const comp = state.phase === 'build' ? state.nextComp : state.curComp;
    const has = k => comp.some(c => ENEMIES[c.type][k]);
    let want = null;
    if (!counts.lance) want = 'lance';
    else if (w >= 3 && !counts.mortar) want = 'mortar';
    else if (w >= 4 && !counts.resonance) want = 'resonance';
    else if (w >= 7 && !counts.beacon) want = 'beacon';
    else if (w >= 8 && !counts.laser) want = 'laser';
    else if ((has('armor') || has('phase')) && counts.laser < 2 && w >= 6) want = 'laser';
    else if (has('flying') && counts.laser < 3) want = 'laser';
    else if ((has('shield') || has('split')) && counts.mortar < 3) want = 'mortar';
    else if (empty.length && energy > 200) {
      const target = { lance: 4, mortar: 3, resonance: 3, beacon: 2, laser: 3 };
      want = Object.keys(target).find(k => counts[k] < target[k]) || null;
    }
    if (want && empty.length) {
      const def = TOWER_BY_ID[want];
      if (energy >= def.cost + 20) {
        let best = null, bs = -1;
        for (const p of empty) { const s = this.coverage(p, def.levels[0].range) + rand(0, 3); if (s > bs) { bs = s; best = p; } }
        if (best) { buildTower(best, def, true); return; }
      }
    }
    const upgradable = towers.filter(t => t.lvl < 2).sort((a, b) => this.coverage(b.pad) - this.coverage(a.pad));
    // 已有 6 座阵列后，优先把高覆盖阵列升到 2 级，再考虑继续铺塔
    if (towers.length >= 6) {
      for (const tw of upgradable) {
        const cost = tw.def.levels[tw.lvl + 1].cost;
        const reserve = state.phase === 'wave' ? 60 : 80;
        if (energy >= cost + reserve) { upgradeTower(tw, true); return; }
      }
    }
    for (const tw of upgradable) {
      const cost = tw.def.levels[tw.lvl + 1].cost;
      const reserve = state.phase === 'wave' ? 60 : 160;
      if (energy >= cost + reserve) { upgradeTower(tw, true); return; }
    }
  },
};

/* ------------------------------------------------------------
   相机（球坐标 + 阻尼 + 屏幕震动）
   ------------------------------------------------------------ */
function updateCamera(rdt) {
  const k = 1 - Math.exp(-8 * rdt);
  cam.az += (cam.tAz - cam.az) * k; cam.el += (cam.tEl - cam.el) * k; cam.dist += (cam.tDist - cam.dist) * k;
  shake = Math.max(0, shake - rdt * 2.2);
  const sx = (Math.random() - .5) * shake * .6, sy = (Math.random() - .5) * shake * .6;
  camera.position.set(
    cam.target.x + Math.sin(cam.az) * Math.cos(cam.el) * cam.dist + sx,
    cam.target.y + Math.sin(cam.el) * cam.dist + sy,
    cam.target.z + Math.cos(cam.az) * Math.cos(cam.el) * cam.dist);
  camera.lookAt(cam.target.x + sx, cam.target.y + sy, cam.target.z);
}

/* ------------------------------------------------------------
   输入：视角 / 拾取 / 快捷键
   ------------------------------------------------------------ */
const raycaster = new THREE.Raycaster();
const pointers = new Map();
let dragDist = 0, downTime = 0, pinchDist = 0, hoverPending = false;
function pickAt(x, y) {
  if (!field) return null;
  const r = canvas.getBoundingClientRect();
  raycaster.setFromCamera({ x: ((x - r.left) / r.width) * 2 - 1, y: -((y - r.top) / r.height) * 2 + 1 }, camera);
  const hits = raycaster.intersectObjects(field.pads.map(p => p.pick), false);
  return hits.length ? hits[0].object.userData.pad : null;
}
canvas.addEventListener('pointerdown', e => {
  Sound.init(); Sound.resume();
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragDist = 0; downTime = performance.now();
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) { // 悬停拾取（节流到每帧一次）
    hoverPending = true; hoverX = e.clientX; hoverY = e.clientY; return;
  }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  dragDist += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 1) {
    cam.tAz -= dx * .0055;
    cam.tEl = clamp(cam.tEl + dy * .004, .32, 1.45);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) cam.tDist = clamp(cam.tDist * (pinchDist / d), 9, 44);
    pinchDist = d;
  }
});
const endPointer = e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (dragDist < 8 && performance.now() - downTime < 500 && e.type === 'pointerup') handleClick(e.clientX, e.clientY);
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.tDist = clamp(cam.tDist * (1 + e.deltaY * .0012), 9, 44); }, { passive: false });
let hoverX = 0, hoverY = 0;
function handleClick(x, y) {
  if (state.phase === 'menu' || state.phase === 'over' || state.phase === 'won') return;
  const pad = pickAt(x, y);
  if (!pad) { closePadPanel(); return; }
  if (!pad.tower && state.buildSel) {
    buildTower(pad, TOWER_BY_ID[state.buildSel]);
    if (!pad.tower) openPadPanel(pad);
    return;
  }
  openPadPanel(pad);
}
function setHover(pad) {
  if (state.hoverPad === pad) return;
  if (state.hoverPad) state.hoverPad.ring.material.emissiveIntensity = .9;
  state.hoverPad = pad;
  canvas.style.cursor = pad ? 'pointer' : 'grab';
  if (pad) {
    pad.ring.material.emissiveIntensity = 2.2;
    if (!pad.tower && state.buildSel && state.selectedPad !== pad) { const d = TOWER_BY_ID[state.buildSel]; showRange(pad.pos, d.levels[0].range, d.color); showGhost(pad, d.color); }
  } else if (!state.selectedPad) { hideRange(); ghost.visible = false; }
}
function processHover() {
  if (!hoverPending || pointers.size) return;
  hoverPending = false;
  setHover(pickAt(hoverX, hoverY));
}
function toggleBuildSel(id) {
  if (state.phase === 'menu') return;
  state.buildSel = state.buildSel === id ? null : id;
  Sound.init(); Sound.resume(); Sound.tone(700, .05, .08, 'square');
  renderBuildBar(true);
  if (state.selectedPad) renderPadPanel();
  else if (state.buildSel && state.hoverPad && !state.hoverPad.tower) { const d = TOWER_BY_ID[id]; showRange(state.hoverPad.pos, d.levels[0].range, d.color); showGhost(state.hoverPad, d.color); }
  else { hideRange(); ghost.visible = false; }
}
function togglePause() { if (state.phase === 'menu' || state.phase === 'over' || state.phase === 'won') return; state.paused = !state.paused; syncPauseBtn(); }
function toggleSpeed() { state.speed = state.speed === 1 ? 2 : 1; syncSpeedBtn(); }
function toggleMute() { Sound.init(); Sound.setMuted(!Sound.muted); syncSoundBtn(); }
function toggleAuto() { state.auto = !state.auto; syncAutoBtn(); tip(state.auto ? 'AI 指挥官已恢复指挥' : '已切换为手动指挥', 2.5); }
function syncAutoBtn() { hud.autoBtn.textContent = state.auto ? 'AI 指挥：开' : 'AI 指挥：关'; hud.autoBtn.className = 'chip ' + (state.auto ? 'on' : 'off'); }
function syncSpeedBtn() { hud.speedBtn.textContent = '×' + state.speed; hud.speedBtn.className = 'chip ' + (state.speed === 2 ? 'on' : ''); }
function syncPauseBtn() { hud.pauseBtn.textContent = state.paused ? '继续' : '暂停'; hud.pauseBtn.className = 'chip ' + (state.paused ? 'on' : ''); }
function syncSoundBtn() { hud.soundBtn.textContent = Sound.muted ? '♪ 静音' : '♪ 音效'; hud.soundBtn.className = 'chip ' + (Sound.muted ? 'off' : 'on'); }

window.addEventListener('keydown', e => {
  if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  const k = e.key;
  if (k === ' ') { e.preventDefault(); callWave(); }
  else if (k >= '1' && k <= '5') toggleBuildSel(TOWERS[+k - 1].id);
  else if (k === 'p' || k === 'P') togglePause();
  else if (k === 'Tab') { e.preventDefault(); toggleSpeed(); }
  else if (k === 'm' || k === 'M') toggleMute();
  else if (k === 'h' || k === 'H' || k === '?') toggleHelp();
  else if (k === 'Escape') { if (!$('#helpModal').classList.contains('hidden')) toggleHelp(); else closePadPanel(); }
});

/* ------------------------------------------------------------
   HUD
   ------------------------------------------------------------ */
const hud = {
  core: $('#stCore'), energy: $('#stEnergy'), wave: $('#stWave'), kills: $('#stKills'), best: $('#stBest'),
  callBtn: $('#callBtn'), callTitle: $('#callTitle'), callSub: $('#callSub'),
  autoBtn: $('#autoBtn'), speedBtn: $('#speedBtn'), pauseBtn: $('#pauseBtn'), soundBtn: $('#soundBtn'),
  waveLabel: $('#waveLabel'), waveCount: $('#waveCount'), waveList: $('#waveList'), waveFill: $('#waveFill'),
  tip: $('#tip'), buildBar: $('#buildBar'), padPanel: $('#padPanel'), padDot: $('#padDot'), padTitle: $('#padTitle'), padTag: $('#padTag'), padBody: $('#padBody'), padFoot: $('#padFoot'),
};
let tipTimer = 0, barSig = '';
function tip(html, dur = 4) {
  hud.tip.innerHTML = html; hud.tip.classList.remove('hidden');
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => hud.tip.classList.add('hidden'), dur * 1000);
}
function renderBuildBar(force) {
  const sig = state.buildSel + '|' + TOWERS.map(t => state.energy >= t.cost ? 1 : 0).join('');
  if (!force && sig === barSig) return;
  barSig = sig;
  hud.buildBar.innerHTML = TOWERS.map(t => `<button class="tw ${state.buildSel === t.id ? 'sel' : ''} ${state.energy < t.cost ? 'poor' : ''}" data-id="${t.id}" type="button" title="${t.trait}" style="--c:${css(t.color)}"><i class="sh sh-${t.shape}"></i><b>${t.name}</b><small>${t.cost} 能量</small><kbd>${t.key}</kbd></button>`).join('');
}
function renderWaveBox() {
  const building = state.phase === 'build' || state.phase === 'menu';
  const comp = building ? state.nextComp : state.curComp;
  hud.waveLabel.textContent = building ? `下一波 · 第 ${state.wave + 1} 波` : `第 ${state.wave} 波 · 进行中`;
  hud.waveList.innerHTML = (comp || []).map(g => {
    const d = ENEMIES[g.type];
    return `<div class="foe ${d.boss ? 'boss' : ''}"><i class="sh sh-${d.shape}" style="--c:${css(d.color)}"></i><span>${d.name}</span><b>×${g.count}</b><small>${d.weak}</small></div>`;
  }).join('');
}
function statKv(st, def, cls) {
  const cells = [];
  if (st.dps) cells.push(['秒伤', st.dps]);
  if (st.dmg) cells.push(['伤害', st.dmg]);
  if (st.rate) cells.push(['攻速', st.rate.toFixed(1) + '/s']);
  if (st.range) cells.push([def.id === 'beacon' ? '光环射程' : '射程', st.range]);
  if (st.splash) cells.push(['爆炸半径', st.splash]);
  if (st.chain) cells.push(['连锁', `${st.chain} 体 · 减速 ${Math.round(st.slow * 100)}%`]);
  if (st.as) cells.push(['攻速加成', '+' + Math.round(st.as * 100) + '%']);
  if (st.dmg && def.id === 'beacon') cells.push(['伤害加成', '+' + Math.round(st.dmg * 100) + '%']);
  return `<div class="${cls}">${cells.map(c => `<div><span>${c[0]}</span><b>${c[1]}</b></div>`).join('')}</div>`;
}
function openPadPanel(pad) {
  state.selectedPad = pad;
  hud.padPanel.classList.remove('hidden');
  renderPadPanel();
}
function closePadPanel() {
  state.selectedPad = null;
  hud.padPanel.classList.add('hidden');
  hideRange(); ghost.visible = false;
}
function renderPadPanel() {
  const pad = state.selectedPad;
  if (!pad) return;
  const tw = pad.tower;
  const acc = css(field.def.accent);
  if (!tw) {
    hud.padDot.className = 'dot sh-hex'; hud.padDot.style.setProperty('--c', acc);
    hud.padTitle.textContent = '空置基座'; hud.padTag.textContent = '选择阵列部署'; hud.padTag.style.setProperty('--c', acc);
    hud.padBody.innerHTML = `<p class="desc">在此部署一座阵列。部署后可升级两次；出售可回收累计投入的 60%。基座越靠近沟槽弯道，覆盖的路径越长。</p>`;
    hud.padFoot.innerHTML = TOWERS.map(t => `<button class="act" data-build="${t.id}" style="--c:${css(t.color)};--clip:var(--clip)" ${state.energy < t.cost ? 'disabled' : ''}><b><i class="sh sh-${t.shape}"></i>${t.name}</b><small>${t.cost} 能量 · ${t.trait}</small></button>`).join('')
      + `<button class="act close" data-close="1"><b>关闭</b><small>Esc</small></button>`;
    const sel = state.buildSel ? TOWER_BY_ID[state.buildSel] : null;
    if (sel) { showRange(pad.pos, sel.levels[0].range, sel.color); showGhost(pad, sel.color); } else { hideRange(); }
    ghost.visible = !!sel;
  } else {
    const def = tw.def, st = towerStats(tw), nx = tw.lvl < 2 ? def.levels[tw.lvl + 1] : null;
    hud.padDot.className = 'dot sh-' + def.shape; hud.padDot.style.setProperty('--c', css(def.color));
    hud.padTitle.textContent = `${def.name} · ${tw.lvl + 1} 级`; hud.padTag.textContent = def.trait; hud.padTag.style.setProperty('--c', css(def.color));
    hud.padBody.innerHTML = `<p class="desc">${def.desc}</p><div class="kv">${statKv(st, def, 'cur')}</div>`
      + (nx ? `<div class="kv">${statKv(nx, def, 'nx')}</div><div class="next">绿色为下一级预览 · 升级后外观与数值同步变化</div>` : `<div class="next">已达最高等级</div>`)
      + (tw.buffAS > 0 ? `<div class="next">增益信标加成：攻速 +${Math.round(tw.buffAS * 100)}% · 伤害 +${Math.round(tw.buffDmg * 100)}%</div>` : '');
    hud.padFoot.innerHTML = `<button class="act" data-up="1" style="--c:${css(def.color)}" ${!nx || state.energy < nx.cost ? 'disabled' : ''}><b>升级到 ${tw.lvl + 2} 级</b><small>${nx ? nx.cost + ' 能量' : '已满级'}</small></button>`
      + `<button class="act sell" data-sell="1" style="--c:#ff8a3c"><b>出售阵列</b><small>+${Math.round(tw.invested * .6)} 能量</small></button>`
      + `<button class="act close" data-close="1"><b>关闭</b><small>Esc</small></button>`;
    showRange(pad.pos, st.range, def.color);
    ghost.visible = false;
  }
}
hud.padFoot.addEventListener('click', e => {
  const pad = state.selectedPad; if (!pad) return;
  const b = e.target.closest('button'); if (!b) return;
  Sound.init(); Sound.resume();
  if (b.dataset.build) { buildTower(pad, TOWER_BY_ID[b.dataset.build]); }
  else if (b.dataset.up && pad.tower) upgradeTower(pad.tower);
  else if (b.dataset.sell && pad.tower) sellTower(pad.tower);
  else if (b.dataset.close) closePadPanel();
});
$('#padClose').addEventListener('click', closePadPanel);
hud.buildBar.addEventListener('click', e => { const b = e.target.closest('.tw'); if (b) toggleBuildSel(b.dataset.id); });
hud.callBtn.addEventListener('click', () => { Sound.init(); Sound.resume(); callWave(); });
hud.autoBtn.addEventListener('click', toggleAuto);
hud.speedBtn.addEventListener('click', toggleSpeed);
hud.pauseBtn.addEventListener('click', togglePause);
hud.soundBtn.addEventListener('click', toggleMute);
$('#helpBtn').addEventListener('click', toggleHelp);
$('#introHelpBtn').addEventListener('click', toggleHelp);
$('#closeHelp').addEventListener('click', toggleHelp);
$('#startBtn').addEventListener('click', () => { Sound.init(); Sound.resume(); startGame(selField); });
$('#restartBtn').addEventListener('click', () => { Sound.init(); Sound.resume(); startGame(state.fieldIdx); });
$('#fieldBtn').addEventListener('click', () => { $('#endModal').classList.add('hidden'); $('#intro').classList.remove('hidden'); });
let helpWasPaused = false;
function toggleHelp() {
  const m = $('#helpModal');
  const opening = m.classList.contains('hidden');
  m.classList.toggle('hidden');
  if (opening) { helpWasPaused = state.paused; if (state.phase !== 'menu') { state.paused = true; syncPauseBtn(); } }
  else if (state.phase !== 'menu') { state.paused = helpWasPaused; syncPauseBtn(); }
}
let selField = clamp(save.field | 0, 0, FIELDS.length - 1);
function renderFieldGrid() {
  $('#fieldGrid').innerHTML = FIELDS.map((f, i) => `<button class="field ${i === selField ? 'sel' : ''}" data-f="${i}" type="button" style="--c:${css(f.accent)};--c2:${css(f.accent2)}"><div class="sw"></div><b>${f.name}</b><small>${f.desc}</small></button>`).join('');
}
$('#fieldGrid').addEventListener('click', e => {
  const b = e.target.closest('.field'); if (!b) return;
  selField = +b.dataset.f; renderFieldGrid();
  if (state.phase === 'menu') buildField(selField);
  Sound.init(); Sound.resume(); Sound.tone(500, .06, .08, 'triangle', 800);
});
$('#helpTowers').innerHTML = TOWERS.map(t => `<li><i style="color:${css(t.color)}">${t.name}</i>：${t.trait}。${t.desc}</li>`).join('');
$('#helpEnemies').innerHTML = Object.values(ENEMIES).map(d => `<li><i style="color:${css(d.color)}">${d.name}</i>：${d.weak}</li>`).join('');

function updateHUD() {
  hud.core.textContent = state.coreHp;
  hud.energy.textContent = Math.floor(state.energy);
  hud.wave.textContent = `${state.wave}/${TOTAL_WAVES}`;
  hud.kills.textContent = state.kills;
  hud.best.textContent = save.bestWave ? `第 ${save.bestWave} 波` : '—';
  const cb = hud.callBtn;
  if (state.phase === 'build') {
    cb.disabled = false; cb.classList.remove('busy');
    hud.callTitle.textContent = state.wave === 0 ? '召唤第一波' : `提前召唤第 ${state.wave + 1} 波`;
    hud.callSub.textContent = `倒计时 ${Math.ceil(state.countdown)} 秒 · 奖励 +${Math.round(state.countdown * 2)}`;
    hud.waveCount.textContent = `${Math.ceil(state.countdown)} s`;
    hud.waveFill.style.width = `${(1 - state.countdown / state.countdownMax) * 100}%`;
  } else if (state.phase === 'wave') {
    const left = state.queue.length + enemies.length;
    cb.disabled = true; cb.classList.add('busy');
    hud.callTitle.textContent = `第 ${state.wave} 波 进行中`;
    hud.callSub.textContent = `剩余 ${left} 个构造体`;
    hud.waveCount.textContent = `剩余 ${left}`;
    hud.waveFill.style.width = `${(1 - left / Math.max(1, state.waveTotal)) * 100}%`;
  } else { cb.disabled = true; cb.classList.add('busy'); }
  renderBuildBar(false);
}

/* ------------------------------------------------------------
   主循环
   ------------------------------------------------------------ */
function step(dt) {
  state.time += dt;
  ambient(dt, state.time);
  if (state.phase === 'build') {
    state.countdown -= dt;
    if (state.countdown <= 0) { state.countdown = 0; callWave(); }
  } else if (state.phase === 'wave') {
    state.waveClock += dt;
    while (state.queue.length && state.queue[0].at <= state.waveClock) {
      const s = state.queue.shift();
      const e = spawnEnemy(s.type, 0);
      placeEnemy(e, 0);
      burst(e.pos, e.def.color, 10, 2, .25, .4);
    }
    if (!state.queue.length && !enemies.length) endWave();
  }
  AI.tick(dt);
  state.auraT -= dt;
  if (state.auraT <= 0) { state.auraT = .25; updateAuras(); }
  state.hasteT -= dt;
  if (state.hasteT <= 0) { state.hasteT = .3; updateHaste(); }
  for (let i = enemies.length - 1; i >= 0; i--) { const e = enemies[i]; if (e.alive) updateEnemy(e, dt); }
  for (const tw of towers) updateTower(tw, dt);
  updateProjectiles(dt);
  particles.update(dt); shardsT.update(dt); shardsO.update(dt);
  rings.update(dt); flashes.update(dt); bolts.update(dt);
  updateHUD();
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(.05, (now - last) / 1000); last = now;
  if (state.phase === 'menu') {
    cam.tAz += rdt * .1;
    ambient(rdt, state.time += rdt);
    particles.update(rdt);
    if (Math.random() < .5) { const th = rand(TAU), r = rand(1, 9); tmpColor.set(field ? field.def.accent2 : 0xffffff); particles.spawn(Math.cos(th) * r, rand(.5, 2), Math.sin(th) * r * .7, 0, rand(.3, .8), 0, 1.2, .3, tmpColor, .8, 0, 0); }
    processHover();
  } else if (!state.paused) {
    for (let i = 0; i < state.speed; i++) step(rdt);
    processHover();
    animateGroup(ghost, state.time, rdt);
    if (ghost.visible) { ghostCore.rotation.y += rdt * 2; }
    floats.update(rdt);
  } else {
    floats.update(0);
  }
  updateCamera(rdt);
  renderer.render(scene, camera);
}

/* ------------------------------------------------------------
   启动
   ------------------------------------------------------------ */
syncTop(); resize();
buildField(selField);
renderFieldGrid(); renderBuildBar(true); renderWaveBox(); updateHUD();
syncAutoBtn(); syncSpeedBtn(); syncPauseBtn(); syncSoundBtn();
// 调试 / 自动化验收句柄（只读引用，不影响玩法）
window.__g = { state, cam, camera, scene, renderer, updateCamera, towers, enemies, field: () => field, spawnEnemy, placeEnemy, step, buildTower, upgradeTower, sellTower, callWave, startGame, buildField, openPadPanel, renderPadPanel, TOWERS, ENEMIES, FIELDS };
document.addEventListener('visibilitychange', () => { if (document.hidden && state.phase !== 'menu' && state.phase !== 'over' && state.phase !== 'won') { state.paused = true; syncPauseBtn(); } });
requestAnimationFrame(frame);
