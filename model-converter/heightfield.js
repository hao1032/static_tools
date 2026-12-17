// Both relief types need a single Z value per XY sample. Keep the lookup
// table bounded for arbitrary meshes with mostly distinct coordinates.
function readGrid({ p, i }, closed) {
  const count = p.length / 3;
  const columns = new Set(),
    rows = new Set();
  const maxSlots = closed ? count * 5 : count;
  let base = Infinity,
    highest = 0;
  for (let j = 0; j < p.length; j += 3) {
    columns.add(p[j]);
    rows.add(p[j + 1]);
    base = Math.min(base, p[j + 2]);
    if (p[j + 2] > p[highest * 3 + 2]) highest = j / 3;
    if (columns.size * rows.size > maxSlots) return null;
  }
  const w = columns.size,
    h = rows.size;
  if (w < 3 || h < 3 || w * h < count) return null;
  if (!closed && i.length !== 6 * (w - 1) * (h - 1)) return null;
  const x = Float64Array.from(columns).sort(),
    y = Float64Array.from(rows).sort();
  const column = new Map(Array.from(x, (v, j) => [v, j])),
    row = new Map(Array.from(y, (v, j) => [v, j]));
  const xs = new Int32Array(count),
    ys = new Int32Array(count),
    z = new Float32Array(count),
    grid = new Int32Array(w * h).fill(-1);
  for (let j = 0; j < count; j++) {
    xs[j] = column.get(p[3 * j]);
    ys[j] = row.get(p[3 * j + 1]);
    z[j] = p[3 * j + 2];
    const slot = ys[j] * w + xs[j];
    if (grid[slot] !== -1) return null;
    grid[slot] = j;
  }
  const samples = { w, h, x, y, xs, ys, z, grid };
  if (closed) return readSolid(samples, i, base, highest);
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
  return { ...samples, winding: winding * Math.sign(x[1] - x[0]) };
}

// Closed relief with a planar underside. Hold the base and its entire
// first ring fixed so a new top edge can never coincide with a bottom edge.
function readSolid(samples, i, base, highest) {
  const { x, y, xs, ys, z } = samples;
  const fixed = new Uint8Array(z.length);
  fixed[highest] = 1;
  let winding = 0,
    bottom = 0;
  for (let j = 0; j < i.length; j += 3) {
    const a = i[j],
      b = i[j + 1],
      c = i[j + 2];
    const sign = Math.sign(
      (x[xs[b]] - x[xs[a]]) * (y[ys[c]] - y[ys[a]]) - (y[ys[b]] - y[ys[a]]) * (x[xs[c]] - x[xs[a]]),
    );
    const floor = z[a] === base && z[b] === base && z[c] === base;
    if (floor) bottom++;
    if (z[a] === base || z[b] === base || z[c] === base) fixed[a] = fixed[b] = fixed[c] = 1;
    if (!sign) return null;
    const dir = floor ? -sign : sign;
    if (winding && dir !== winding) return null;
    winding = dir;
  }
  if (!bottom) return null;
  return { ...samples, winding, fixed, base, i };
}

// Index original top edges by the cells covered by their XY bounding boxes.
// Only the first common cell of a pair needs an intersection test.
function solidEdgeCheck({ w, h, x, y, xs, ys, z, base, i }) {
  const off = new Uint32Array(w * h + 1);
  function index(edges) {
    let slots = 0;
    for (let j = 0; j < i.length; j += 3) {
      if (z[i[j]] === base && z[i[j + 1]] === base && z[i[j + 2]] === base) continue;
      for (let k = j; k < j + 3; k++) {
        const a = i[k],
          b = i[k === j + 2 ? j : k + 1];
        if (a >= b) continue;
        const u0 = Math.min(xs[a], xs[b]),
          u1 = Math.max(xs[a], xs[b]),
          v0 = Math.min(ys[a], ys[b]),
          v1 = Math.max(ys[a], ys[b]);
        slots += Math.max(1, u1 - u0) * Math.max(1, v1 - v0);
        if (slots > i.length * 4) return false;
        for (let v = v0; v < Math.max(v0 + 1, v1); v++)
          for (let u = u0; u < Math.max(u0 + 1, u1); u++) {
            const t = v * w + u;
            if (edges) edges[--off[t]] = k;
            else off[t]++;
          }
      }
    }
    return true;
  }
  if (!index(null)) return null;
  for (let t = 1; t < off.length; t++) off[t] += off[t - 1];
  const edges = new Uint32Array(off[w * h]);
  index(edges);
  return function edgeError(a, b, limit) {
    const ax = x[xs[a]],
      ay = y[ys[a]],
      az = z[a],
      bx = x[xs[b]] - ax,
      by = y[ys[b]] - ay,
      bz = z[b] - az;
    const u0 = Math.min(xs[a], xs[b]),
      u1 = Math.max(xs[a], xs[b]),
      v0 = Math.min(ys[a], ys[b]),
      v1 = Math.max(ys[a], ys[b]);
    let worst = 0;
    for (let v = v0; v < Math.max(v0 + 1, v1); v++)
      for (let u = u0; u < Math.max(u0 + 1, u1); u++) {
        const cell = v * w + u;
        for (let pos = off[cell]; pos < off[cell + 1]; pos++) {
          const k = edges[pos],
            c = i[k],
            d = i[k % 3 === 2 ? k - 2 : k + 1];
          if (a === c || b === c || a === d || b === d) continue;
          if (Math.max(u0, Math.min(xs[c], xs[d])) !== u || Math.max(v0, Math.min(ys[c], ys[d])) !== v)
            continue;
          const dx = x[xs[d]] - x[xs[c]],
            dy = y[ys[d]] - y[ys[c]],
            det = bx * dy - by * dx;
          if (!det) continue;
          const cx = x[xs[c]] - ax,
            cy = y[ys[c]] - ay;
          const r = (cx * dy - cy * dx) / det;
          if (r <= 0 || r >= 1) continue;
          const t = (cx * by - cy * bx) / det;
          if (t <= 0 || t >= 1) continue;
          worst = Math.max(worst, Math.abs(az + r * bz - z[c] - t * (z[d] - z[c])));
          if (worst > limit) return Infinity;
        }
      }
    return worst;
  };
}

// Between intersections of the two triangulations the height difference is linear.
// Its extrema are at grid samples or where a new edge crosses a grid edge/diagonal.
function errorChecks(field) {
  const { w, h, x, y, xs, ys, z, grid, winding } = field;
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
        if (j < 0 || j === a || j === b || j === c) continue;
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
  return { edgeError: field.fixed ? solidEdgeCheck(field) : edgeError, triError };
}

// Collapse only interior vertices. The surrounding triangles must retain their
// projected orientation, so the remaining fan still tiles the same polygon.
export function simplifyHeightfield(part, goal, error, progress = () => {}, closed = false) {
  const field = readGrid(part, closed);
  if (!field) return null;
  const { w, h, xs, ys } = field;
  const { triError, edgeError } = errorChecks(field);
  if (!edgeError) return null;
  const n = part.p.length / 3,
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
        // The two existing edges around b have already been checked.
        if (b === right[q] || b === left[q] || right[q] === left[t]) continue;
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
      failed[right[t]] = 0;
    }
    return best;
  }
  let len = idx.length,
    peak = 0;
  // Prefer low-error collapses before using the full tolerance.
  // A rejected collapse only needs another attempt after its neighborhood
  // changes or the tolerance increases.
  const failed = new Uint8Array(n);
  const limits = closed ? [error * 0.6, error] : [error * 0.2, error * 0.5, error];
  for (const limit of limits) {
    failed.fill(0);
    while (len > goal) {
      progress('按浮雕高度减面 · 剩余 ' + (len / 3).toLocaleString('zh-CN') + ' 面');
      off.fill(0);
      block.fill(0);
      for (let j = 0; j < len; j++) off[idx[j]]++;
      for (let j = 1; j <= n; j++) off[j] += off[j - 1];
      for (let j = 0; j < len; j++) adj[--off[idx[j]]] = j;
      let removed = 0;
      for (let a = 0; a < n && len - removed * 6 > goal; a++) {
        if (block[a] || failed[a]) continue;
        if (closed ? field.fixed[a] : xs[a] === 0 || xs[a] === w - 1 || ys[a] === 0 || ys[a] === h - 1)
          continue;
        const cost = collapse(a, limit);
        if (cost < 0) {
          failed[a] = 1;
          continue;
        }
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
