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
      const upcoming=draw(l.depth-rings);
      const {x,cells,swap}=T.planMove(blocks,next,upcoming,l.depth);
      if(!swap) next=upcoming;
      const y=T.landing(blocks,cells,x,rings-15,l.depth);
      blocks.push(...cells.map(c=>({x:x+c.x,y:y+c.y})));
      let rows;
      while((rows=T.full(blocks)).length) {
        rings+=rows.length;
        blocks=T.collapse(blocks,rows,l.depth);
        assert.equal(new Set(blocks.map(b=>b.x+','+b.y)).size,blocks.length);
        assert.ok(blocks.every(b=>b.y>=b.from && b.y<l.depth));
      }
      if(rings<l.depth) assert.ok(blocks.every(b=>b.y>=rings-l.margin));
    }
    assert.equal(rings,l.depth);
  });
}
