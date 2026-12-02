import { add, clamp, clearLine, direction, scale, sub } from './world.js';

function glow(c,x,y,r,color,opacity) {
  const gradient=c.createRadialGradient(x,y,0,x,y,Math.max(1,r));
  gradient.addColorStop(0,color);
  gradient.addColorStop(1,'transparent');
  c.globalAlpha=opacity;
  c.fillStyle=gradient;
  c.fillRect(x-r,y-r,r*2,r*2);
  c.globalAlpha=1;
}

export function drawCombatEffects(view,g) {
  const c=view.ctx;
  for (const s of g.shots) {
    const p=view.project(s.pos);
    if (!p || p[0]<-80 || p[0]>view.width+80 || p[1]<-80 || p[1]>view.height+80 ||
        !clearLine(view.eye,s.pos)) continue;
    const missile=s.kind==='missile';
    const shell=s.kind==='shell';
    const bomb=s.kind==='bomb';
    const hostile=s.kind==='hostile' || shell;
    const tail=view.project(sub(s.pos,scale(s.dir,bomb?5:missile?11:shell?21:25)));
    view.line(p,tail,bomb?'#45434e':hostile?'#ff514c':'#ff9b50',bomb||missile?4:3);
    view.line(p,tail,bomb?'#e4c08c':hostile?'#ffc5a0':'#fff0bc',1.2);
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
      glow(c,p[0],p[1],clamp(390/p[2],2.8,10),'#ffb573',.87);
      for (let i=1;i<=6;i++) {
        if (g.time-s.born<i*.035) break;
        const q=view.project(sub(s.pos,scale(s.dir,12+i*10)));
        if (!q || q[2]<18) continue;
        const r=clamp(view.focal*(.75+i*.24)/q[2],1,7);
        glow(c,q[0],q[1],r,'#e1ceca',.46-i*.048);
      }
    }
  }

  for (const e of g.effects) {
    const p=view.project(e.pos);
    if (!p || !clearLine(view.eye,e.pos)) continue;
    const t=g.time-e.start;
    const progress=clamp(t/e.duration,0,1);
    const radius=clamp(view.focal*e.size/p[2],3,110);
    const large=e.size>12;
    if (t<.32) {
      glow(c,p[0],p[1],radius*(.46+t*2.7),e.water?'#b9f5f5':'#ff9148',(1-t/.32)*.88);
      glow(c,p[0],p[1],radius*.45,'#fff2c5',Math.max(0,1-t/.17));
    }
    if (large) {
      c.beginPath();
      c.ellipse(p[0],p[1],radius*(.45+progress*1.8),radius*(.16+progress*.68),0,0,Math.PI*2);
      c.strokeStyle='rgba(255,222,173,'+(1-progress)*.57+')';
      c.lineWidth=1.4;
      c.stroke();
      for (let i=0;i<5;i++) {
        const drift=[Math.sin(i*5.25)*e.size*t*.57,(8+i*1.7)*t,Math.cos(i*5.25)*e.size*t*.45];
        const q=view.project(add(e.pos,drift));
        if (q) glow(c,q[0],q[1],radius*(.17+t*.44),e.water?'#bbdce1':'#392c41',(1-progress)*Math.min(.62,t*5));
      }
    }
    for (let i=0;i<(large?13:5);i++) {
      const a=i*2.39996+e.start;
      const speed=e.size*(.8+(i%4)*.27);
      const offset=t=>[Math.cos(a)*speed*t,(8+i%7*3)*t-24*t*t,Math.sin(a)*speed*t];
      const q=view.project(add(e.pos,offset(t)));
      const previous=view.project(add(e.pos,offset(Math.max(0,t-.048))));
      view.line(q,previous,'rgba(255,192,103,'+(1-progress)*.92+')',large?1.5:1.1);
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
