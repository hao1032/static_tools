// Run explicitly with Node 22+; tests mesh processing, not rendering or browser memory.
import { simplify } from '../compressor.js';
import { encode } from '../converter.js';
import { normalize } from '../mesh-analysis.js';
import assert from 'node:assert/strict';

for (const [width, height] of [
  [250, 200],
  [1000, 500],
  [2500, 1000],
]) {
  const count = width * height;
  const p = new Float32Array(count * 3),
    i = new Uint32Array(6 * count);
  for (let x = 0; x < width; x++)
    for (let y = 0; y < height; y++) {
      const s = (2 * Math.PI * x) / width,
        t = (2 * Math.PI * y) / height;
      const r = 50 + 10 * Math.cos(t);
      const a = x * height + y,
        b = ((x + 1) % width) * height + y,
        c = x * height + ((y + 1) % height),
        d = ((x + 1) % width) * height + ((y + 1) % height);
      p.set([r * Math.cos(s), r * Math.sin(s), 10 * Math.sin(t)], 3 * a);
      i.set([a, b, c, c, b, d], 6 * a);
    }
  const start = performance.now();
  const parts = await normalize([{ p, i, name: 'torus' }]);
  const result = await simplify(parts, { mode: 'ratio', value: 50, error: 0.05, lock: true });
  const bytes = await encode(result.parts, 'stl');
  console.log({
    faces: result.before.faces,
    result: result.after.faces,
    bytes: bytes.length,
    seconds: (performance.now() - start) / 1000,
    peakRSSMiB: process.resourceUsage().maxRSS / 1024,
  });
  assert.equal(result.unsafe, false);
  assert.equal(result.after.open, 0);
  assert.ok(result.after.faces < result.before.faces);
}
