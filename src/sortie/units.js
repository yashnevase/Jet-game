import { add, direction, flightBasis, scale, surface, WATER } from './world.js';

const COLORS=['#35434d','#465866','#647b83','#80938f','#a9a997','#253340','#d27d4b',
  '#a2dfdc','#d9c6a7','#6a5651','#544a4a','#bcaa88','#c3e2d3','#f1dfb4'];
const TREE=['#343e35','#425b43','#547457','#73866a','#8b7148','#4b433c'];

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
  block(m,0,7.55*s,-1.4*s,.43*s,5.2*s,.42*s,[0,1,4]);
  block(m,0,11*s,-1.4*s,3.8*s,.3*s,.30*s,[1,2,4]);
  for (const x of [-2.9,2.9]) block(m,x*s,3*s,-10*s,1.05*s,3.2*s,1.2*s,[0,2,5]);
  block(m,0,2.5*s,-16*s,2.7*s,1.1*s,2.4*s,[6,2,4]);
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
  prism(m,[[-11,-7],[10,-8],[13,-3],[12,6],[6,10],[-8,9],[-13,3]],-11,-7.8,[9,10,11]);
  for (const x of [-6.9,6.9]) {
    prism(m,[[x-2.9,-7],[x+2.9,-7],[x+3,6.4],[x+2.3,7.5],[x-2.3,7.5],[x-3,6.4]],-8.7,-5,[5,0,2]);
    for (const z of [-4.5,-1.5,1.5,4.5]) {
      block(m,x+(x<0?-2.93:2.93),-8.4,z,.13,2.8,.34,[10,11,5]);
    }
  }
  prism(m,[[-4.6,-6],[4.6,-6],[5.2,4.8],[3.5,7.7],[-3.5,7.7],[-5.2,4.8]],-7.5,-3.3,[9,1,3]);
  for (const x of [-3.4,3.4]) {
    block(m,x,-3.22,-3.4,.48,.32,1.7,[8,11,8]);
    block(m,x,-3.22,1.5,.44,.28,1.2,[1,2,3]);
  }
  return m;
}

function radar() {
  const m=[];
  block(m,0,-11,0,12.2,2.3,11,[10,9,4]);
  prism(m,[[-10,-7],[9,-7],[9,6],[5,9],[-10,9]],-9,1,[1,2,11]);
  block(m,-2,-7,8.75,3.4,5,.18,[5,0,1]);
  for (const x of [-8,5]) block(m,x,-4.2,8.9,1.3,1,.2,[7,2,12]);
  block(m,3,1,0,1.9,9,1.6,[1,2,4]);
  block(m,-7,1,-4,.20,9,.20,[4,4,6]);
  return m;
}

const dish=[];
prism(dish,[[-8,-1],[-2,-2.7],[7,-2],[8,0],[5,2],[-5,2]],-1.9,2.2,[1,2,4]);
for (let i=-6;i<=6;i+=3) block(dish,i,-1.7,2,.20,3.9,.20,[5,0,7]);

function helicopter() {
  const m=[];
  const mid=[[-3.65,-4],[3.65,-4],[4.1,3],[2.9,6.2],[1.7,9.6],[-1.7,9.6],[-2.9,6.2],[-4.1,3]];
  prism(m,mid,-2.3,1.5,[0,1,3]);
  prism(m,[[-2.7,3],[2.7,3],[2.2,6.2],[1.2,8.8],[-1.2,8.8],[-2.2,6.2]],1.3,3,[7,5,2]);
  face(m,7,[-2.1,2.98,6.2],[-1.2,2.98,8.72],[1.2,2.98,8.72],[2.1,2.98,6.2]);
  prism(m,[[-2.1,-4],[2.1,-4],[.64,-17],[-.64,-17]],-.05,1.4,[1,2,4]);
  face(m,3,[-.25,.6,-14.5],[-.25,.7,-18],[-.25,5.2,-18.7],[-.25,5,-16.9]);
  block(m,0,1.4,-15,4,.28,1.6,[0,2,3]);
  block(m,0,1.5,-1.4,2.8,1.65,2.3,[1,2,4]);
  block(m,0,2.9,-.4,.57,2.5,.53,[0,1,5]);
  for (const x of [-1,1]) {
    block(m,x*4,-.2,.3,2.7,.31,1.6,[0,1,3]);
    block(m,x*6,-1.1,.5,1.0,.87,1.9,[0,2,6]);
    block(m,x*3.25,-4.2,.35,.26,.43,6.55,[0,1,4]);
    for (const z of [-3.5,3.5]) block(m,x*2.85,-3.8,z,.20,1.9,.18,[1,2,3]);
  }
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

function transform(pos,yaw,pitch=0,roll=0) {
  const {forward:f,right:r,up:u}=flightBasis(yaw,pitch,roll);
  return ([x,y,z])=>[pos[0]+r[0]*x+u[0]*y+f[0]*z,pos[1]+r[1]*x+u[1]*y+f[1]*z,pos[2]+r[2]*x+u[2]*y+f[2]*z];
}

export function drawUnit(view,e,time) {
  const {pos,type}=e;
  const ship=type==='flak'||type==='destroyer';
  const at=transform(ship?add(pos,[0,Math.sin(time*2+e.phase)*.44,0]):pos,e.yaw,e.pitch,e.roll);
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
  view.mesh(models[type],at,COLORS);
  if (type==='radar') view.mesh(models.dish,transform(add(pos,[3,11,0]),time*1.5),COLORS);
  if (ship || type==='artillery') {
    const base=type==='artillery'?[0,-3,0]:[0,type==='destroyer'?3.4:2.4,type==='destroyer'?16:13];
    const pitch=type==='artillery'?.40:type==='destroyer'?.25:.06;
    view.mesh(models[type==='flak'?'gun':'heavyGun'],transform(at(base),e.aimYaw,pitch),COLORS);
  }
  if (type==='chopper') {
    const rotor=time*32+e.phase;
    for (let i=0;i<4;i++) {
      const a=rotor+i*Math.PI/2;
      const v=(radius,t)=>[Math.cos(a+t)*radius,5.4,Math.sin(a+t)*radius-.4];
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
    if (y>61 && y<135) groves.push({pos:[px,y-.65,pz],yaw:a});
  }
  return groves;
}

export function drawGrove(view,grove) {
  view.mesh(models.trees,transform(grove.pos,grove.yaw),TREE);
}
