'use strict';

const $ = id => document.getElementById(id);
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const scene = $('scene');
const tabs = [...document.querySelectorAll('#chapters button')];
const steps = chapters.flat();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const colors = { ink: '#374963', green: '#008779', blue: '#2265da', purple: '#8046cf', orange: '#df740c', red: '#dc3048' };
const { ink, green, blue, purple, orange, red } = colors;
const ox = 304, oy = 314;
const rad = Math.PI / 180;
const clamp = x => Math.max(0, Math.min(90, x));
const deg = x => Math.round(x * 2) / 2 + '°';

// 以 OB 为 0°，逆时针量角。两条角平分线的方向取各自两边的平均值。
function angles(c) {
  const d = c + 60;
  const m = (150 + c) / 2;
  const n = d / 2;
  return { c, d, m, n, mon: m - n, dom: Math.abs(d - m), aod: 150 - d };
}

function point(angle, r) {
  return [ox + r * Math.cos(angle * rad), oy - r * Math.sin(angle * rad)];
}

function ray(angle, r, color, width, dashed = false, start = 0) {
  return `<path d="M${point(angle, start)} L${point(angle, r)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" ${dashed ? 'stroke-dasharray="10 7"' : ''}/>`;
}

function dot(angle, r, color, size = 4) {
  const [x, y] = point(angle, r);
  return `<circle cx="${x}" cy="${y}" r="${size}" fill="${color}" stroke="white" stroke-width="2"/>`;
}

function label(angle, r, text, color, size = 24, letter = false) {
  const [x, y] = point(angle, r);
  const font = letter ? 'font-family="Georgia, Times New Roman, serif" font-style="italic"' : '';
  return `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" ${font} font-weight="bold" text-anchor="middle" dominant-baseline="central" stroke="white" stroke-linejoin="round" stroke-width="6" paint-order="stroke">${text}</text>`;
}

function arc(start, end, r) {
  return `M${point(start, r)} A${r} ${r} 0 0 ${start > end ? 1 : 0} ${point(end, r)}`;
}

function protractor() {
  let ticks = `<path d="${arc(0, 150, 274)}" fill="none" stroke="#bacbe0" stroke-width="2"/>`;
  for (let i = 0; i <= 150; i += 2) {
    const long = i % 10 === 0;
    ticks += ray(i, 274, long ? '#8ea5c0' : '#bacbe0', long ? 2.4 : 1.4, false, long ? 262 : 268);
  }
  return ticks + label(75, 294, '150°', ink, 23);
}

const scale = protractor();

function diagram(c, focus, progress = 1) {
  const { d, m, n } = angles(c);
  // 射线平滑移动，读数按滑块的 1° 刻度统一取值，再算各角的一半。
  const reading = angles(Math.round(c));
  const { dom, mon, aod } = reading;
  const mini = focus === 'mini';
  const size = mini ? 36 : 30;
  const practice = focus === 'live';
  const split = ['outside', 'inside', 'compare'].includes(focus);
  const delta = split || practice || focus === 'cross' || focus === 'target';
  let base = mini ? '' : scale;
  base += ray(150, 275, ink, 4) + ray(0, 275, ink, 4);
  base += `<g class="board">
    <polygon points="${ox},${oy} ${point(c, 190)} ${point(d, 155)}" fill="#88dfca" fill-opacity=".62" stroke="${green}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M${point(c, 178)} L${point(d, 145)}" stroke="white" stroke-width="2" opacity=".8"/>
    </g>`;

  let fills = '', arcs = '', values = '';
  // 各段弧按顺序展开。度数始终标在完整角的中线上。
  function mark(from, to, radius, color, number, at, order = 0, shade = 0) {
    const fraction = Math.min(1, Math.max(0, (progress - order * .29) / .42));
    if (!fraction || from === to) return;
    const path = arc(from, from + (to - from) * fraction, radius);
    if (shade) fills += `<path d="${path} L${ox} ${oy} Z" fill="${color}" opacity="${shade}"/>`;
    arcs += `<path d="${path}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/>`;
    if (number !== null && fraction >= .95) values += label((from + to) / 2, at, deg(number), color);
  }

  if (focus === 'paper' || focus === 'overlap' || split || practice || focus === 'cross') {
    mark(c, d, 53, green, 60, 78, 0, .2);
  }
  if (focus === 'm' || focus === 'n') {
    const left = focus === 'm';
    const [from, middle, to, color] = left ? [150, m, c, blue] : [0, n, d, purple];
    const half = left ? 150 - reading.m : reading.n;
    mark(from, middle, 113, color, half, 85, 0, .13);
    mark(middle, to, 113, color, half, 85, 1, .07);
    if (c > 0) mark(0, c, 175, ink, reading.c, 146, 2);
  }
  if (focus === 'parts' || focus === 'halves') {
    mark(150, m, 143, blue, 150 - reading.m, 114, 0, .1);
    mark(0, n, 143, purple, reading.n, 114, 1, .1);
    if (focus === 'parts') mark(m, n, 143, orange, mon, 114, 2, .22);
  }
  if (focus === 'overlap') {
    mark(150, c, 139, blue, null, 0, 1);
    mark(0, d, 112, purple, null, 0, 2);
  }
  if (focus === 'target' || practice) {
    mark(m, n, 145, orange, mon, 115, 0, .21);
    if (focus === 'target') {
      for (let i = 1; i <= 4; i++) arcs += ray(m - i * mon / 5, 151, orange, 3, false, 136);
    }
  }
  if (split) {
    mark(m, c, 127, blue, reading.m - reading.c, 107, 1, .07);
    mark(150, d, 147, ink, aod, 117, 2, .07);
  }
  if (delta && dom > 0) {
    arcs += ray(d, 221, green, 2, false, 157);
    mark(m, d, 194, red, dom, 220, 0, .25);
  }

  // 纸板顶点和两条平分线的字母放在不同半径，重合时也能读出两个字母。
  let lines = '', letters = '';
  for (const [angle, color, name] of [[m, blue, 'M'], [n, purple, 'N']]) {
    const faded = (focus === 'n' && name === 'M') || ((focus === 'm' || split) && name === 'N');
    lines += `<g opacity="${faded ? .32 : 1}">${ray(angle, 229, color, 4, true)}${dot(angle, 229, color, 5)}</g>`;
    letters += label(angle, 247, name, color, size, true);
  }
  for (const [angle, r, name, color] of [[150, 275, 'A', ink], [0, 275, 'B', ink], [c, 190, 'C', green], [d, 155, 'D', green]]) {
    letters += dot(angle, r, color, 5) + label(angle, r + 21, name, color, size, true);
  }
  letters += dot(0, 0, ink, 8) + label(-105, 25, 'O', ink, size, true);
  return base + `<g pointer-events="none">${fills + lines + arcs + letters + values}</g>`;
}

let index = 0, x = 10, exploring = false;
let frame = 0, elapsed = 0, duration = 0;
const step = () => steps[index];

function draw(value, progress = 1) {
  x = clamp(value);
  const reading = angles(Math.round(x));
  const { c, d, m, n, mon, dom, aod } = reading;
  const focus = exploring ? 'live' : step().focus;
  scene.innerHTML = diagram(x, focus, progress);
  scene.setAttribute('aria-label', `∠AOB 为 150°，∠COD 为 60°，∠BOC 为 ${deg(c)}，∠AOM 为 ${deg(150-m)}，∠BON 为 ${deg(n)}，∠MON 为 ${deg(mon)}，∠DOM 为 ${deg(dom)}`);
  $('angle').value = c;
  $('value').textContent = deg(c);
  if (!exploring && typeof step().math === 'function') {
    const formula = $('formula');
    if (formula.dataset.angle !== String(c)) {
      formula.innerHTML = step().math(reading);
      formula.dataset.angle = c;
    }
  }
  if (exploring) {
    $('mon').textContent = deg(mon);
    $('dom').textContent = deg(dom);
    $('aod').textContent = deg(aod);
    $('position').textContent = sideText(d, m);
    document.querySelectorAll('#presets button').forEach(btn => btn.setAttribute('aria-pressed', +btn.dataset.angle === c));
  }
  if (focus === 'overlap') {
    for (const [id, amount] of [['ac', 150 - c], ['bd', d]]) {
      $(id).style.width = amount / 150 * 100 + '%';
      $(id).style.setProperty('--share', 60 / amount * 100 + '%');
      $(id + 'Value').textContent = deg(amount);
    }
  }
  if (focus === 'compare') {
    document.querySelectorAll('#cases button').forEach(btn => btn.setAttribute('aria-pressed', +btn.dataset.angle === c));
  }
  let caption = step().caption;
  if (exploring || focus === 'cross' || focus === 'compare' || (focus === 'target' && dom !== 9)) {
    caption = sideText(d, m);
  } else if (focus === 'paper' && step().path.at(-1) === 0 && c > 0) {
    caption = '向下转动纸板，直到 OC 与 OB 重合';
  } else if ((focus === 'outside' || focus === 'inside') && dom === 0) {
    caption = sideText(d, m);
  }
  $('caption').textContent = caption;
}

function sideText(d, m) {
  if (d === m) return 'OM 与 OD 重合，∠DOM = 0°';
  return `OM 在纸板${m > d ? '外' : '内'}，与 OD 相差 ${deg(Math.abs(m - d))}`;
}

function playLabel() {
  const paused = elapsed > 0 && elapsed < duration;
  $('animate').innerHTML = frame ? icon('pause') + '暂停动画' :
    icon('play') + (paused ? '继续播放' : exploring ? '自动旋转' : '播放动画');
}

function stop() {
  cancelAnimationFrame(frame);
  frame = 0;
  elapsed = duration = 0;
  playLabel();
}

let route;
function animate(path, resume = false) {
  if (!resume) {
    stop();
    route = path;
    duration = path.length === 1 ? 2400 : (path.length - 1) * 2800;
  }
  let last;
  function tick(now) {
    elapsed = Math.min(duration, elapsed + (last ? Math.min(100, now - last) : 0));
    last = now;
    const t = elapsed / duration;
    const part = t * (route.length - 1);
    const i = Math.min(route.length - 2, Math.floor(part));
    // 每个关键位置短暂停留，方便观察两条射线相遇和分开。
    const u = Math.min(1, Math.max(0, (part - i - .08) / .77));
    const ease = u * u * (3 - 2 * u);
    const value = route.length === 1 ? route[0] : route[i] + (route[i + 1] - route[i]) * ease;
    draw(value, route.length === 1 ? t : 1);
    frame = t < 1 ? requestAnimationFrame(tick) : 0;
    if (!frame) playLabel();
  }
  frame = requestAnimationFrame(tick);
  playLabel();
}

$('animate').onclick = () => {
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
    if (route.length > 1) draw(Math.round(x));
    playLabel();
  } else if (elapsed && elapsed < duration) {
    animate(route, true);
  } else {
    animate(exploring ? [x, x < 45 ? 90 : 0, x] : step().path);
  }
};

const speech = window.speechSynthesis;
let voice;
function stopReading() {
  if (voice) {
    voice = null;
    speech.cancel();
  }
  $('speak').setAttribute('aria-pressed', 'false');
  $('speak').querySelector('span').textContent = '朗读';
}

$('speak').onclick = () => {
  if (voice) return stopReading();
  if (frame && typeof step().math === 'function') {
    stop();
    draw(step().path.at(-1));
  }
  const words = [...$('lesson').querySelectorAll('h2, p, .math, .tip')]
    .map(el => el.innerText).join('。').replace(/。+/g, '。')
    .replace(/∠/g, '角').replace(/°/g, '度').replace(/=/g, '等于')
    .replace(/÷/g, '除以').replace(/×/g, '乘以').replace(/−/g, '减')
    .replace(/\+/g, '加').replace(/[A-Z]/g, ' $& ');
  const line = new SpeechSynthesisUtterance(words);
  voice = line;
  line.lang = 'zh-CN';
  line.rate = .9;
  line.onend = () => { if (voice === line) stopReading(); };
  line.onerror = () => {
    if (voice !== line) return;
    stopReading();
    $('speak').querySelector('span').textContent = '朗读不可用';
  };
  $('speak').setAttribute('aria-pressed', 'true');
  $('speak').querySelector('span').textContent = '停止';
  speech.speak(line);
};
window.addEventListener('pagehide', stopReading);

function showStep(number, autoplay = true) {
  stopReading();
  exploring = false;
  stop();
  index = number;
  const lesson = step();
  const chapter = chapters.find(group => group.includes(lesson));
  const local = chapter.indexOf(lesson);
  tabs.forEach((tab, i) => {
    if (chapters[i] === chapter) tab.setAttribute('aria-current', 'step');
    else tab.removeAttribute('aria-current');
  });
  $('lesson').hidden = false;
  $('live').hidden = true;
  $('speak').hidden = !speech;
  $('prev').disabled = index === 0;
  $('prev').hidden = false;
  $('next').querySelector('span').textContent = index === steps.length - 1 ? '做随堂小测' :
    local === chapter.length - 1 ? `进入第 ${chapters.indexOf(chapter) + 1} 问` : '下一步';
  $('progress').innerHTML = `第 ${local + 1} / ${chapter.length} 步
    <div class="segments">${chapter.map((item, i) =>
      `<button class="${i <= local ? 'done' : ''}" aria-label="第 ${i + 1} 步，${item.title}" title="${item.title}" data-index="${steps.indexOf(item)}"></button>`).join('')}</div>`;
  let extra = '';
  if (lesson.focus === 'overlap') {
    extra = `<div class="bars" aria-hidden="true">
      <div class="blue">∠AOC<span><i id="ac"></i></span><em id="acValue"></em></div>
      <div class="purple">∠BOD<span><i id="bd"></i></span><em id="bdValue"></em></div>
    </div>`;
  } else if (lesson.focus === 'compare') {
    extra = `<div id="cases" class="choices"><button data-angle="12">纸板外 · 78°</button><button data-angle="48">纸板内 · 42°</button></div>`;
  }
  const math = typeof lesson.math === 'string' ? lesson.math : '';
  $('lesson').innerHTML = `<h2>${lesson.title}</h2><p>${lesson.text}</p>${extra}
    <div class="math" id="formula" aria-live="off">${math}</div><div class="tip">${icon('bulb')}<div>${lesson.tip}</div></div>`;
  if (autoplay && !reducedMotion.matches) {
    draw(lesson.path[0], lesson.path.length === 1 ? 0 : 1);
    animate(lesson.path);
  } else draw(lesson.path.at(-1));
  if (autoplay && (scene.getBoundingClientRect().top < 56 ||
      (innerWidth <= 800 && $('next').getBoundingClientRect().bottom > innerHeight))) {
    document.querySelector('.workspace').scrollIntoView({ block: 'start' });
  }
}

function explore(value) {
  if (!exploring) {
    stopReading();
    exploring = true;
    $('progress').textContent = '自由观察';
    $('speak').hidden = true;
    $('lesson').hidden = true;
    $('live').hidden = false;
    $('prev').hidden = true;
    $('next').querySelector('span').textContent = '回到本步讲解';
  }
  stop();
  draw(value);
}

tabs.forEach((tab, i) => tab.onclick = () => showStep(steps.indexOf(chapters[i][0])));
$('progress').onclick = event => {
  const target = event.target.closest('[data-index]');
  if (target) showStep(+target.dataset.index);
};
$('prev').onclick = () => showStep(index - 1);
$('next').onclick = () => {
  if (exploring) return showStep(index);
  if (index < steps.length - 1) return showStep(index + 1);
  stopReading();
  stop();
  draw(step().path.at(-1));
  $('quiz').open = true;
  $('quiz').scrollIntoView({ block: 'start' });
  $('quiz').querySelector('summary').focus({ preventScroll: true });
};
$('reset').onclick = () => showStep(index, false);
$('angle').oninput = event => explore(+event.target.value);
$('presets').onclick = $('lesson').onclick = event => {
  const button = event.target.closest('[data-angle]');
  if (!button) return;
  const target = +button.dataset.angle;
  if (scene.getBoundingClientRect().top < 56) {
    document.querySelector('.workspace').scrollIntoView({ block: 'start' });
  }
  if (reducedMotion.matches || x === target) {
    stop();
    draw(target);
  } else animate([x, target]);
};

// 在 SVG 坐标系中保留手指与 OC 的夹角，抓住纸板中间也不会突然跳动。
let drag = null;
function pointerAngle(event) {
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(scene.getScreenCTM().inverse());
  if (Math.hypot(p.x - ox, p.y - oy) < 22) return null;
  const a = Math.atan2(oy - p.y, p.x - ox) / rad;
  return a < -90 ? a + 360 : a;
}
scene.onpointerdown = event => {
  if (event.button !== 0 || !event.isPrimary) return;
  const a = pointerAngle(event);
  if (a === null || a < x - 5 || a > x + 65) return;
  scene.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, offset: a - x };
  explore(Math.round(x));
};
scene.onpointermove = event => {
  if (drag?.id !== event.pointerId) return;
  const a = pointerAngle(event);
  if (a !== null) explore(clamp(Math.round(a - drag.offset)));
};
scene.onlostpointercapture = () => { drag = null; };

$('problem').onclick = () => {
  if (frame) $('animate').click();
  stopReading();
  $('question').showModal();
};
$('fig1').innerHTML = diagram(0, 'mini');
$('fig2').innerHTML = diagram(50, 'mini');

quiz.forEach(([title, options, correct, hint], i) => {
  const item = document.createElement('section');
  item.innerHTML = `<h3>${i + 1}. ${title}</h3><div class="choices">${options.map(option =>
    `<button>${option}</button>`).join('')}</div><p role="status"></p>`;
  const buttons = item.querySelectorAll('button');
  buttons.forEach((btn, j) => btn.onclick = () => {
    buttons.forEach(other => other.className = '');
    const ok = correct === j;
    btn.className = ok ? 'correct' : 'wrong';
    item.querySelector('p').textContent = (ok ? '答对了！' : '再想想。') + hint;
  });
  $('questions').append(item);
});

showStep(0, false);
