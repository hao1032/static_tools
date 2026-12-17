// Accept only a complete rectangular XY lattice, one height per vertex and
// two consistently triangulated faces per cell. Arbitrary meshes stay on meshopt.
function readGrid({ p, i }) {
  const count = p.length / 3;
  const columns = new Set(),
    rows = new Set();
  for (let j = 0; j < p.length; j += 3) {
    columns.add(p[j]);
    rows.add(p[j + 1]);
    if (columns.size * rows.size > count) return null;
  }
  const w = columns.size,
    h = rows.size;
  if (w < 3 || h < 3 || w * h !== count || i.length !== 6 * (w - 1) * (h - 1)) return null;
  const x = Float64Array.from(columns).sort(),
    y = Float64Array.from(rows).sort();
  const column = new Map(Array.from(x, (v, j) => [v, j])),
    row = new Map(Array.from(y, (v, j) => [v, j]));
  const xs = new Int32Array(count),
    ys = new Int32Array(count),
    z = new Float32Array(count),
    grid = new Int32Array(count).fill(-1);
  for (let j = 0; j < count; j++) {
    xs[j] = column.get(p[3 * j]);
    ys[j] = row.get(p[3 * j + 1]);
    z[j] = p[3 * j + 2];
    const slot = ys[j] * w + xs[j];
    if (grid[slot] !== -1) return null;
    grid[slot] = j;
  }
  // For the other diagonal, mirror the column numbering, never the actual coordinates.
  const slot = (j) => ys[j] * w + xs[j];
  const first = [slot(i[0]), slot(i[1]), slot(i[2])];
  if (Math.max(...first) - Math.min(...first) !== w + 1) {
    x.reverse();
    for (let j = 0; j < count; j++) {
      xs[j] = w - 1 - xs[j];
      grid[slot(j)] = j;
    }
  }
  const cells = new Uint8Array(count);
  let winding = 0;
  for (let j = 0; j < i.length; j += 3) {
    const a = i[j],
      b = i[j + 1],
      c = i[j + 2];
    const u = slot(a),
      v = slot(b),
      r = slot(c),
      lo = Math.min(u, v, r),
      hi = Math.max(u, v, r);
    if (hi - lo !== w + 1 || lo % w === w - 1) return null;
    const middle = u + v + r - lo - hi;
    const bit = middle === lo + 1 ? 1 : middle === lo + w ? 2 : 0;
    if (!bit || cells[lo] & bit) return null;
    cells[lo] |= bit;
    const sign = Math.sign((xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]));
    if (winding && sign !== winding) return null;
    winding = sign;
  }
  return { w, h, x, y, xs, ys, z, grid, winding: winding * Math.sign(x[1] - x[0]) };
}

// Between intersections of the two triangulations the height difference is linear.
// Its extrema are at grid samples or where a new edge crosses a grid edge/diagonal.
function errorChecks({ w, h, x, y, xs, ys, z, grid, winding }) {
  function edgeError(a, b, limit) {
    let ax = x[xs[a]],
      ay = y[ys[a]],
      az = z[a],
      dx = x[xs[b]] - ax,
      dy = y[ys[b]] - ay,
      dz = z[b] - az;
    let u = xs[a],
      v = ys[a],
      su = Math.sign(xs[b] - xs[a]),
      sv = Math.sign(dy),
      uu = xs[b],
      vv = ys[b];
    let last = 0,
      worst = 0;
    while (u !== uu || v !== vv) {
      let tx = u !== uu ? (x[u + su] - ax) / dx : Infinity,
        ty = v !== vv ? (y[v + sv] - ay) / dy : Infinity;
      let t = Math.min(tx, ty);
      let ix = su < 0 ? u - 1 : Math.min(w - 2, u),
        iy = sv < 0 ? v - 1 : Math.min(h - 2, v);
      let x0 = x[ix],
        y0 = y[iy],
        wx = x[ix + 1] - x0,
        wy = y[iy + 1] - y0;
      let s = iy * w + ix,
        A = z[grid[s]],
        D = z[grid[s + w + 1]];
      // Check the diagonal inside the current cell, then the exit point.
      let denom = dx * wy - dy * wx;
      if (denom !== 0) {
        let td = ((ay - y0) * wx - (ax - x0) * wy) / denom;
        if (td > last && td < t) {
          let err = Math.abs(az + td * dz - A - (D - A) * ((ax - x0 + td * dx) / wx));
          if (err > limit) return Infinity;
          if (err > worst) worst = err;
        }
      }
      if (t >= 1) break;
      let r = (ax - x0 + t * dx) / wx,
        q = (ay - y0 + t * dy) / wy;
      let err = Math.abs(
        az +
          t * dz -
          A -
          (r >= q
            ? (z[grid[s + 1]] - A) * (r - q) + q * (D - A)
            : (z[grid[s + w]] - A) * (q - r) + r * (D - A)),
      );
      if (err > limit) return Infinity;
      if (err > worst) worst = err;
      if (tx === t) u += su;
      if (ty === t) v += sv;
      last = t;
    }
    return worst;
  }
  function triError(a, b, c, threshold) {
    const ax = x[xs[a]],
      ay = y[ys[a]],
      az = z[a],
      bx = x[xs[b]] - ax,
      by = y[ys[b]] - ay,
      bz = z[b] - az,
      cx = x[xs[c]] - ax,
      cy = y[ys[c]] - ay,
      cz = z[c] - az;
    const det = bx * cy - by * cx;
    if (winding * det <= 0) return Infinity;
    const u0 = Math.min(xs[a], xs[b], xs[c]),
      u1 = Math.max(xs[a], xs[b], xs[c]),
      v0 = Math.min(ys[a], ys[b], ys[c]),
      v1 = Math.max(ys[a], ys[b], ys[c]);
    const area = Math.abs(det);
    let max = 0;
    for (let v = v0; v <= v1; v++)
      for (let u = u0; u <= u1; u++) {
        const j = grid[v * w + u];
        if (j === a || j === b || j === c) continue;
        const dx = x[u] - ax,
          dy = y[v] - ay,
          bu = winding * (dx * cy - dy * cx),
          cu = winding * (bx * dy - by * dx);
        if (bu < 0 || cu < 0 || bu + cu > area) continue;
        const err = Math.abs((z[j] - az) * area - bu * bz - cu * cz);
        if (err > threshold * area) return Infinity;
        if (err > max) max = err;
      }
    return max / area;
  }
  return { edgeError, triError };
}

// Collapse only interior vertices. The surrounding triangles must retain their
// projected orientation, so the remaining fan still tiles the same polygon.
export function simplifyHeightfield(part, goal, error, progress = () => {}) {
  const field = readGrid(part);
  if (!field) return null;
  const { w, h, xs, ys } = field;
  const { triError, edgeError } = errorChecks(field);
  const n = w * h,
    idx = part.i.slice(),
    off = new Int32Array(n + 1),
    adj = new Int32Array(idx.length),
    block = new Uint8Array(n);
  // Bound work at high-valence vertices by keeping them in place.
  const right = new Int32Array(36),
    left = new Int32Array(right.length);
  function collapse(a, limit) {
    const start = off[a],
      cnt = off[a + 1] - start;
    if (cnt < 3 || cnt > right.length) return -1;
    for (let t = 0; t < cnt; t++) {
      const pos = adj[start + t];
      right[t] = idx[pos % 3 === 2 ? pos - 2 : pos + 1];
      left[t] = idx[pos % 3 === 0 ? pos + 2 : pos - 1];
    }
    let best = limit,
      choice = -1;
    candidates: for (let t = 0; t < cnt; t++) {
      const b = right[t];
      let cost = 0;
      for (let q = 0; q < cnt; q++) {
        const c = right[q],
          d = left[q];
        if (b === c || b === d) continue;
        cost = Math.max(cost, triError(b, c, d, best));
        if (cost > best) continue candidates;
      }
      for (let q = 0; q < cnt; q++) {
        if (b === right[q]) continue;
        cost = Math.max(cost, edgeError(b, right[q], best));
        if (cost > best) continue candidates;
      }
      if (!Number.isFinite(cost)) continue;
      choice = b;
      best = cost;
      if (cost === 0) break;
    }
    if (choice === -1) return -1;
    // Neighbors must wait for the next adjacency rebuild. This keeps the
    // changed triangle sets disjoint within each pass.
    for (let t = 0; t < cnt; t++) {
      idx[adj[start + t]] = choice;
      block[right[t]] = 1;
    }
    return best;
  }
  let len = idx.length,
    peak = 0;
  // Prefer low-error collapses before using the full tolerance.
  for (const limit of [error * 0.2, error * 0.5, error]) {
    while (len > goal) {
      progress('按浮雕高度减面 · 剩余 ' + (len / 3).toLocaleString('zh-CN') + ' 面');
      off.fill(0);
      block.fill(0);
      for (let j = 0; j < len; j++) off[idx[j]]++;
      for (let j = 1; j <= n; j++) off[j] += off[j - 1];
      for (let j = 0; j < len; j++) adj[--off[idx[j]]] = j;
      let removed = 0;
      for (let a = 0; a < n && len - removed * 6 > goal; a++) {
        if (block[a] || xs[a] === 0 || xs[a] === w - 1 || ys[a] === 0 || ys[a] === h - 1) continue;
        const cost = collapse(a, limit);
        if (cost < 0) continue;
        removed++;
        peak = Math.max(peak, cost);
      }
      if (!removed) break;
      let end = 0;
      for (let j = 0; j < len; j += 3) {
        const a = idx[j],
          b = idx[j + 1],
          c = idx[j + 2];
        if (a === b || a === c || b === c) continue;
        idx[end++] = a;
        idx[end++] = b;
        idx[end++] = c;
      }
      if (end !== len - 6 * removed) throw Error('浮雕网格连接异常，已停止减面。');
      len = end;
      // Move to the next tolerance when a pass removes less than ~3% of faces.
      if (removed * 6 < len * 0.03) break;
    }
  }
  return { reduced: idx.slice(0, len), err: peak };
}
