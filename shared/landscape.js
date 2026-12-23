// A fixed pixel grid keeps the skyline crisp as the desktop window grows.
(() => {
  const ctx = document.querySelector('#landscape').getContext('2d');
  let seed = 732;
  const rand = n => Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * n);
  function box(x,y,w,h,color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x),Math.round(y),w,h);
  }
  const sky = ctx.createLinearGradient(0,0,0,98);
  ['#171342','#342478','#8155cf','#ff8eb6','#ffcd86'].forEach((c,i)=>sky.addColorStop(i/4,c));
  box(0,0,720,112,sky);
  const shadow = ctx.createLinearGradient(0,0,505,0);
  shadow.addColorStop(0,'#191443'); shadow.addColorStop(.52,'#2c1e67ee'); shadow.addColorStop(1,'#38298000');
  box(0,0,720,112,shadow);
  for(let i=0;i<235;i++){
    const x=rand(720),y=rand(70);
    box(x,y,1,1,['#b39ef6','#ffffff55','#ffffff99'][rand(3)]);
    if(i%18===0){ box(x-1,y,3,1,'#ffeaba'); box(x,y-2,1,5,'#fff1c3') }
  }
  for(const [x,y] of [[340,31],[473,10],[622,41],[200,14]]) {
    for(let n=0;n<16;n++) box(x-n,y+n/2,2,1,`rgba(255,216,247,${n/16})`);
  }
  const glow=ctx.createRadialGradient(510,60,14,510,60,86);
  glow.addColorStop(0,'#ffac72cc'); glow.addColorStop(1,'#ff80aa00');
  box(400,0,220,112,glow);
  for(let y=-25;y<26;y++){
    const r=Math.round(Math.sqrt(625-y*y));
    if(y>4 && y%5===0) continue;
    box(510-r,61+y,r*2,1,y<0?'#fff7b8':y<8?'#ffe494':'#ffc985');
  }
  for(let i=0;i<27;i++){
    const x=312+rand(430),y=38+rand(39);
    box(x,y,8+rand(48),1,'#ffb4d572');
    for(let n=0;n<4;n++) box(x+rand(20),y-rand(3),rand(22),2,'#ffb4d551');
  }
  // Layered ridges and the reflected sunset
  for(let layer=0;layer<3;layer++){
    let bump=0;
    for(let x=0;x<720;x++){
      bump=bump*.91+rand(3)-1;
      const y=87+layer*7+Math.sin(x/14+layer)*4+Math.sin(x/32)*6 + bump - Math.min(31,Math.abs(x-510)*.17);
      box(x,y,1,80,['#7553ae','#51368c','#322668'][layer]);
    }
  }
  box(350,90,320,22,'#7858c8');
  for(let i=0;i<430;i++){
    const y=90+rand(23),x=350+rand(320);
    box(x,y,1+rand(11),1,Math.abs(x-506)<rand(48)?'#ffb091':'#c196ef88');
  }
  function tree(x,y,h,color){
    box(x,y-h,2,h,color);
    for(let i=1;i<h-2;i++) {
      const w=Math.round((i+1)*.22*(.55+(i%5)/8));
      box(x-w,y-h+i,2*w+1,1,color);
    }
  }
  for(let x=0;x<720;x++){
    const y= Math.min(114, 109+Math.sin(x/15)*4-Math.max(0,Math.abs(x-501)-36)*.23);
    if(rand(4)===0) tree(x,y,5+rand(19),'#241955');
    box(x,y,1,100,'#241955');
  }
  for(let x=0;x<720;x++){
    if(x>435 && x<554) continue;
    const y=x<435? 97+Math.sin(x/27)*7+(x-350)*.11 : x<650? 87+Math.sin(x/10)*1.5 : 86-(x-650)*.18;
    box(x,y,1,80,'#141238');
    if(x>=554 && x<650) box(x,y,1,rand(3)+1,'#b872db');
    if((x<425||x>644)&&rand(6)===0) tree(x,y,9+rand(33),'#141238');
  }
  // Little explorer with a glass visor and a jet pack.
  const palette={x:'#161335',w:'#fff7ef',l:'#cac3fd',p:'#8172c6',d:'#34297d',b:'#5791ed',c:'#84fafa',o:'#ff995c'};
  const explorer=[
    '     xxxxxxx   ','   xxwwwwwwwxx ','  xwwwwwwwwwllx',' xwwwllllllwwlx',
    ' xxxxxxxxxxlwlx','xxdccccbbdxllpx','xxcbddddddxllpx','xxbdddxdddxppx ',
    ' xxxxxxxxxxpx  ','  xwwwlllllxxx ','   xxooooxwplpx','   xwwllxwwplpx',
    '  xwwwwlxwlplpx','  xlllplxppxxx ','   xxxxxxxx    ','   xwlxxwlx    ',
    '  xpppxpppx    ','  xxxxxxxxx    '
  ];
  explorer.forEach((row,y)=>[...row].forEach((c,x)=>{if(palette[c])box(580+2*x,51+2*y,2,2,palette[c])}));
  box(622,44,2,43,'#21163f');
  box(622,44,1,40,'#faacb7');
  for(let i=0;i<23;i++) box(624+i,45+Math.sin(i/3)*1.5,1,13,i<12?'#ff6b86':'#f14d87');
  box(630,48,2,8,'#fff2bd'); box(627,51,8,2,'#fff2bd');
  for(let x=555;x<720;x++) if(rand(4)===0) box(x,90+rand(20),1+rand(5),1,'#4a3182');
})();
