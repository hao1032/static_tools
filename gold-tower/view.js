function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(17.5, 1, 1, 155);
  const angle = 2 * Math.PI / Tower.count;
  const radius = .5 / Math.tan(angle/2);
  const dummy = new THREE.Object3D();
  const tilt = .33;
  camera.position.set(0, 92*Math.sin(tilt), 92*Math.cos(tilt));
  camera.lookAt(0,0,0);
  let visibleRows;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const sidePanel = w/h>=1.3;
    const scale = Math.min(w/720, sidePanel?h/980:Math.max(h*.5,h-185)/790);

    const focal = scale * 3030;
    camera.aspect = w/h;
    camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(h/(2*focal)));
    camera.updateProjectionMatrix();
    // Keep the spawn and landing area between the HUD and the controls.
    camera.projectionMatrix.elements[9] = sidePanel ? Math.min(.12,80/h) :
      Math.max((scale*950/h-1)*.70, (scale*866+106)/h-1);
    visibleRows = Math.ceil(h / (scale*26)) + 8;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, 1700 / Math.max(w,h)));
    renderer.setSize(w,h,false);
  }
  resize();
  window.addEventListener('resize',resize);

  // Taper the six faces to close the ring with a continuous inner wall.
  const wedge = new THREE.BoxGeometry(1,1,1);
  const pos = wedge.attributes.position;
  for (let i=0; i<pos.count; i++) {
    pos.setX(i,pos.getX(i)*(1+(pos.getZ(i)-.5)/radius));
  }
  const capacity=Tower.count*(Math.max(...Tower.levels.map(l=>l.depth))+10);
  const accent=new THREE.InstancedBufferAttribute(new Float32Array(capacity),1);
  wedge.setAttribute('accent',accent);
  const material = new THREE.ShaderMaterial({
    vertexShader:`
      attribute float accent;
      varying vec2 vUv;
      varying vec3 face;
      varying vec3 loc;
      varying float tint;
      void main(){
        tint=accent;
        vUv=uv;
        face=normal;
        vec4 p=instanceMatrix*vec4(position,1.);
        loc=p.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 vUv;
      varying vec3 face;
      varying vec3 loc;
      varying float tint;
      void main(){
        vec2 p=vUv-.5;
        float r=length(p);
        float edge=.5-max(abs(p.x),abs(p.y));
        float side=abs(loc.x)/9.55;
        float level=clamp((loc.y+13.)*.042,0.,1.);
        float light=.81+.16*level+.04*cos(loc.x*1.45);
        vec3 c;
        if(face.z>.9){
          float a=max(.009,fwidth(r)*.64);
          vec3 paper=mix(vec3(.81,.77,.62),vec3(.93,.92,.81),vUv.y);
          paper+=.03*sin(loc.x*3.1+loc.y*1.7);
          vec3 coin=mix(vec3(.29,.30,.245),vec3(.48,.48,.41),smoothstep(.1,.34,r));
          coin+=.05*sin(r*74.)+.07*p.y;
          coin=mix(coin,vec3(.70,.67,.54),1.-smoothstep(.07,.135,r));
          coin=mix(coin,vec3(.45,.43,.34),1.-smoothstep(.035,.075,r));
          c=mix(coin,paper,smoothstep(.311-a,.322+a,r));
          c=mix(vec3(.32,.27,.19),c,smoothstep(.016,.067,edge));
          c+=.105*smoothstep(.405,.478,p.y);
          c*=light*(1.-.22*side*side);
        }else if(face.y>.9){
          c=mix(vec3(1.,.80,.32),vec3(1.,.98,.77),.51+.44*cos(loc.x*1.64));
          c*=.86+.14*level;
          c+=.08*smoothstep(.37,.5,abs(p.y));
          c*=.94+.06*smoothstep(0.,.038,edge);
        }else if(face.z<-.9){
          c=vec3(.91,.80,.36)*(.92+.08*level-.12*side+.035*p.y);
          c+=.035*cos(loc.x*.94);
          c=mix(vec3(.38,.22,.052),c,smoothstep(.014,.084,.5-abs(p.y)));
        }else{
          c=mix(vec3(.50,.32,.075),vec3(1.,.844,.35),.16+.8*level);
          c*=.84+.2*vUv.y;
          c*=.7+.3*smoothstep(0.,.062,.5-abs(p.y));
        }
        if(tint>1.5) c=mix(c,vec3(1.,.70,.10),.56);
        else if(tint>.5) c=mix(c,vec3(.08,1.,.87),.62);
        else if(tint<-.5) c=mix(c,vec3(1.,.2,.10),.66);
        gl_FragColor=vec4(c,1.);
      }`
  });
  function instances(geometry,mat,max) {
    const mesh = new THREE.InstancedMesh(geometry,mat,max);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }
  const tower = instances(wedge, material, capacity);
  const arc=Array.from({length:101},(_,i)=>{
    const a=(i/100-.5)*2.85;
    return new THREE.Vector3(Math.sin(a)*radius,0,Math.cos(a)*radius);
  });
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc),
    new THREE.LineDashedMaterial({color:0xff625c,dashSize:.34,gapSize:.18,transparent:true}));
  line.computeLineDistances();
  scene.add(line);
  // A dark fluted plinth marks the floor of the last playable ring.
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius+.12,radius+.12,34,120),
    new THREE.ShaderMaterial({
      vertexShader:`
        varying vec3 local;
        void main(){
          local=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 local;
        void main(){
          float h=17.-local.y;
          float a=atan(local.x,local.z);
          float groove=pow(.5+.5*cos(60.*a),.45);
          float light=.55+.4*cos(a*3.)+.12*sin(13.*a);
          vec3 brass=vec3(.99,.79,.33);
          vec3 c=vec3(.24,.19,.12)*(.5+.5*groove);
          if(h<.015) c=brass*.46;
          else if(h<.15 || (h>1.1 && h<1.23)) c=brass;
          else if(h<1.) c=brass*(.54-.43*h);
          else if(h<1.5) c=brass*.12;
          gl_FragColor=vec4(c*(light+.4)*exp(-.17*h),1.);
        }`
    }));
  scene.add(base);
  const guide = instances(wedge,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      void main(){
        vec2 d=abs(coord-.5);
        float edge=smoothstep(.40,.47,max(d.x,d.y));
        gl_FragColor=vec4(mix(vec3(.08,.30,.31),vec3(.84,1.,.98),edge),.46+.52*edge);
      }`
  }),8);
  const shards = instances(new THREE.DodecahedronGeometry(.5), new THREE.MeshLambertMaterial(), 5000);
  scene.add(new THREE.HemisphereLight(0xfff9df,0x967036,1.45));
  const sun = new THREE.DirectionalLight(0xfff9e7,3.2);
  sun.position.set(-4,10,6);
  scene.add(sun);
  const gold = [0xffdf57,0xe8bc47,0xffee94,0xfff9de,0xaea481,0xd9cc91,0xc99c33,0xfff7ac].map(n=>new THREE.Color(n));
  const particles = [];
  const rand = Math.random;
  function explode(x,y) {
    const a = x*angle;
    for(let i=0;i<16;i++) {
      const theta = a+(rand()-.5)*angle;
      const speed = 1+rand()*6;
      particles.push({y:y+rand()-.5, a:theta, speed, vy:rand()*9-5,
        drift:rand()*6-3, spin:rand()*17+3, size:.095+rand()*.34, age:0,
        color:gold[Math.floor(rand()*gold.length)]});
    }
  }
  let rotation=0;
  function draw(blocks, piece, offset, dt, showGuide, depth, turn, boundary) {
    rotation+=Tower.wrap(turn-rotation)*(1-Math.exp(-dt*20));
    line.position.y=offset-boundary+.5;
    line.visible=showGuide;
    line.material.opacity=piece?.danger ? 1 : .8;
    base.position.y=offset-depth+.5-17;
    tower.count=0;
    guide.count=0;
    function put(x,y,mesh=tower) {
      const theta=(x-rotation)*angle;
      dummy.position.set(Math.sin(theta)*(radius-.5),offset-y,Math.cos(theta)*(radius-.5));
      dummy.rotation.set(0,theta,0);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++,dummy.matrix);
    }
    dummy.scale.set(1,1,1);
    for(const b of blocks) {
      if(b.burst || b.y-offset>=visibleRows-10) continue;
      const moving=b.drawY!=null && b.drawY!==b.y;
      const clear=showGuide && piece.direct.includes(b.y);
      accent.setX(tower.count,clear?1:moving?2:showGuide && piece.danger && b.y<=boundary+1?-1:0);
      put(b.x,b.drawY ?? b.y);
    }
    // Keep the active block in front as its destination rotates into view.
    if(piece) for(const b of piece.cells) {
      accent.setX(tower.count,showGuide && piece.danger?-1:2);
      put(piece.drawX+b.x+rotation-turn,piece.y+b.y);
    }
    accent.needsUpdate=true;
    if(showGuide && piece.y<piece.limit-.5) {
      dummy.scale.setScalar(.96);
      for(const b of piece.cells) put(piece.x+b.x,piece.limit+b.y,guide);
      guide.instanceMatrix.needsUpdate=true;
    }
    tower.instanceMatrix.needsUpdate=true;
    shards.count=0;
    for(let i=particles.length-1;i>=0;i--) {
      const p=particles[i], t=p.age+=dt;
      if(t>1.16 || shards.count>=shards.instanceMatrix.count) {
        particles[i]=particles[particles.length-1];
        particles.pop();
        continue;
      }
      const r=radius+t*p.speed;
      const a=p.a+t*p.drift/r;
      dummy.position.set(Math.sin(a)*r,offset-p.y+p.vy*t-21*t*t,Math.cos(a)*r);
      dummy.rotation.set(t*p.spin,a+t*11,p.spin-t*7);
      const s=p.size*Math.min(1,(1.16-t)*4);
      dummy.scale.set(s,s*.83,s*1.25);
      dummy.updateMatrix();
      shards.setColorAt(shards.count,p.color);
      shards.setMatrixAt(shards.count++,dummy.matrix);
    }
    shards.instanceMatrix.needsUpdate=true;
    if(shards.instanceColor) shards.instanceColor.needsUpdate=true;
    renderer.render(scene,camera);
  }
  return {draw, explode, reset:()=>{particles.length=rotation=0;}};
}
