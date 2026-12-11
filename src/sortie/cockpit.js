import { clamp } from './world.js';
import { LOCK_DELAY, TOP_SPEED } from './simulation.js';

const interiors = {
  sukhoi: { metal:'#395d61', lip:'#78918a', shadow:'#1c363c', glow:'#c5e4aa', arch: .24 },
  rafale: { metal:'#464b55', lip:'#8e9196', shadow:'#242731', glow:'#ffc478', arch: .13 },
  tejas: { metal:'#425144', lip:'#98a290', shadow:'#222f2c', glow:'#a4e7ce', arch: .18 },
  lightning: { metal:'#333b50', lip:'#737d95', shadow:'#1b2132', glow:'#9addeb', arch: .085 },
};
const plates = new WeakMap();

function rect(c,x,y,w,h,color) {
  c.fillStyle=color;
  c.fillRect(Math.round(x),Math.round(y),w,h);
}
function polygon(c,points,color) {
  c.fillStyle=color;
  c.beginPath();
  for(let i=0;i<points.length;i+=2) {
    if(i===0)c.moveTo(points[i],points[i+1]);
    else c.lineTo(points[i],points[i+1]);
  }
  c.closePath();
  c.fill();
}
function label(c,value,x,y,size,color) {
  c.fillStyle=color;
  c.textAlign='center';
  c.font='bold '+size+'px monospace';
  c.fillText(value,x,y);
}
function segments(c,x,y,count,ratio,ink) {
  for(let i=0;i<count;i++)rect(c,x+i*4,y,3,4,(i+.5)/count<=ratio?ink:'#293a3e');
}
function display(c,x,y,w,h,theme) {
  rect(c,x-2,y-2,w+4,h+5,theme.shadow);
  rect(c,x-1,y-1,w+2,h+2,theme.lip);
  rect(c,x,y,w,h,'#0c1a20');
  rect(c,x+1,y+1,w-2,h-2,'#14272d');
  for(let i=6;i<w-5;i+=12)rect(c,x+i,y+h+1,5,1,theme.metal);
}
function gauge(c,x,y,r,title,value,ratio,ink) {
  for(const [radius,color] of [[r+2,'#16282d'],[r+1,'#7f9390'],[r,'#18272a']]){
    c.fillStyle=color;
    c.beginPath(); c.arc(x,y,radius,0,Math.PI*2); c.fill();
  }
  for(let i=0;i<=8;i++){
    const a=Math.PI*(.78+i*.18);
    rect(c,x+Math.cos(a)*(r-3)-1,y+Math.sin(a)*(r-3)-1,2,2,'#c2cec2');
  }
  const a=Math.PI*(.78+1.44*clamp(ratio,0,1));
  c.strokeStyle='#ffb776'; c.lineWidth=2;
  c.beginPath(); c.moveTo(x,y); c.lineTo(x+Math.cos(a)*(r-6),y+Math.sin(a)*(r-6)); c.stroke();
  rect(c,x-2,y-2,4,4,'#d8c8ae');
  rect(c,x-14,y+5,28,10,'#122227');
  label(c,value,x,y+13,10,ink);
  label(c,title,x,y+r+10,8,ink);
}
function attitude(c,x,y,w,h,p) {
  c.save(); c.beginPath(); c.rect(x,y,w,h); c.clip();
  rect(c,x,y,w,h,'#517889');
  c.translate(x+w/2,y+h/2);
  c.rotate(-p.bank);
  const horizon=clamp(Math.sin(p.pitch)*h,-h,h);
  rect(c,-w,horizon,w*2,h*3,'#725d4e');
  rect(c,-w,horizon,w*2,2,'#dec99d');
  c.restore();
  rect(c,x+w/2-10,y+h/2,7,2,'#fce3a6');
  rect(c,x+w/2+3,y+h/2,7,2,'#fce3a6');
}
function contacts(c,x,y,w,h,g,ink) {
  rect(c,x,y,w,h,'#122529');
  const cx=x+w/2,cy=y+h/2,sy=Math.sin(g.p.yaw),co=Math.cos(g.p.yaw);
  rect(c,cx,y,1,h,'#294342');
  rect(c,x,cy,w,1,'#294342');
  const range=940*(g.stats.radar??1);
  for(const e of g.enemies){
    const dx=e.pos[0]-g.p.pos[0],dz=e.pos[2]-g.p.pos[2];
    const sx=cx+(dx*co+dz*sy)*w/(2*range), py=cy+(dz*co-dx*sy)*h/(2*range);
    if(sx<x+2 || sx>x+w-3 || py<y+2 || py>y+h-3)continue;
    rect(c,sx-1,py-1,e===g.lock?4:2,2,e===g.lock?'#ffb46d':ink);
  }
  polygon(c,[cx,cy-3,cx-3,cy+3,cx,cy+1,cx+3,cy+3], '#e8f5da');
}
function fullback(c,g,alt,t,speed) {
  gauge(c,55,35,19,'KM/H',speed,g.p.speed/TOP_SPEED,t.glow);
  gauge(c,232,35,19,'RAD ALT',alt,alt/500,t.glow);
  display(c,90,16,108,47,t);
  contacts(c,94,20,55,37,g,t.glow);
  label(c,'PAIR',174,30,9,t.glow);
  label(c,g.loadout.bombs?'GBU ∞':'SAFE',174,44,10,'#f5d39a');
  segments(c,156,50,9,g.p.hp/100,t.glow);
}
function rafale(c,g,alt,t,speed) {
  for(const [x,title,value,ratio] of [[32,'KM/H',speed,g.p.speed/TOP_SPEED],[194,'ALT M',alt,alt/500]]){
    display(c,x,31,60,30,t);
    label(c,title,x+30,41,8,t.glow);
    label(c,value,x+30,55,14,'#f6dbc0');
    segments(c,x+3,58,14,ratio,t.glow);
  }
  display(c,108,13,72,48,t);
  attitude(c,112,17,64,26,g.p);
  label(c,g.nextFlare>g.time?'FLR '+(g.nextFlare-g.time).toFixed(1):'FLR READY',144,56,10,t.glow);
}
function tejas(c,g,alt,t,speed) {
  for(const [x,y] of [[37,18],[173,18],[105,41]])display(c,x,y,78,24,t);
  label(c,'AIR '+speed,76,31,11,t.glow);
  segments(c,49,35,14,g.p.speed/TOP_SPEED,t.glow);
  label(c,'ALT '+alt,212,31,11,t.glow);
  segments(c,185,35,14,clamp(alt/500,0,1),t.glow);
  label(c,'THRUST',144,53,9,'#dbdcc0');
  segments(c,115,57,15,g.p.boost,'#ffc680');
}
function lightning(c,g,alt,t,speed) {
  display(c,36,15,216,48,t);
  contacts(c,41,19,72,39,g,t.glow);
  rect(c,117,19,1,39,'#42626c');
  rect(c,192,19,1,39,'#42626c');
  label(c,speed,155,37,17,'#c6f0ef');
  label(c,'KM/H',155,50,8,t.glow);
  label(c,'ALT '+alt,220,32,9,t.glow);
  label(c,g.lockTime>=LOCK_DELAY?'LOCK':'SCAN',220,48,11,g.lockTime>=LOCK_DELAY?'#ffd98f':t.glow);
  segments(c,201,54,10,clamp(g.lockTime/LOCK_DELAY,0,1),t.glow);
}
const instruments = {sukhoi:fullback,rafale,tejas,lightning};

export function drawCockpit(view,g,alt) {
  const c=view.ctx,w=view.width,h=view.height,p=g.p;
  const plane=Object.hasOwn(interiors,p.plane)?p.plane:'sukhoi';
  const t=interiors[plane];
  let plate=plates.get(view);
  if(!plate){
    const canvas=document.createElement('canvas');
    canvas.width=288; canvas.height=72;
    plate=canvas.getContext('2d');
    plates.set(view,plate);
  }
  const portrait=h>w && window.matchMedia('(pointer: coarse)').matches;
  const width=Math.min(w*.94,h*1.16);
  const height=Math.round(width/4);
  const bottom=portrait?h-(w<=430?100:55):h;
  const sway=g.loadout.motion===false?0:Math.sin(p.bank)*w*.004;
  const x=Math.round((w-width)/2+sway),y=bottom-height;
  c.save();
  // The near canopy stays on the edge of the view. Only the lower coaming
  // follows seat motion so the horizon and aiming point remain stable.
  for(const side of [-1,1]){
    c.save();
    if(side===1){c.translate(w,0);c.scale(-1,1);}
    const a=Math.round(w*t.arch);
    polygon(c,[0,0,a,0,a-5,5,a*.5,10,9,h*.23,0,h*.33],t.shadow);
    polygon(c,[0,h*.28,9,h*.215,a*.5,8,a-7,3,a*.49,13,12,h*.23],t.lip);
    c.restore();
  }
  polygon(c,[0,bottom-height*.44,w*.18,bottom-height*.57,x+width*.10,y+height*.30,
    x+width*.90,y+height*.30,w*.82,bottom-height*.57,w,bottom-height*.44,w,h,0,h],t.shadow);
  plate.clearRect(0,0,288,72);
  const crest=plane==='sukhoi'?68:plane==='rafale'?106:plane==='tejas'?43:34;
  const top=plane==='sukhoi'?6:plane==='rafale'?3:8;
  const panel=[0,43,14,31,crest-8,25,crest,top,288-crest,top,296-crest,25,274,31,288,43,288,72,0,72];
  polygon(plate,panel,t.lip);
  plate.save();plate.translate(0,2);polygon(plate,panel,t.metal);plate.restore();
  for(const px of [9,24,261,276]){
    rect(plate,px,47,3,3,t.shadow); rect(plate,px,47,2,1,t.lip);
    for(let i=0;i<3;i++)rect(plate,px,54+i*3,5,1,t.shadow);
  }
  instruments[plane](plate,g,alt,t,Math.round(p.speed*3.6));
  const warning=g.groundWarning?'PULL UP':g.incoming?'INBOUND':'';
  if(warning){
    rect(plate,113,1,62,10,'#702e2a');
    label(plate,warning,144,9,9,'#ffdb9d');
  }
  c.imageSmoothingEnabled=false;
  c.drawImage(plate.canvas,x,y,Math.round(width),height);
  c.restore();
}
