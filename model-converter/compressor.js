import { MeshoptSimplifier as meshopt } from './vendor/meshopt_simplifier.js';
import { bounds, compact, faceCount, inspect, lostComponents } from './mesh-analysis.js';
import { simplifyHeightfield } from './heightfield.js';

const checks = ['open', 'nonManifold', 'degenerate', 'flipped'];

function protectNeighbors(i, defects, rings) {
  for (let ring = 0; ring < rings; ring++) {
    const prev = defects.slice();
    for (let t = 0; t < i.length; t += 3) {
      const x = i[t],
        y = i[t + 1],
        z = i[t + 2];
      if (prev[x] || prev[y] || prev[z]) defects[x] = defects[y] = defects[z] = 1;
    }
  }
}

function tryGoal(part, src, goal, error, flags, progress) {
  const { p, i } = part;
  if (src.open ? flags.includes('LockBorder') : src.volume > 0) {
    const field = simplifyHeightfield(part, goal, error, progress, src.open === 0);
    if (field) {
      const dest = inspect({ p, i: field.reduced });
      const unsafe = checks.some((key) => dest[key] !== src[key]) || lostComponents(part, field.reduced) > 0;
      return { ...field, dest, unsafe, heightfield: true };
    }
  }
  const defects = new Uint8Array(p.length / 3);
  let [reduced, err] = meshopt.simplify(i, p, 3, goal, error, flags);
  let previous = Infinity;
  for (let pass = 0; ; pass++) {
    const dest = inspect({ p, i: reduced }, null, defects);
    const added = checks.reduce((sum, key) => sum + Math.max(0, dest[key] - src[key]), 0);
    if (!added || added >= previous || pass === 3 || !defects.includes(1)) {
      // The indices still refer to the original vertices until compact() runs.
      const unsafe = added > 0 || !reduced.length || lostComponents(part, reduced) > 0;
      return { reduced, err, dest, unsafe };
    }
    previous = added;
    progress('保护局部细节并重新减面 · ' + (pass + 1) + ' / 3');
    protectNeighbors(i, defects, pass + 2);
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
  }
}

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
    heightfields = 0,
    unsafe = false,
    adjusted = false;
  for (const [j, part] of parts.entries()) {
    progress('正在减面并检查网格 · ' + (j + 1) + ' / ' + parts.length);
    const { p, i } = part;
    const goal = Math.max(1, Math.round((target / total) * (i.length / 3))) * 3;
    const src = inspect(part);
    let attempt =
      goal >= i.length
        ? { reduced: i.slice(), err: 0, dest: src, unsafe: false }
        : tryGoal(part, src, goal, error, flags, progress);
    // Restart from the source with fresh locks at each less aggressive preset.
    // Never relax the user's error limit or silently substitute the original.
    let tried = goal;
    for (const percent of [25, 50, 75]) {
      if (!attempt.unsafe) break;
      const next = Math.round(((i.length / 3) * percent) / 100) * 3;
      if (next <= Math.max(tried, attempt.reduced.length) || next >= i.length) continue;
      progress('网格检查未通过，尝试保留 ' + percent + '% 的面 · 零件 ' + (j + 1));
      adjusted = true;
      tried = next;
      attempt = tryGoal(part, src, next, error, flags, progress);
    }
    const { reduced, err, dest } = attempt;
    if (attempt.heightfield) heightfields++;
    if (!reduced.length) throw Error(part.name + ' 将丢失，请提高保留比例。');
    unsafe ||= attempt.unsafe;
    maxError = Math.max(maxError, err);
    const result = { ...part, ...compact(p, reduced) };
    for (const key of checks) {
      before[key] += src[key];
      after[key] += dest[key];
    }
    for (const [s, v] of [
      [before, src],
      [after, dest],
    ]) {
      s.volume = s.volume === null || v.volume === null ? null : s.volume + v.volume;
    }
    output.push(result);
  }
  Object.assign(after, bounds(output));
  return { parts: output, before, after, maxError, unsafe, target, adjusted, heightfields };
}
