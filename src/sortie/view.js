import { TerrainRenderer } from './terrainRenderer.js';
import { airframe, liveries } from './airframe.js';
import { buildScenery, drawGrove, drawUnit } from './units.js';
import { drawCockpit } from './cockpit.js';
import { drawCombatEffects, drawMuzzle } from './combatEffects.js';
import { add, angle, clamp, clearLine, cross, direction, dot, flightBasis, length, mix, scale, sub, surface, unit, WATER } from './world.js';
import { bombImpact, LOCK_DELAY, TYPES, WARNING_TIME } from './simulation.js';

const UP = [0,1,0];

export class FlightView {
  constructor(world,hud) {
    this.world=world;
    this.hud=hud;
    this.ctx=hud.getContext('2d',{alpha:true});
    if (!this.ctx) throw new Error('Canvas 2D could not start.');
    try { this.gl=world.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'}); }
    catch { this.gl=null; }
    this.quality=0;
    this.slow=0;
    this.cockpit=false;
    this.restoreWorld();
    this.reset();
  }

  restoreWorld() {
    this.terrain?.destroy();
    this.terrain=null;
    if (this.gl && !this.gl.isContextLost()) {
      try { this.terrain=new TerrainRenderer(this.gl); }
      catch (err) { console.error('LOWLINE terrain renderer',err); }
    }
    this.world.style.visibility=this.terrain?'visible':'hidden';
  }

  loseWorld() {
    this.terrain=null;
    this.world.style.visibility='hidden';
  }

  destroy() {
    this.terrain?.destroy();
  }

  reset() {
    this.eye=null;
    this.boom=null;
    this.trail=[];
    this.lastTrail=-1;
  }

  switchCamera() {
    this.cockpit=!this.cockpit;
    this.eye=null;
    this.boom=null;
    return this.cockpit;
  }

  resize() {
    const width=this.hud.clientWidth,height=this.hud.clientHeight;
    if (!width || !height) return false;
    this.width=width;
    this.height=height;
    const dpr=Math.min(window.devicePixelRatio || 1,1.65);
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if (this.hud.width!==w || this.hud.height!==h) {
      this.hud.width=w;
      this.hud.height=h;
    }
    if (this.terrain) {
      const target=[980,800,640,490][this.quality];
      const factor=Math.min(1,target/Math.max(width,height));
      const rw=Math.max(1,Math.round(width*factor)),rh=Math.max(1,Math.round(height*factor));
      if (this.world.width!==rw || this.world.height!==rh) {
        this.world.width=rw;
        this.world.height=rh;
      }
    }
    this.ctx.setTransform(dpr,0,0,dpr,0,0);
    return true;
  }

  camera(p,dt,shake,time) {
    const frame=flightBasis(p.yaw,p.pitch,this.cockpit?p.roll:p.bank*.24);
    const nose=frame.forward;
    let viewUp=frame.up;
    if (this.cockpit) {
      this.eye=add(p.pos,add(scale(nose,4.7),scale(viewUp,2.4)));
      this.forward=nose;
    } else {
      const portrait=clamp(this.height/this.width-1,0,1.2);
      const goal=73+p.boost*24+portrait*9;
      this.boom=this.boom===null?goal:mix(this.boom,goal,1-Math.exp(-dt*8));
      this.eye=add(p.pos,add(scale(nose,-this.boom),scale(viewUp,27)));
      const floor=surface(this.eye[0],this.eye[2])+6;
      if (this.eye[1]<floor) {
        const escape=clamp((floor-this.eye[1])*.9,0,64);
        this.eye=add(this.eye,scale(frame.right,escape));
        this.eye[1]=Math.max(floor,surface(this.eye[0],this.eye[2])+6);
      }
      const axis=unit(sub(p.pos,this.eye));
      // Keep the horizon relative to the airframe through the top of the loop.
      viewUp=unit(cross(unit(cross(axis,frame.up)),axis));
      if (length(viewUp)<.5) viewUp=unit(cross(frame.right,axis));
      this.forward=unit(add(axis,scale(viewUp,.17)));
    }
    this.eye[1]=Math.max(this.eye[1],surface(this.eye[0],this.eye[2])+2);
    const horizontal=unit(cross(this.forward,viewUp));
    const basisUp=cross(horizontal,this.forward);
    const jolt=shake*(this.cockpit?.007:.023);
    this.forward=unit(add(this.forward,add(scale(horizontal,Math.sin(time*108)*jolt),scale(basisUp,Math.cos(time*97)*jolt))));
    this.right=unit(cross(this.forward,basisUp));
    this.up=cross(this.right,this.forward);
    this.fov=(this.cockpit?.56:.57)+p.boost*.085+Math.max(0,this.height/this.width-1)*.18;
    this.focal=this.height/(2*this.fov);
  }

  project(v) {
    const dx=v[0]-this.eye[0],dy=v[1]-this.eye[1],dz=v[2]-this.eye[2];
    const [fx,fy,fz]=this.forward,[rx,ry,rz]=this.right,[ux,uy,uz]=this.up;
    const z=dx*fx+dy*fy+dz*fz;
    if (z<.72) return null;
    const k=this.focal/z;
    return [this.width/2+(dx*rx+dy*ry+dz*rz)*k,this.height/2-(dx*ux+dy*uy+dz*uz)*k,z];
  }

  drawFallback(p) {
    const c=this.ctx,w=this.width,h=this.height;
    c.save();
    c.translate(w/2,h/2);
    c.rotate(Math.atan2(-this.right[1],this.up[1]));
    c.translate(-w/2,-h/2);
    const horizon=h/2+this.forward[1]*this.focal;
    const sky=c.createLinearGradient(0,horizon-h*.8,0,horizon+h*.44);
    sky.addColorStop(0,'#373759');
    sky.addColorStop(.65,'#c78e8e');
    sky.addColorStop(1,'#345a6d');
    const extent=Math.hypot(w,h);
    c.fillStyle=sky;c.fillRect(-extent,-extent,w+extent*2,h+extent*2);
    c.fillStyle='#356273';c.fillRect(-extent,horizon,w+extent*2,h+extent*2);
    c.restore();

    const f=direction(p.yaw,0),side=cross(f,UP);
    const rows=[];
    for (let i=0;i<27;i++) {
      const d=12+5*i+3*i*i;
      rows.push(Array.from({length:31},(_,j)=>{
        const x=this.eye[0]+f[0]*d+side[0]*(j-15)*d*.15;
        const z=this.eye[2]+f[2]*d+side[2]*(j-15)*d*.15;
        const y=surface(x,z);
        return { y,point:this.project([x,y,z]) };
      }));
    }
    for (let i=rows.length-2;i>=0;i--) for (let j=0;j<30;j++) {
      const cell=[rows[i][j],rows[i][j+1],rows[i+1][j+1],rows[i+1][j]];
      const height=cell.reduce((sum,v)=>sum+v.y,0)/4;
      if (height>WATER+.05) this.poly(cell.map(v=>v.point),height>102?'#7c6e71':height>68?'#797b57':'#b19b73');
    }
  }

  poly(points,fill,outline) {
    if (points.some(p => !p)) return;
    const c = this.ctx;
    c.beginPath();
    c.moveTo(points[0][0],points[0][1]);
    for (let i=1;i<points.length;i++) c.lineTo(points[i][0],points[i][1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (outline) {
      c.strokeStyle = outline;
      c.lineWidth = .8;
      c.stroke();
    }
  }

  mesh(model,at,colors) {
    const projected=new Map();
    const emit=v=>{
      if (!projected.has(v)) projected.set(v,this.project(at(v)));
      return projected.get(v);
    };
    const faces=[];
    for (const {points,tone} of model) {
      const screen=points.map(emit);
      if (screen.every(Boolean)) faces.push({screen,tone,depth:screen.reduce((n,v)=>n+v[2],0)/screen.length});
    }
    faces.sort((a,b)=>b.depth-a.depth);
    for (const face of faces) this.poly(face.screen,colors[face.tone]);
  }

  jet(p,player,time) {
    const {forward:f,right:r,up:u}=flightBasis(p.yaw,p.pitch,p.roll);
    const at=([x,y,z])=>[
      p.pos[0]+r[0]*x+u[0]*y+f[0]*z,
      p.pos[1]+r[1]*x+u[1]*y+f[1]*z,
      p.pos[2]+r[2]*x+u[2]*y+f[2]*z,
    ];
    const behind=dot(f,sub(p.pos,this.eye))>0;
    if (player && p.boost>.14) for (const x of [-2.38,2.38]) {
      const t=-11-p.boost*(10+2*Math.sin(time*63+x));
      this.poly([[x-1,-.27,-9.9],[x,-.27,t],[x+1,-.27,-9.9],[x,-.53,-11]].map(v=>this.project(at(v))),'#ff8458');
      this.poly([[x-.52,-.39,-10],[x,-.37,-11+(t+11)*.67],[x+.52,-.39,-10]].map(v=>this.project(at(v))),'#ffe4ad');
    }
    const colors=player?liveries.player:liveries.enemy;
    this.mesh(airframe,at,colors);
    if (behind) for (const x of [-2.38,2.38]) {
      const nozzle=(radius,fill)=>this.poly(Array.from({length:10},(_,i)=>{
        const a=i*Math.PI*.2;
        return this.project(at([x+Math.cos(a)*radius,-.32+Math.sin(a)*radius*.9,-10]));
      }),fill);
      nozzle(.88,'#6b7a91');
      nozzle(.71,'#181d2c');
      nozzle(.47,p.boost>.15?'#ffd89d':'#b56955');
    }
    if (player) return [-10.7,10.7].map(x=>at([x,0,-5]));
  }

  drawCombatants(visible,g) {
    const sites=[...g.sites.values()];
    const key=sites.map(site=>site.id).join('|');
    if (this.sceneryKey!==key || !this.scenery) {
      this.sceneryKey=key;
      this.scenery=buildScenery(sites);
    }
    const layers=visible.map(unit=>({ unit,depth:dot(sub(unit.pos,this.eye),this.forward) }));
    for (const grove of this.scenery) {
      const p=this.project(grove.pos);
      if (p && p[2]<700 && p[0]>-30 && p[0]<this.width+30 &&
          p[1]>-30 && p[1]<this.height+30 && clearLine(this.eye,add(grove.pos,[0,3,0]))) {
        layers.push({ grove,depth:p[2] });
      }
    }
    layers.sort((a,b)=>b.depth-a.depth);
    for (const {grove,unit} of layers) {
      if (grove) drawGrove(this,grove);
      else if (unit.type==='jet') this.jet(unit,false,g.time);
      else drawUnit(this,unit,g.time);
    }
  }

  line(a,b,color,width) {
    if (!a || !b) return;
    const c = this.ctx;
    c.beginPath();
    c.moveTo(a[0],a[1]); c.lineTo(b[0],b[1]);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }

  draw(g,dt,active,alpha=1) {
    if (active && this.terrain) {
      this.slow=dt>.022?this.slow+dt:Math.max(0,this.slow-dt*.7);
      if (this.slow>.40 && this.quality<3) {
        this.quality++;
        this.slow=0;
      }
    }
    if (!this.resize()) return;
    const before=g.previous,p=g.p;
    const pose={...p,pos:p.pos.map((v,i)=>mix(before.pos[i],v,alpha)),
      yaw:before.yaw+angle(p.yaw-before.yaw)*alpha,
      pitch:before.pitch+angle(p.pitch-before.pitch)*alpha,bank:mix(before.bank,p.bank,alpha),
      roll:before.roll+angle(p.roll-before.roll)*alpha};
    this.camera(pose,dt,g.shake,g.time);
    const c=this.ctx,w=this.width,h=this.height;
    c.clearRect(0,0,w,h);
    if (this.terrain) this.terrain.draw(this,g.time);
    else this.drawFallback(pose);
    const visible=g.enemies.filter(e=>{
      const v=this.project(e.pos);
      return v && v[0]>-120 && v[0]<w+120 && v[1]>-120 && v[1]<h+120 && clearLine(this.eye,e.pos);
    });
    this.drawCombatants(visible,g);
    drawCombatEffects(this,g);
    if (!this.cockpit) {
      this.drawWake(g);
      for (let i=1;i<this.trail.length;i++) {
        const a=this.trail[i-1],b=this.trail[i];
        const opacity=Math.max(0,.44*(1-(g.time-a.t)/.84));
        for (let wing=0;wing<2;wing++) this.line(this.project(a.tips[wing]),this.project(b.tips[wing]),'rgba(214,241,248,'+opacity+')',1.1);
      }
      const tips=p.hp?this.jet(pose,true,g.time):null;
      if (tips && active && g.time-this.lastTrail>=.032) {
        this.trail.push({tips,t:g.time});
        this.lastTrail=g.time;
      }
    }
    this.trail=this.trail.filter(t=>g.time-t.t<.84);
    drawMuzzle(this,g,pose);
    if (this.cockpit) drawCockpit(this,g,Math.round(p.pos[1]-surface(p.pos[0],p.pos[2])));
    if (active) this.drawHud(g,visible,pose);
  }

  drawWake(g) {
    const [x,y,z] = g.p.pos;
    const ground = surface(x,z);
    if (ground>WATER+.1 || y-ground>21 || !g.p.hp) return;
    const f = direction(g.p.yaw,0), side = cross(f,UP);
    for (const s of [-1,1]) {
      const a = add([x,WATER+.6,z],add(scale(f,-8),scale(side,s*3)));
      const b = add(a,add(scale(f,-38),scale(side,s*13)));
      this.line(this.project(a),this.project(b),'rgba(223,248,239,.55)',1.5);
      for (let i=0;i<6;i++) {
        const phase=(g.time*4.5+i*.167+s*.06+1)%1;
        const offset=add(scale(f,-7-phase*44),scale(side,s*(2+phase*10)));
        const p=this.project(add([x,WATER+.25+Math.sin(phase*Math.PI)*4,z],offset));
        const end=this.project(add([x,WATER+.28,z],add(offset,scale(f,-4-7*phase))));
        this.line(p,end,'rgba(237,250,244,'+(1-phase)*.60+')',1);
      }
    }
  }

  drawHud(g,visible,pose) {
    const c = this.ctx, w=this.width, h=this.height;
    const p = g.p, alt = Math.round(p.pos[1]-surface(p.pos[0],p.pos[2]));
    const small = w<560;
    const pad = small ? 13 : 26;
    const text = (value,x,y,color='#edf8ee',align='left',size=12) => {
      c.font = '600 '+size+'px "Chakra Petch", monospace';
      c.textAlign=align;
      c.shadowColor='#171928'; c.shadowBlur=4;
      c.fillStyle=color; c.fillText(value,x,y);
      c.shadowBlur=0;
    };
    c.fillStyle='#101d2ad9'; c.fillRect(pad,22,small?95:145,5);
    c.fillStyle=p.hp<35?'#ff785d':'#b5edd6'; c.fillRect(pad,22,(small?95:145)*p.hp/100,5);
    text('HULL '+p.hp+'%',pad,44);
    text(g.score.toLocaleString(),w/2,32,'#fff5d7','center',23);
    text('THREAT '+g.tier,w-pad,61,'#ffe2a8','right');
    text(Math.round(p.speed)+' M/S',pad,65);
    text('ALT '+alt+' M',pad,83,alt<28?'#ffad81':'#edf8ee');
    text('AGM '+g.missiles+'  GBU '+g.bombs,w-pad,79,'#ffe2a8','right');
    const aim = this.project(add(pose.pos,scale(direction(pose.yaw,pose.pitch),400)));
    if (this.cockpit && w>=470) {
      const heading=(Math.round(pose.yaw*180/Math.PI)+360)%360;
      text(String(heading).padStart(3,'0')+'°',w/2,h*.25,'#b7f6cb','center',13);
      const tint='#b7f6cba1';
      this.line([w/2-42,h*.265],[w/2+42,h*.265],tint,1);
      for (const x of [-42,-21,0,21,42]) this.line([w/2+x,h*.265],[w/2+x,h*.265+4],tint,1);
    }
    if (aim) {
      const [x,y] = aim;
      const tint = g.lockTime>=LOCK_DELAY ? '#e9ffc2' : '#d1f6e2';
      c.strokeStyle=tint; c.lineWidth=1.2;
      c.strokeRect(x-4,y-4,8,8);
      this.line([x-13,y],[x-7,y],tint,1.2);
      this.line([x+7,y],[x+13,y],tint,1.2);
      if (g.time-g.lastHit<.17) {
        const color=g.time-g.lastKill<.17?'#ffd285':'#ffffff';
        for (const sx of [-1,1]) for (const sy of [-1,1]) {
          this.line([x+sx*8,y+sy*8],[x+sx*15,y+sy*15],color,1.8);
        }
      }
    }
    if (g.bombs && alt<450 && Math.sin(pose.pitch)<-.11) {
      const impact=bombImpact(pose);
      const marker=impact && this.project(impact);
      if (marker && marker[0]>20 && marker[0]<w-20 && marker[1]>112 && marker[1]<h*.72) {
        const [x,y]=marker, color='#ffc18c';
        this.poly([[x,y-5],[x+5,y],[x,y+5],[x-5,y]],'#242332b0',color);
        text('GBU',x+10,y+4,color,'left',10);
      }
    }
    for (const e of visible) {
      const v = this.project(e.pos);
      if (!v || v[0]<15 || v[0]>w-15 || v[1]<92 || v[1]>h-62) continue;
      const [x,y,z] = v;
      const r = clamp(TYPES[e.type].radius*this.focal/z,9,25);
      const locked = e===g.lock;
      const color=e.warningAt!==null?'#ff7558':locked?'#edffc1':'#ffbe92';
      c.strokeStyle=color; c.lineWidth=locked?1.5:1;
      c.strokeRect(x-r,y-r,r*2,r*2);
      if (e.warningAt!==null) {
        const remaining = clamp((e.warningAt-g.time)/WARNING_TIME[e.type],0,1);
        this.line([x-r,y+r+4],[x+r-2*r*remaining,y+r+4],color,2);
      }
      if (locked || !small) {
        text(locked && g.lockTime>=LOCK_DELAY?'LOCKED':TYPES[e.type].name,clamp(x,63,w-63),y-r-5,color,'center',10);
      }
      if (e.hp<TYPES[e.type].hp) {
        this.line([x-r,y+r+8],[x+r,y+r+8],'#15232d',2);
        this.line([x-r,y+r+8],[x-r+2*r*e.hp/TYPES[e.type].hp,y+r+8],color,2);
      }
    }
    if (g.lock && g.lockTime<LOCK_DELAY) text('ACQUIRING',w/2,h*.47,'#e9ffc2','center',11);
    const warning = g.groundWarning ? 'PULL UP' : g.incoming ? 'INCOMING FIRE' : '';
    if (warning) text(warning,w/2,h*.67,'#ffc09c','center',16);
    if (g.time<g.messageUntil) text(g.message,w/2,small?103:59,'#fff5d7','center',small?11:14);
    else {
      const site=g.sites.get(g.lock?.site) ?? [...g.sites.values()].find(site=>site.name===g.sector);
      text((site?.name ?? g.sector)+(site?.remaining?' · '+site.remaining+' defenses':''),
        w/2,small?103:59,'#e4f6ed','center',small?10:12);
    }
    const coarse=window.matchMedia('(pointer: coarse)').matches;
    this.drawRadar(g,w-48,h-(coarse?144:57));
    const hit=clamp(1-(g.time-g.lastDamage)/.30,0,1);
    if (hit) {
      c.strokeStyle='rgba(255,83,58,'+hit*.59+')';
      c.lineWidth=6;
      c.strokeRect(2,2,w-4,h-4);
    }
  }

  drawRadar(g,x,y) {
    const c=this.ctx,r=32;
    c.fillStyle='#111b2bba';
    c.strokeStyle='#bce8d795';
    c.lineWidth=1;
    for (const radius of [r,r*.55]) {
      c.beginPath();
      c.arc(x,y,radius,0,Math.PI*2);
      if (radius===r) c.fill();
      c.stroke();
    }
    this.line([x,y-7],[x,y+5],'#e5ffe9',1.5);
    const f=direction(g.p.yaw,0),side=cross(f,UP);
    for (const e of g.enemies) {
      const d=sub(e.pos,g.p.pos);
      const dx=dot(d,side)/29,dy=-dot(d,f)/29;
      if (Math.hypot(dx,dy)>r-2) continue;
      c.fillStyle=e.warningAt!==null?'#ff604f':e.type==='jet'||e.type==='chopper'?'#ffdd9b':'#f7a98c';
      const size=e.type==='artillery'||e.type==='destroyer'?4:3;
      c.fillRect(x+dx-size/2,y+dy-size/2,size,size);
    }
  }
}

