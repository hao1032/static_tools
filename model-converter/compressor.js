import { MeshoptSimplifier as meshopt } from './vendor/meshopt_simplifier.js';
import { bounds, compact, faceCount, inspect } from './mesh-analysis.js';

export async function simplify(parts, { mode, value, error, lock }, progress = () => {}) {
  await meshopt.ready;
  const total = faceCount(parts);
  const target =
    mode === 'ratio'
      ? Math.round((total * value) / 100)
      : mode === 'mb'
        ? Math.floor((value * 1e6 - 84) / 50)
        : mode === 'error'
          ? parts.length
          : value;
  if (target < 1 || !Number.isFinite(target) || !Number.isFinite(error) || error <= 0)
    throw Error('请检查目标面数、文件大小和误差上限。');
  const flags = ['ErrorAbsolute', 'PreserveFolds'];
  if (lock) flags.push('LockBorder');
  const output = [];
  const stats = (list) => ({
    ...bounds(list),
    open: 0,
    nonManifold: 0,
    degenerate: 0,
    flipped: 0,
    volume: 0,
  });
  const before = stats(parts),
    after = stats([]);
  let maxError = 0,
    unsafe = false;
  for (const [j, part] of parts.entries()) {
    progress('正在减面并检查网格 · ' + (j + 1) + ' / ' + parts.length);
    const { p, i } = part;
    const goal = Math.max(1, Math.round((target / total) * (i.length / 3))) * 3;
    let [reduced, err] = goal >= i.length ? [i.slice(), 0] : meshopt.simplify(i, p, 3, goal, error, flags);
    if (!reduced.length) throw Error(part.name + ' 将丢失，请提高保留比例。');
    let src = inspect(part, reduced);
    const defects = new Uint8Array(p.length / 3);
    let dest = inspect({ p, i: reduced }, null, defects);
    // Retry from the original topology, locking rings around problem vertices.
    // Indices must stay in the source coordinate space until the last attempt.
    for (
      let pass = 1;
      pass <= 3 &&
      (dest.nonManifold > src.nonManifold || dest.flipped > src.flipped || dest.degenerate > src.degenerate);
      pass++
    ) {
      progress('保护局部细节并重新减面 · ' + pass + ' / 3');
      for (let ring = 0; ring < pass + 1; ring++) {
        const prev = defects.slice();
        for (let t = 0; t < i.length; t += 3) {
          const x = i[t],
            y = i[t + 1],
            z = i[t + 2];
          if (prev[x] || prev[y] || prev[z]) defects[x] = defects[y] = defects[z] = 1;
        }
      }
      [reduced, err] = meshopt.simplifyWithAttributes(
        i,
        p,
        3,
        new Float32Array(0),
        0,
        [],
        defects,
        goal,
        error,
        flags,
      );
      if (!reduced.length) throw Error('减面将丢失零件，请降低压缩强度。');
      src = inspect(part, reduced);
      dest = inspect({ p, i: reduced }, null, defects);
    }
    maxError = Math.max(maxError, err);
    const result = { ...part, ...compact(p, reduced) };
    for (const key of ['open', 'nonManifold', 'degenerate', 'flipped']) {
      before[key] += src[key];
      after[key] += dest[key];
      if (dest[key] > src[key]) unsafe = true;
    }
    if (src.lost) unsafe = true;
    for (const [s, v] of [
      [before, src],
      [after, dest],
    ]) {
      s.volume = s.volume === null || v.volume === null ? null : s.volume + v.volume;
    }
    output.push(result);
  }
  Object.assign(after, bounds(output));
  return { parts: output, before, after, maxError, unsafe, target };
}
