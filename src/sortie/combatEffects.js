import { add, clamp, clearLine, cross, direction, scale, sub, unit } from './world.js';
import {createFrame,clearFrame,createFx,composite} from 'pixelfx';
import * as hitSpark from 'pixelfx/fx/impacts/hit-spark';

// Bake once and share the strip across simultaneous hits, including spread fire.
let sparks;
function sparkStrip(){
  const [w,h]=hitSpark.meta.size;
  const [x,y]=hitSpark.meta.origin;
  const sheet=document.createElement('canvas');
  sheet.width=w*8;
  sheet.height=h;
  const ctx=sheet.getContext('2d');
  const image=ctx.createImageData(w,h);
  const frame=createFrame(w,h);
  const fx=createFx(hitSpark,{x,y});
  for(let i=0;i<8;i++){
    fx.draw(clearFrame(frame));
    composite(frame,image.data);
    ctx.putImageData(image,i*w,0);
    fx.update(1/30);
  }
  return sheet;
}

function glow(c,x,y,r,color,opacity) {
  const gradient=c.createRadialGradient(x,y,0,x,y,Math.max(1,r));
  gradient.addColorStop(0,color);
  gradient.addColorStop(1,'transparent');
  c.globalAlpha=opacity;
  c.fillStyle=gradient;
  c.fillRect(x-r,y-r,r*2,r*2);
  c.globalAlpha=1;
}

function puff(c,x,y,r,color,opacity,seed) {
  c.globalAlpha=clamp(opacity,0,1);
  c.fillStyle=color;
  c.beginPath();
  for(let i=0;i<10;i++){
    const a=i*Math.PI*.2;
    const radius=r*(.88+.14*Math.sin(i*4.7+seed));
    const px=Math.round(x+Math.cos(a)*radius),py=Math.round(y+Math.sin(a)*radius*.83);
    if(i)c.lineTo(px,py);else c.moveTo(px,py);
  }
  c.closePath();c.fill();c.globalAlpha=1;
}

const missileMesh=[
  {tone:0,points:[[0,.22,3.4],[-.35,0,1.7],[0,-.22,1.7],[.35,0,1.7]]},
  {tone:1,points:[[0,.22,3.4],[.35,0,1.7],[.35,0,-2.7],[0,.22,-2.7]]},
  {tone:0,points:[[0,.22,3.4],[0,.22,-2.7],[-.35,0,-2.7],[-.35,0,1.7]]},
  {tone:2,points:[[-.35,0,-1.8],[-1.4,0,-3.4],[-.35,0,-3]]},
  {tone:1,points:[[.35,0,-1.8],[1.4,0,-3.4],[.35,0,-3]]},
  {tone:2,points:[[0,.22,-1.8],[0,1.25,-3.4],[0,.22,-3]]},
];

function drawMissile(view,s,time) {
  const side=unit(cross(s.dir,Math.abs(s.dir[1])>.95?[1,0,0]:[0,1,0]));
  const up=cross(side,s.dir);
  const at=([x,y,z])=>add(s.pos,add(scale(side,x),add(scale(up,y),scale(s.dir,z))));
  const exhaust=view.project(at([0,0,-3]));
  const end=view.project(at([0,0,-9.5-Math.sin(time*80)*1.2]));
  if(exhaust && end){
    const w=clamp(view.focal*.8/exhaust[2],1,4);
    view.line(exhaust,end,'#f27f3d',w*1.8);
    view.line(exhaust,end,'#fff2bc',w*.65);
  }
  view.mesh(missileMesh,at,['#f2e8c9','#859bae','#454e61']);
}

export function drawCombatEffects(view,g) {
  const c=view.ctx;
  for(const flare of g.flares){
    const p=view.project(flare.pos);
    const age=g.time-flare.born;
    const burn=clamp((2.1-age)*1.6,0,1);
    let prev=p;
    for(let i=flare.trail.length-1;i>=0;i--){
      const t=(flare.trail.length-i)/14,point=flare.trail[i];
      const q=view.project(add(point,[t*t*2,t*t*4,0]));
      if(q && prev){
        const width=clamp(view.focal*(.25+t*1.65)/q[2],1,8);
        view.line(prev,q,t<.20?'rgba(255,178,80,'+burn+')':'rgba(220,209,198,'+(.46*(1-t)*burn)+')',width);
      }
      prev=q;
    }
    if(!p || p[2]<3)continue;
    const r=clamp(view.focal*1.5/p[2],2,14);
    glow(c,p[0],p[1],r*2,'#ff833d',burn*.85);
    c.fillStyle='rgba(255,246,204,'+burn+')';
    c.fillRect(p[0]-r*.34,p[1]-r*.34,r*.68,r*.68);
    for(let i=0;i<4;i++){
      const tick=(age*12+i*.23)%1;
      const a=i*2.4+flare.born;
      const q=view.project(add(flare.pos,[Math.cos(a)*tick*4,-tick*tick*8,Math.sin(a)*tick*4]));
      if(q)view.line(p,q,'rgba(255,206,126,'+burn*(1-tick)*.6+')',1);
    }
  }
  for (const s of g.shots) {
    const p=view.project(s.pos);
    if (!p || p[0]<-80 || p[0]>view.width+80 || p[1]<-80 || p[1]>view.height+80 ||
        !clearLine(view.eye,s.pos)) continue;
    const missile=s.kind==='missile'||s.kind==='seeker';
    const shell=s.kind==='shell';
    const bomb=s.kind==='bomb';
    const hostile=s.kind==='hostile' || shell || s.kind==='seeker';
    const tail=view.project(sub(s.pos,scale(s.dir,bomb?5:missile?11:shell?21:25)));
    if(!missile){
      view.line(p,tail,bomb?'#45434e':hostile?'#ff514c':'#ff9b50',bomb?4:3);
      view.line(p,tail,bomb?'#e4c08c':hostile?'#ffc5a0':'#fff0bc',1.2);
    }
    if (shell) {
      glow(c,p[0],p[1],clamp(540/p[2],3,9),'#ff7556',.8);
      for (let i=1;i<=5;i++) {
        const t=i*.042;
        if (g.time-s.born<t) break;
        const q=view.project(add(sub(s.pos,scale(s.velocity,t)),[0,-52*t*t,0]));
        if (q && q[2]>25) glow(c,q[0],q[1],clamp(view.focal*i*.25/q[2],1,5),'#ffc18b',.52-i*.07);
      }
    }
    if (missile) {
      const trail=s.trail||[];
      let prev=p;
      for(let i=trail.length-1;i>=0;i--){
        const age=(trail.length-i)/12,point=trail[i];
        const q=view.project([point[0]+age*2,point[1]+age*3,point[2]]);
        if(q && q[2]>4) view.line(prev,q,'rgba(224,211,194,'+(.55*(1-age))+')',clamp(view.focal*(.65+age*2)/q[2],1,7));
        prev=q;
      }
      drawMissile(view,s,g.time);
    }
  }

  for (const e of g.effects) {
    const p=view.project(e.pos);
    if (!p || !clearLine(view.eye,e.pos)) continue;
    const t=g.time-e.start;
    const progress=clamp(t/e.duration,0,1);
    const radius=clamp(view.focal*e.size/p[2],3,110);
    if(e.hitSpark){
      sparks??=sparkStrip();
      const [w,h]=hitSpark.meta.size;
      const [x,y]=hitSpark.meta.origin;
      const k=clamp(radius/18,.32,.85);
      c.drawImage(sparks,Math.min(7,Math.floor(t*30))*w,0,w,h,
        p[0]-k*x,p[1]-k*(y-hitSpark.meta.options.height),k*w,k*h);
      continue;
    }
    const large=e.size>12;
    if (t<.32) {
      glow(c,p[0],p[1],radius*(.46+t*2.7),e.water?'#b9f5f5':'#ff9148',(1-t/.32)*.88);
      glow(c,p[0],p[1],radius*.45,'#fff2c5',Math.max(0,1-t/.17));
    }
    if (large) {
      const expansion=clamp(t/.62,0,1);
      if(t<.8){
        c.beginPath();
        c.ellipse(p[0],p[1],radius*(.25+expansion*1.65),radius*(.07+expansion*.40),0,0,Math.PI*2);
        c.strokeStyle=e.water?'rgba(218,247,239,'+(1-t/.8)*.6+')':'rgba(211,175,131,'+(1-t/.8)*.45+')';
        c.lineWidth=1.6;c.stroke();
      }
      for(let i=0;i<7;i++){
        const a=i*2.39996+e.start;
        const spread=Math.min(t,.6)*e.size*.42;
        const rise=e.water?Math.max(0,23*t-21*t*t):(9+i%3*3)*t;
        const q=view.project(add(e.pos,[Math.cos(a)*spread,rise,Math.sin(a)*spread]));
        if(!q)continue;
        const r=clamp(view.focal*e.size*(.13+Math.min(t,1.8)*.17)/q[2],2,83);
        const opacity=(1-progress)*Math.min(1,t*12);
        if(e.water){
          puff(c,q[0],q[1],r,'#a6cfd0',opacity*.66,i);
          puff(c,q[0]-r*.19,q[1]-r*.22,r*.68,'#e4f6ee',opacity*.78,i);
        }else{
          puff(c,q[0],q[1],r,t<.43?'#a3482f':'#3b3d48',opacity*.83,i);
          puff(c,q[0]-r*.18,q[1]-r*.25,r*.67,t<.23?'#fff0b0':t<.5?'#ef9c4b':'#74747a',opacity*.78,i);
        }
      }
    }
    for (let i=0;i<(large?13:5);i++) {
      const a=i*2.39996+e.start;
      const speed=e.size*(.8+(i%4)*.27);
      const offset=t=>[Math.cos(a)*speed*t,(8+i%7*3)*t-24*t*t,Math.sin(a)*speed*t];
      if(t>1.05)continue;
      const q=view.project(add(e.pos,offset(t)));
      const previous=view.project(add(e.pos,offset(Math.max(0,t-.048))));
      view.line(q,previous,e.water?'rgba(218,248,243,'+(1-t/1.05)*.85+')':'rgba(255,192,103,'+(1-t/1.05)*.92+')',large?1.5:1.1);
      if(q && large && i%3===0)puff(c,q[0],q[1],clamp(radius*.025,1,3),e.water?'#d2f2ed':'#41434b',1-t/1.05,i);
    }
  }
}

export function drawMuzzle(view,g,pose) {
  const flash=clamp(1-(g.time-g.lastGun)/.064,0,1);
  if (!flash || !pose.hp) return;
  const front=direction(pose.yaw,pose.pitch);
  const p=view.project(add(pose.pos,add(scale(front,14),[0,-.65,0])));
  if (!p) return;
  const c=view.ctx;
  const r=view.cockpit?11:clamp(view.focal*.73/p[2],5,14);
  const x=p[0],y=p[1]+(view.cockpit?20:0);
  glow(c,x,y,r*1.85,'#ff9c53',flash*.8);
  c.globalAlpha=flash;
  view.poly([[x-r,y],[x-2,y-2],[x,y-r],[x+2,y-2],[x+r,y],[x+2,y+2],[x,y+r],[x-2,y+2]],'#fff3bf');
  c.globalAlpha=1;
}
