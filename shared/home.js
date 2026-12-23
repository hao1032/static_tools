import { preview } from './previews.js';

const { icon, sections } = window.Lab;
// Directory, title, summary, glyph, accent, backdrop, additional search terms.
const groups = {
  tool: [
    ['icons-generator','ICO 文字图标','组合文字和图层，导出多尺寸图标','type','7144db','e9e1ff','生成器 favicon'],
    ['photo-layout','照片排版','拼版打印证件照、九宫格和相册','photo','1678cf','d8edff','一寸 二寸 护照'],
    ['formatter','代码格式化','整理或压缩 JSON、HTML 和 XML','code','05846c','d5f7ec','缩进'],
    ['model-converter','3D 模型转换','转换模型格式、压缩网格并对比细节','cube','4967dc','dfe6ff','STEP IGES STL 3MF OBJ PLY GLB glTF'],
    ['clsf-viewer','CLSF 刀轨预览','在三维视图中回放 NX 刀具路径','route','027f98','d5f3fa','GOTO CIRCLE CYCLE'],
    ['text-compare','文本对比','并排查看两段文本的逐行或逐词差异','diff','c96b1e','ffecd8','diff 代码高亮'],
    ['china-holidays','中国节假日','查看每月放假和调休补班安排','calendar','dd4465','ffe1ea','日历 月历'],
    ['pdf-a4','PDF 分页','按栏拆分试卷或缩放到 A4 打印','file','d9533c','ffe4da','裁剪 A3'],
  ],
  game: [
    ['gold-tower','黄金消消塔','旋转塔身，补齐整圈消除金块','tower','c38114','37214b'],
    ['maze','迷宫大冒险','挑战七档难度，寻找最短出路','maze','625cdb','dedffa'],
    ['pvz','植物大战僵尸','收集阳光，守住六波进攻','leaf','57951f','e2f7ca'],
    ['geometry-td','几何塔防','在立体网格中布置防御塔','cube','5466ce','182550','Prism Bastion'],
    ['geo-defense','几何防线','搭配不同武器，拦截十二张地图的敌人','shield','137891','0d2940','塔防 GEO DEFENSE'],
    ['neon-bastion','棱镜防线','连接炮塔，守住能量核心','bolt','008365','102a31','塔防 霓虹堡垒'],
    ['neon-bastion-op','霓虹堡垒 · 超载协议','部署炮塔和主动技能，挑战无尽模式','bolt','7849ca','23184c','塔防'],
    ['pink-stack','粉色方块','旋转方块消行，抵挡上涌的碎屑','layers','d83b87','fcd9f0','上涌危机'],
    ['plant-defense','植物保卫战','在五条草坪上布防，守住后院','leaf','318460','cdf4e0','僵尸 后院防线'],
    ['cinderwatch','灰烬守望','在五张战场中接管炮塔指挥','tower','ce671c','392435','3D 塔防 Cinderwatch'],
    ['geometry-td-3d','几何矩阵','在浮空晶格上抵御二十波敌人','diamond','7e51ca','161d43','3D 塔防'],
  ],
  edu: [
    ['rotating-angles','旋转纸板与角平分线','拖动三角形，观察夹角的变化','angle','6051dc','e9e6ff'],
    ['clock-learning','认识时钟','读出时分，跟着指针校对答案','clock','c36827','ffebd5'],
    ['word-pronunciation','英文单词发音','对照音标和口型练习英美发音','sound','0f8890','ceeff1','英语 跟读'],
    ['length-units','认识长度单位','从毫米到千米，练习单位换算','ruler','2872c7','daeaff'],
    ['length-scale','三维长度探险','用身边的物体比较不同长度','cube','059563','d2f6df','3D'],
    ['number-line-story','数轴动线段 · 分步讲解','分步观察两条线段的往返与重合','axis','168667','dcf2e7','初一慢讲版'],
    ['number-line-animation','数轴动线段 · 动画','对照运动轨迹和重合长度曲线','axis','6754d7','eae3ff'],
    ['five-digit-count','五位数计数','改变填位顺序，比较不同计数方法','digits','435ed0','dfe9ff'],
    ['absolute-chain','绝对值连等式','从三个数开始，推导多项连等式','code','c15187','ffe2ef'],
    ['misread-multiply','看错数字的乘法','对照数位找出差值，还原正确乘积','multiply','cc5923','ffe5d7'],
    ['nys-letters-3d','NYS 立体字母','旋转立体字母，查看顶点与赛道','type','5258c8','e0e2ff','3D'],
    ['li-brocade','黎锦菱形规律','给菱形分组染色，推算图案个数','diamond','14846c','d3f6ef'],
  ],
};
const items = Object.entries(groups).flatMap(([category,rows]) =>
  rows.map(([id,title,summary,glyph,ink,wash,tags=''])=>({
    id,title,summary,glyph,ink,wash,category,
    terms:[title,summary,id,sections[category],tags].join(' ').toLowerCase()
  })));
const $ = selector => document.querySelector(selector);
const query = $('#query');
const grid = $('#grid');
const results = $('#results');
const random = $('#random');
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('lab.' + key)) ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem('lab.' + key, JSON.stringify(value)); } catch {}
}
let saved = new Set(read('saved',[]));
let visible = [];
const keys = Object.keys(sections);
const section = () => keys.find(k => '#' + k === location.hash) || 'all';
$('.search').insertAdjacentHTML('afterbegin',icon('search'));
random.insertAdjacentHTML('afterbegin',icon('random'));
$('#categories').innerHTML = ['all',...Object.keys(groups)].map(key =>
  `<a href="#${key}" data-section="${key}">${icon(key)}${sections[key]}<span>${groups[key]?.length ?? items.length}</span></a>`
).join('');
function setView(mode) {
  grid.classList.toggle('list',mode === 'list');
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.innerHTML = icon(button.dataset.mode === 'grid' ? 'all' : 'list');
    button.setAttribute('aria-pressed',button.dataset.mode === mode);
  }
}
setView(read('view','grid'));
$('#view').onclick = event => {
  const button = event.target.closest('button');
  if (button) { setView(button.dataset.mode); write('view',button.dataset.mode); }
};
function render() {
  const key = section();
  const recent = read('recent',[]);
  const words = query.value.trim().toLowerCase().split(/\s+/);
  for (const a of document.querySelectorAll('[data-section]')) {
    if (a.dataset.section === key) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  visible = items.filter(({category,id,terms}) =>
    (key === 'all' || category === key || (key === 'saved' && saved.has(id)) || (key === 'recent' && recent.includes(id)))
    && words.every(word => terms.includes(word)));
  if (key === 'recent') visible.sort((a,b)=>recent.indexOf(a.id)-recent.indexOf(b.id));
  random.disabled = !visible.length;
  results.replaceChildren();
  if (key === 'saved' || key === 'recent' || words[0]) {
    results.textContent = visible.length ? `${sections[key]} · ${visible.length} 项` : words[0] ?
      '没有匹配的项目，试试其他关键词。' : key === 'saved' ? '点击卡片上的星标即可收藏。' : '还没有打开过项目。';
    if (key !== 'all') results.insertAdjacentHTML('beforeend','<a href="#all">查看全部</a>');
  }
  grid.innerHTML = visible.map(({id,title,summary,glyph,ink,wash}) => `
    <article class="entry" style="--ink:#${ink};--wash:#${wash}">
      <a href="./${id}/">
        <div class="preview" aria-hidden="true">${preview(id)}</div>
        <div class="details"><h2>${icon(glyph)}${title}</h2><p>${summary}</p></div>
      </a>
      <button class="save" data-id="${id}" aria-pressed="${saved.has(id)}" aria-label="收藏${title}" title="${saved.has(id)?'取消收藏':'收藏'}">${icon('saved')}</button>
    </article>`).join('');
}
grid.onclick = event => {
  const button = event.target.closest('.save');
  if (!button) return;
  const id = button.dataset.id;
  if (saved.has(id)) saved.delete(id); else saved.add(id);
  write('saved',[...saved]);
  button.setAttribute('aria-pressed',saved.has(id));
  button.title = saved.has(id) ? '取消收藏' : '收藏';
  if (section() === 'saved') render();
};
random.onclick = () => { if (visible.length) location.href = './' + visible[Math.floor(Math.random()*visible.length)].id + '/'; };
query.oninput = render;
document.addEventListener('keydown', event => {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === '/' && document.activeElement !== query) { event.preventDefault(); query.focus(); }
  else if (document.activeElement === query && event.key === 'Enter') grid.querySelector('a')?.click();
  else if (event.key === 'Escape') { query.value = ''; query.blur(); render(); }
});
window.addEventListener('hashchange', () => { render(); window.scrollTo(0,0); });
function refresh() { saved = new Set(read('saved',[])); render(); }
window.addEventListener('pageshow',e => { if (e.persisted) refresh(); });
window.addEventListener('storage',refresh);
render();
