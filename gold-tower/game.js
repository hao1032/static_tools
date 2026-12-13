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

  let blocks, piece, offset, target, phase, age, demo, step, elapsed, rings, chain;
  let breaking, split, terminal, pointer, ready;
  const keys=[...document.querySelectorAll('footer button')];
  const stats=$('#stats span');
  const times=[.70,4.95,8.86,11.84,13.48,17.95,20.94];
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  function state(name) {
    phase=name;
    age=0;
    keys.forEach(button=>button.disabled=name!=='fall');
    $('footer').hidden=demo;
    $('#stats').hidden=demo;
    stats.textContent=rings+' / '+Tower.depth;
  }
  function reset(auto) {
    demo=auto;
    ready=!auto;
    elapsed=step=rings=chain=0;
    terminal=false;
    pointer=piece=null;
    blocks=Tower.build();
    offset=target=9.2;
    view.reset();
    if(auto) {
      // The clip opens on the last instant of an earlier collapse.
      for (const b of blocks) if (b.y<5) b.drawY=b.y-2;
      for(let x=-30;x<30;x++) view.explode(x,5);
      state('intro');
    } else spawn();
  }
  function spawn() {
    if(step===Tower.opening.length && demo) {
      state('end');
      return;
    }
    const start=Tower.opening[step];
    const [x,pattern,path,delay]=start || [0, Tower.nextPattern(blocks,rings)];
    const cells=Tower.shape(pattern);
    const height=Math.max(...cells.map(c=>c.y))+1;
    const y=Math.min(offset-12.9, Math.min(...blocks.map(b=>b.y))-height-.4);
    piece={x, drawX:x, cells, y, path, delay, contact:0};
    piece.limit=Tower.landing(blocks,cells,x,y);
    state('fall');
  }
  function move(dx,rotate=false) {
    const p=piece;
    const cells=rotate?Tower.rotate(p.cells):p.cells;
    const limit=Tower.landing(blocks,cells,p.x+dx,Math.floor(p.y));
    if (limit<p.y) return false;
    p.x+=dx;
    p.cells=cells;
    p.limit=limit;
    if(!demo) tone(rotate?570:390,.06,.04);
    return true;
  }
  function settle() {
    const p=piece;
    blocks.push(...p.cells.map(c=>({x:c.x+p.x,y:c.y+p.limit})));
    piece=null;
    step++;
    chain=0;
    tone(170,.13,.17,'triangle');
    check();
  }
  function check() {
    breaking=Tower.full(blocks);
    if (breaking.length) {
      split=blocks.filter(b=>breaking.includes(b.y));
      chain++;
      rings+=breaking.length;
      state('break');
      tone(550+chain*120,.34,.1);
      return;
    }
    if(rings===Tower.depth) return finish('金塔通关');
    const rim=Math.min(...blocks.filter(b=>b.x===-30).map(b=>b.y));
    if (blocks.some(b=>b.y<rim-3)) return finish('塔顶已满');
    state('wait');
  }
  function frame(dt) {
    elapsed+=dt;
    age+=dt;
    offset+=(target-offset)*(1-Math.exp(-dt*5));
    if(phase==='intro') {
      const rise=2*(1-Math.min(1,age/.34)**2);
      for(const b of blocks) if(b.y<5) b.drawY=b.y-rise;
      if(age>=times[0]) spawn();
    } else if(phase==='wait') {
      if(demo ? elapsed>=(times[step]||0) : age>.16) spawn();
    } else if(phase==='end') {
      if(elapsed>25.24) reset(true);
    } else if(phase==='fall') {
      const p=piece;
      if(demo) {
        const i=Math.floor(age/p.delay*(p.path.length+1));
        if(i>0) p.x=p.path[Math.min(i,p.path.length)-1];
        p.limit=Tower.landing(blocks,p.cells,p.x,Math.floor(p.y));
        if(age>=p.delay) state('fast');
      } else if(!ready) {
        p.y=Math.min(p.limit,p.y+dt*(1.45+rings*.018));
        if(p.y===p.limit) p.contact+=dt;
        else p.contact=0;
        if(p.contact>.36) settle();
      }
    } else if(phase==='fast') {
      piece.y=Math.min(piece.limit,piece.y+dt*(demo?68:52));
      if(piece.y>=piece.limit) settle();
    } else if(phase==='break') {
      let sound=false;
      for(const b of split) {
        if(!b.burst && Math.abs(b.x)<=age*44) {
          b.burst=true;
          view.explode(b.x,b.y);
          sound=true;
        }
      }
      if(sound) tone(300+Math.random()*1600,.085,.035,'triangle');
      if(age>.89) {
        blocks=Tower.collapse(blocks,breaking);
        for(const b of blocks) b.drawY=b.from;
        target=9.2+rings-Math.min(5.4,rings*.32);
        state('slide');
      }
    } else if(phase==='slide') {
      const k=Math.min(1,age/.25)**2;
      for(const b of blocks) b.drawY=b.from+(b.y-b.from)*k;
      if(k===1) check();
    }
    if(piece) piece.drawX+=(piece.x-piece.drawX)*(1-Math.exp(-dt*25));
  }
  function pause() {
    pointer=null;
    $('#title').textContent=terminal || '黄金消消塔';
    $('#progress').textContent='已消除 '+rings+' / '+Tower.depth+' 圈';
    $('#resume').hidden=!!terminal;
    $('#resume span').textContent=demo?'开始游戏':'继续游戏';
    dialog.showModal();
  }
  function finish(title) {
    terminal=title;
    pause();
  }
  function takeOver() {
    if(!demo) return;
    demo=false;
    $('footer').hidden=false;
    $('#stats').hidden=false;
    if(phase==='intro') {
      for(const b of blocks) b.drawY=b.y;
      spawn();
    } else if(phase==='wait' || phase==='end') spawn();
  }
  function action(key) {
    takeOver();
    if(phase!=='fall') return;
    ready=false;
    if(key==='left') move(-1);
    if(key==='right') move(1);
    if(key==='rotate') move(0,true);
    if(key==='drop') state('fast');
  }
  keys.forEach(button=>{
    button.onclick=()=>{
      action(button.dataset.key);
      button.blur();
    };
  });
  $('#menu').onclick=pause;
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
    const key={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'rotate',ArrowDown:'drop',Space:'drop'}[e.code];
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

  reset(false);
  let last=performance.now();
  function animate(time) {
    const dt=clamp((time-last)/1000,0,.08);
    last=time;
    if(!dialog.open && !document.hidden) {
      frame(dt);
      view.draw(blocks,piece,offset,dt,!demo && phase==='fall');
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
})();
