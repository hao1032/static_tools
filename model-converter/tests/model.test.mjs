import test from 'node:test';
import assert from 'node:assert/strict';
import { bounds, inspect, normalize } from '../mesh-analysis.js';
import { encode, convert, extension } from '../converter.js';
import { simplify } from '../compressor.js';
import { load, sample } from '../model-io.js';
import { zipSync, unzipSync, strFromU8, strToU8 } from '../vendor/fflate.js';

globalThis.ProgressEvent ??= class ProgressEvent extends Event {};
function cube(x = 0) {
  return {
    name: '方块' + x,
    p: new Float32Array(
      [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10].map((v, j) =>
        j % 3 === 0 ? v + x : v,
      ),
    ),
    i: new Uint32Array([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4,
      7,
    ]),
  };
}
async function parse(bytes, ext, unit = 'mm') {
  const file = new File([bytes], 'test.' + ext);
  return load(file, [file], { unit });
}
function close(a, b) {
  assert.ok(Math.abs(a - b) < 0.0001, a + ' != ' + b);
}
for (const format of ['stl', 'ascii', 'obj', 'ply', '3mf', 'gltf', 'glb']) {
  test(format + ' roundtrip preserves coordinates and faces', async () => {
    const parts = [cube(-7), cube(25)];
    const unit = ['glb', 'gltf'].includes(format) ? 'm' : 'cm';
    const bytes = await encode(parts, format, unit);
    const read = await parse(bytes, extension(format), unit);
    const result = bounds(read.parts);
    assert.equal(result.faces, 24);
    result.size.forEach((v, j) => close(v, [42, 10, 10][j]));
    close(result.min[0], -7);
    close(result.max[2], 10);
    if (format === '3mf') {
      assert.equal(read.extended, false);
      assert.equal(read.parts.length, 2);
      assert.equal(read.unit, 'cm');
    }
    if (format === 'stl') assert.equal(bytes.length, 84 + 24 * 50);
  });
}

test('3MF item placement and slicer metadata', async () => {
  const files = unzipSync(await encode([cube()], '3mf'));
  const key = '3D/3dmodel.model';
  const xml = strFromU8(files[key]).replace('<item ', '<item transform="1 0 0 0 1 0 0 0 1 12 20 30" ');
  files[key] = strToU8(xml);
  const data = await parse(zipSync(files), '3mf');
  assert.deepEqual(bounds(data.parts).min, [12, 20, 30]);
  files['Metadata/project_settings.config'] = strToU8('{}');
  assert.equal((await parse(zipSync(files), '3mf')).extended, true);
});
test('per-part ZIP uses safe unique paths', async () => {
  const a = cube(),
    b = cube(50);
  a.name = b.name = '../a';
  const zip = await convert([a, b], { format: 'stl', split: true, unit: 'mm' }, () => {});
  const files = unzipSync(zip);
  assert.equal(Object.keys(files).length, 2);
  for (const [name, bytes] of Object.entries(files)) {
    assert.ok(!name.includes('/'));
    assert.equal(bytes.length, 684);
  }
});
test('model diagnostics detect boundaries, defects and missing shells', async () => {
  const a = cube();
  close(inspect(a).volume, 1000);
  assert.equal(inspect({ ...a, i: a.i.slice(3) }).open, 3);
  const bad = inspect({ ...a, i: new Uint32Array([...a.i, 0, 0, 1]) });
  assert.ok(bad.nonManifold && bad.degenerate);
  const { parts } = await parse(await encode([a, cube(40)], 'stl'), 'stl');
  assert.equal(inspect(parts[0], parts[0].i.slice(0, 36)).lost, 1);
});
test('all compression strategies preserve input and protect topology', async () => {
  const parts = await sample(),
    copy = structuredClone(parts);
  for (const [mode, value] of [
    ['ratio', 50],
    ['faces', 10000],
    ['mb', 0.55],
    ['error', 0],
  ]) {
    const r = await simplify(parts, { mode, value, error: 0.05, lock: true });
    assert.equal(r.unsafe, false);
    assert.ok(r.after.faces < r.before.faces);
    assert.equal(r.after.open, 0);
    assert.ok(r.maxError <= 0.05001);
    assert.ok(r.after.volume > 0);
    if (mode === 'mb') assert.ok((await encode(r.parts, 'stl')).length <= 550000);
  }
  assert.deepEqual(parts, copy);
});
test('irregular relief compression falls back without changing the source or opening new edges', async () => {
  // A small reproducible height field with steep ridges and a single open perimeter.
  const width = 40;
  const p = new Float32Array(3 * width * width);
  const i = new Uint32Array(6 * (width - 1) ** 2);
  let seed = 10,
    offset = 0;
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const a = x + y * width;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      p.set([x * 0.0725, y * 0.0725, (seed >>> 28) * 0.0375], 3 * a);
      if (!x || !y) continue;
      i.set([a - width - 1, a - width, a, a - width - 1, a, a - 1], offset);
      offset += 6;
    }
  }
  p[3 * (width + 1)] += 0.0001; // Off-grid vertex must keep the general mesh path.
  const original = structuredClone({ p, i });
  const r = await simplify([{ p, i }], { mode: 'ratio', value: 10, error: 0.2, lock: true });
  assert.equal(r.heightfields, 0);
  assert.equal(r.adjusted, true);
  assert.equal(r.unsafe, false);
  assert.ok(r.after.faces > r.target && r.after.faces < r.before.faces);
  assert.ok(r.maxError <= 0.2);
  assert.deepEqual({ p, i }, original);
  const reopened = await parse(await encode(r.parts, 'stl'), 'stl');
  assert.equal(r.after.open, 4 * (width - 1));
  assert.equal(r.after.volume, null);
  assert.deepEqual(inspect(reopened.parts[0]), inspect(original));
});
test('fallback keeps blocking output if a disconnected shell is lost at every target', async () => {
  const vertices = [];
  for (let x = 0; x < 8; x += 2) vertices.push(x, 0, 0, x + 1, 0, 0, x, 1, 0);
  const part = { p: new Float32Array(vertices), i: Uint32Array.from({ length: 12 }, (_, j) => j) };
  const r = await simplify([part], { mode: 'faces', value: 1, error: 5, lock: false });
  assert.equal(r.adjusted, true);
  assert.equal(r.unsafe, true);
  assert.ok(r.after.faces < r.before.faces);
});
test('reject corrupt meshes and missing local glTF files', async () => {
  await assert.rejects(parse(new Uint8Array(50), 'stl'));
  await assert.rejects(normalize([{ ...cube(), i: new Uint32Array([0, 1, 99]) }]));
  const json = { asset: { version: '2.0' }, buffers: [{ uri: 'missing.bin', byteLength: 3 }] };
  await assert.rejects(parse(strToU8(JSON.stringify(json)), 'gltf', 'm'), /missing.bin/);
});
