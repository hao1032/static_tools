import { isCAD, needsUnit, isGLTF } from './model-io.js';
import { bounds, faceCount } from './mesh-analysis.js';
import { extension, safeName } from './converter.js';
import { show } from './viewer.js';
import { updateSelection } from './selection.js';
import { bindOptions, preference, remember, restoreNumber } from './preferences.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => (Math.abs(n) < 0.00005 ? 0 : n).toLocaleString('zh-CN', { maximumFractionDigits: 4 });
const size = (n) => (n >= 1e6 ? fmt(n / 1e6) + ' MB' : n >= 1000 ? fmt(n / 1000) + ' KB' : n + ' B');
const selected = (id) => $(id).value;
const number = (id) => Number(selected(id));
const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
let original,
  converted,
  compressed,
  mode = preference('mode', 'convert', ['convert', 'compress']),
  useResult = false;
let visible = [],
  highlighted = new Set(),
  treeParts,
  worker,
  cancel,
  busy = false,
  dirty = false;
const selections = new WeakMap();
const compressible = (m) => m && ['stl', '3mf'].includes(m.ext) && !m.extended;
const onCompression = () => mode === 'compress';
const selectingParts = () => !onCompression() && selected('scope') === 'selected';
const source = () => (onCompression() && useResult ? converted : original);
const result = () => (onCompression() ? compressed : converted);
const units = { mm: '毫米 mm', cm: '厘米 cm', m: '米 m', in: '英寸 in' };
for (const id of ['unit', 'inputUnit'])
  for (const [key, value] of Object.entries(units)) $(id).add(new Option(value, key));
bindOptions('format', 'scope', 'unit', 'quality', 'linear', 'angle', 'strategy', 'ratio', 'error', 'lock');
const inputUnitKey = (ext) => 'inputUnit.' + (isGLTF(ext) ? 'gltf' : ext);
let activeStrategy;

function status(message, details = '', warn = false) {
  $('status').textContent = message;
  $('status').classList.toggle('warn', warn);
  $('details').textContent = details;
}
function job(data, message) {
  $('progress').textContent = message;
  return new Promise((resolve, reject) => {
    worker = new Worker(new URL('./workers/model-worker.js', import.meta.url), { type: 'module' });
    cancel = () => reject(Error('已取消操作。'));
    worker.onmessage = ({ data }) => {
      if (data.message) $('progress').textContent = data.message;
      else if (data.error) reject(Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = (e) => reject(Error(e.message || '计算线程启动失败，请通过 HTTP 服务访问页面。'));
    worker.onmessageerror = () => reject(Error('模型数据传输失败，建议先拆分模型。'));
    worker.postMessage(data);
  }).finally(() => {
    worker?.terminate();
    worker = null;
    cancel = null;
  });
}
async function perform(task) {
  if (busy) return;
  busy = true;
  $('busy').hidden = false;
  for (const node of document.querySelectorAll('.tools,aside,footer,#viewfoot')) node.inert = true;
  try {
    await task();
  } catch (e) {
    refresh();
    if (e.message === '已取消操作。') status(e.message);
    else status(e.message || '处理失败。', '请检查格式、模型完整性或尝试较小的文件。', true);
  } finally {
    busy = false;
    $('busy').hidden = true;
    for (const node of document.querySelectorAll('.tools,aside,footer,#viewfoot')) node.inert = false;
  }
}
$('cancel').onclick = () => cancel?.();
$('help').onclick = () => $('guide').showModal();
$('pick').onclick = $('choose').onclick = () => $('file').click();
$('file').onchange = () => {
  openFiles([...$('file').files]);
  $('file').value = '';
};
$('sample').onclick = () =>
  perform(async () => {
    const { parts, bytes, unit } = await job({ op: 'sample' }, '生成法兰示例…');
    const file = new File([bytes], '六孔法兰.stl');
    accept({ file, files: [file], ext: 'stl', parts, unit });
  });
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('drag');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('drag');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('drag');
  if (!busy) openFiles([...e.dataTransfer.files]);
});

function options() {
  const linear = number('linear'),
    angle = number('angle');
  if (!(linear >= 0.0001 && angle >= 0.01 && angle <= 90))
    throw Error('线性偏差不得小于 0.0001 mm，角度须在 0.01° 至 90° 之间。');
  return { unit: selected('inputUnit'), linear, angle };
}
async function read(file, files, params) {
  const ext = file.name.split('.').pop().toLowerCase();
  const data = await job({ op: 'read', file, files, options: params }, '正在读取 ' + file.name + '…');
  return { ...data, file, files, ext };
}
function openFiles(files) {
  const models = files.filter((f) => /\.(?:stp|step|igs|iges|brep|stl|3mf|obj|ply|glb|gltf)$/i.test(f.name));
  if (models.length !== 1)
    return status('请一次打开一个支持的模型。', 'glTF 可同时选择配套的 BIN 文件。', true);
  const file = models[0];
  if (
    files.reduce((n, f) => n + f.size, 0) > 100e6 &&
    !confirm('大模型可能占用数 GB 内存，建议先关闭其他页面。继续导入？')
  )
    return;
  const ext = file.name.split('.').pop().toLowerCase();
  const unit = preference(inputUnitKey(ext), isGLTF(ext) ? 'm' : 'mm', Object.keys(units));
  perform(async () => {
    for (const id of ['linear', 'angle']) {
      if (!$(id).value || !$(id).validity.valid) restoreNumber($(id), id, $(id).defaultValue);
    }
    accept(await read(file, files, { ...options(), unit }));
  });
}
function accept(data) {
  original = { ...data, name: data.file.name, size: data.files.reduce((n, f) => n + f.size, 0) };
  converted = compressed = null;
  useResult = false;
  dirty = false;
  if (needsUnit(data.ext)) $('inputUnit').value = data.unit;
  mode = ['stl', '3mf'].includes(original.ext)
    ? preference('mode', 'convert', ['convert', 'compress'])
    : 'convert';
  activeStrategy = null;
  refresh();
}
$('reload').onclick = () =>
  perform(async () => {
    const { file, files } = original;
    accept(await read(file, files, options()));
  });
$('inputUnit').onchange = () =>
  perform(async () => {
    const { file, files, unit } = original;
    try {
      accept(await read(file, files, options()));
      remember({ [inputUnitKey(original.ext)]: original.unit });
    } catch (e) {
      $('inputUnit').value = unit;
      throw e;
    }
  });
function switchMode(next) {
  mode = next;
  remember({ mode });
  if (onCompression() && !compressible(original) && compressible(converted)) useResult = true;
  refresh();
}
$('convertMode').onclick = () => switchMode('convert');
$('compressMode').onclick = () => switchMode('compress');
$('next').onclick = () => {
  if (!useResult) compressed = null;
  useResult = true;
  switchMode('compress');
};
$('source').onchange = () => {
  useResult = selected('source') === 'result';
  compressed = null;
  refresh();
};

function selectParts(indices, toggle) {
  if (busy) return;
  const next = updateSelection(highlighted, indices, toggle);
  if (next.size === highlighted.size && [...next].every((j) => highlighted.has(j))) return;
  highlighted = next;
  for (const btn of $('parts').querySelectorAll('button'))
    pressed(btn, highlighted.has(Number(btn.dataset.index)));
  if (selectingParts()) invalidate();
  else renderViews();
}
function renderTree(parts) {
  if (treeParts === parts) return;
  if (treeParts) selections.set(treeParts, { visible, highlighted });
  treeParts = parts;
  ({ visible, highlighted } = selections.get(parts) || { visible: parts.map(() => true), highlighted: new Set() });
  $('allRow').hidden = false;
  $('all').checked = visible.every(Boolean);
  $('all').indeterminate = !$('all').checked && visible.some(Boolean);
  $('parts').replaceChildren();
  const groups = new Map(),
    frag = document.createDocumentFragment();
  parts.forEach((part, j) => {
    let root = frag,
      key = '';
    for (const group of part.path || []) {
      key += '/' + group;
      if (!groups.has(key)) {
        const details = document.createElement('details'),
          title = document.createElement('summary');
        title.textContent = group;
        details.open = true;
        details.append(title);
        root.append(details);
        groups.set(key, details);
      }
      root = groups.get(key);
    }
    const row = document.createElement('label'),
      check = document.createElement('input'),
      btn = document.createElement('button');
    btn.dataset.index = j;
    pressed(btn, highlighted.has(j));
    check.type = 'checkbox';
    check.checked = visible[j];
    check.setAttribute('aria-label', '显示 ' + part.name);
    btn.textContent = part.name;
    btn.title = part.name;
    btn.onclick = (e) => {
      const deselect = highlighted.size === 1 && highlighted.has(j);
      selectParts([j], deselect || (selectingParts() && (e.ctrlKey || e.metaKey)));
    };
    check.onchange = () => {
      visible[j] = check.checked;
      updateVisibility();
    };
    row.append(check, btn);
    root.append(row);
  });
  $('parts').append(frag);
}
function updateVisibility() {
  $('all').checked = visible.every(Boolean);
  $('all').indeterminate = !$('all').checked && visible.some(Boolean);
  if (!onCompression() && selected('scope') === 'visible') invalidate();
  else renderViews();
}
$('all').onchange = () => {
  visible.fill($('all').checked);
  for (const el of $('parts').querySelectorAll('input')) el.checked = $('all').checked;
  updateVisibility();
};
function renderViews() {
  const src = source();
  if (!src) return;
  const compare = onCompression() && compressed;
  $('compare').hidden = !compare;
  const selecting = selectingParts();
  $('tips').hidden = !!compare || selecting;
  $('selectionTips').hidden = !selecting;
  $('selectionCount').textContent = highlighted.size;
  const models = [];
  if (!compare || $('display').selectedIndex !== 2)
    models.push({
      parts: src.parts,
      caption: compare ? '原始 · ' + fmt(compressed.before.faces) + ' 面 · ' + size(src.size) : '',
    });
  if (compare && $('display').selectedIndex !== 1)
    models.push({
      parts: compressed.parts,
      caption:
        '压缩 · ' +
        fmt(compressed.after.faces) +
        ' 面' +
        (compressed.bytes ? ' · ' + size(compressed.bytes.length) : ''),
    });
  show(models, visible, highlighted, selecting ? selectParts : null);
}
$('display').onchange = renderViews;

function updateStrategy() {
  const src = source();
  const supportsSize = !src || src.ext === 'stl';
  $('strategy').options[2].disabled = !supportsSize;
  const preferred = preference('strategy', 'ratio', ['ratio', 'faces', 'mb', 'error']);
  const key = !supportsSize && preferred === 'mb' ? 'ratio' : preferred;
  $('strategy').value = key;
  $('byRatio').hidden = key !== 'ratio';
  $('byTarget').hidden = !['mb', 'faces'].includes(key);
  $('targetLabel').textContent = key === 'mb' ? '目标大小 · MB' : '目标三角面数';
  $('target').min = key === 'mb' ? 0.000134 : 1;
  $('target').step = key === 'mb' ? 'any' : 1;
  if (key !== activeStrategy && !$('byTarget').hidden) {
    const fallback =
      key === 'mb'
        ? Math.max(0.001, (src?.size || 2e6) / 2e6)
        : src
          ? Math.max(1, Math.floor(faceCount(src.parts) / 2))
          : 10000;
    restoreNumber($('target'), 'target.' + key, fallback);
  }
  activeStrategy = key;
  $('percent').textContent = selected('ratio') + '%';
  [...$('presets').children].forEach((btn, j) =>
    pressed(btn, number('ratio') === [75, 50, 25, 10][j] && number('error') === [0.01, 0.05, 0.1, 0.2][j]),
  );
}
function refresh() {
  const src = source(),
    compress = onCompression(),
    output = result(),
    format = selected('format');
  pressed($('convertMode'), !compress);
  pressed($('compressMode'), compress);
  $('conversion').hidden = compress;
  $('compression').hidden = !compress;
  $('display').options[0].textContent = matchMedia('(max-width:630px)').matches ? '上下对比' : '左右对比';
  $('formats').innerHTML = compress
    ? 'STL · 3MF<br>其他格式请先转换'
    : 'STEP · IGES · BREP · STL · 3MF<br>OBJ · PLY · GLB · glTF';
  $('empty').hidden = !!src;
  $('viewfoot').hidden = !src;
  $('reload').disabled = !src || (compress && useResult);
  $('cad').hidden = !isCAD(original?.ext);
  $('inputUnitRow').hidden = !needsUnit(src?.ext) || (compress && useResult);
  $('run').textContent = compress ? '预览压缩' : '开始转换';
  $('run').disabled = !src || (compress && !compressible(src));
  $('next').hidden = compress || !compressible(converted);
  $('download').disabled = !output?.bytes;
  $('restore').disabled = !compressed;
  $('unit').disabled = ['glb', 'gltf'].includes(format);
  if ($('unit').disabled) $('unit').value = 'm';
  $('loss').textContent =
    (original?.extended ? '检测到 3MF 工程或扩展数据，转换仅提取几何。' : '') +
    (['glb', 'gltf'].includes(format)
      ? '静态网格按米输出，保留可用的零件基础色。'
      : '仅导出几何。材质、贴图、CAD 参数和原装配层级会丢失。') +
    (['stl', 'ascii', 'obj', 'ply'].includes(format) ? '此格式不记录单位，打印建议选毫米。' : '');
  $('source').replaceChildren();
  if (compressible(original))
    $('source').add(new Option('原文件 · ' + original.ext.toUpperCase(), 'original'));
  if (compressible(converted))
    $('source').add(new Option('转换结果 · ' + converted.ext.toUpperCase(), 'result'));
  if (!$('source').length) $('source').add(new Option('暂无可用模型', ''));
  $('source').disabled = $('source').length < 2;
  if (compressible(src)) $('source').value = useResult ? 'result' : 'original';
  $('sourceHint').hidden = !!compressible(src) && !(src.ext === 'stl' && src.unit !== 'mm');
  $('sourceHint').textContent =
    src?.ext === 'stl' && src.unit !== 'mm'
      ? '压缩后仍按 ' + src.unit + ' 输出。STL 不记录单位，请确认切片软件中的尺寸。'
      : src?.extended
        ? '该 3MF 含工程设置、材料或其他扩展，不能安全减面。'
        : '可直接打开 STL、标准 3MF，其他格式请先转换。';
  updateStrategy();
  if (src) {
    renderTree(src.parts);
    $('filename').textContent = src.name;
    $('filesize').textContent = size(src.size) + (src.extended ? ' · 含扩展' : '');
    $('partCount').textContent = src.parts.length;
    const stats = (src.stats ||= bounds(src.parts));
    ['dx', 'dy', 'dz'].forEach((id, j) => ($(id).textContent = fmt(stats.size[j])));
    $('faces').textContent = fmt(stats.faces);
    $('vertices').textContent = fmt(stats.vertices);
    renderViews();
  }
  if (output) status(output.message, output.details, output.warn);
  else if (src?.extended)
    status('此 3MF 含扩展或读取警告，已禁用直接压缩。', '转换时只保留支持的静态几何。', true);
  else if (src && isGLTF(src.ext) && Math.max(...src.stats.size) > 10000)
    status(
      '模型尺寸超过 10 米，请核实源文件单位。',
      'glTF 标准单位为米。若源模型实际按毫米建模，可在左侧修改。',
      true,
    );
  else if (src)
    status(
      compress && !compressible(src)
        ? '请先转换为 STL 或 3MF。'
        : !compress && dirty
          ? '离散精度已调整，转换时重新生成网格。'
          : '模型已就绪',
    );
  else status('就绪', '模型不会上传至服务器');
}

function invalidate() {
  if (onCompression()) compressed = null;
  else {
    converted = null;
    if (useResult) {
      compressed = null;
      useResult = false;
    }
  }
  refresh();
}
$('format').onchange = () => {
  if ($('unit').disabled) $('unit').value = preference('unit', 'mm', Object.keys(units));
  invalidate();
};
$('scope').onchange = $('unit').onchange = invalidate;
$('quality').onchange = () => {
  const preset = [
    [0.2, 20],
    [0.1, 15],
    [0.05, 10],
    [0.01, 5],
  ][$('quality').selectedIndex];
  if (preset) {
    [$('linear').value, $('angle').value] = preset;
    remember({ linear: preset[0], angle: preset[1] });
    dirty = true;
    invalidate();
  }
};
$('linear').oninput = $('angle').oninput = () => {
  $('quality').selectedIndex = 4;
  remember({ quality: selected('quality') });
  dirty = true;
  invalidate();
};
$('strategy').onchange = invalidate;
$('target').oninput = () => {
  if ($('target').value && $('target').validity.valid)
    remember({ ['target.' + selected('strategy')]: number('target') });
  invalidate();
};
for (const id of ['ratio', 'error', 'lock']) $(id).oninput = invalidate;
[...$('presets').children].forEach(
  (btn, j) =>
    (btn.onclick = () => {
      $('ratio').value = [75, 50, 25, 10][j];
      $('error').value = [0.01, 0.05, 0.1, 0.2][j];
      remember({ ratio: number('ratio'), error: number('error') });
      invalidate();
    }),
);
$('restore').onclick = () => {
  compressed = null;
  refresh();
};
const elapsed = (start) => ((performance.now() - start) / 1000).toFixed(2) + ' s';
async function convertModel(start) {
  const scope = selected('scope'),
    format = selected('format'),
    unit = selected('unit');
  if (scope === 'selected' && !highlighted.size) throw Error('请在预览中点选或框选零件，也可以点击左侧零件名称。');
  if (original.extended && !confirm('只提取 3MF 静态几何，工程设置、材料和扩展信息将丢失。继续转换？'))
    return;
  if (dirty && isCAD(original.ext)) {
    const data = await read(original.file, original.files, options());
    if (data.parts.length !== original.parts.length)
      throw Error('重新离散后零件数量变化，请重新读取并选择零件。');
    Object.assign(original, data, { stats: null });
    treeParts = original.parts;
    dirty = false;
  }
  const parts = original.parts.filter((_, j) =>
    scope === 'visible' ? visible[j] : scope === 'selected' ? highlighted.has(j) : true,
  );
  if (!parts.length) throw Error('请至少显示一个零件。');
  const split = scope === 'split';
  const { bytes } = await job({ op: 'convert', parts, options: { format, unit, split } }, '正在转换模型…');
  const ext = split ? 'zip' : extension(format);
  if (useResult) compressed = null;
  converted = {
    parts,
    bytes,
    ext,
    unit,
    size: bytes.length,
    name: safeName(original.name.replace(/\.[^.]+$/, '')) + '-converted.' + ext,
    message: '转换完成 · ' + ext.toUpperCase() + ' · ' + size(bytes.length),
    details: parts.length + ' 个零件 · ' + fmt(faceCount(parts)) + ' 面 · ' + elapsed(start),
  };
  refresh();
}
async function compressModel(start) {
  const src = source(),
    strategy = selected('strategy');
  const params = {
    mode: strategy,
    value: number(strategy === 'ratio' ? 'ratio' : 'target'),
    error: number('error'),
    lock: $('lock').checked,
    format: src.ext,
    unit: src.unit,
  };
  if (!params.error || !($('byTarget').hidden || $('target').checkValidity()))
    throw Error('请输入有效的压缩目标和误差上限。');
  const data = await job({ op: 'compress', parts: src.parts, options: params }, '准备压缩网格…');
  const { before: a, after: b, maxError, bytes, unsafe, target, adjusted } = data;
  const delta = b.size
    .map((v, j) => {
      const change = v - a.size[j];
      return change && Math.abs(change) < 0.00005 ? change.toPrecision(2) : fmt(change);
    })
    .join(' / ');
  const volume = a.volume && b.volume !== null ? fmt((b.volume / a.volume - 1) * 100) + '%' : '无法可靠计算';
  const diff = src.size - (bytes?.length || 0);
  const message = unsafe
    ? '检测到新增网格缺陷或零件丢失，已禁止下载。请降低压缩强度。'
    : (diff >= 0 ? '节省 ' : '增大 ') +
      size(Math.abs(diff)) +
      '（' +
      fmt((Math.abs(diff) / src.size) * 100) +
      '%） · ' +
      fmt(a.faces) +
      ' → ' +
      fmt(b.faces) +
      ' 面 · ' +
      elapsed(start);
  const notes = [];
  if (!unsafe) {
    if (adjusted)
      notes.push(
        '为避免新增缺陷或丢失零件，已自动降低压缩强度，实际保留 ' +
          fmt((b.faces / a.faces) * 100) +
          '% 的面。',
      );
    else if (b.faces > target && strategy !== 'error') notes.push('受误差或拓扑限制，未达到目标。');
    if (b.nonManifold || b.flipped || b.degenerate) notes.push('网格仍有缺陷，请在切片软件中检查。');
    else if (b.open) notes.push('原模型有开放边界，压缩后仍未封闭。打印前请检查。');
  }
  const details =
    notes.join('') +
    (data.heightfields === src.parts.length ? '浮雕减面 · 估算最大高度误差 ' : '估算误差 ') +
    fmt(maxError) +
    ' mm · 尺寸变化 X/Y/Z ' +
    delta +
    ' mm · 体积变化 ' +
    volume +
    '\n' +
    ['开放边', '非流形边', '退化面', '方向异常边']
      .map((name, j) => {
        const k = ['open', 'nonManifold', 'degenerate', 'flipped'][j];
        return name + ' ' + a[k] + ' → ' + b[k];
      })
      .join(' · ');
  compressed = {
    ...data,
    message,
    details,
    warn: unsafe || diff < 0 || !!(b.open || b.nonManifold || b.flipped || b.degenerate),
    name: safeName(src.name.replace(/\.[^.]+$/, '')) + '-compressed.' + src.ext,
  };
  refresh();
}
$('run').onclick = () =>
  perform(() => (onCompression() ? compressModel(performance.now()) : convertModel(performance.now())));
$('download').onclick = () => {
  const out = result();
  if (!out?.bytes) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([out.bytes], { type: 'application/octet-stream' }));
  a.download = out.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
refresh();
