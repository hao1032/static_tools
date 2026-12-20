const Tower = (() => {
  // Rows increase downwards. Later levels open the whole circumference.
  const count = 60, edge = 7;
  const levels = [
    {name:'入门', theme:'中央直槽', depth:12, speed:1.1, types:11, margin:6, faces:[0]},
    {name:'进阶', theme:'阶梯连消', depth:20, speed:1.4, types:14, margin:6, faces:[0]},
    {name:'挑战', theme:'双面转塔', depth:30, speed:1.4, types:14, margin:6, faces:[0,30]},
    {name:'高手', theme:'交错深井', depth:40, speed:1.7, types:19, margin:5, faces:[0,30]},
    {name:'大师', theme:'三面合围', depth:53, speed:1.95, types:21, margin:5, faces:[0,20,40]}
  ];
  const patterns = [
    ['11','10','10'], ['11','11'], ['111','010'], ['1','1','1','1'],
    ['11','01','01'], ['011','110'], ['110','011'], ['11','10'], ['111'], ['11'], ['1'],
    ['111','101'], ['11','11','01'], ['010','111','010'],
    ['111','010','010'], ['100','100','111'], ['110','011','001'],
    ['11','10','11','10'], ['1111','0100'],
    ['110','011','010'], ['111','001','001','001']
  ];

  // Inclusive openings relative to each face. Stagger the deeper shafts.
  const paths = [
    [[-4,4],[-4,3],[-3,3],[-2,3],[0,2],[0],[0],[-2,1],[-2,0],[-2],[-2],[0,2]],
    [[-5,5],[-4,4],[-3,3],[-2,2],[-1,1],[0],[0,3],[1,3],[2,3],[3]],
    [[-3,3],[-2,2],[-1,1],[0],[0],[-2,2],[-2,0],[-2],[-2,-1],[0]],
    [[-4,3],[-3,2],[-3,-1],[-2,1],[0,2],[1,2],[2],[1,3],[0,1],[-2,0],[-2]],
    [[-3,3],[-2,2],[-1,1],[0],[0,1],[1,2],[2],[0,2],[-1,0],[-2,-1],[-2]]
  ];
  const wrap=x=>((x+count/2)%count+count)%count-count/2;
  function build(level=0) {
    const blocks=[], path=paths[level], {depth,faces}=levels[level];
    for(let y=0;y<depth;y++) {
      const openings=new Set();
      faces.forEach((center,i)=>{
        // Leave one main shaft per band. The lip and connecting seams
        // require filling gaps on multiple sides of the same ring.
        const band=Math.floor(y/5);
        if(y>=2 && y%5!==0 && i!==band%faces.length) return;
        const [a,b=a]=path[y%path.length];
        const sign=(Math.floor(y/path.length)+i)%2 ? -1 : 1;
        for(let x=a;x<=b;x++) openings.add(wrap(center+sign*x));
      });
      if(level===0 && y===1) openings.delete(-2);
      for(let x=-count/2;x<count/2;x++) {
        if(!openings.has(x)) blocks.push({x,y});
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
    let bag=[], last;
    return () => {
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

  function landing(blocks,cells,x,y,depth,circular=false) {
    let limit=depth;
    for(const c of cells) {
      const column=wrap(x+c.x);
      if(!circular && Math.abs(x+c.x)>edge) return -Infinity;
      limit=Math.min(limit,depth-1-c.y);
      for(const b of blocks) {
        if(b.x===column && b.y>=y+c.y) limit=Math.min(limit,b.y-1-c.y);
      }
    }
    return limit;
  }
  function full(blocks,remaining=Infinity) {
    if(remaining<=0) return [];
    const rows=new Map();
    for(const {y} of blocks) rows.set(y,(rows.get(y)||0)+1);
    // A complete ring above the original lip can form on a rotating tower.
    return [...rows.keys()].filter(y=>rows.get(y)===count).sort((a,b)=>b-a).slice(0,remaining);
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

  function placed(cells,x,y) {
    return cells.map(c=>({x:wrap(x+c.x),y:y+c.y}));
  }

  // Simulate only on changes to the landing position, never mutate the live tower.
  function forecast(blocks,cells,x,y,depth,remaining=depth) {
    let board=blocks.concat(placed(cells,x,y));
    const direct=full(board,remaining);
    let total=0, rows=direct;
    if(rows.length) board=board.map(({x,y})=>({x,y}));
    while(rows.length) {
      total+=rows.length;
      board=collapse(board,rows,depth);
      rows=full(board,remaining-total);
    }
    return {direct,total,highest:Math.min(...board.map(b=>b.y))};
  }

  function clearScore(lines,chain) {
    return 100*lines+25*(lines-1)+15*Math.min(chain-1,5)*lines;
  }

  function moveTarget(level,blocks) {
    const {depth,types}=levels[level];
    const mean=patterns.slice(0,types).reduce((n,p)=>n+shape(p).length,0)/types;
    return Math.ceil((depth*count-blocks.length)/mean)+6;
  }

  function planMove(blocks,current,next,depth,circular=false,origin=0) {
    const top=Array(count).fill(depth), missing=Array(depth).fill(count);
    for(const b of blocks) {
      const i=b.x+count/2;
      top[i]=Math.min(top[i],b.y);
      if(b.y>=0) missing[b.y]--;
    }
    function bestMove(cells) {
      let best;
      for(let turn=0;turn<4;turn++) {
        const width=Math.max(...cells.map(c=>c.x));
        const first=circular?-count/2:-edge, last=circular?count/2-1:edge-width;
        for(let x=first;x<=last;x++) {
          const column=c=>wrap(x+c.x)+count/2;
          const y=Math.min(...cells.map(c=>top[column(c)]-c.y-1));
          const heights=top.slice(), holes=missing.slice();
          let lines=0, spaces=-cells.length;
          for(const c of cells) {
            const i=column(c);
            const height=Math.min(heights[i],y+c.y);
            spaces+=heights[i]-height;
            heights[i]=height;
            if(y+c.y>=0 && --holes[y+c.y]===0) lines++;
          }
          const score=lines*20+y-spaces*7+Math.min(...heights)*2;
          const distance=Math.abs(wrap(x-origin));
          if(!best || score>best.score || (score===best.score && distance<best.distance))
            best={x,cells,score,distance};
        }
        cells=rotate(cells);
      }
      return best;
    }
    const first=bestMove(current), alternative=bestMove(next);
    return alternative.score>first.score+2 ? {...alternative,swap:true} : first;
  }
  return {build,count,edge,levels,patterns,shape,rotate,landing,full,collapse,createBag,planMove,
    wrap,placed,forecast,clearScore,moveTarget};
})();
if(typeof module!=='undefined') module.exports=Tower;
