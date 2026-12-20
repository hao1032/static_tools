const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./model.js');

function seeded(seed) {
  return () => (seed=seed*16807%2147483647)/2147483647;
}

test('每关一轮内方块不重复，旋转四次还原',()=>{
  for(const [i,l] of T.levels.entries()) {
    const draw=T.createBag(i,seeded(431));
    const seen=new Set();
    for(let n=0;n<l.types;n++) {
      const cells=draw();
      let rotated=cells;
      const variants=[];
      for(let r=0;r<4;r++) {
        variants.push(rotated.map(b=>b.x+','+b.y).sort().join('|'));
        rotated=T.rotate(rotated);
      }
      assert.deepEqual(rotated,cells);
      seen.add(variants.sort()[0]);
      assert.equal(T.landing([],cells,8,-6,l.depth),-Infinity);
    }
    assert.equal(seen.size,l.types);
  }
});

test('深槽和短槽均落到底，保留下方支撑，连续多层没有重叠',()=>{
  const blocks=[0,1,2].flatMap(x=>[0,1,2,3].map(y=>({x,y})));
  blocks.push({x:0,y:11},{x:1,y:5});
  const kept=T.collapse(blocks,[2,3],15);
  const column=x=>kept.filter(b=>b.x===x).map(b=>b.y);
  assert.deepEqual(column(0),[11,10,9]);
  assert.deepEqual(column(1),[5,4,3]);
  assert.deepEqual(column(2),[14,13]);
});

for(const [i,l] of T.levels.entries()) {
  test(l.name+'可以连续落块到通关',()=>{
    let blocks=T.build(i), rings=0;
    const draw=T.createBag(i,seeded(109));
    let next=draw();
    assert.deepEqual(T.full(blocks),[]);
    for(let n=0;n<150 && rings<l.depth;n++) {
      const upcoming=draw();
      const circular=l.faces.length>1;
      const {x,cells,swap}=T.planMove(blocks,next,upcoming,l.depth,circular);
      if(!swap) next=upcoming;
      const y=T.landing(blocks,cells,x,rings-15,l.depth,circular);
      const result=T.forecast(blocks,cells,x,y,l.depth,l.depth-rings);
      const predicted=rings+result.total;
      blocks.push(...T.placed(cells,x,y));
      assert.equal(new Set(blocks.map(b=>b.x+','+b.y)).size,blocks.length);
      let rows;
      while((rows=T.full(blocks,l.depth-rings)).length) {
        rings+=rows.length;
        blocks=T.collapse(blocks,rows,l.depth);
        assert.equal(new Set(blocks.map(b=>b.x+','+b.y)).size,blocks.length);
        assert.ok(blocks.every(b=>b.y>=b.from && b.y<l.depth));
      }
      assert.equal(rings,predicted);
      assert.equal(Math.min(...blocks.map(b=>b.y)),result.highest);
      if(rings<l.depth) assert.ok(blocks.every(b=>b.y>=rings-l.margin));
    }
    assert.equal(rings,l.depth);
  });
}

test('入门首块右移预览直消两圈、额外连消三圈，原塔不变',()=>{
  const blocks=T.build(0), cells=T.createBag(0,seeded(109))();
  const snapshot=structuredClone(blocks);
  const preview=x=>T.forecast(blocks,cells,x,T.landing(blocks,cells,x,-5,12),12);
  assert.equal(preview(-1).total,0);
  assert.deepEqual(preview(0),{direct:[6,5],total:5,highest:5});
  assert.deepEqual(blocks,snapshot);
  assert.equal(T.moveTarget(0,blocks),20);
  assert.equal(T.clearScore(2,1)+T.clearScore(2,2)+T.clearScore(1,3),610);
});

test('旋转塔跨接缝落块，碰撞、预览和实际入塔使用同一列',()=>{
  const cells=T.shape(['11']);
  const blocks=Array.from({length:58},(_,i)=>({x:i-29,y:4}));
  blocks.push({x:-30,y:5});
  for(const x of [29,-31,89]) {
    const limit=T.landing(blocks,cells,x,-5,8,true);
    assert.equal(limit,4);
    const placed=T.placed(cells,x,limit);
    assert.deepEqual(placed,[{x:29,y:4},{x:-30,y:4}]);
    assert.deepEqual(T.forecast(blocks,cells,x,limit,8).direct,[4]);
    assert.deepEqual(T.full(blocks.concat(placed)),[4]);
  }
});

test('只剩一圈时连消预览与实际消除都止于目标',()=>{
  const cells=T.shape(['1','1']);
  const blocks=[0,1].flatMap(y=>Array.from({length:59},(_,i)=>({x:i-30,y})));
  assert.deepEqual(T.full(blocks.concat(T.placed(cells,29,0)),1),[1]);
  assert.equal(T.forecast(blocks,cells,29,0,2,1).total,1);
  assert.equal(T.full(blocks,0).length,0);
});
