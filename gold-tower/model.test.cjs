const test = require('node:test');
const assert = require('node:assert/strict');
const Tower = require('./model.js');

test('旋转四次还原，移动不能越过正面边界', () => {
  const cells=Tower.shape(['11','10','10']);
  let rotated=cells;
  for(let i=0;i<4;i++) rotated=Tower.rotate(rotated);
  assert.deepEqual(rotated,cells);
  const blocks=Tower.build();
  assert.equal(Tower.landing(blocks,cells,7,-8),-Infinity);
  assert.equal(Tower.landing(blocks,cells,0,-8),4);
});

test('逐块落下、连消并清空整座塔', () => {
  let blocks=Tower.build(), rings=0;
  const route=[0,-1,1,-1,1,1,-1,5,-1,1,3,4,-7,-4,6,-2,1,-3,-2,0,0,0,2,3,1,3,0,0];
  for(const [i,x] of route.entries()) {
    const cells=Tower.shape(Tower.opening[i]?.[1] ?? Tower.nextPattern(blocks,rings));
    const y=Tower.landing(blocks,cells,x,rings-10);
    assert.ok(y>=rings-3);
    blocks.push(...cells.map(c=>({x:x+c.x,y:y+c.y})));
    let rows;
    while((rows=Tower.full(blocks)).length) {
      rings+=rows.length;
      blocks=Tower.collapse(blocks,rows);
      assert.equal(new Set(blocks.map(b=>b.x+','+b.y)).size,blocks.length);
    }
    if(i<7) assert.equal(rings,[4,6,8,8,12,13,16][i]);
  }
  assert.equal(rings,Tower.depth);
  assert.equal(blocks.length,0);
});
