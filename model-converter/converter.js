import { bounds, faceCount, normal, unitScale } from './mesh-analysis.js';
import { zipSync } from './vendor/fflate.js';

const utf8 = (s) => new TextEncoder().encode(s);
export const safeName = (s) => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 100) || 'model';
export const extension = (fmt) => (fmt === 'ascii' ? 'stl' : fmt);

function stl(parts, scale, ascii) {
  const size = faceCount(parts);
  const bytes = ascii ? null : new Uint8Array(84 + 50 * size);
  const view = bytes && new DataView(bytes.buffer);
  view?.setUint32(80, size, true);
  let offset = 84,
    lines = 'solid model\n';
  const n = [0, 0, 0];
  function triplet(x, y, z) {
    if (ascii) lines += x + ' ' + y + ' ' + z + '\n';
    else {
      view.setFloat32(offset, x, true);
      view.setFloat32(offset + 4, y, true);
      view.setFloat32(offset + 8, z, true);
      offset += 12;
    }
  }
  for (const { p, i } of parts) {
    for (let j = 0; j < i.length; j += 3) {
      normal(p, 3 * i[j], 3 * i[j + 1], 3 * i[j + 2], n);
      const len = Math.hypot(...n) || 1;
      if (ascii) lines += 'facet normal ';
      triplet(n[0] / len, n[1] / len, n[2] / len);
      if (ascii) lines += 'outer loop\n';
      for (let k = 0; k < 3; k++) {
        const a = 3 * i[j + k];
        if (ascii) lines += 'vertex ';
        triplet(p[a] / scale, p[a + 1] / scale, p[a + 2] / scale);
      }
      if (ascii) lines += 'endloop\nendfacet\n';
      else offset += 2;
    }
  }
  return bytes || utf8(lines + 'endsolid model\n');
}

function obj(parts, scale) {
  let text = '',
    offset = 1;
  for (const { p, i, name } of parts) {
    text += 'o ' + safeName(name) + '\n';
    for (let j = 0; j < p.length; j += 3)
      text += 'v ' + p[j] / scale + ' ' + p[j + 1] / scale + ' ' + p[j + 2] / scale + '\n';
    for (let j = 0; j < i.length; j += 3)
      text += 'f ' + (i[j] + offset) + ' ' + (i[j + 1] + offset) + ' ' + (i[j + 2] + offset) + '\n';
    offset += p.length / 3;
  }
  return utf8(text);
}

function ply(parts, scale) {
  const { vertices, faces } = bounds(parts);
  const header = utf8(
    [
      'ply',
      'format binary_little_endian 1.0',
      'element vertex ' + vertices,
      'property float x',
      'property float y',
      'property float z',
      'element face ' + faces,
      'property list uchar uint vertex_indices',
      'end_header',
      '',
    ].join('\n'),
  );
  const bytes = new Uint8Array(header.length + vertices * 12 + faces * 13);
  bytes.set(header);
  const view = new DataView(bytes.buffer);
  let v = header.length,
    f = v + 12 * vertices,
    offset = 0;
  for (const { p, i } of parts) {
    for (const x of p) {
      view.setFloat32(v, x / scale, true);
      v += 4;
    }
    for (let j = 0; j < i.length; j++) {
      if (!(j % 3)) bytes[f++] = 3;
      view.setUint32(f, i[j] + offset, true);
      f += 4;
    }
    offset += p.length / 3;
  }
  return bytes;
}

// glTF coordinates are Y-up, in metres. A single embedded buffer keeps downloads portable.
function gltf(parts, binary) {
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    buffers: [],
    bufferViews: [],
    accessors: [],
    materials: [],
  };
  const bin = new Uint8Array(parts.reduce((sum, { p, i }) => sum + p.byteLength + i.byteLength, 0));
  let offset = 0;
  function accessor(array, type, componentType, extras = {}) {
    const bufferView =
      json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: array.byteLength }) - 1;
    bin.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), offset);
    offset += array.byteLength;
    return (
      json.accessors.push({
        bufferView,
        componentType,
        type,
        count: array.length / (type === 'VEC3' ? 3 : 1),
        ...extras,
      }) - 1
    );
  }
  for (const [mesh, { name, p, i, color }] of parts.entries()) {
    const xyz = new Float32Array(p.length);
    for (let j = 0; j < p.length; j += 3) {
      xyz[j] = p[j] / 1000;
      xyz[j + 1] = p[j + 2] / 1000;
      xyz[j + 2] = -p[j + 1] / 1000;
    }
    const { min, max } = bounds([{ p: xyz, i }]);
    const primitive = {
      attributes: { POSITION: accessor(xyz, 'VEC3', 5126, { min, max }) },
      indices: accessor(i, 'SCALAR', 5125),
    };
    if (color)
      primitive.material =
        json.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0 } }) -
        1;
    json.scenes[0].nodes.push(mesh);
    json.nodes.push({ name, mesh });
    json.meshes.push({ primitives: [primitive] });
  }
  if (!json.materials.length) delete json.materials;
  json.buffers.push({ byteLength: bin.length });
  if (!binary) {
    let data = '';
    for (let j = 0; j < bin.length; j += 24576)
      data += btoa(String.fromCharCode(...bin.subarray(j, j + 24576)));
    json.buffers[0].uri = 'data:application/octet-stream;base64,' + data;
    return utf8(JSON.stringify(json));
  }
  const meta = utf8(JSON.stringify(json)),
    padded = Math.ceil(meta.length / 4) * 4;
  const glb = new Uint8Array(28 + padded + bin.length);
  glb.fill(32, 20, 20 + padded);
  glb.set(meta, 20);
  glb.set(bin, 28 + padded);
  new Uint32Array(glb.buffer, 0, 5).set([0x46546c67, 2, glb.length, padded, 0x4e4f534a]);
  new Uint32Array(glb.buffer, 20 + padded, 2).set([bin.length, 0x004e4942]);
  return glb;
}

export async function encode(parts, format, unit = 'mm') {
  const scale = unitScale[unit];
  if (!parts.length || !scale) throw Error('请选择要导出的零件和有效单位。');
  switch (format) {
    case 'stl':
    case 'ascii':
      return stl(parts, scale, format === 'ascii');
    case 'obj':
      return obj(parts, scale);
    case 'ply':
      return ply(parts, scale);
    case 'glb':
    case 'gltf':
      return gltf(parts, format === 'glb');
    case '3mf':
      return (await import('./three-mf.js')).write3mf(parts, unit);
    default:
      throw Error('不支持的输出格式。');
  }
}

export async function convert(parts, { format, unit, split }, progress) {
  if (!split) return encode(parts, format, unit);
  const files = Object.create(null);
  for (const [j, a] of parts.entries()) {
    progress('正在导出零件 ' + (j + 1) + ' / ' + parts.length);
    files[j + 1 + '-' + safeName(a.name) + '.' + extension(format)] = await encode([a], format, unit);
  }
  return zipSync(files, { level: 4 });
}
