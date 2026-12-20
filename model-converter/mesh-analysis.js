import { MeshoptSimplifier as meshopt } from './vendor/meshopt_simplifier.js';

export const unitScale = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8, um: 0.001 };
export const faceCount = (parts) => parts.reduce((n, a) => n + a.i.length / 3, 0);

export function compact(p, indices) {
  const [map, count] = meshopt.compactMesh(indices);
  const xyz = new Float32Array(count * 3);
  for (let j = 0; j < map.length; ++j) {
    const id = map[j];
    if (id >= count) continue;
    for (let k = 0; k < 3; ++k) xyz[3 * id + k] = p[3 * j + k];
  }
  return { p: xyz, i: indices };
}

// Weld only exact matches, within each part. CAD faces and STL facets often share no indices.
export async function normalize(parts, scale = 1) {
  await meshopt.ready;
  if (!parts.length) throw Error('没有找到可用的三角网格。');
  for (const [j, a] of parts.entries()) {
    a.name = a.name?.trim() || '零件 ' + (j + 1);
    if (!a.p.length || a.p.length % 3 || !a.i.length || a.i.length % 3)
      throw Error(a.name + ' 缺少完整的三角形。');
    for (let k = 0; k < a.p.length; ++k) {
      a.p[k] *= scale;
      if (a.p[k] === 0) a.p[k] = 0; // canonicalize signed zero before welding
      if (!Number.isFinite(a.p[k])) throw Error('模型包含无效坐标。');
    }
    const map = meshopt.generatePositionRemap(a.p, 3);
    for (let k = 0; k < a.i.length; ++k) {
      if (a.i[k] >= map.length) throw Error('模型顶点索引越界。');
      a.i[k] = map[a.i[k]];
    }
    Object.assign(a, compact(a.p, a.i));
  }
  return parts;
}

export function bounds(parts) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  let vertices = 0;
  for (const { p } of parts) {
    vertices += p.length / 3;
    for (let k = 0; k < p.length; k++) {
      const axis = k % 3;
      min[axis] = Math.min(min[axis], p[k]);
      max[axis] = Math.max(max[axis], p[k]);
    }
  }
  return { min, max, size: max.map((v, j) => v - min[j]), vertices, faces: faceCount(parts) };
}

export function normal(p, a, b, c, out) {
  const x = p[b] - p[a],
    y = p[b + 1] - p[a + 1],
    z = p[b + 2] - p[a + 2];
  const u = p[c] - p[a],
    v = p[c + 1] - p[a + 1],
    w = p[c + 2] - p[a + 2];
  out[0] = y * w - z * v;
  out[1] = z * u - x * w;
  out[2] = x * v - y * u;
}

// Check surviving shells separately so retries don't rebuild the source edge table.
export function lostComponents({ p, i }, survivors) {
  const parent = new Int32Array(p.length / 3).fill(-1);
  function root(a) {
    while (parent[a] >= 0) {
      if (parent[parent[a]] >= 0) parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  }
  function join(a, b) {
    let x = root(a),
      y = root(b);
    if (x === y) return;
    if (parent[x] > parent[y]) [x, y] = [y, x];
    parent[x] += parent[y];
    parent[y] = x;
  }
  for (let k = 0; k < i.length; k += 3) {
    join(i[k], i[k + 1]);
    join(i[k], i[k + 2]);
  }
  const seen = new Uint8Array(parent.length);
  for (const a of survivors) seen[root(a)] = 1;
  let lost = 0;
  for (let j = 0; j < parent.length; j++) if (parent[j] < 0 && !seen[j]) lost++;
  return lost;
}

// Store a single edge offset per slot, avoiding a JS Map entry for every mesh edge.
export function inspect({ p, i }, survivors, defects) {
  const capacity = Math.ceil(i.length * 1.36) + 1;
  const slots = new Uint32Array(capacity),
    counts = new Uint8Array(capacity);
  const next = (k) => (k % 3 === 2 ? k - 2 : k + 1);
  const n = [0, 0, 0];
  let open = 0,
    nonManifold = 0,
    degenerate = 0,
    flipped = 0,
    volume = 0;
  for (let k = 0; k < i.length; k++) {
    const a = i[k],
      b = i[next(k)];
    if (k % 3 === 0) {
      normal(p, 3 * a, 3 * b, 3 * i[k + 2], n);
      if (!n[0] && !n[1] && !n[2]) {
        degenerate++;
        if (defects) defects[a] = defects[b] = defects[i[k + 2]] = 1;
      }
      volume += (p[3 * a] - p[0]) * n[0] + (p[3 * a + 1] - p[1]) * n[1] + (p[3 * a + 2] - p[2]) * n[2];
    }
    let h = ((Math.imul(Math.min(a, b), 73856093) ^ Math.imul(Math.max(a, b), 19349663)) >>> 0) % capacity;
    while (slots[h]) {
      const t = slots[h] - 1,
        u = i[t],
        v = i[next(t)];
      if ((u === a && v === b) || (u === b && v === a)) break;
      if (++h === capacity) h = 0;
    }
    if (!counts[h]) {
      slots[h] = k + 1;
      open++;
    } else if (counts[h] === 1) {
      open--;
      if (i[slots[h] - 1] === a) {
        flipped++;
        if (defects) defects[a] = defects[b] = 1;
      }
    } else if (counts[h] === 2) {
      nonManifold++;
      if (defects) defects[a] = defects[b] = 1;
    }
    if (counts[h] < 3) counts[h]++;
  }
  return {
    open,
    nonManifold,
    degenerate,
    flipped,
    lost: survivors ? lostComponents({ p, i }, survivors) : 0,
    volume: open || nonManifold || flipped || degenerate ? null : Math.abs(volume / 6),
  };
}
