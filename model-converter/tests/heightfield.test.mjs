import test from 'node:test';
import assert from 'node:assert/strict';
import { simplify } from '../compressor.js';
import { simplifyHeightfield } from '../heightfield.js';
import { inspect } from '../mesh-analysis.js';

function grid(width, height, z) {
  const p = [],
    i = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = y * width + x;
      p.push(x, y, z(x, y));
      if (x && y) i.push(a - width - 1, a - width, a, a - width - 1, a, a - 1);
    }
  }
  return { p: new Float32Array(p), i: new Uint32Array(i) };
}

// Evaluate the actual triangles independently of the decimator's grid traversal.
function heightAt({ p, i }, x, y) {
  for (let j = 0; j < i.length; j += 3) {
    const a = i[j] * 3,
      b = i[j + 1] * 3,
      c = i[j + 2] * 3;
    const cross = (u, v) => (p[u] - x) * (p[v + 1] - y) - (p[u + 1] - y) * (p[v] - x);
    const u = cross(b, c),
      v = cross(c, a),
      w = cross(a, b);
    if (Math.min(u, v, w) < 0 && Math.max(u, v, w) > 0) continue;
    return (u * p[a + 2] + v * p[b + 2] + w * p[c + 2]) / (u + v + w);
  }
  assert.fail('Hole at ' + x + ', ' + y);
}

function checkProjection({ p, i }, sign) {
  for (let j = 0; j < i.length; j += 3) {
    const a = i[j] * 3,
      b = i[j + 1] * 3,
      c = i[j + 2] * 3;
    const area = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
    assert.equal(Math.sign(area), sign);
  }
}

test('regular relief reaches 10% with its perimeter intact and no projected folds', async () => {
  const part = grid(64, 48, (x, y) => Math.sin(x * 0.07) * Math.cos(y * 0.08));
  const copy = structuredClone(part);
  const result = await simplify([part], { mode: 'ratio', value: 10, error: 0.2, lock: true });
  assert.equal(result.heightfields, 1);
  assert.equal(result.adjusted, false);
  assert.equal(result.unsafe, false);
  assert.ok(Math.abs(result.target - result.after.faces) <= 1);
  assert.ok(result.maxError <= 0.2);
  assert.deepEqual(inspect(result.parts[0]), inspect(part));
  assert.deepEqual(copy, part);
  checkProjection(result.parts[0], 1);
});

test('height limit holds between grid samples for both diagonals and windings', () => {
  for (const mirror of [1, -1])
    for (const reverse of [false, true]) {
      const part = grid(8, 6, (x, y) => Math.sin(2 * x + y) * 0.25 + (x > 4 ? 2 : 0));
      for (let k = 0; k < part.p.length; k += 3) part.p[k] *= mirror;
      if (reverse) part.i.reverse();
      const { reduced, err } = simplifyHeightfield(part, 3, 0.22);
      const out = { p: part.p, i: reduced };
      checkProjection(out, mirror * (reverse ? -1 : 1));
      assert.ok(reduced.length < part.i.length);
      assert.ok(err <= 0.22);
      for (let y = 0; y <= 5; y += 0.125)
        for (let x = 0; x <= 7; x += 0.125) {
          const diff = Math.abs(heightAt(part, x * mirror, y) - heightAt(out, x * mirror, y));
          assert.ok(diff <= err + 1e-9, diff + ' > ' + err);
        }
    }
});

test('incomplete, overlapping and inconsistent grids cannot use heightfield reduction', () => {
  const part = grid(5, 4, () => 0);
  const bad = part.i.slice();
  bad.set(bad.slice(0, 3), 3);
  assert.equal(simplifyHeightfield({ ...part, i: bad }, 3, 0.2), null);
  assert.equal(simplifyHeightfield({ ...part, i: part.i.slice(3) }, 3, 0.2), null);
  bad.set([0, 1, 5, 1, 6, 5], 0);
  assert.equal(simplifyHeightfield({ ...part, i: bad }, 3, 0.2), null);
  part.p[3] = part.p[0];
  assert.equal(simplifyHeightfield(part, 3, 0.2), null);
});
