import { add, direction, flightBasis, scale, surface, WATER } from './world.js';

const COLORS=['#35434d','#465866','#647b83','#80938f','#a9a997','#253340','#d27d4b',
  '#a2dfdc','#d9c6a7','#6a5651','#544a4a','#bcaa88','#c3e2d3','#f1dfb4'];
const TREE=['#343e35','#425b43','#547457','#73866a','#8b7148','#4b433c'];
const COPPER=['#783e38','#a54834','#d96b38','#e7a645','#ae6330','#4b433c'];
const OLIVE=['#35443c','#53604b','#6e7859','#9a9e74','#c3bc8a','#232f32','#b7784e',
  '#73aaa8','#ded0a4','#66634f','#44483c','#aba37b','#d4e3ca','#f7d89b'];

function face(mesh,tone,...points) { mesh.push({tone,points}); }

function prism(mesh,outline,bottom,top,tones=[0,1,2]) {
  const base=outline.map(([x,z])=>[x,bottom,z]);
  const lid=outline.map(([x,z])=>[x,top,z]);
  face(mesh,tones.at(-1),...lid);
  for (let i=0;i<base.length;i++) {
    const j=(i+1)%base.length;
    face(mesh,tones[i%Math.max(1,tones.length-1)],base[i],base[j],lid[j],lid[i]);
  }
}

function block(mesh,x,y,z,sx,sy,sz,tones) {
  prism(mesh,[[x-sx,z-sz],[x+sx,z-sz],[x+sx,z+sz],[x-sx,z+sz]],y,y+sy,tones);
}

// Eight-sided transverse sections give cabins, pods and booms continuous
// shoulders and bellies at a low face count.
function hull(mesh,x,sections,tones){
  const rings=sections.map(([z,y,w,h])=>Array.from({length:8},(_,i)=>{
    const a=(i+.5)*Math.PI/4;
    return [x+w*Math.cos(a),y+h*Math.sin(a),z];
  }));
  for(let k=1;k<rings.length;k++)for(let i=0;i<8;i++){
    const j=(i+1)%8;
    face(mesh,tones[i],rings[k-1][i],rings[k-1][j],rings[k][j],rings[k][i]);
  }
  face(mesh,5,...rings[0]);
  face(mesh,5,...rings.at(-1));
}
function ship(heavy) {
  const m=[];
  const s=heavy?1.52:1;
  const footprint=[[-5.9,-20],[5.9,-20],[7.5,-12],[7.6,7],[4.8,15],[0,24],[-4.8,15],[-7.6,7],[-7.5,-12]]
    .map(([x,z])=>[x*s,z*s]);
  prism(m,footprint,-7,1.7*s,[0,1,6,1,2]);
  prism(m,footprint.map(([x,z])=>[x*.94,z*.95]),1.7*s,2.3*s,[1,2,3]);
  block(m,0,2.25*s,-2*s,4.8*s,3*s,6.2*s,[1,2,3]);
  block(m,0,5.25*s,-.3*s,3.8*s,2.3*s,3.4*s,[2,3,4]);
  block(m,0,6.45*s,2.94*s,2.8*s,.66*s,.19*s,[7,5,7]);
  // Wrap the bridge windows around the cabin and break up the broad bow.
  for(const side of [-1,1]){
    face(m,7,...[[-2.2,6.36],[2.6,6.36],[2.6,7.02],[-2.2,7.02]].map(([z,y])=>[side*3.83*s,y*s,z*s]));
    face(m,8,...[[7.6,5.9],[7.6,3.8],[5.7,13.0],[6.22,11.45]].map(([x,z],i)=>[side*x*s,(i%2?-.1:1.7)*s,z*s]));
    block(m,side*4.4*s,2.3*s,-12*s,.6*s,.95*s,2.8*s,[5,6,6]);
  }
  block(m,0,7.55*s,-1.4*s,.43*s,5.2*s,.42*s,[0,1,4]);
  block(m,0,11*s,-1.4*s,3.8*s,.3*s,.30*s,[1,2,4]);
  for (const side of [-1,1]) for (const z of [-8,-3,2,7]) {
    block(m,side*6.4*s,2.3*s,z*s,.12*s,1.5*s,.14*s,[2,4,8]);
  }
  block(m,0,12.3*s,-1.4*s,1.8*s,.58*s,.7*s,[1,4,8]);
  for (const x of [-2.9,2.9]) block(m,x*s,3*s,-10*s,1.05*s,3.2*s,1.2*s,[0,2,5]);
  block(m,0,2.5*s,-16*s,2.7*s,1.1*s,2.4*s,[6,2,4]);
  // The stern flight deck and its landing marks read from overhead and when
  // overtaking the ship low along the channel.
  for(const x of [-2.8,2.8])block(m,x*s,2.36*s,-16*s,.18*s,.05*s,2.9*s,[8,8,8]);
  block(m,0,2.36*s,-16*s,2.8*s,.05*s,.18*s,[8,8,8]);
  for(const side of [-1,1]){
    for(const z of [4,8,12])block(m,side*(6.4-(z-4)*.17)*s,2.32*s,z*s,.13*s,1.35*s,.13*s,[2,4,8]);
    block(m,side*4.65*s,3*s,-3.5*s,.07*s,2.1*s,.66*s,[8,8,8]);
    for(const z of [-5,-3.5,-2])block(m,side*4.72*s,3*s,z*s,.08*s,.15*s,.52*s,[0,4,8]);
  }
  if(heavy){
    for(const x of [-2.35,2.35])for(const z of [-9.5,-7.4]){
      prism(m,[[x-1,z-1],[x+1,z-1],[x+1,z+1],[x-1,z+1]].map(([x,z])=>[x*s,z*s]),5.6*s,5.82*s,[0,1,5]);
    }
  }
  if (heavy) for (const x of [-2.5,2.5]) block(m,x*s,3.3*s,-12*s,1.05*s,2.2*s,3.1*s,[1,2,3]);
  return m;
}

function turret(heavy) {
  const size=heavy?1.38:1;
  const m=[];
  prism(m,[[-4,-3],[4,-3],[4,1.6],[2.6,3.1],[-2.6,3.1],[-4,1.6]].map(([x,z])=>[x*size,z*size]),0,2.9*size,[1,2,3]);
  for (const x of [-1.4,1.4]) {
    block(m,x*size,1.65*size,5.2*size,.45*size,.7*size,4*size,[5,1,4]);
    block(m,x*size,1.56*size,9*size,.68*size,.88*size,.66*size,[5,1,2]);
  }
  return m;
}

function battery() {
  const m=[];
  block(m,0,-8,-1,4.35,3.7,10,[0,1,2]);
  prism(m,[[-4.1,3.4],[4.1,3.4],[4.1,9.4],[3.5,10.45],[-3.5,10.45],[-4.1,9.4]],-6.7,-4,[1,2,3]);
  block(m,0,-4.05,6,4.06,2.4,3.12,[1,2,3]);
  for(const side of [-1,1]){
    block(m,side*4.12,-4.2,5.9,.09,1.78,1.68,[5,7,5]);
    block(m,side*3.45,-4.35,-6.5,.75,1.8,3.35,[0,2,3]);
    for(const z of [-8,-5])block(m,side*3.47,-2.65,z,.78,.18,.22,[1,4,4]);
    face(m,7,[side*.24,-1.7,9],[side*3.85,-1.7,9],[side*3.85,-4,10.45],[side*.24,-4,10.45]);
    block(m,side*3.15,-5.6,10.32,.62,.49,.16,[8,13,11]);
    block(m,side*4.5,-6.75,-1,1.05,.58,10.1,[0,2,3]);
    block(m,side*3.2,-4.12,6.1,.12,2.65,.12,[4,8,4]);
    block(m,side*4.1,-5.7,2.45,.15,.16,1.12,[8,8,8]);
    for(const z of [-6,-4.7,-3.4]){
      block(m,side*4.26,-4.7,z,.09,1.14,.21,[5,4,5]);
    }
    for(const z of [-8,-3.6,4.4,8.7]){
      const ring=(x,r)=>Array.from({length:10},(_,i)=>[side*x,-8.75+Math.sin(i*Math.PI/5)*r,z+Math.cos(i*Math.PI/5)*r]);
      const outer=ring(5.48,2.24),inner=ring(4.15,2.24);
      outer.forEach((v,i)=>face(m,i%2?5:10,v,outer[(i+1)%10],inner[(i+1)%10],inner[i]));
      face(m,5,...outer);
      face(m,1,...ring(5.58,1.12));
    }
  }
  return m;
}

const fieldMount=[];
prism(fieldMount,[[-3,-4],[3,-4],[3.6,.8],[2,3],[-2,3],[-3.6,.8]],0,3.4,[0,1,2,3]);
const fieldBarrel=[];
for(const [a,b,r,tone] of [[0,5,1.02,1],[5,10,.75,2],[10,16.7,.46,4],[16.7,18.5,.76,5]]){
  const ring=z=>Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4)*r,Math.sin(i*Math.PI/4)*r,z]);
  const rear=ring(a),tip=ring(b);
  rear.forEach((v,i)=>face(fieldBarrel,tone,v,rear[(i+1)%8],tip[(i+1)%8],tip[i]));
  face(fieldBarrel,5,...tip);
}
for(const side of [-1,1]){
  block(fieldMount,side*2.4,1.4,1.8,.3,.7,2,[0,4,8]);
  block(fieldBarrel,side*.77,-.35,17.55,.05,.7,.36,[5,5,5]);
}
function radar() {
  const m=[];
  block(m,0,-11,0,12.2,2.3,11,[10,9,4]);
  prism(m,[[-10,-7],[9,-7],[9,6],[5,9],[-10,9]],-9,1,[1,2,11]);
  block(m,-2,-7,8.75,3.4,5,.18,[5,0,1]);
  for (const x of [-8,5]) block(m,x,-4.2,8.9,1.3,1,.2,[7,2,12]);
  block(m,3,1,0,1.9,9,1.6,[1,2,4]);
  block(m,-7,1,-4,.20,9,.20,[4,4,6]);
  for(const x of [-7,-3]){
    block(m,x,1,2,1.45,1.5,2.4,[1,2,3]);
    for(const z of [.5,2,3.5])block(m,x,2.52,z,1,.12,.23,[5,5,5]);
  }
  for(const x of [-9,8])block(m,x,-8.7,6.5,.34,10.5,.34,[6,8,6]);
  return m;
}

const dish=[];
const rim=Array.from({length:12},(_,i)=>[8*Math.cos(i*Math.PI/6),4*Math.sin(i*Math.PI/6),2]);
rim.forEach((p,i)=>{
  const end=rim[(i+1)%rim.length];
  face(dish,i%2?8:12,p,end,[0,0,-2.4]);
  face(dish,1,p,end,[end[0],end[1],1.5],[p[0],p[1],1.5]);
});
block(dish,0,-.24,-1,.28,.48,5,[0,1,3]);
block(dish,0,-.64,4.4,.76,1.28,.62,[5,6,13]);

function helicopter() {
  const m=[];
  hull(m,0,[[-7,.4,1.2,1.15],[-4,.35,3,2.35],[1,0,3.45,2.6],[5,-.3,2.6,2.15],[9.4,-.3,1.65,1.32],[10.6,-.35,.85,.78]],[1,2,3,2,0,5,0,1]);
  for(const [rear,front,height] of [[.1,4.5,4.1],[4.9,9.2,2.9]]){
    const width=rear>4?1.68:2.2;
    for(const s of [-1,1]){
      const p=(x,y,z)=>[s*x,y,z];
      face(m,7,p(width,1.1,rear),p(width*.78,height,rear+.6),p(width*.72,height-.25,rear+1.45),p(width*.76,1.1,front));
      face(m,5,p(.08,height-.24,rear+1.45),p(width*.72,height-.25,rear+1.45),p(width*.76,1.1,front),p(.08,1.1,front));
      face(m,2,p(0,height,rear+.6),p(width*.78,height,rear+.6),p(width*.72,height-.25,rear+1.45),p(0,height-.25,rear+1.45));
    }
  }
  hull(m,0,[[-17.7,2.1,.49,.7],[-10,1,1.05,1.1],[-4.6,.45,1.8,1.3]],[1,2,3,2,0,5,0,1]);
  face(m,3,[-.25,.6,-14.5],[-.25,.7,-18],[-.25,5.2,-18.7],[-.25,5,-16.9]);
  block(m,0,1.4,-15,4,.28,1.6,[0,2,3]);
  block(m,0,1.5,-1.4,2.8,1.65,2.3,[1,2,4]);
  block(m,0,2.9,-.4,.57,2.5,.53,[0,1,5]);
  block(m,0,5.65,-.4,1.42,.63,1.1,[0,2,3]);
  prism(m,[[-1.6,-1.5],[1.6,-1.5],[2,-.2],[1.4,1],[-1.4,1],[-2,-.2]],6,7.2,[0,1,3]);
  for(const side of [-1,1]) hull(m,side*2.9,[[-6.4,1.15,.76,.76],[-4.8,1.18,1.35,1.14],[-.6,1.24,1.36,1.16],[.5,1.2,.94,.92]],[1,2,3,2,0,5,0,1]);
  for (const x of [-1,1]) {
    face(m,6,[x*1.08,.42,-11],[x*.98,.45,-12.3],[x*.98,1.85,-12.3],[x*1.08,1.84,-11]);
    face(m,13,[x*1.1,.4,-10.6],[x*1.08,.42,-11],[x*1.08,1.84,-11],[x*1.11,1.84,-10.6]);
    block(m,x*4,-.2,.3,2.7,.31,1.6,[0,1,3]);
    hull(m,x*5.85,[[-2.6,-.8,.78,.78],[-2,-.8,1,1],[2.6,-.8,1,1]],[1,2,3,2,0,5,0,1]);
    // Clustered rocket apertures and paired outboard anti-armor rounds.
    for(const [dx,dy] of [[0,0],[-.43,0],[.43,0],[-.22,.4],[.22,.4],[-.22,-.4],[.22,-.4]]){
      face(m,5,...Array.from({length:6},(_,i)=>[x*5.85+dx+Math.cos(i*Math.PI/3)*.15,-.8+dy+Math.sin(i*Math.PI/3)*.15,2.64]));
    }
    for(const dy of [-.45,.45]){
      hull(m,x*4.2,[[-3.5,-1.2+dy,.18,.18],[-2.9,-1.2+dy,.32,.32],[1.5,-1.2+dy,.32,.32],[2.3,-1.2+dy,.025,.025]],[0,1,2,1,0,5,0,1]);
      block(m,x*4.2,-1.23+dy,-1.4,.35,.11,.18,[8,8,8]);
    }
    block(m,x*2.62,-3.65,2.2,.19,2,.21,[0,2,4]);
    const wheel=Array.from({length:10},(_,i)=>[x*2.9,-3.5+Math.cos(i*Math.PI/5)*.96,2.2+Math.sin(i*Math.PI/5)*.96]);
    face(m,5,...wheel);
  }
  block(m,0,-1.1,-12,.21,1.8,.24,[0,1,2]);
  block(m,0,-2.85,8,.7,.56,1.9,[5,1,2]);
  return m;
}

function trees() {
  const m=[];
  for (const [x,z,h] of [[-4,-2,7],[3,4,10],[6,-5,6],[-7,6,5.5]]) {
    block(m,x,0,z,.23,h*.5,.24,[5,4,5]);
    for (const [l,r] of [[.25,2.15],[.55,1.65]]) {
      const y=h*l, tip=[x,y+h*.53,z];
      const base=[[x-r,y,z-r],[x+r,y,z-r],[x+r,y,z+r],[x-r,y,z+r]];
      for (let i=0;i<4;i++) face(m,(i+Math.round(x+7))%4,base[i],base[(i+1)%4],tip);
    }
  }
  return m;
}

const models={ flak:ship(false),destroyer:ship(true),artillery:battery(),radar:radar(),chopper:helicopter(),
  gun:turret(false),heavyGun:turret(true),dish,trees:trees() };

const lodge=[];
block(lodge,0,0,0,3.8,3.8,6,[9,11,8]);
for(const s of [-1,1]){
  face(lodge,2,[s*4.5,3.5,-6.5],[0,6.4,-6.5],[0,6.4,6.5],[s*4.5,3.5,6.5]);
  for(const z of [-3,1.4])face(lodge,7,[s*3.84,1.3,z],[s*3.84,2.9,z],[s*3.84,2.9,z+1.8],[s*3.84,1.3,z+1.8]);
}
for(const z of [-6,6])face(lodge,11,[-3.8,3.8,z],[0,6.3,z],[3.8,3.8,z]);
block(lodge,1.6,5,-3,.55,2.3,.65,[9,10,5]);

// Taper the shoreline beacon in stacked octagonal courses. Its distinctive
// stripes give the pilot a visual reference when circling a settlement.
const beacon=[];
function towerRing(radius,y){
  return Array.from({length:8},(_,i)=>[radius*Math.cos(i*Math.PI/4),y,radius*Math.sin(i*Math.PI/4)]);
}
for(const [base,top,from,to,tone] of [
  [-4,2,6,6,1],[2,9,4.5,4,8],[9,14,4,3.6,6],[14,21,3.6,3,8],
  [21,26,3,2.6,6],[26,27,4,4,5],[27,31,2.7,2.7,13],[31,34,3.75,.2,6],
]){
  const bottom=towerRing(from,base),upper=towerRing(to,top);
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    face(beacon,tone,bottom[i],bottom[j],upper[j],upper[i]);
  }
  if(to>3.8)face(beacon,tone,...upper);
}
for(const z of [-2.4,2.4])for(const x of [-1,1])block(beacon,x,27,z,.13,4,.13,[0,5,0]);

function transform(pos,yaw,pitch=0,roll=0,size=1) {
  const {forward:f,right:r,up:u}=flightBasis(yaw,pitch,roll);
  return ([x,y,z])=>[pos[0]+size*(r[0]*x+u[0]*y+f[0]*z),pos[1]+size*(r[1]*x+u[1]*y+f[1]*z),pos[2]+size*(r[2]*x+u[2]*y+f[2]*z)];
}

export function drawUnit(view,e,time) {
  const {pos,type}=e;
  const ship=type==='flak'||type==='destroyer';
  const size=type==='radar'?1:1.12;
  const at=transform(ship?add(pos,[0,Math.sin(time*2+e.phase)*.44,0]):pos,e.yaw,e.pitch,e.roll,size);
  if (ship) {
    const t=e.phase+time*1.4;
    const f=direction(e.yaw,0),r=flightBasis(e.yaw,0).right;
    const offset=type==='destroyer'?30:18;
    for (const s of [-1,1]) for (let i=0;i<4;i++) {
      const a=add(pos,add(scale(f,-offset-i*14),scale(r,s*(3+i*3+Math.sin(t+i)))));
      const b=add(a,add(scale(f,-12),scale(r,s*3.8)));
      a[1]=b[1]=WATER+.38;
      view.line(view.project(a),view.project(b),'rgba(194,234,231,'+(.46-i*.09)+')',1.8-i*.18);
    }
  }
  view.mesh(models[type],at,type==='chopper'||type==='artillery'?OLIVE:COLORS);
  if (type==='radar') view.mesh(models.dish,transform(add(pos,[3,11,0]),time*1.5,.23),COLORS);
  if(type==='artillery'){
    const mount=transform(at([0,-4.3,-3.8]),e.aimYaw,0,0,size);
    const gun=transform(mount([0,2.55,1.4]),e.aimYaw,.40,0,size);
    const age=time-(e.salvoAt??-Infinity);
    const travel=age<.33?2.4*(1-age/.33)**2:0;
    view.mesh(fieldMount,mount,OLIVE);
    view.mesh(fieldBarrel,([x,y,z])=>gun([x,y,z-travel]),OLIVE);
    if(age<.12) view.line(view.project(gun([0,0,18-travel])),view.project(gun([0,0,25-travel])),'#ffdc96',3);
  }
  if (ship) {
    const base=[0,type==='destroyer'?3.4:2.4,type==='destroyer'?16:13];
    const pitch=type==='destroyer'?.25:.06;
    view.mesh(models[type==='flak'?'gun':'heavyGun'],transform(at(base),e.aimYaw,pitch,0,size),COLORS);
  }
  if (type==='chopper') {
    const rotor=time*32+e.phase;
    for (let i=0;i<4;i++) {
      const a=rotor+i*Math.PI/2;
      const v=(radius,t)=>[Math.cos(a+t)*radius,5.4,Math.sin(a+t)*radius-.4];
      for(const lag of [.14,.30]){
        view.poly([v(3,-lag),v(13,-lag),v(13,-lag-.18),v(3,-lag-.18)].map(p=>view.project(at(p))),'rgba(130,146,134,.10)');
      }
      view.poly([v(.5,0),v(12.8,-.034),v(12.8,.067),v(3,.24)].map(p=>view.project(at(p))),'#35434d');
      view.poly([v(11.4,-.033),v(12.8,-.034),v(12.8,.067),v(11.4,.078)].map(p=>view.project(at(p))),'#e5c393');
    }
    const base=view.project(at([-.45,2.5,-17.7]));
    if (base) {
      const r=Math.min(12,view.focal*2.1/base[2]),a=rotor*1.7;
      view.line([base[0]+r*Math.cos(a),base[1]+r*Math.sin(a)],
        [base[0]-r*Math.cos(a),base[1]-r*Math.sin(a)],'#eed19e',1.3);
    }
  }
}

export function buildScenery(sites) {
  const groves=[];
  for (const {x,z} of sites) for (let i=0;i<14;i++) {
    const a=i*2.39996+z*.001, r=65+(i%6)*31;
    const px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;
    const y=surface(px,pz);
    if (y>61 && y<135) groves.push({pos:[px,y-.65,pz],yaw:a,copper:i%3===1,size:1+.48*Math.sin(a*.53)**2});
  }
  for(const {x,z} of sites){
    // Follow the first gentle shore down from each outpost.
    for(let radius=90;radius<=360;radius+=36){
      const px=x+radius*.55,pz=z+radius;
      const ground=surface(px,pz);
      if(ground<WATER+3 || ground>WATER+18)continue;
      groves.push({pos:[px-19,surface(px-19,pz)+.15,pz],yaw:.4,beacon:true});
      for(let i=0;i<9;i++){
        const hx=px+(i%3)*22+(i%2)*4,hz=pz+Math.floor(i/3)*19;
        const h=surface(hx,hz);
        if(h>WATER+2 && Math.abs(h-surface(hx+6,hz+6))<3)groves.push({pos:[hx,h-.6,hz],yaw:.2+(i%3)*.22,lodge:true});
      }
      break;
    }
  }
  return groves;
}

export function drawGrove(view,grove) {
  const at=transform(grove.pos,grove.yaw,0,0,grove.size);
  if(grove.beacon){
    view.mesh(beacon,at,COLORS);
    const lamp=view.project(at([0,29,0]));
    if(lamp)view.line([lamp[0]-2,lamp[1]],[lamp[0]+2,lamp[1]],'#fff5b6',2);
  }else if(grove.lodge)view.mesh(lodge,at,COLORS);
  else view.mesh(models.trees,at,grove.copper?COPPER:TREE);
}
