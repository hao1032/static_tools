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

  let level, config, blocks, piece, next, draw, swapped, score, bonusTime;
  let offset, target, phase, age, demo, rings, chain, breaking, split, terminal, pointer, ready;
  const keys=[...document.querySelectorAll('footer button')];
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const best=Tower.levels.map((_,i)=>{
    try { return Number(localStorage.getItem('gold-tower.best.'+i))||0; }
    catch { return 0; }
  });

  function state(name) {
    phase=name;
    age=0;
    keys.forEach(button=>button.disabled=name!=='fall' || (swapped && button.id==='swap'));
    $('footer').hidden=demo;
    $('#level').textContent=demo?'演示':'第 '+(level+1)+' 关 · '+config.name;
    $('#rings').textContent=rings+' / '+config.depth;
    $('#meter i').style.width=100*rings/config.depth+'%';
    $('#points span').textContent=score;
  }
  function reset(auto,index=level) {
    level=index;
    config=Tower.levels[level];
    demo=auto;
    ready=!auto;
    score=rings=chain=bonusTime=0;
    $('#bonus').hidden=true;
    terminal=false;
    pointer=piece=null;
    blocks=Tower.build(level);
    draw=Tower.createBag(level);
    next=draw();
    offset=target=8.3;
    view.reset();
    spawn();
  }
  function preview() {
    const grid=$('#preview');
    grid.replaceChildren();
    for(const cell of next) {
      const tile=document.createElement('i');
      tile.style.gridArea=(cell.y+1)+' / '+(cell.x+1);
      grid.append(tile);
    }
  }
  function spawn(exchange=false) {
    swapped=exchange;
    let cells=next;
    next=exchange?piece.cells:draw(config.depth-rings);
    const plan=demo?Tower.planMove(blocks,cells,next,config.depth):null;
    if(plan?.swap) {
      swapped=true;
      next=cells;
    }
    if(plan) cells=plan.cells;
    const height=Math.max(...cells.map(c=>c.y))+1;
    const x=-Math.ceil(Math.max(...cells.map(c=>c.x))/2);
    const y=Math.min(offset-12.7, Math.min(...blocks.map(b=>b.y))-height-.35);
    piece={x,drawX:x,cells,y,plan,contact:0};
    piece.limit=Tower.landing(blocks,cells,x,y,config.depth);
    preview();
    state('fall');
  }
  function move(dx,rotate=false) {
    const p=piece;
    const cells=rotate?Tower.rotate(p.cells):p.cells;
    for(const kick of rotate?[0,-1,1,-2,2,-3,3]:[0]) {
      const x=p.x+dx+kick;
      const limit=Tower.landing(blocks,cells,x,Math.floor(p.y),config.depth);
      if(limit<p.y) continue;
      p.x=x;
      p.cells=cells;
      p.limit=limit;
      if(!demo) tone(rotate?570:390,.06,.04);
      return;
    }
  }
  function settle() {
    const p=piece;
    blocks.push(...p.cells.map(c=>({x:c.x+p.x,y:c.y+p.limit})));
    piece=null;
    pointer=null;
    chain=0;
    tone(170,.13,.17,'triangle');
    check();
  }
  function check() {
    breaking=Tower.full(blocks);
    if(breaking.length) {
      split=blocks.filter(b=>breaking.includes(b.y));
      chain++;
      rings+=breaking.length;
      const points=50*breaking.length*(breaking.length+1)*chain;
      score+=points;
      if(!demo && score>best[level]) {
        best[level]=score;
        try { localStorage.setItem('gold-tower.best.'+level,score); } catch {}
      }
      $('#bonus').hidden=demo;
      $('#bonus').textContent=(chain>1?chain+' 连消 · ':'')+breaking.length+' 圈  +'+points;
      bonusTime=1;
      state('break');
      tone(550+chain*120,.34,.1);
      return;
    }
    if(rings===config.depth) return finish('金塔通关');
    const highest=Math.min(...blocks.map(b=>b.y));
    if(highest<rings-config.margin) return finish('塔顶已满');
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
        if(age>.42 && p.x!==p.plan.x) move(p.plan.x-p.x);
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
        if(!b.burst && Math.abs(b.x)<=age*(demo?46:88)) {
          b.burst=true;
          view.explode(b.x,b.y);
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
      const k=Math.min(1,age/.27)**2;
      for(const b of blocks) b.drawY=b.from+(b.y-b.from)*k;
      if(k===1) check();
    }
    if(piece) piece.drawX+=(piece.x-piece.drawX)*(1-Math.exp(-dt*25));
  }
  function pause(choose=false) {
    pointer=null;
    $('#title').textContent=choose?'选择关卡':terminal || '黄金消消塔';
    $('#progress').textContent=choose?'第 '+(level+1)+' 关 · '+config.name:
      rings+' / '+config.depth+' 圈　得分 '+score+'　最佳 '+best[level];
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
        b.textContent=(i+1)+'　'+l.name+' · '+l.depth+' 圈';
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
    if(!demo) return;
    if(phase==='end') return reset(false);
    demo=false;
    const saved=age;
    state(phase);
    age=saved;
  }
  function action(key) {
    takeOver();
    if(phase!=='fall') return;
    ready=false;
    if(key==='swap' && !swapped) spawn(true);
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
    const key={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'rotate',ArrowDown:'drop',Space:'drop',KeyC:'swap'}[e.code];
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
      view.draw(blocks,piece,offset,dt,!demo && phase==='fall',config.depth);
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
})();
