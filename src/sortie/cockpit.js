import { clamp } from './world.js';
import { LOCK_DELAY, TOP_SPEED } from './simulation.js';

function dial(c,x,y,r,label,value,ratio) {
  c.fillStyle='#0c1720';
  c.strokeStyle='#778c9b';
  c.lineWidth=2;
  c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill(); c.stroke();
  for (let i=0;i<=8;i++) {
    const a=(.75+i*.1875)*Math.PI;
    c.strokeStyle=i%2?'#536b73':'#c4d4cd';
    c.beginPath();
    c.moveTo(x+Math.cos(a)*(r-4),y+Math.sin(a)*(r-4));
    c.lineTo(x+Math.cos(a)*(r-9),y+Math.sin(a)*(r-9));
    c.stroke();
  }
  const a=(.75+clamp(ratio,0,1)*1.5)*Math.PI;
  c.strokeStyle='#ffbb72'; c.lineWidth=2;
  c.beginPath(); c.moveTo(x,y);c.lineTo(x+Math.cos(a)*(r-9),y+Math.sin(a)*(r-9));c.stroke();
  c.fillStyle='#d6e9de';
  c.font='600 10px monospace'; c.textAlign='center';
  c.fillText(label,x,y+13);
  c.fillStyle='#ffc995';
  c.fillText(value,x,y+25);
}

export function drawCockpit(view,g,alt) {
  const c=view.ctx,w=view.width,h=view.height,p=g.p;
  const compact=w<560 && h>w;
  const dashScale=compact?Math.max(.52,w/700):h/620;
  const touch=window.matchMedia('(pointer: coarse)').matches;
  const dashBottom=h-(compact && touch?(w<=430?100:55):0);
  c.save();
  c.scale(w/1000,h/620);
  const shape=(points,fill,stroke)=>view.poly(points,fill,stroke);
  const frame='#1a2732', trim='#596875';
  shape([[0,0],[183,0],[143,16],[66,142],[0,284]],frame,trim);
  shape([[817,0],[1000,0],[1000,284],[934,142],[857,16]],frame,trim);
  shape([[0,0],[1000,0],[1000,9],[0,9]],'#242d3a');
  c.restore();
  c.save();
  c.translate(0,dashBottom-620*dashScale);
  // Seat-relative motion belongs to the instrument panel. Keep terrain and
  // aiming symbology registered to the view during a bank.
  c.translate(Math.sin(p.bank)*w*.005,Math.sin(p.pitch)*h*.004);
  c.scale(w/1000,dashScale);
  shape([[55,519],[170,488],[257,392],[268,391],[182,504],[63,535]],frame,trim);
  shape([[945,519],[830,488],[743,392],[732,391],[818,504],[937,535]],frame,trim);
  shape([[0,535],[176,499],[299,494],[345,465],[655,465],[701,494],[824,499],[1000,535],
    [1000,620+(h-dashBottom)/dashScale],[0,620+(h-dashBottom)/dashScale]],'#18242d','#73828c');
  shape([[0,570],[201,527],[322,519],[360,490],[640,490],[678,519],[799,527],[1000,570],
    [1000,620],[0,620]],'#30414e','#101a23');
  shape([[260,541],[740,541],[752,620],[248,620]],'#18242e','#596875');
  shape([[416,505],[584,505],[606,614],[394,614]],'#101d25','#87989b');
  c.fillStyle='#162e34';c.fillRect(433,525,134,71);
  c.strokeStyle='#77b6a2';c.lineWidth=1;c.strokeRect(433,525,134,71);

  const heading=(Math.round(p.yaw*180/Math.PI)+360)%360;
  c.font='600 14px monospace';c.textAlign='center';c.fillStyle='#c9f9d4';
  c.fillText('HDG '+String(heading).padStart(3,'0'),500,546);
  c.fillText('AGM '+(g.loadout.missiles?(g.nextMissile>g.time?'…':'∞'):'—')+'  GBU '+(g.loadout.bombs?g.bombs:'—'),500,565);
  const locked=g.lockTime>=LOCK_DELAY;
  c.fillStyle=g.groundWarning?'#ff8962':locked?'#fcdf8d':'#a4c5bf';
  c.fillText(g.groundWarning?'PULL UP':locked?'LOCKED':'WEAPONS LIVE',500,584);
  dial(c,334,572,31,'KM/H',Math.round(p.speed*3.6),p.speed/TOP_SPEED);
  dial(c,666,572,31,'ALT',alt,alt/350);
  for(const [x,level,color] of [[380,p.hp/100,'#95ddae'],[609,p.boost,'#ffc472']]){
    c.fillStyle='#0c1720';c.fillRect(x-2,545,12,47);
    for(let i=0;i<7;i++){c.fillStyle=(i+.5)/7<=level?color:'#354956';c.fillRect(x,585-i*6,8,4);}
  }

  const lights=[['BURN',p.boost>.6],['HIT',g.time-g.lastDamage<.24],['LOCK',locked]];
  for (let i=0;i<lights.length;i++) {
    const [label,lit]=lights[i];
    const x=91+i*51;
    shape([[x,561],[x+45,555],[x+45,573],[x,580]],lit?'#b47a42':'#192a35','#687881');
    c.fillStyle=lit?'#ffebbd':'#9cbaba';c.font='600 10px monospace';
    c.fillText(label,x+22,570);
  }
  c.restore();
}
