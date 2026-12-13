const Tower = (() => {
  // Rows increase downwards. Only the front arc is open to falling pieces.
  const count = 60, edge = 7;
  const levels = [
    {name:'入门', depth:12, speed:1.15, types:11, margin:6},
    {name:'进阶', depth:20, speed:1.55, types:14, margin:5},
    {name:'挑战', depth:30, speed:1.95, types:17, margin:5},
    {name:'高手', depth:40, speed:2.35, types:19, margin:4},
    {name:'大师', depth:53, speed:2.8, types:21, margin:4}
  ];
  const patterns = [
    ['11','10','10'], ['11','11'], ['111','010'], ['1','1','1','1'],
    ['11','01','01'], ['011','110'], ['110','011'], ['11','10'], ['111'], ['11'], ['1'],
    ['111','101'], ['11','11','01'], ['010','111','010'],
    ['111','010','010'], ['100','100','111'], ['110','011','001'],
    ['11','10','11','10'], ['1111','0100'],
    ['110','011','010'], ['111','001','001','001']
  ];

  // Each pair is an inclusive opening in the front wall.
  const mouth = [[-7,7],[-6,6],[-3,4],[-2,3],[0,2],[0],[0]];
  const paths = [
    [[-2,1],[-2,0],[-2],[-2],[0,2]],
    [[-3,2],[-3,0],[-3,-2],[-3],[-3,3],[1,3],[2,3],[3],[3]],
    [[-4,2],[-4,-2],[-3,-1],[-2,1],[0,1],[1,4],[2,4],[3],[2,3],[0,2]],
    [[-4,4],[-4,2],[-3,-1],[-2,2],[1,4],[2,4],[2,3],[-2,3],[-3,1],[-4,-2]],
    [[-5,4],[-5,3],[-4,0],[-4,-2],[-3,2],[0,3],[1,5],[3,5],[2,4],[-1,4],[-3,1],[-3,0]]
  ];
  function build(level=0) {
    const blocks = [], path=paths[level];
    for(let y=0; y<levels[level].depth; y++) {
      const k=y-mouth.length;
      let [a,b=a]=mouth[y] || path[k%path.length];
      if(k>=0 && Math.floor(k/path.length)%2) [a,b]=[-b,-a];
      for(let x=-count/2; x<count/2; x++) {
        if(x<a || x>b || (y===1 && (x===-2 || x===4))) blocks.push({x,y});
      }
    }
    return blocks;
  }

  function shape(pattern) {
    const cells = [];
    pattern.forEach((row,y) => [...row].forEach((c,x) => {
      if(c==='1') cells.push({x,y});
    }));
    return cells;
  }
  function rotate(cells) {
    const last=Math.max(...cells.map(c=>c.y));
    return cells.map(c=>({x:last-c.y,y:c.x}));
  }

  function createBag(level,random=Math.random) {
    const size=levels[level].types;
    let bag=[], last, draws=0;
    return (remaining=Infinity) => {
      if(remaining<=5 && ++draws%2===1) return shape(['1']);
      if(!bag.length) {
        bag=patterns.slice(0,size);
        for(let i=bag.length-1;i>0;i--) {
          const j=Math.floor(random()*(i+1));
          [bag[i],bag[j]]=[bag[j],bag[i]];
        }
        if(bag[0]===last) [bag[0],bag[1]]=[bag[1],bag[0]];
        if(!last && level===0) {
          const i=bag.indexOf(patterns[0]);
          [bag[0],bag[i]]=[bag[i],bag[0]];
        }
      }
      last=bag.shift();
      return shape(last);
    };
  }

  function landing(blocks,cells,x,y,depth) {
    let limit=depth;
    for(const c of cells) {
      const column=x+c.x;
      if(Math.abs(column)>edge) return -Infinity;
      limit=Math.min(limit,depth-1-c.y);
      for(const b of blocks) {
        if(b.x===column && b.y>=y+c.y) limit=Math.min(limit,b.y-1-c.y);
      }
    }
    return limit;
  }
  function full(blocks) {
    const rows=new Map();
    for(const {y} of blocks) rows.set(y,(rows.get(y)||0)+1);
    return [...rows.keys()].filter(y=>rows.get(y)===count);
  }

  function collapse(blocks,rows,depth) {
    const bottom=Math.max(...rows);
    const next=new Map(), cleared=new Set(rows);
    const kept=blocks.filter(b=>!cleared.has(b.y)).sort((a,b)=>b.y-a.y);
    // The lower wall stays fixed. Everything above the break falls to support.
    for(const b of kept) {
      b.from=b.y;
      if(b.y<bottom) b.y=(next.get(b.x) ?? depth)-1;
      next.set(b.x,b.y);
    }
    return kept;
  }

  // Use the same collision rules for the attract mode and real play.
  function bestMove(blocks,cells,depth) {
    const top=Array(edge*2+1).fill(depth), missing=Array(depth).fill(count);
    for(const b of blocks) {
      if(Math.abs(b.x)<=edge) top[b.x+edge]=Math.min(top[b.x+edge],b.y);
      if(b.y>=0) missing[b.y]--;
    }
    let best;
    for(let turn=0;turn<4;turn++) {
      for(let x=-edge;x<=edge-Math.max(...cells.map(c=>c.x));x++) {
        const y=Math.min(...cells.map(c=>top[x+c.x+edge]-c.y-1));
        const heights=top.slice(), holes=missing.slice();
        let lines=0;
        for(const c of cells) {
          const i=x+c.x+edge;
          heights[i]=Math.min(heights[i],y+c.y);
          if(y+c.y>=0 && --holes[y+c.y]===0) lines++;
        }
        const spaces=top.reduce((n,h,i)=>n+h-heights[i],0)-cells.length;
        const score=lines*20+y-spaces*7+Math.min(...heights)*2;
        if(!best || score>best.score) best={x,cells,score};
      }
      cells=rotate(cells);
    }
    return best;
  }
  function planMove(blocks,current,next,depth) {
    const first=bestMove(blocks,current,depth);
    const alternative=bestMove(blocks,next,depth);
    return alternative.score>first.score+2 ? {...alternative,swap:true} : first;
  }
  return {build,count,edge,levels,patterns,shape,rotate,landing,full,collapse,createBag,planMove};
})();
if(typeof module!=='undefined') module.exports=Tower;
