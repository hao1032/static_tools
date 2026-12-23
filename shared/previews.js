// Decorative miniatures. No live game loops or embedded copies of the apps.
const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
const rect = (x,y,w,h,fill='#fff',r=3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const circle = (cx,cy,r,fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const path = (d,fill='none',stroke='none',width=2) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const text = (x,y,s,size=12,color='#313955',anchor='middle') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}" font-weight="700">${s}</text>`;
const group = (transform,body) => `<g transform="${transform}">${body}</g>`;
const move = (x,y,body) => group(`translate(${x} ${y})`,body);
const panel = (x,y,w,h,c='#fff',r=8) => rect(x,y+3,w,h,'#1d164518',r)+rect(x,y,w,h,c,r);
const dots = (x,y) => ['#ff7888','#ffd381','#64deaa'].map((c,i)=>circle(x+i*8,y,2.4,c)).join('');
const spark = (x,y,c) => move(x,y,path('M0-7Q1 0 7 0Q1 1 0 7Q-1 1-7 0Q-1-1 0-7',c));
const gradient = (id,a,b) => `<linearGradient id="${id}" x2=".4" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

function photos() {
  const shot = i => {
    const [sky,far,near] = [
      ['#86d4ff','#5696e6','#2b67ba'],['#ffbf91','#f77d75','#774f92'],
      ['#98e3e9','#42bab9','#238b8a'],['#b0bdfe','#9081eb','#5e56bc']
    ][i];
    return rect(0,0,69,43,sky)+circle(49,12,6,'#fff3bf')+
      path('M0 31 23 10 45 33 57 21 69 30V43H0Z',far)+path('M13 19 23 10 33 20 24 17 21 20Z','#ffffffd0')+
      path('M0 36 18 28 35 35 56 27 69 33V43H0Z',near);
  };
  return group('rotate(-9 150 72)',panel(69,19,162,110,'#6f9ce5'))+
    group('rotate(4 150 72)',panel(71,18,158,108)+repeat(4,i=>move(79+i%2*73,26+Math.floor(i/2)*47,shot(i))));
}
function model(){
  const face='M0-53 51-26 51 26 0 53-51 26-51-26Z';
  return move(150,71,path('M-88 26 0-18 88 26 0 68Z','#a0b8ff55','#ffffffa8',1)+
    path(face,'#4f65df')+path('M0 0 51-26 51 26 0 53Z','#3442bc')+
    path('M-51-26 0-53 51-26 0 0Z','#92aeff')+
    repeat(5,i=>path(`M${-51+i*12.75} ${-26-i*6.75} l51 27v52 M${51-i*12.75} ${-26-i*6.75}l-51 27v52 M-51 ${-26+i*13}l51 26 51-26`,'none','#ddedff85',1))+
    [[0,-53],[-51,-26],[51,-26],[0,0],[0,53],[51,26],[-51,26]].map(([x,y])=>circle(x,y,3,'#fff')).join(''))+
    panel(47,29,48,21)+text(71,43,'STEP',11,'#435aca')+panel(204,90,40,21,'#5465e8')+text(224,104,'STL',11,'white');
}
function diff(){
  return panel(46,19,208,102)+rect(149,25,1,91,'#e3e6f0')+
    repeat(2,i=>move(50+104*i,26,dots(9,5)+repeat(7,j=>{
      const hot = j===2 || j===4;
      return move(0,14+10*j,(hot?rect(0,-1,96,10,i?'#d3f9e3':'#ffe1df',1):'')+
        text(8,7,hot?(i?'+':'−'):j+1,8,hot?(i?'#02a96b':'#ef4b51'):'#acb0cd')+
        rect(17,2,[47,68,58,63,39,67,27][j],4,hot?(i?'#41c592':'#fa747f'):'#d3d7e8'));
    })));
}
function calendar(){
  return panel(77,23,146,104)+rect(77,23,146,24,'#ed5279',6)+rect(77,40,146,7,'#ed5279',0)+
    [98,202].map(x=>rect(x,15,6,16,'#81335c')).join('')+
    text(150,39,'10 月',13,'white')+repeat(28,i=>{
      const on=i<7, x=93+(i%7)*19,y=62+Math.floor(i/7)*17;
      return (on?rect(x-8,y-11,16,15,'#ffe1ea'):'')+text(x,y,i+1,10,on||i%7>=5?'#ef4167':'#505770');
    });
}
const page = x => panel(x,25,65,89)+rect(x+10,39,28,5,'#fa7759')+repeat(7,i=>rect(x+10,53+7*i,i%3===2?30:45,3,'#d3d6e4'));
const tools = {
  'icons-generator':()=>gradient('letter','#ab7dff','#5735e9')+
    group('rotate(-8 134 72)',panel(79,21,100,100,'url(#letter)',22)+text(129,94,'Aa',54,'white'))+
    panel(169,36,58,71)+text(198,61,'Tt',19,'#7951ec')+rect(178,71,40,3,'#d5cdff')+circle(202,72,4,'#8151ec')+
    repeat(3,i=>circle(184+i*14,90,5,['#8441ef','#ff789e','#5cc5ff'][i]))+spark(70,42,'#9863ff')+spark(227,25,'#fff'),
  'photo-layout':photos,
  formatter:()=>panel(54,18,192,105,'#20263f')+dots(68,30)+rect(54,40,192,1,'#ffffff25',0)+
    `<g font-family="monospace">${['{','"name": <tspan fill="#8ef298">"Hello"</tspan>,','"count": <tspan fill="#ffbb75">42</tspan>,','"ready": <tspan fill="#fa92d8">true</tspan>','}'].map((s,i)=>
      text(71,57+i*14,i+1,10,'#767e9b')+text(i===0||i===4?87:102,57+i*14,s,12,'#89dfff','start')).join('')}</g>`+
    panel(211,87,44,32,'#11b58b')+text(233,109,'{ }',20,'white'),
  'model-converter':model,
  'clsf-viewer':()=>panel(52,18,196,105,'#142f47')+
    repeat(12,i=>path(`M${61+i*11} 74l54 38M${61+i*11} 74l54-42`,'none','#294960',1))+
    repeat(6,i=>group(`translate(150 ${68+i*4}) scale(1 .43) rotate(-30)`,path('M-59 0Q-59-37 0-37H37Q61-37 61-10V12Q61 37 28 37H-31Q-59 37-59 0Z','none',i===0?'#ffe581':'#47e6e4',2)))+
    rect(162,25,16,23,'#b2d1de')+rect(167,47,6,14,'#ffca59')+circle(170,61,3,'#fff')+path('M67 86v22l18-6M67 108l-8-6','none','#fb7784'),
  'text-compare':diff,'china-holidays':calendar,
  'pdf-a4':()=>group('rotate(-7 90 70)',page(58)+rect(46,41,46,22,'#ed503f',5)+text(69,56,'PDF',12,'white'))+
    path('M137 70h24m-8-8 8 8-8 8','none','#e06748',3)+group('rotate(8 214 70)',page(185))+page(176)+text(219,107,'A4',10,'#eb6140')
};

function field(seed) {
  const c=['#ffbd5e','#77deff','#3cf6cf','#bd8cff','#ff855c','#74d2ff'][seed];
  const routes=['M10 82H82V54H165V98H290','M0 43H113V97H192V44H300','M4 98H87L145 40H300',
    'M0 50H80L124 94H195L242 47H300','M0 84 79 43 155 83 210 54 300 88','M0 90 95 41 201 95 300 44'];
  const route=routes[seed];
  const pads=[[[91,101],[177,51],[224,83]],[[68,84],[153,55],[235,90]],[[77,54],[153,93],[226,81]],
    [[66,93],[152,60],[222,108]],[[86,94],[155,49],[224,91]],[[87,92],[158,43],[220,59]]][seed];
  return repeat(20,i=>path(`M${i*20-90} 0l${seed%2?0:90} 140M0 ${i*16}h300`,'none','#b2d9ff17',1))+
    path(route,'none',c+'33',14)+path(route,'none',c,2)+
    `<path d="${route}" stroke="#fff" stroke-width="5" stroke-dasharray="5 28" fill="none"/>`+
    pads.map(([x,y],i)=>move(x,y,circle(0,0,31,c+'19')+path('M-16 2 0-7 16 2 0 12Z',c)+
      path('M-11 1V-19L0-25 11-19V1L0 7Z','#253453',c)+path('M-11-19 0-13 11-19 0-25Z',c)+
      rect(-3,-30,6,12,'white')+path(`M0-27l${i===1?-29:24} ${i===1?26:-12}`,'none','#ff7171'))).join('');
}
const towerTop = (x,y,color='#62e7ff') => move(x,y,
  circle(0,0,17,color+'20') + path('M-11 5 0-10 11 5 0 12Z',color) +
  path('M-7-1 0-18 7-1v10H-7Z','#15243f',color,2) + path('M0-18v-13','none','#fff',2));
function prismBastion(){
  const route='M8 98H55V42H120V95H184V42H292';
  return panel(25,16,250,112,'#0d1d38',6)+repeat(18,i=>path(`M${28+i*14} 20v104M28 ${24+i*6}h244`,'none','#4d8bad22',1))+
    path(route,'none','#36d9ff38',15)+path(route,'none','#67edff',2)+towerTop(74,83,'#53e7ff')+towerTop(150,78,'#bd8cff')+towerTop(222,81,'#ffbd62')+
    circle(8,98,4,'#ff6b7e')+circle(292,42,8,'#ff596c')+path('M292 42h-19','none','#ff596c',2)+text(45,29,'PRISM GRID',9,'#8ceaff','start');
}
function geoDefensePreview(){
  return panel(26,12,248,116,'#10243b',7)+repeat(12,i=>path(`M30 ${25+i*9}h240M${38+i*20} 16v108`,'none','#63d7e722',1))+
    path('M36 108 82 76 130 94 177 40 264 62','none','#f6cf63',7)+towerTop(83,76,'#5de2d0')+towerTop(130,94,'#ff786e')+towerTop(177,40,'#b98cff')+
    repeat(5,i=>circle(47+i*38,108-i*12,4,['#ff5f76','#ffcf5a','#6bf2d6'][i%3]))+rect(40,19,68,16,'#193952',3)+text(48,30,'WAVE 07',9,'#e8fcff','start')+rect(222,19,39,16,'#203952',3)+text(241,30,'20',10,'#ffcf6b');
}
function neonBastionPreview(){
  return panel(20,10,260,120,'#0b272e',7)+repeat(18,i=>path(`M${30+i*14} 20v100M30 ${22+i*7}h240`,'none','#42cdbd1e',1))+
    path('M39 99 88 51 145 84 204 37 263 71','none','#42f4c9',2)+
    [[39,99],[88,51],[145,84],[204,37],[263,71]].map(([x,y],i)=>towerTop(x,y,['#64edcf','#70c9ff','#d89bff','#ffca68','#ff6f8d'][i])).join('')+
    circle(145,84,7,'#eaffff')+circle(145,84,13,'none')+path('M145 84v-25','none','#fff',2)+text(31,28,'RELAY / CORE',9,'#62f3d3','start');
}
function overloadPreview(){
  return rect(25,13,250,114,'#181437',8)+rect(25,13,250,20,'#2a1d55',8)+text(38,27,'OVERLOAD PROTOCOL',9,'#d9c3ff','start')+
    rect(39,43,142,74,'#0e102a',4)+repeat(10,i=>path(`M42 ${51+i*7}h136`,'none','#806ce322',1))+path('M47 102H81V63H123V92H167V52','none','#e36dff',2)+towerTop(81,63,'#8d7bff')+towerTop(123,92,'#ff849f')+
    [196,232,268].map((x,i)=>move(x,52+i*23,rect(-10,-7,20,15,['#43e6ba','#ffce63','#d187ff'][i],3)+circle(0,0,3,'#fff'))).join('')+circle(47,102,4,'#ff697d');
}
function cinderwatchPreview(){
  return panel(25,12,250,116,'#2d2329',7)+path('M25 98 68 60 111 77 157 40 207 68 275 31V128H25Z','#4d3932')+
    path('M37 103 77 70 119 88 161 51 211 79 264 45','none','#d77a43',6)+[[77,70],[161,51],[211,79]].map(([x,y],i)=>towerTop(x,y,['#ffb04e','#72e4cb','#e579ff'][i])).join('')+
    repeat(4,i=>circle(43+i*31,104-i*14,4,'#d8d5c7'))+circle(264,45,7,'#ff6a52')+text(38,29,'ASHEN FRONT',9,'#ffc271','start');
}
function geometryMatrixPreview(){
  return rect(25,12,250,116,'#111a3b',8)+repeat(7,i=>path(`M${38+i*32} 25 54 ${106+i%2*8}M38 ${25+i*16}h220`,'none','#6388ff2b',1))+
    path('M47 93 93 61 143 90 194 52 252 81','none','#66dcff',2)+[[93,61],[143,90],[194,52]].map(([x,y],i)=>move(x,y,path('M-14 0 0-16 14 0 0 16Z',['#54d9ff','#bd75ff','#ffbd62'][i])+path('M-7 0 0-9 7 0 0 9Z','#1b2853','#fff',1))).join('')+
    circle(47,93,5,'#ff6177')+circle(252,81,8,'#ff6177')+text(37,28,'FLOATING MATRIX',9,'#8adfff','start');
}
function garden(sunny){
  return repeat(33,i=>rect(18+i%11*24,36+Math.floor(i/11)*24,24,24,i%2?'#8ec857':'#9ad964',0))+
    repeat(6,i=>move(51+(i%2)*33,45+Math.floor(i/2)*25,rect(-2,0,4,11,'green')+
      (i%2===Number(sunny)?circle(0,0,10,'#ffdf30')+circle(0,0,6,'#ac5a24'):circle(0,0,9,'#398c40')+rect(5,-2,10,6,'#28693e'))+
      circle(-3,-1,1.6,'#161d32')+circle(2,-1,1.6,'#161d32')))+
    repeat(4,i=>circle(118+i*19,47+i%2*26,4,'#d8ff75'))+
    repeat(3,i=>move(211+(i%2)*33,44+i*24,rect(-6,0,12,15,'#82473f')+circle(0,-3,9,'#677782')+circle(-4,-4,2,'white')+circle(2,-4,2,'white')));
}
const games = {
  'gold-tower':()=>repeat(5,j=>repeat(7,i=>rect(85+i*19,38+j*16-((i-3)**2)*.9,18,15,
    (i===4&&j<2)||(i===2&&!j)?'#ffffff19':['#d78822','#ffb633','#ffd654','#ffed90','#ffc843','#f3a827','#b76623'][i])))+
    rect(161,10,18,15,'#ffdc49')+rect(161,26,18,15,'#ffae39')+spark(67,52,'#ffce5a')+spark(229,96,'#fff3a8'),
  maze:()=>panel(66,16,168,108,'#43478b')+
    path('M78 28H222V112H78ZM78 44H110V58H96V78H123V62H150V45H130V28M78 94H110V112M132 112V95H170V78H145M170 28V60H205V44H190M222 78H190V112','none','#d1e1ff',5)+
    circle(88,36,5,'#6cffc8')+spark(206,97,'#ffd757'),
  pvz:()=>garden(true),'plant-defense':()=>garden(false),
  'pink-stack':()=>panel(96,8,108,125,'#3b285d')+repeat(28,i=>rect(102+i%7*14,114-Math.floor(i/7)*14,13,13,
    i===10||i===17||i===24?'#584980':['#fe85af','#db70ea','#b397ff'][i%3]))+rect(144,21,13,41,'#fc7bbd')+rect(158,21,13,13,'#ffadc9'),
};
Object.assign(games, {'geometry-td':prismBastion,'geo-defense':geoDefensePreview,'neon-bastion':neonBastionPreview,'neon-bastion-op':overloadPreview,'cinderwatch':cinderwatchPreview,'geometry-td-3d':geometryMatrixPreview});

const axis = path('M46 83h208l-6-5m6 5-6 5','none','#383952')+repeat(13,i=>rect(53+i*16,77,1,7,'#383952'));
const edu = {
  'rotating-angles':()=>path('M46 105H254M150 105 89 24M150 105 232 51','none','#48416a')+
    path('M150 105 106 31 224 61Z','#a096f8aa','#765ded')+path('M150 105 65 56M150 105 179 21','none','#f38561',3)+
    text(150,123,'O')+text(49,121,'A')+text(250,121,'B')+text(90,21,'C')+text(237,54,'D'),
  'clock-learning':()=>circle(150,70,59,'#ffae57')+circle(150,70,53,'white')+
    repeat(12,i=>text(150+42*Math.sin(i*Math.PI/6),74-42*Math.cos(i*Math.PI/6),i||12,11))+
    path('M131 57 150 70 177 52','none','#333867',5)+circle(150,70,5,'#fb7760'),
  'word-pronunciation':()=>panel(63,23,174,94)+text(150,65,'apple',29)+text(150,86,'/ˈæpəl/',14,'#16939b')+
    repeat(21,i=>rect(98+i*5,102-Math.abs(Math.sin(i))*6,3,3+Math.abs(Math.sin(i))*10,'#1bb89b')),
  'length-units':()=>group('rotate(-10 150 70)',panel(41,46,218,57,'#ffca53')+repeat(51,i=>rect(50+i*4,46,1,i%5?9:18,'#705425',0))+
    repeat(11,i=>text(50+i*20,80,i,11))+text(230,97,'cm',10)),
  'length-scale':()=>path('M72 51 115 28 158 51 115 74Z','#8dd9b3')+path('M72 51 115 74V119L72 96Z','#56bb9a')+
    path('M115 74 158 51V96L115 119Z','#268d87')+rect(192,32,15,79,'#ffb840')+path('M192 32 199 15 207 32Z','#59627e'),
  'number-line-story':()=>axis+rect(84,46,95,10,'#498bdf')+rect(136,61,79,10,'#e4a141')+text(84,39,'P')+text(179,39,'Q')+text(136,105,'M')+text(215,105,'N'),
  'number-line-animation':()=>axis+rect(114,72,68,10,'#54bcaf')+path('M83 76 129 28H172L217 76','none','#7856e9',4)+text(150,110,'L(t)',18),
  'five-digit-count':()=>repeat(5,i=>panel(44+43*i,38,38,54,i===4?'#5b61dd':'white')+text(63+43*i,74,[8,0,2,4,7][i],26,i===4?'white':'#42459d'))+text(150,114,'8 × 8 × 8 × 7 × 6',14),
  'absolute-chain':()=>panel(46,33,208,75)+text(150,78,'| x₁ | = | x₂ | = | x₃ |',21,'#b43f81'),
  'misread-multiply':()=>panel(89,11,122,118)+text(150,42,'1  2  5',21)+text(150,69,'×      5',21,'#d0672f')+rect(108,79,84,2,'#394269')+text(150,109,'6  2  5',21),
  'nys-letters-3d':()=>repeat(9,i=>text(154-i,98-i,'NYS',66,i===8?'#8c82ff':'#3d3c98')),
  'li-brocade':()=>group('translate(150 70) rotate(45)',repeat(25,i=>rect(i%5*16-39,Math.floor(i/5)*16-39,14,14,i%2?'#ed9257':'#138d8b',1)))
};
const scenes = {...tools,...games,...edu};
export function preview(id){
  return `<svg viewBox="0 0 300 140" focusable="false">
    <defs><pattern width="14" height="14" patternUnits="userSpaceOnUse" id="dot-${id}">${circle(1,1,1,'#8074ba38')}</pattern></defs>
    <rect x="-60" width="420" height="140" fill="url(#dot-${id})"/>
    <g style="filter:drop-shadow(0 5px 6px #26265318)">${scenes[id]()}</g>
  </svg>`;
}
