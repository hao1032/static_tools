const Tower = (() => {
  // Rows increase downwards. Only the front arc is open to falling pieces.
  const count = 60, edge = 7;
  const gaps = [
    [-7,7], [-6,6], [-1,3], [0,3], [0,2], [0], [0], [-1,0], [-1],
    [0], [1], [2], [3], [3], [1,3], [-1], [-1], [-1],
    [-1,5], [5], [5], [5], [4], [3], [2], [1], [1], [1], [1], [1],
    [-3,1], [-3], [-3], [-3], [-2], [-1], [0], [0], [0], [0], [0],
    [0,3], [3], [3], [3], [3], [2], [1], [0], [0], [0], [0], [0]
  ];

  function build() {
    const blocks = [];
    gaps.forEach(([a,b = a], y) => {
      for (let x = -count/2; x < count/2; x++) {
        if (x < a || x > b || y === 1 && (x === -2 || x === 4) || y === 14 && x === 2) {
          blocks.push({x,y});
        }
      }
    });
    return blocks;
  }

  // First column, shape, horizontal path in the recording, time until drop.
  const opening = [
    [-1, ['11','10','10'], [0], 1.35],
    [4, ['11','01'], [1, -1], 1.23],
    [3, ['11','11','01'], [1], 1.13],
    [-2, ['11','11'], [-1], 1.29],
    [1, ['111','001','001','001'], [1], 1.48],
    [1, ['111','101'], [0,2,0,1], 1.45],
    [-3, ['1','1','1','1'], [-1], 1.44]
  ];
  function shape(pattern) {
    const cells = [];
    pattern.forEach((row,y) => [...row].forEach((c,x) => {
      if (c === '1') cells.push({x,y});
    }));
    return cells;
  }

  function rotate(cells) {
    const last = Math.max(...cells.map(c => c.y));
    return cells.map(c => ({x:last-c.y, y:c.x}));
  }

  function landing(blocks, cells, x, y) {
    let limit = gaps.length;
    for (const c of cells) {
      const column = x + c.x;
      if (Math.abs(column) > edge) return -Infinity;
      limit = Math.min(limit, gaps.length - 1 - c.y);
      for (const b of blocks) {
        if (b.x === column && b.y >= y + c.y) limit = Math.min(limit, b.y - 1 - c.y);
      }
    }
    return limit;
  }

  function full(blocks) {
    const rows = new Map();
    for (const {y} of blocks) rows.set(y, (rows.get(y) || 0) + 1);
    return [...rows.keys()].filter(y => rows.get(y) === count);
  }

  // Only material above a break can slide. Lower tunnels stay intact.
  function collapse(blocks, rows) {
    const bottom = Math.max(...rows);
    const next = new Map();
    const kept = blocks.filter(b => !rows.includes(b.y)).sort((a,b) => b.y-a.y);
    for (const b of kept) {
      b.from = b.y;
      if (b.y < bottom) {
        const support = (next.get(b.x) ?? gaps.length) - 1;
        const drop = rows.filter(y => y > b.y).length;
        // Bridge deep shafts until the next break exposes them.
        b.y = support - b.y - drop > 4 ? b.y + drop : support;
      }
      next.set(b.x, b.y);
    }
    return kept;
  }

  // Cut a connected piece from the open space above the deepest column.
  function nextPattern(blocks, rim) {
    const top = Array(edge*2+1).fill(gaps.length);
    for (const b of blocks) {
      const i=b.x+edge;
      if(i>=0 && i<top.length) top[i]=Math.min(top[i],b.y);
    }
    const deepest=Math.max(...top);
    const at=top.indexOf(deepest);
    const height=Math.max(1, Math.min(4,deepest-rim));
    const start=deepest-height;
    const heights=[height];
    let size=height;
    for(const side of [-1,1]) {
      const length=top[at+side]-start;
      if(length>0 && length+size<=5) {
        if(side<0) heights.unshift(length);
        else heights.push(length);
        size+=length;
      }
    }
    return Array.from({length:height},(_,y)=>heights.map(h=>y<h?'1':'0').join(''));
  }

  return {build, count, edge, depth:gaps.length, opening, shape, rotate, landing, full, collapse, nextPattern};
})();
if (typeof module !== 'undefined') module.exports = Tower;
