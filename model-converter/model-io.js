import * as T from './vendor/three.js';
import { normalize, unitScale } from './mesh-analysis.js';

export const isCAD = (ext) => ['step', 'stp', 'iges', 'igs', 'brep'].includes(ext);
export const isGLTF = (ext) => ['glb', 'gltf'].includes(ext);
export const needsUnit = (ext) => ['brep', 'stl', 'obj', 'ply'].includes(ext) || isGLTF(ext);
export const text = (buffer) => new TextDecoder().decode(buffer);

async function cad(bytes, ext, { linear, angle, unit }) {
  const { default: init } = await import('./vendor/occt-import-js.js');
  const lib = await init({ locateFile: (name) => new URL('./vendor/' + name, import.meta.url).href });
  const fn = ext === 'brep' ? 'ReadBrepFile' : ext.startsWith('i') ? 'ReadIgesFile' : 'ReadStepFile';
  const data = lib[fn](bytes, {
    linearUnit: 'millimeter',
    linearDeflectionType: 'absolute_value',
    linearDeflection: linear / (ext === 'brep' ? unitScale[unit] : 1),
    angularDeflection: (angle * Math.PI) / 180,
  });
  if (!data.success) throw Error('CAD 解析失败，请检查文件完整性及外部装配引用。');
  const parts = [];
  function visit(node, path) {
    const group = node.name ? [...path, node.name] : path;
    for (const id of node.meshes) {
      const mesh = data.meshes[id];
      if (!mesh.index.array.length) continue;
      parts.push({
        name: mesh.name || node.name,
        path: mesh.name === node.name ? path : group,
        color: mesh.color,
        p: new Float32Array(mesh.attributes.position.array),
        i: new Uint32Array(mesh.index.array),
      });
    }
    for (const child of node.children) visit(child, group);
  }
  visit(data.root, []);
  return parts;
}

function fromScene(scene, yUp = false) {
  const parts = [];
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.isSkinnedMesh || obj.isInstancedMesh || obj.morphTargetInfluences?.length)
      throw Error('仅支持静态三角网格，请先烘焙骨骼、变形或实例。');
    const geometry = obj.geometry;
    const position = geometry.getAttribute('position');
    const matrix = obj.matrixWorld.clone();
    if (yUp) matrix.premultiply(new T.Matrix4().makeRotationX(Math.PI / 2));
    const p = new Float32Array(position.count * 3),
      v = new T.Vector3();
    for (let j = 0; j < position.count; j++)
      v.fromBufferAttribute(position, j)
        .applyMatrix4(matrix)
        .toArray(p, j * 3);
    const i = geometry.index
      ? new Uint32Array(geometry.index.array)
      : Uint32Array.from({ length: position.count }, (_, j) => j);
    if (matrix.determinant() < 0)
      for (let j = 0; j < i.length; j += 3) [i[j + 1], i[j + 2]] = [i[j + 2], i[j + 1]];
    const path = [];
    for (let parent = obj.parent; parent; parent = parent.parent) if (parent.name) path.unshift(parent.name);
    parts.push({ name: obj.name, path, p, i, color: yUp ? obj.material?.color?.toArray() : undefined });
  });
  return parts;
}

// Resolve glTF dependencies exclusively from local buffers. Never request URLs from the model.
async function readGLTF(bytes, files) {
  let json, bin;
  if (text(bytes.subarray(0, 4)) === 'glTF') {
    const view = new DataView(bytes.buffer);
    const end = 20 + view.getUint32(12, true);
    json = JSON.parse(text(bytes.subarray(20, end)));
    if (end + 8 <= bytes.length) bin = bytes.subarray(end + 8, end + 8 + view.getUint32(end, true));
  } else json = JSON.parse(text(bytes));
  if (json.animations?.length || json.skins?.length) throw Error('暂不支持动画或骨骼模型，请导出静态网格。');
  if (json.extensionsRequired?.some((x) => /draco|meshopt|instancing/i.test(x)))
    throw Error('请先解码压缩网格或展开实例。');
  delete json.images;
  delete json.textures;
  json.materials = (json.materials || []).map((m) => ({
    pbrMetallicRoughness: { baseColorFactor: m.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1] },
  }));
  const urls = [];
  try {
    for (const buffer of json.buffers || []) {
      if (buffer.uri?.startsWith('data:')) continue;
      const name = buffer.uri && decodeURIComponent(buffer.uri.split('/').pop());
      const file = name ? files.find((f) => f.name === name) : bin && new Blob([bin]);
      if (!file) throw Error('请同时选择 glTF 和配套的 ' + (name || 'BIN 文件') + '。');
      buffer.uri = URL.createObjectURL(file);
      urls.push(buffer.uri);
    }
    const manager = new T.LoadingManager();
    manager.setURLModifier((url) => {
      if (urls.includes(url) || url.startsWith('data:')) return url;
      throw Error('已阻止模型引用外部资源。');
    });
    const result = await new T.GLTFLoader(manager).parseAsync(json, '');
    return fromScene(result.scene, true);
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url));
  }
}

export async function load(file, files, options) {
  const ext = file.name.split('.').pop().toLowerCase();
  const data = await file.arrayBuffer(),
    bytes = new Uint8Array(data);
  let unit = needsUnit(ext) ? options.unit : 'mm',
    parts,
    extended = false;
  if (isCAD(ext)) parts = await cad(bytes, ext, options);
  else if (ext === '3mf') ({ parts, unit, extended } = await (await import('./three-mf.js')).read3mf(bytes));
  else if (isGLTF(ext)) parts = await readGLTF(bytes, files);
  else if (ext === 'obj') parts = fromScene(new T.OBJLoader().parse(text(bytes)));
  else if (ext === 'stl' || ext === 'ply') {
    if (ext === 'stl') {
      const view = new DataView(data);
      const count = data.byteLength >= 84 ? view.getUint32(80, true) : 0;
      if (count > 0 && 84 + count * 50 === data.byteLength) {
        // Read positions directly. Avoid a redundant normal stream and a second position copy.
        const p = new Float32Array(count * 9),
          i = new Uint32Array(count * 3);
        for (let j = 0; j < count; j++) {
          for (let k = 0; k < 9; k++) p[9 * j + k] = view.getFloat32(96 + 50 * j + 4 * k, true);
          i[3 * j] = 3 * j;
          i[3 * j + 1] = 3 * j + 1;
          i[3 * j + 2] = 3 * j + 2;
        }
        parts = [{ p, i }];
      } else {
        if (!/^\s*solid/i.test(text(bytes.subarray(0, 80)))) throw Error('STL 文件不完整或三角面数量错误。');
        const ascii = text(bytes).trimStart();
        if (!/endsolid/i.test(ascii)) throw Error('ASCII STL 未完整结束。');
        parts = fromScene(new T.Mesh(new T.STLLoader().parse(ascii)));
      }
    } else {
      if (!/element\s+face\s+[1-9]/i.test(text(bytes.subarray(0, 65536))))
        throw Error('PLY 文件缺少面，暂不支持点云。');
      const geometry = new T.PLYLoader().parse(data);
      parts = fromScene(new T.Mesh(geometry));
    }
    parts[0].name = file.name.replace(/\.[^.]+$/, '');
  } else throw Error('不支持此文件类型。');
  return { parts: await normalize(parts, unitScale[unit]), unit, extended };
}

// A locally generated printable flange with six bolt holes.
export async function sample() {
  function ring(x, y, r, n) {
    return Array.from({ length: n }, (_, k) => {
      const angle = (2 * Math.PI * k) / n;
      return new T.Vector2(x + r * Math.cos(angle), y + r * Math.sin(angle));
    });
  }
  const shape = new T.Shape(ring(0, 0, 52, 192));
  for (let j = 0; j < 7; j++) {
    const r = j === 6 ? 0 : 39,
      a = (j * Math.PI) / 3;
    const hole = new T.Path(ring(r * Math.cos(a), r * Math.sin(a), r ? 4.5 : 20, r ? 96 : 192));
    shape.holes.push(hole);
  }
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 12,
    bevelSegments: 4,
    bevelThickness: 0.8,
    bevelSize: 0.8,
    curveSegments: 96,
  });
  const parts = fromScene(new T.Mesh(geo));
  parts[0].name = '六孔法兰';
  return normalize(parts);
}
