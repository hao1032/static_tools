(() => {
  const $ = s => document.querySelector(s);
  const canvas = $('canvas'), dialog = $('dialog');
  let view;
  try {
    view = createView(canvas);
  } catch (error) {
    $('#error').hidden = false;
    throw error;
  }

  let audio, enabled = false;
  function tone(freq, duration, volume, type='sine') {
    if (!enabled) return;
    const t=audio.currentTime, osc=audio.createOscillator(), gain=audio.createGain();
    osc.type=type;
    osc.frequency.setValueAtTime(freq,t);
    osc.frequency.exponentialRampToValueAtTime(freq*.6,t+duration);
    gain.gain.setValueAtTime(volume,t);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t+duration);
  }
  $('#sound').onclick = e => {
    audio ??= new AudioContext();
    enabled = !enabled;
    if (enabled) audio.resume();
    else audio.suspend();
    tone(750,.09,.09);
    $('#sound img').src='vendor/volume-'+(enabled?'2':'off')+'.svg';
    const button=e.currentTarget;
    button.title=enabled?'关闭音效':'开启音效';
    button.setAttribute('aria-label',button.title);
    button.blur();
  };

  let level, config, circular, blocks, piece, draw, held, swapped, score, bonusTime;
  let offset, target, phase, age, demo, rings, chain, breaking, split, terminal, pointer, ready;
  let turn, moves, stepGoal, reward, clearance;
  const queue=[];
  const keys=[...document.querySelectorAll('button[data-key]')];
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  // Keep the old records intact. Scores under these rules have a different scale.
  const recordKey=i=>'gold-tower.best.v2.'+i;
  const best=Tower.levels.map((_,i)=>{
    try { return Number(localStorage.getItem(recordKey(i)))||0; }
    catch { return 0; }
  });
  const map=$('#map');
  // Place the map seam between the playable faces.
  const mapStart=-Tower.count/2-Tower.edge;
  const markers=Array.from({length:Tower.count},()=>map.appendChild(document.createElement('i')));
  const center=cells=>Math.ceil(Math.max(...cells.map(c=>c.x))/2);
  const boundary=()=>rings-config.margin;

  function state(name) {
    phase=name;
    age=0;
    keys.forEach(button=>{
      const exchange=button.id==='swap' || button.id==='hold';
      button.disabled=name!=='fall' || (exchange && swapped);
    });
    map.disabled=name!=='fall';
    $('footer').hidden=$('#tray').hidden=demo;
    $('#turn').hidden=!circular;
    $('#moves').textContent=moves+' 步 · 目标 '+stepGoal;
    if(name!=='fall') $('#hint').hidden=true;
    $('#level').textContent=demo?'演示':'第 '+(level+1)+' 关 · '+config.name;
    $('#rings').textContent=rings+' / '+config.depth;
    $('#meter i').style.width=100*rings/config.depth+'%';
    $('#points span').textContent=score;
  }
  function reset(auto,index=level) {
    level=index;
    config=Tower.levels[level];
    circular=config.faces.length>1;
    demo=auto;
    ready=!auto;
    score=rings=chain=bonusTime=moves=turn=reward=0;
    held=pointer=piece=null;
    terminal=false;
    $('#bonus').hidden=true;
    blocks=Tower.build(level);
    stepGoal=Tower.moveTarget(level,blocks);
    draw=Tower.createBag(level);
    queue.length=0;
    for(let i=0;i<3;i++) queue.push(draw());
    offset=target=8.3;
    view.reset();
    spawn();
  }
  function miniShape(root,cells) {
    root.replaceChildren();
    if(!cells) { root.textContent='＋'; return; }
    for(const c of cells) {
      const tile=document.createElement('i');
      tile.style.gridArea=(c.y+1)+' / '+(c.x+1);
      root.append(tile);
    }
  }
  function drawQueue() {
    document.querySelectorAll('#queue .mini').forEach((grid,i)=>miniShape(grid,queue[i]));
    miniShape($('#hold .mini'),held);
  }
  function dequeue() {
    queue.push(draw());
    return queue.shift();
  }
  function hint(message) {
    $('#hint').hidden=!message || demo;
    $('#hint').textContent=message;
  }
  function preview() {
    const p=piece;
    const result=Tower.forecast(blocks,p.cells,p.x,p.limit,config.depth,config.depth-rings);
    p.direct=result.direct;
    const losing=rings+result.total<config.depth && result.highest<boundary()+result.total;
    p.danger=losing || clearance<=1;
    $('#safety').classList.toggle('warn',p.danger);
    $('#safety').textContent=losing?'此处落下将失败':'距红线 '+clearance+' 层';
    if(circular) {
      const top=Array(Tower.count).fill(config.depth);
      for(const b of blocks) {
        const i=(b.x-mapStart)%Tower.count;
        top[i]=Math.min(top[i],b.y);
      }
      markers.forEach((el,i)=>{
        const x=Tower.wrap(i+mapStart);
        el.className=top[i]>rings?'open':'';
        el.classList.toggle('here',p.cells.some(c=>Tower.wrap(p.x+c.x)===x));
        el.style.height=(4+clamp(top[i]-rings,0,6)*3)+'px';
      });
    }
    const extra=result.total-p.direct.length;
    $('#hint').classList.toggle('warn',losing);
    if(losing) hint('会越过红线，请换个落点');
    else if(result.total) hint('直消 '+p.direct.length+' 圈'+(extra?' · 连消 +'+extra+' 圈':'')+
      (level===0 && !moves?'　↓ 下滑速降':ready && circular?'　点转塔换面':''));
    else if(ready && !level) hint('向右移一格，看看能消几圈');
    else if(ready && circular) hint(config.theme+' · 点转塔换面，青色条表示缺口');
    else if(ready) hint(config.theme+' · 补满整圈，触发连消');
    else if(level===0 && moves<3) hint('左右滑动移动 · 轻点旋转 · 下滑速降');
    else hint('');
  }
  function spawn() {
    swapped=false;
    let cells=dequeue();
    const plan=demo?Tower.planMove(blocks,cells,queue[0],config.depth,circular,turn):null;
    if(plan?.swap) queue[0]=cells;
    if(plan) cells=plan.cells;
    const highest=Math.min(...blocks.map(b=>b.y));
    clearance=highest-boundary();
    const height=Math.max(...cells.map(c=>c.y))+1;
    const x=Tower.wrap(turn-center(cells));
    const y=Math.min(offset-12.7,highest-height-.35);
    const limit=Tower.landing(blocks,cells,x,y,config.depth,circular);
    piece={x,drawX:x,cells,y,limit,plan,contact:0};
    state('fall');
    drawQueue();
    preview();
  }
  // Keep all physics in tower coordinates. Only the camera follows the player.
  function position(cells,x,jump=false) {
    const p=piece;
    if(circular) x=Tower.wrap(x);
    const limit=Tower.landing(blocks,cells,x,jump?-Infinity:Math.floor(p.y),config.depth,circular);
    if(limit<p.y) return false;
    p.x=x;
    p.cells=cells;
    p.limit=limit;
    if(circular) turn=Tower.wrap(x+center(cells));
    preview();
    return true;
  }
  function move(dx,rotate=false) {
    const p=piece;
    const cells=rotate?Tower.rotate(p.cells):p.cells;
    for(const kick of rotate?[0,-1,1,-2,2,-3,3]:[0]) {
      if(position(cells,p.x+dx+kick)) {
        if(!demo) tone(rotate?570:390,.06,.04);
        return;
      }
    }
  }
  function exchange(store) {
    if(swapped) return;
    const old=piece.cells;
    const incoming=store && held ? held : queue[0];
    // A late exchange cannot lift the piece or replace it inside a wall.
    if(!position(incoming,turn-center(incoming),true)) {
      hint('高度不足，无法换块');
      return;
    }
    if(store) {
      if(!held) dequeue();
      held=old;
    } else queue[0]=old;
    swapped=true;
    drawQueue();
    state('fall');
  }
  function turnTo(x) {
    if(!circular || phase!=='fall' || demo || dialog.open) return;
    ready=false;
    if(!position(piece.cells,x-center(piece.cells),true)) hint('该处已被挡住，请先移动方块');
  }
  function addPoints(points) {
    score+=points;
    $('#points span').textContent=score;
    if(!demo && score>best[level]) {
      best[level]=score;
      try { localStorage.setItem(recordKey(level),score); } catch {}
    }
  }
  function settle() {
    const p=piece;
    moves++;
    blocks.push(...Tower.placed(p.cells,p.x,p.limit));
    piece=null;
    pointer=null;
    chain=0;
    tone(170,.13,.17,'triangle');
    check();
  }
  function check() {
    breaking=Tower.full(blocks,config.depth-rings);
    if(breaking.length) {
      split=blocks.filter(b=>breaking.includes(b.y));
      chain++;
      const cleared=breaking.length;
      rings+=cleared;
      const points=Tower.clearScore(cleared,chain);
      addPoints(points);
      $('#bonus').hidden=demo;
      $('#bonus').textContent=(chain>1?chain+' 连消 · ':'直消 ')+cleared+' 圈  +'+points;
      bonusTime=1;
      state('break');
      tone(550+chain*120,.34,.1);
      return;
    }
    if(rings===config.depth) {
      reward=30*Math.max(0,stepGoal-moves);
      addPoints(reward);
      return finish('金塔通关');
    }
    const highest=Math.min(...blocks.map(b=>b.y));
    if(highest<boundary()) return finish('塔顶已满');
    target=8.3+rings-Math.max(Math.min(4,rings*.24),rings-highest);
    state('wait');
  }
  function frame(dt) {
    age+=dt;
    if(bonusTime>0 && (bonusTime-=dt)<=0) $('#bonus').hidden=true;
    offset+=(target-offset)*(1-Math.exp(-dt*10));
    if(phase==='wait') {
      if(age>.18 && Math.abs(target-offset)<.4) spawn();
    } else if(phase==='end') {
      if(age>1.4) reset(true);
    } else if(phase==='fall') {
      const p=piece;
      if(demo) {
        if(age>.42 && p.x!==p.plan.x) position(p.cells,p.plan.x,true);
        if(age>1.15) state('fast');
      } else if(!ready) {
        p.y=Math.min(p.limit,p.y+dt*config.speed*(1+.18*rings/config.depth));
        if(p.y===p.limit) p.contact+=dt;
        else p.contact=0;
        if(p.contact>.38) settle();
      }
    } else if(phase==='fast') {
      piece.y=Math.min(piece.limit,piece.y+dt*52);
      if(piece.y>=piece.limit) settle();
    } else if(phase==='break') {
      let sound=false;
      for(const b of split) {
        if(!b.burst && Math.abs(Tower.wrap(b.x-turn))<=age*(demo?46:88)) {
          b.burst=true;
          view.explode(b.x-turn,b.y);
          sound=true;
        }
      }
      if(sound) tone(300+Math.random()*1600,.085,.035,'triangle');
      if(age>(demo ? .78 : .4)) {
        blocks=Tower.collapse(blocks,breaking,config.depth);
        for(const b of blocks) b.drawY=b.from;
        target=8.3+rings-Math.min(4,rings*.24);
        state('slide');
      }
    } else if(phase==='slide') {
      const k=Math.min(1,age/.36)**2;
      for(const b of blocks) b.drawY=b.from+(b.y-b.from)*k;
      if(k===1) check();
    }
    if(piece) {
      if(circular) piece.drawX=piece.x;
      else piece.drawX+=(piece.x-piece.drawX)*(1-Math.exp(-dt*20));
    }
  }
  function pause(choose=false) {
    pointer=null;
    $('#title').textContent=choose?'选择关卡':terminal || '黄金消消塔';
    $('#progress').textContent=choose?'第 '+(level+1)+' 关 · '+config.name:
      rings+' / '+config.depth+' 圈　得分 '+score+'　最佳 '+best[level]+'\n'+moves+' 步 / 目标 '+stepGoal+' 步'+(reward?'　效率奖励 +'+reward:'');
    $('#help').hidden=!!terminal;
    $('#resume').hidden=!!terminal;
    $('#advance').hidden=!terminal || rings!==config.depth || level===Tower.levels.length-1;
    $('#resume span').textContent=demo?'开始游戏':'继续游戏';
    $('#list').hidden=$('#back').hidden=!choose;
    $('#options').hidden=choose;
    if(choose) {
      $('#list').replaceChildren();
      Tower.levels.forEach((l,i)=>{
        const b=document.createElement('button');
        b.setAttribute('aria-current',String(i===level));
        b.textContent=(i+1)+'　'+l.theme+' · '+l.depth+' 圈';
        const high=document.createElement('small');
        high.textContent='最佳 '+best[i];
        const icon=document.createElement('img');
        icon.src='vendor/chevron-right.svg';
        icon.alt='';
        b.append(high,icon);
        b.onclick=()=>{reset(false,i);dialog.close();};
        $('#list').append(b);
      });
    }
    if(!dialog.open) dialog.showModal();
  }
  function finish(title) {
    if(demo) return state('end');
    terminal=title;
    pause();
  }
  function takeOver() {
    if(demo) reset(false);
  }
  function action(key) {
    takeOver();
    if(phase!=='fall') return;
    if(key==='prev' || key==='next') {
      const step=Tower.count/config.faces.length;
      return turnTo((Math.round(turn/step)+(key==='prev'?-1:1))*step);
    }
    ready=false;
    if(key==='hold' || key==='swap') return exchange(key==='hold');
    if(key==='left') move(-1);
    if(key==='right') move(1);
    if(key==='rotate') move(0,true);
    if(key==='drop') state('fast');
  }
  let hold;
  function stopRepeat() {
    clearTimeout(hold);
  }
  keys.forEach(button=>{
    if(['left','right'].includes(button.dataset.key)) {
      button.onpointerdown=e=>{
        if(!e.isPrimary || e.button!==0) return;
        button.setPointerCapture(e.pointerId);
        const initial=piece;
        function repeat() {
          if(dialog.open || phase!=='fall' || initial!==piece) return;
          action(button.dataset.key);
          hold=setTimeout(repeat,95);
        }
        stopRepeat();
        action(button.dataset.key);
        hold=setTimeout(repeat,260);
      };
      button.onlostpointercapture=button.onpointerup=button.onpointercancel=stopRepeat;
    }
    button.onclick=e=>{
      if(!button.onpointerdown || !e.detail) action(button.dataset.key);
      button.blur();
    };
  });
  $('#menu').onclick=$('#back').onclick=()=>pause();
  map.onclick=e=>{
    const rect=map.getBoundingClientRect();
    const i=clamp(Math.floor((e.clientX-rect.left)*Tower.count/rect.width),0,Tower.count-1);
    turnTo(e.detail?i+mapStart:0);
  };
  $('#stage').onclick=$('#choose').onclick=()=>pause(true);
  $('#advance').onclick=()=>{reset(false,level+1);dialog.close();};
  $('#resume').onclick=()=>{ takeOver(); dialog.close(); };
  $('#restart').onclick=()=>{ reset(false); dialog.close(); };
  $('#replay').onclick=()=>{ reset(true); dialog.close(); };
  dialog.oncancel=e=>{ if(terminal) e.preventDefault(); };
  dialog.onclose=()=>document.activeElement.blur();
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && !demo && !dialog.open) pause();
  });
  window.addEventListener('keydown',e=>{
    if(dialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if(e.code==='Escape' || e.code==='KeyP') return pause();
    const key={KeyQ:'prev',KeyE:'next',KeyH:'hold',ArrowLeft:'left',ArrowRight:'right',ArrowUp:'rotate',ArrowDown:'drop',Space:'drop',KeyC:'swap'}[e.code];
    if(!key) return;
    e.preventDefault();
    if(!e.repeat || key==='left' || key==='right') action(key);
  });
  canvas.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0 || dialog.open) return;
    canvas.setPointerCapture(e.pointerId);
    takeOver();
    pointer={x:e.clientX,y:e.clientY,moved:false};
  };
  canvas.onpointermove=e=>{
    if(!pointer || !e.isPrimary) return;
    const size=Math.min(canvas.clientWidth/20,canvas.clientHeight/27);
    const dx=e.clientX-pointer.x;
    if(e.clientY-pointer.y>Math.max(32,size*1.65)) {
      action('drop');
      pointer=null;
    } else if(Math.abs(dx)>=size) {
      const cells=Math.trunc(dx/size);
      for(let i=0;i<Math.abs(cells);i++) action(dx<0?'left':'right');
      pointer.moved=true;
      pointer.x+=cells*size;
    }
  };
  canvas.onpointerup=e=>{
    if(!e.isPrimary) return;
    if(pointer && !pointer.moved) action('rotate');
    pointer=null;
  };
  canvas.onpointercancel=()=>pointer=null;

  reset(false,0);
  let last=performance.now();
  function animate(time) {
    const dt=clamp((time-last)/1000,0,.08);
    last=time;
    if(!dialog.open && !document.hidden) {
      frame(dt);
      view.draw(blocks,piece,offset,dt,!demo && phase==='fall',config.depth,turn,boundary());
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
})();
