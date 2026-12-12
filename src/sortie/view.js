import {ARENA} from '../online/protocol.js';
import {centerLine,field,fieldCenter,frontTexture,middleSector,sectorDepth,frontSurface} from './frontMap.js';
import {terrainTexture} from './world.js';
import {hangarModels,paints} from './hangarModels.js';
import {aircraft} from './options.js';
import {litFace,sunset} from './meshLighting.js';
import { TerrainRenderer } from './terrainRenderer.js';
import { airframe, liveries } from './airframe.js';
import { buildScenery, drawGrove, drawUnit } from './units.js';
import { drawCockpit } from './cockpit.js';
import { drawCombatEffects, drawMuzzle } from './combatEffects.js';
import { add, angle, clamp, clearLine, cross, direction, dot, flightBasis, length, mix, scale, sub, surface, unit, WATER } from './world.js';
import { bombImpact, CHAIN_WINDOW, LOCK_DELAY, REPAIR_DELAY, TYPES, WARNING_TIME } from './simulation.js';

const UP = [0,1,0];

export class FlightView {
  constructor(world,hud) {
    this.world=world;
    this.hud=hud;
    this.ctx=hud.getContext('2d',{alpha:true});
    if (!this.ctx) throw new Error('Canvas 2D could not start.');
    this.spriteLayer=document.createElement('canvas').getContext('2d');
    try { this.gl=world.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'}); }
    catch { this.gl=null; }
    this.quality=0;
    this.slow=0;
    this.fast=0;
    this.cockpit=false;
    this.restoreWorld();
    this.reset();
  }

  restoreWorld() {
    this.terrain?.destroy();
    this.terrain=null;
    this.frontTextureActive=undefined;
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

  surface(x,z) { return (this.groundHeight ?? surface)(x,z); }

  sight(a,b) { return clearLine(a,b,this.groundHeight ?? surface); }

  reset() {
    this.eye=null;
    this.boom=null;
    this.trail=[];
    this.lastTrail=-1;
    this.airTravel=0;
  }

  switchCamera() {
    this.cockpit=!this.cockpit;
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
      const target=(this.pixels?.62:1)*[980,800,640,490][this.quality];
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
    const goalBlend=this.cockpit?1:0;
    this.cameraMix=(this.cameraMix??goalBlend)+clamp(goalBlend-(this.cameraMix??goalBlend),-dt*1.35,dt*1.35);
    const blend=this.cameraMix*this.cameraMix*(3-2*this.cameraMix);
    const frame=flightBasis(p.yaw,p.pitch,p.bank*.24+angle(p.roll-p.bank*.24)*blend);
    const nose=frame.forward;
    let viewUp=frame.up;
    if (blend>=1) {
      this.eye=add(p.pos,add(scale(nose,4.7),scale(viewUp,2.4)));
      this.forward=nose;
    } else {
      const portrait=clamp(this.height/this.width-1,0,1.2);
      const goal=73+p.boost*24+portrait*9;
      this.boom=this.boom===null?goal:mix(this.boom,goal,1-Math.exp(-dt*8));
      this.eye=add(p.pos,add(scale(nose,-this.boom),scale(viewUp,27)));
      const floor=this.surface(this.eye[0],this.eye[2])+6;
      if (this.eye[1]<floor) {
        const escape=clamp((floor-this.eye[1])*.9,0,64);
        this.eye=add(this.eye,scale(frame.right,escape));
        this.eye[1]=Math.max(floor,this.surface(this.eye[0],this.eye[2])+6);
      }
      const axis=unit(sub(p.pos,this.eye));
      // Keep the horizon relative to the airframe through the top of the loop.
      viewUp=unit(cross(unit(cross(axis,frame.up)),axis));
      if (length(viewUp)<.5) viewUp=unit(cross(frame.right,axis));
      this.forward=unit(add(axis,scale(viewUp,.17)));
      const seat=add(p.pos,add(scale(nose,4.7),scale(frame.up,2.4)));
      this.eye=this.eye.map((v,i)=>mix(v,seat[i],blend));
      this.forward=unit(this.forward.map((v,i)=>mix(v,nose[i],blend)));
    }
    this.eye[1]=Math.max(this.eye[1],this.surface(this.eye[0],this.eye[2])+2);
    const horizontal=unit(cross(this.forward,viewUp));
    const basisUp=cross(horizontal,this.forward);
    const buffeting=this.motion===false?0:p.boost*.0013*(.6+Math.abs(p.bank));
    const jolt=shake*mix(.023,.007,blend)+buffeting;
    this.forward=unit(add(this.forward,add(scale(horizontal,Math.sin(time*108)*jolt),scale(basisUp,Math.cos(time*97)*jolt))));
    this.right=unit(cross(this.forward,basisUp));
    this.up=cross(this.right,this.forward);
    this.fov=.59+p.boost*.11+Math.max(0,this.height/this.width-1)*.18;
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
        const y=this.surface(x,z);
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
    const origin=at([0,0,0]);
    const axes=[[1,0,0],[0,1,0],[0,0,1]].map(v=>unit(sub(at(v),origin)));
    const eye=sub(this.eye,origin);
    const viewer=axes.map(axis=>dot(axis,eye));
    const light=axes.map(axis=>dot(axis,sunset));
    const projected=new Map();
    const emit=v=>{
      if (!projected.has(v)) projected.set(v,this.project(at(v)));
      return projected.get(v);
    };
    const faces=[];
    for (const face of model) {
      const {points,tone}=face;
      const screen=points.map(emit);
      if (screen.every(Boolean)) faces.push({screen,fill:litFace(face,colors[tone],light,viewer),depth:screen.reduce((n,v)=>n+v[2],0)/screen.length});
    }
    faces.sort((a,b)=>b.depth-a.depth);
    for (const face of faces) this.poly(face.screen,face.fill);
  }

  jet(p,player,time) {
    const {forward:f,right:r,up:u}=flightBasis(p.yaw,p.pitch,p.roll);
    const size=player?1.27:1.12;
    const at=([x,y,z])=>[
      p.pos[0]+size*(r[0]*x+u[0]*y+f[0]*z),
      p.pos[1]+size*(r[1]*x+u[1]*y+f[1]*z),
      p.pos[2]+size*(r[2]*x+u[2]*y+f[2]*z),
    ];
    const profile=p.plane==='lightning'?[8.15,-1.25]:p.plane==='rafale'?[10.8,-3.9]:p.plane==='tejas'?[9.6,-5.15]:[10.7,-5];
    const engines=(player||p.onlineId)?(aircraft[p.plane]?.engines || aircraft.sukhoi.engines):aircraft.sukhoi.engines;
    const behind=dot(f,sub(p.pos,this.eye))>0;
    if ((player||p.onlineId) && p.boost>.08) for (const x of engines) {
      const pulse=Math.sin(Math.floor(time*20)*1.7+x);
      const plume=4+p.boost*(10+pulse);
      const wide=engines.length===1?1.12:.9;
      // Crossed facets give the exhaust thickness when seen through a bank.
      for(const [radius,reach,tint] of [[wide,1,'#b871ab'],[wide*.82,.76,'#fa9170'],[wide*.53,.43,'#ffdf9c']]){
        const tip=[x,-.30,-10-plume*reach];
        for(const [dx,dy] of [[radius,0],[0,radius*.85]]){
          this.poly([[x-dx,-.30-dy,-10],tip,[x+dx,-.30+dy,-10]].map(v=>this.project(at(v))),tint);
        }
      }
      if(p.boost>.65) for(let cell=1;cell<=3;cell++){
        const z=-10-plume*cell*.22, r=wide*(1-cell*.19);
        this.poly([[x,-.30,z+.82],[x-r,-.30,z],[x,-.30,z-.83],[x+r,-.30,z]].map(v=>this.project(at(v))),'#fff0c8');
      }
    }
    const colors=(player||p.onlineId||p.friendly)?(paints[p.plane]||liveries.player):liveries.enemy;
    this.mesh((player||p.onlineId)?(hangarModels[p.plane]||airframe):airframe,at,colors);
    if (behind) for (const x of engines) {
      const nozzle=(radius,fill)=>this.poly(Array.from({length:10},(_,i)=>{
        const a=i*Math.PI*.2;
        return this.project(at([x+Math.cos(a)*radius,-.32+Math.sin(a)*radius*.9,-10]));
      }),fill);
      nozzle(.88,'#6b7a91');
      nozzle(.71,'#181d2c');
      nozzle(.47,p.boost>.15?'#ffd89d':'#b56955');
    }
    const tips=[-1,1].map(side=>at([side*profile[0],.17,profile[1]]));
    for(let index=0;index<tips.length;index++){
      const light=this.project(tips[index]);
      if(!light || light[2]>580)continue;
      const radius=clamp(this.focal*.29/light[2],.7,3);
      const blink=(Math.floor(time*9)%14)===0;
      const color=index===0?'#ff785c':'#7debd4';
      this.ctx.fillStyle=color;
      this.ctx.fillRect(Math.round(light[0]-radius),Math.round(light[1]),Math.ceil(radius*2),Math.ceil(radius));
      if(blink){
        this.ctx.fillStyle='#fff2cf';
        this.ctx.fillRect(Math.round(light[0]),Math.round(light[1]-radius),1,Math.ceil(radius*3));
      }
    }
    if (player) return tips;
  }

  aircraftShadow(p,helicopter=false) {
    const ground=this.surface(p.pos[0],p.pos[2]);
    const altitude=p.pos[1]-ground;
    if(altitude<0 || altitude>150)return;
    const [x,,z]=p.pos;
    const f=direction(p.yaw,0),r=cross(f,UP);
    const outline=helicopter?[[0,9],[3,4],[8,1],[7,-2],[2,-3],[0,-16],[-2,-3],[-7,-2],[-8,1],[-3,4]]:
      [[0,12],[2,3],[10,-5],[2,-6],[4,-9],[0,-8],[-4,-9],[-2,-6],[-10,-5],[-2,3]];
    const points=outline.map(([a,b])=>{
      const px=x+r[0]*a+f[0]*b-sunset[0]*altitude*1.9;
      const pz=z+r[2]*a+f[2]*b-sunset[2]*altitude*1.9;
      return this.project([px,this.surface(px,pz)+.4,pz]);
    });
    this.poly(points,'rgba(31,38,62,'+(.38*(1-altitude/150))+')');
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
          p[1]>-30 && p[1]<this.height+30 && this.sight(this.eye,add(grove.pos,[0,3,0]))) {
        layers.push({ grove,depth:p[2] });
      }
    }
    layers.sort((a,b)=>b.depth-a.depth);
    for (const {grove,unit} of layers) {
      if(unit?.smoke){
        for(const puff of unit.smoke){
          const age=g.time-puff.t;
          const s=this.project(add(puff.p,[age*2,age*6,0]));
          if(!s || age>.85)continue;
          const radius=clamp(this.focal*(.65+age*3)/s[2],.65,12);
          this.ctx.fillStyle='rgba(55,53,64,'+(.54*(1-age/.85))+')';
          this.ctx.fillRect(s[0]-radius,s[1]-radius,radius*2,radius*1.6);
        }
      }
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
      this.fast=dt<.0185?this.fast+dt:Math.max(0,this.fast-dt*4);
      if (this.slow>.40 && this.quality<3) {
        this.quality++;
        this.fast=this.slow=0;
      }else if(this.fast>4 && this.quality>0){
        this.quality--;
        this.fast=this.slow=0;
      }
    }
    if (!this.resize()) return;
    this.groundHeight=g.surface;
    const hasFront=Boolean(g.front);
    if(this.frontTextureActive!==hasFront && this.terrain){
      this.terrain.setMap(hasFront?frontTexture():terrainTexture());
      this.frontTextureActive=hasFront;
    }
    this.frontLine=g.front?(g.front.neutral?centerLine:field.south-(g.front.line+1)*sectorDepth):0;
    const before=g.previous,p=g.p;
    const pose={...p,pos:p.pos.map((v,i)=>mix(before.pos[i],v,alpha)),
      yaw:before.yaw+angle(p.yaw-before.yaw)*alpha,
      pitch:before.pitch+angle(p.pitch-before.pitch)*alpha,bank:mix(before.bank,p.bank,alpha),
      roll:before.roll+angle(p.roll-before.roll)*alpha};
    this.camera(pose,dt,this.motion?g.shake:0,g.time);
    const c=this.ctx,w=this.width,h=this.height;
    c.clearRect(0,0,w,h);
    if (this.terrain) this.terrain.draw(this,g.time);
    else this.drawFallback(pose);
    const visible=g.enemies.filter(e=>{
      const v=this.project(e.pos);
      return v && v[0]>-120 && v[0]<w+120 && v[1]>-120 && v[1]<h+120 && this.sight(this.eye,e.pos);
    });
    // Rasterize the world objects together, then compose the instruments at
    // display resolution so that small lettering stays legible on a phone.
    const sprites=this.pixels && this.spriteLayer;
    if(sprites){
      const scale=Math.min(1,450/h,940/w);
      const sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale));
      if(sprites.canvas.width!==sw)sprites.canvas.width=sw;
      if(sprites.canvas.height!==sh)sprites.canvas.height=sh;
      sprites.setTransform(sw/w,0,0,sh/h,0,0);
      sprites.clearRect(0,0,w,h);
      this.ctx=sprites;
    }
    for(const e of visible)if(e.type==='jet'||e.type==='chopper')this.aircraftShadow(e,e.type==='chopper');
    if(p.hp)this.aircraftShadow(pose);
    if(g.front){
      this.drawFrontLandmarks(g);
      const front=g.front;
      const allies=[...front.push.convoy,...front.air.filter(unit=>unit.friendly),...(front.repair?[front.repair]:[])];
      for(const point of front.points){
        if(point.team==='harbor')for(const site of point.sites)allies.push(...site.units);
      }
      for(const unit of allies){
        const v=this.project(unit.pos);
        if(unit.hp<=0 || !v || v[2]>3100 || v[0]<-100 || v[0]>w+100 || v[1]<-100 || v[1]>h+100 || !this.sight(this.eye,unit.pos))continue;
        if(unit.type==='jet')this.jet(unit,false,g.time);
        else drawUnit(this,unit,g.time);
      }
    }
    if(g.online) {
      for(let i=0;i<72;i++){
        const marks=[i,i+.72].map(phase=>{
          const angle=phase*Math.PI/36;
          const x=ARENA.x+Math.cos(angle)*ARENA.radius,z=ARENA.z+Math.sin(angle)*ARENA.radius;
          return this.project([x,this.surface(x,z)+2,z]);
        });
        this.line(...marks,'#efcf908f',1.8);
      }
    }
    this.drawCombatants(visible,g);
    if(active && this.motion){
      this.airTravel+=pose.speed*dt;
      // Passing air is anchored ahead of the jet and advances by metres
      // travelled. It gives cruise a depth cue as well as boost.
      const basis=flightBasis(pose.yaw,pose.pitch,pose.roll);
      for(let i=0;i<26;i++){
        const t=(this.airTravel+i*23.731)%185;
        const a=i*2.39996, radius=13+(i%7)*5;
        const offset=add(scale(basis.right,Math.cos(a)*radius),scale(basis.up,Math.sin(a)*radius));
        const head=add(add(pose.pos,offset),scale(basis.forward,185-t));
        const tail=add(head,scale(basis.forward,3+pose.boost*10));
        const opacity=Math.sin(t/185*Math.PI)*(.09+pose.boost*.19);
        this.line(this.project(head),this.project(tail),'rgba(206,233,237,'+opacity+')',.8);
      }
      const focus=this.project(add(pose.pos,scale(direction(pose.yaw,pose.pitch),1200)));
      if(focus && pose.boost>.08){
        for(let i=0;i<24;i++){
          const a=i*2.39996;
          const t=(this.airTravel*(.0028+.0003*(i%4))+i*.618)%1;
          const radial=.65+t*t*.95,dx=Math.cos(a)*w*.52,dy=Math.sin(a)*h*.52;
          const opacity=pose.boost*Math.sin(t*Math.PI)*.32;
          this.line([focus[0]+dx*radial,focus[1]+dy*radial],[focus[0]+dx*(radial+t*.085),focus[1]+dy*(radial+t*.085)],'rgba(219,242,245,'+opacity+')',1);
        }
      }
    }
    drawCombatEffects(this,g);
    if (this.cameraMix<.79) {
      this.drawWake(g);
      for (let i=1;i<this.trail.length;i++) {
        const a=this.trail[i-1],b=this.trail[i];
        const opacity=Math.max(0,(.40+.20*a.thrust)*(1-(g.time-a.t)/1.32));
        for (let wing=0;wing<2;wing++) this.line(this.project(a.tips[wing]),this.project(b.tips[wing]),'rgba(214,241,248,'+opacity+')',1.1);
      }
      this.ctx.save();
      this.ctx.globalAlpha=1-clamp((this.cameraMix-.32)/.42,0,1);
      const tips=p.hp?this.jet(pose,true,g.time):null;
      this.ctx.restore();
      if(pose.boost>.25 && this.motion && this.terrain){
        // Refract narrow strips of the rendered terrain behind the exhaust.
        // Copying the world layer keeps instruments and targets legible.
        const basis=flightBasis(pose.yaw,pose.pitch,pose.roll);
        const plume=this.project(add(pose.pos,scale(basis.forward,-24)));
        if(plume){
          const heat=clamp(this.focal*5/plume[2],4,26);
          const ctx=this.ctx;ctx.save();ctx.globalAlpha=pose.boost*.22;
          for(let i=0;i<6;i++){
            const x=plume[0]-heat+i*heat/3,y=plume[1]+i*2;
            const dx=Math.sin(g.time*28+i*1.7)*2.3;
            const sx=clamp(x/w*this.world.width,0,this.world.width-1);
            const sy=clamp(y/h*this.world.height,0,this.world.height-1);
            const sw=Math.min(heat/3/w*this.world.width,this.world.width-sx);
            const sh=Math.min(heat/h*this.world.height,this.world.height-sy);
            if(sw>0 && sh>0)ctx.drawImage(this.world,sx,sy,sw,sh,x+dx,y,heat/3,heat);
          }
          ctx.restore();
        }
      }
      if (tips && active && g.time-this.lastTrail>=.032) {
        this.trail.push({tips,t:g.time,thrust:pose.boost});
        this.lastTrail=g.time;
      }
    }
    this.trail=this.trail.filter(t=>g.time-t.t<1.32);
    drawMuzzle(this,g,pose);
    if(sprites){
      this.ctx=c;
      c.imageSmoothingEnabled=false;
      c.drawImage(sprites.canvas,0,0,w,h);
    }
    if (this.cameraMix>.5){
      c.save();const panel=(this.cameraMix-.5)*2;c.globalAlpha=panel*panel*(3-2*panel);
      c.translate(0,(1-c.globalAlpha)*h*.09);
      drawCockpit(this,g,Math.round(p.pos[1]-this.surface(p.pos[0],p.pos[2])));c.restore();
    }
    if (active) this.drawHud(g,visible,pose);
  }

  drawFrontLandmarks(g) {
    const {front,time}=g;
    // Keep the original border recognizable after the ownership line moves.
    for(let x=field.left+105;x<field.right-100;x+=95){
      if(Math.abs(x-fieldCenter)<135 || Math.abs(x-g.p.pos[0])>2600)continue;
      const y=this.surface(x,centerLine);
      const nextY=this.surface(x+78,centerLine);
      const post=this.project([x,y+13,centerLine]);
      this.line(this.project([x,y,centerLine]),post,'#766962',1.2);
      this.line(post,this.project([x+78,nextY+12,centerLine]),'#b3a18a',1);
    }
    for(const point of front.points){
      if(!this.project(add(point.pos,[0,14,0])))continue;
      const home=point.index===0||point.index===front.points.length-1;
      const at=(dx,y,dz)=>{
        const x=point.pos[0]+dx,z=point.pos[2]+dz;
        return this.project([x,this.surface(x,z)+y,z]);
      };
      for(const site of point.sites){
        if(site.index===1)continue;
        const [sx,,sz]=site.pos;
        const pad=this.project([sx,this.surface(sx,sz)+3,sz]);
        const top=this.project([sx,this.surface(sx,sz)+35,sz]);
        const tip=this.project([sx+17,this.surface(sx,sz)+31,sz+3]);
        const occupied=site.units.some(unit=>unit.hp>0);
        this.line(pad,top,'#e4d4aa',1.7);
        const color=occupied?(point.team==='harbor'?'#77e0c7':'#ff9c68'):'#7a7367';
        this.poly([top,tip,this.project([sx,this.surface(sx,sz)+26,sz])],color);
        const sign=site.index===0?-1:1;
        const pointAt=(x,y,z)=>this.project([sx+x,this.surface(sx+x,sz+z)+y,sz+z]);
        for(const row of [0,1]){
          const dx=sign*(27+row*16),dz=-31+row*19;
          this.poly([pointAt(dx-9,4,dz-6),pointAt(dx+9,4,dz-6),pointAt(dx+9,4,dz+6),pointAt(dx-9,4,dz+6)],
            row?'#a59168':'#68797a');
          this.poly([pointAt(dx-9,4,dz+6),pointAt(dx+9,4,dz+6),pointAt(dx+9,0,dz+6),pointAt(dx-9,0,dz+6)],'#3e4647');
        }
        this.line(pointAt(-15,1,24),pointAt(15,1,24),color,1.3);
      }
      const flag=point.index===middleSector && front.neutral?'#ffdf9a':point.index<=front.line?'#71e6d3':'#ef956a';
      for(const offset of (home?[-37,0,37]:[-34,34])){
        this.poly([at(offset-12,4,-9),at(offset+12,4,-9),at(offset+12,6,10),at(offset-12,6,10)],'#788078');
        this.poly([at(offset-12,6,10),at(offset+12,6,10),at(offset+12,0,10),at(offset-12,0,10)],'#35444c');
        this.line(at(offset-6,4,10.2),at(offset+6,4,10.2),'#161f2b',2);
      }
      if(home){
        this.poly([at(-20,7,-14),at(20,7,-14),at(20,17,-14),at(-20,17,-14)],'#5d6264');
        this.poly([at(-20,17,-14),at(20,17,-14),at(20,17,12),at(-20,17,12)],'#9da28f');
        this.poly([at(-20,17,12),at(20,17,12),at(20,5,12),at(-20,5,12)],'#3d4c55');
        this.line(at(-15,13,12.2),at(15,13,12.2),flag,2);
        this.line(at(7,17,-5),at(7,31,-5),'#dad6ae',2);
      }
      if(point.index===2){
        for(const [dx,dz] of [[-92,-58],[-68,-58],[-44,-58],[-92,-32],[-68,-32],[-44,-32]]){
          this.line(at(dx,0,dz),at(dx,7,dz),'#5f483c',1.2);
          this.poly([at(dx-6,5,dz),at(dx-4,11,dz),at(dx+3,13,dz),at(dx+7,7,dz),at(dx+2,4,dz)],'#926536');
          this.poly([at(dx-5,5,dz),at(dx-4,11,dz),at(dx+3,13,dz),at(dx,8,dz)],'#c5944f');
        }
      }
      if(point.index===5){
        for(const [dx,dz,tint] of [[-84,-16,'#794735'],[-84,2,'#52736f'],[-84,20,'#8e704c']]){
          this.poly([at(dx-17,7,dz-6),at(dx+17,7,dz-6),at(dx+17,7,dz+6),at(dx-17,7,dz+6)],tint);
          this.poly([at(dx-17,0,dz+6),at(dx+17,0,dz+6),at(dx+17,7,dz+6),at(dx-17,7,dz+6)],'#3c3e43');
          for(const slat of [-12,-6,0,6,12])this.line(at(dx+slat,1,dz+6.2),at(dx+slat,6,dz+6.2),tint,1);
        }
      }
      if(point.index===3){
        for(const dx of [43,62,81])for(const dz of [-77,-48]){
          this.poly([at(dx-7,4,dz-4),at(dx+7,4,dz-4),at(dx+7,4,dz+4),at(dx-7,4,dz+4)],'#afaa91');
          this.poly([at(dx-7,0,dz+4),at(dx+7,0,dz+4),at(dx+7,4,dz+4),at(dx-7,4,dz+4)],'#606f68');
        }
        for(const dx of [-24,24]){
          this.line(at(dx,4,-91),at(dx,4,-30),'#c5b892',2);
          for(const dz of [-85,-72,-58,-44,-31])this.line(at(dx,0,dz),at(dx,5,dz),'#d4c4a5',1);
        }
      }
      if(point.index===6){
        for(const side of [-1,1]){
          const x=side*56;
          this.poly([at(x-10,0,12),at(x-7,11,5),at(x+8,9,3),at(x+13,0,10)],'#7d756a');
          this.poly([at(x-7,11,5),at(x+8,9,3),at(x+5,12,-9),at(x-5,14,-7)],'#a79b84');
          this.line(at(x-6,2,12),at(x+11,2,11),'#493b39',1);
        }
      }
      const mast=home?42:35;
      this.line(at(0,0,0),at(0,mast,0),'#d5dbbf',2);
      const rise=point.index===front.line?clamp((time-front.flashAt)*1.7,0,1):1;
      const flagTop=mast-(1-rise)*15;
      for(let i=0;i<4;i++){
        const wave=j=>Math.sin(Math.floor(time*14)*.55-j*.85)*2;
        this.poly([at(i*4,flagTop,wave(i)),at((i+1)*4,flagTop,wave(i+1)),
          at((i+1)*4,flagTop-8,wave(i+1)),at(i*4,flagTop-8,wave(i))],flag);
      }
      this.line(at(3,flagTop-5,0),at(12,flagTop-5,0),'#f7e6c0',1);
      if(point.index===front.line) {
        for(const side of [-1,1]) this.line(at(side*15,1,19),at(side*15,1,57),'#8eedda',2);
      }
    }
    const {push}=front;
    for(const unit of [...push.convoy,...push.raiders,...push.home,...push.defense,...front.air]){
      if(g.time-(unit.salvoAt??-Infinity)>(unit.airSupport?.24:unit.type==='artillery'?.28:.15) || !unit.fireTarget)continue;
      const a=this.project(add(unit.pos,[0,3,0])),b=this.project(add(unit.fireTarget.pos,[0,2,0]));
      if(a&&b)this.line(a.map((v,i)=>mix(v,b[i],.32)),a.map((v,i)=>mix(v,b[i],.67)),(unit.friendly||unit.team==='harbor')?'#c9f7d4':'#ffc896',unit.airSupport?2.3:1.65);
    }

  }

  drawFrontHud(g,w,h,coarse) {
    const c=this.ctx,{front}=g;
    const compact=w<650 || h<470, mapW=compact?116:156,mapH=compact?146:200;
    const x=w-mapW-13,y=h-mapH-(coarse?93:14);
    const head=17, panelY=y+head,mapDepth=mapH-head;
    c.fillStyle='#14242ef2';c.fillRect(x,y,mapW,mapH);
    c.fillStyle='#f3e1ba';c.textAlign='left';c.font='bold 9px monospace';
    c.fillText('BREAKWATER',x+6,y+11);
    c.textAlign='right';c.fillText('N ↑',x+mapW-6,y+11);
    const band=mapDepth/front.points.length;
    const py=z=>panelY+clamp((z-field.north)/(field.south-field.north),0,1)*mapDepth;
    const px=xw=>x+clamp((xw-field.left)/(field.right-field.left),.025,.975)*mapW;
    for(const point of front.points){
      const top=panelY+(front.points.length-1-point.index)*band;
      const contest=front.neutral && point.index===middleSector;
      c.fillStyle=contest?'#574a36':point.team==='harbor'?'#163c37':'#492f32';
      c.fillRect(x+1,top+1,mapW-2,band-1);
    }
    if(!this.frontChart){
      const canvas=document.createElement('canvas');
      canvas.width=77;canvas.height=95;
      const chart=canvas.getContext('2d');
      for(let row=0;row<canvas.height;row++)for(let col=0;col<canvas.width;col++){
        const wx=mix(field.left,field.right,col/(canvas.width-1));
        const wz=mix(field.north,field.south,row/(canvas.height-1));
        const terrain=frontSurface(wx,wz);
        chart.fillStyle=terrain>420?'#d9e6df':terrain>265?'#a2aa9f':terrain>145?'#687d75':terrain<55?'#193743':'#384736';
        chart.fillRect(col,row,1,1);
      }
      this.frontChart=canvas;
    }
    c.save();c.globalAlpha=.39;c.imageSmoothingEnabled=false;
    c.drawImage(this.frontChart,x+1,panelY+1,mapW-2,mapDepth-2);c.restore();
    c.strokeStyle='#9d9f8a';c.strokeRect(x+.5,y+.5,mapW-1,mapH-1);
    this.line([x+1,py(centerLine)],[x+mapW-1,py(centerLine)],'#f4dfa3',1);
    if(Math.abs(this.frontLine-centerLine)>1)this.line([x+1,py(this.frontLine)],[x+mapW-1,py(this.frontLine)],'#91e3d0',1.35);
    for(const point of front.points){
      if(!compact && point.index%2===0){
        c.fillStyle='#e0ddd0';c.font='8px monospace';c.textAlign='left';
        c.fillText(point.name.toUpperCase(),x+4,py(point.pos[2])+3);
      }
      for(const site of point.sites){
        const live=site.units.some(unit=>unit.hp>0);
        const color=point.team==='harbor'?'#88dec7':'#ffab80';
        c.fillStyle=live?color:'#a7a593';
        const size=point===front.push.attack?5:3;
        c.fillRect(Math.round(px(site.pos[0])-size/2),Math.round(py(site.pos[2])-size/2),size,size);
      }
    }
    for(const unit of [...front.push.raiders,...front.push.convoy,...front.air]){
      if(unit.hp<=0)continue;
      const ux=px(unit.pos[0]),uy=py(unit.pos[2]),color=unit.friendly?'#74f4c7':'#ff9864';
      if(unit.airSupport)this.poly([[ux,uy-2],[ux+2,uy],[ux,uy+2],[ux-2,uy]],color);
      else {
        c.fillStyle=color;
        c.fillRect(Math.round(ux)-1,Math.round(uy)-1,2,2);
      }
    }
    const cx=px(g.p.pos[0]),cy=py(g.p.pos[2]),yaw=g.p.yaw;
    const arrow=(dx,dy)=>[cx+Math.cos(yaw)*dx-Math.sin(yaw)*dy,cy+Math.sin(yaw)*dx+Math.cos(yaw)*dy];
    this.poly([arrow(0,-6),arrow(4,4),arrow(-4,4)],'#fff8df','#14232a');
    for(const unit of front.air){
      if(!unit.friendly || unit.hp<=0)continue;
      const marker=this.project(unit.pos);
      if(!marker || marker[2]>1500 || marker[0]<24 || marker[0]>w-24 || marker[1]<110 || marker[1]>h*.72)continue;
      const [a,b]=marker;
      this.line([a-5,b-12],[a,b-8],'#8ff2cd',1.25);
      this.line([a,b-8],[a+5,b-12],'#8ff2cd',1.25);
    }
    const sites=front.push.attack.sites;
    const laneY=y-14, third=mapW/3;
    for(const lane of front.push.lanes){
      const bx=x+lane.index*third;
      c.fillStyle=lane.holds.harbor?'#286455':lane.attack.units.some(unit=>unit.hp>0)?'#614238':'#4b573a';
      c.fillRect(bx,laneY,third-2,12);
      c.fillStyle='#fff1d7';c.font='bold 8px monospace';c.textAlign='center';
      c.fillText(['WEST','CENTER','EAST'][lane.index],bx+third*.5,laneY+9);
    }
    for(const site of sites){
      const position=site.pos;
      const marker=this.project(add(position,[0,42,0]));
      if(!marker||marker[0]<25||marker[0]>w-25||marker[1]<112||marker[1]>h*.77)continue;
      const [a,b]=marker;
      this.poly([[a,b-6],[a+6,b],[a,b+6],[a-6,b]],'#172625',site.units.some(unit=>unit.hp>0)?'#ffd087':'#82d9b9');
    }

  }

  drawWake(g) {
    const [x,y,z] = g.p.pos;
    const ground = this.surface(x,z);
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

  objectiveCue(target,pose,color) {
    const w=this.width,h=this.height;
    const projected=this.project(add(target,[0,28,0]));
    if(projected && projected[0]>24 && projected[0]<w-24 && projected[1]>113 && projected[1]<h*.73)return;
    const [dx,dy,dz]=sub(target,pose.pos);
    const offset=angle(Math.atan2(dx,-dz)-pose.yaw);
    const x=w/2+clamp(offset*36,-52,52),y=119;
    const horizontal=Math.abs(offset)>.16;
    const sign=horizontal?Math.sign(offset):Math.sign(pose.pitch-Math.atan2(dy,Math.hypot(dx,dz)))||1;
    const points=horizontal?[[x+7*sign,y],[x-3*sign,y-5],[x-3*sign,y+5]]
      :[[x,y+7*sign],[x-5,y-3*sign],[x+5,y-3*sign]];
    this.poly(points,'#1c2c37',color);
  }

  drawHud(g,visible,pose) {
    const c = this.ctx, w=this.width, h=this.height;
    const p = g.p, alt = Math.round(p.pos[1]-this.surface(p.pos[0],p.pos[2]));
    const small = w<560;
    const pad = small ? 13 : 22;
    const text = (value,x,y,color='#edf8ee',align='left',size=12) => {
      c.font = '600 '+size+'px "Chakra Petch", monospace';
      c.textAlign=align;
      c.shadowColor='#171928'; c.shadowBlur=4;
      c.fillStyle=color; c.fillText(value,x,y);
      c.shadowBlur=0;
    };
    const bar=small?95:145;
    c.fillStyle='#0e2131b8';
    c.fillRect(pad-8,10,bar+16,76);
    c.fillRect(w-pad-(small?109:170),50,small?117:178,37);
    text((g.repairing?'REPAIR + ':'HULL ')+Math.ceil(p.hp)+'%',pad,26,g.repairing?'#97ffcb':'#edf8ee');
    for(let i=0;i<10;i++){
      c.fillStyle=i<p.hp/10?(p.hp<35?'#ff785d':'#9de6cd'):'#425663';
      c.fillRect(pad+i*bar/10,32,bar/10-2,5);
    }
    if(p.hp<100 && !g.repairing){
      const progress=clamp((g.time-g.lastDamage)/REPAIR_DELAY,0,1);
      c.fillStyle='#ffbe92';c.fillRect(pad,40,bar*progress,2);
    }
    if(g.online){
      const time=Math.ceil(g.online.seconds);
      text(Math.floor(time/60)+':'+String(time%60).padStart(2,'0'),w/2,32,'#fff5d7','center',23);
      const leaders=[...g.online.roster].sort((a,b)=>b.k-a.k||a.d-b.d);
      const pilot=leaders.find(p=>p.id===g.online.id);
      text('YOU '+pilot.k+'–'+pilot.d+'   ·   '+leaders[0].name.toUpperCase()+' '+leaders[0].k,w/2,52,'#e9f8ec','center',small?10:12);
    }else text(g.score.toLocaleString(),w/2,32,'#fff5d7','center',23);
    if (g.chain>0) {
      const left=clamp((g.chainUntil-g.time)/CHAIN_WINDOW,0,1);
      const color=left<.25?'#ffb480':'#b5edd6';
      const label=g.chain+' CHAIN'+(g.mult>1?'  ×'+g.mult:'');
      text(label,w/2,46,color,'center',11);
      c.fillStyle='#142232';
      c.fillRect(w/2-38,49,76,3);
      c.fillStyle=color;
      c.fillRect(w/2-38,49,Math.ceil(76*left),3);
    }
    text(g.online?'DEATHMATCH':'THREAT '+g.tier,w-pad,64,'#ffe2a8','right');
    text(Math.round(p.speed*3.6)+' KM/H',pad,57);
    text('ALT '+alt+' M',pad,76,alt<28?'#ffad81':'#edf8ee');
    const missiles=g.nextMissile>g.time?(g.nextMissile-g.time).toFixed(1):'∞';
    text((g.loadout.missiles?'AGM '+missiles+'  ':'')+(g.loadout.bombs?'GBU ∞  ':'')+'FLR '+(g.nextFlare<=g.time?'✓':Math.ceil(g.nextFlare-g.time)),w-pad,80,'#ffe2a8','right',small?10:12);
    const aim = this.project(add(pose.pos,scale(direction(pose.yaw,pose.pitch),400)));
    if (this.cameraMix>.45 && w>=470) {
      c.save();c.globalAlpha=clamp((this.cameraMix-.45)/.55,0,1);
      const heading=(Math.round(pose.yaw*180/Math.PI)+360)%360;
      text(String(heading).padStart(3,'0')+'°',w/2,h*.25,'#b7f6cb','center',13);
      const tint='#b7f6cba1';
      this.line([w/2-42,h*.265],[w/2+42,h*.265],tint,1);
      for (const x of [-42,-21,0,21,42]) this.line([w/2+x,h*.265],[w/2+x,h*.265+4],tint,1);
      c.restore();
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
    if (g.loadout.bombs && alt<450 && Math.sin(pose.pitch)<-.11) {
      const impact=bombImpact(pose,g.surface);
      const marker=impact && this.project(impact);
      if (marker && marker[0]>20 && marker[0]<w-20 && marker[1]>112 && marker[1]<h*.72) {
        const [x,y]=marker, color='#ffc18c';
        this.poly([[x,y-5],[x+5,y],[x,y+5],[x-5,y]],'#242332b0',color);
        text('GBU',x+10,y+4,color,'left',10);
      }
    }
    let priority=null, bestWeight=Infinity;
    if(g.front){
      for(const e of visible){
        const marker=this.project(e.pos);
        if(!marker || marker[2]>1800)continue;
        const weight=Math.hypot(marker[0]-w*.5,marker[1]-h*.46)+marker[2]*.055;
        if(weight<bestWeight){priority=e;bestWeight=weight;}
      }
    }
    for (const e of visible) {
      const v = this.project(e.pos);
      if (!v || v[0]<15 || v[0]>w-15 || v[1]<92 || v[1]>h-62) continue;
      const [x,y,z] = v;
      const frontlineTarget=g.front && (e.fort || g.front.push.raiders.includes(e));
      if(frontlineTarget && z>1800 && e!==g.lock)continue;
      if(frontlineTarget && z>950 && e!==priority && e!==g.lock){
        if(z<1450){
          c.fillStyle='#ffad7a';
          c.fillRect(Math.round(x)-1,Math.round(y)-1,3,3);
        }
        continue;
      }
      const r = clamp(TYPES[e.type].radius*this.focal/z,frontlineTarget?13:9,25);
      const locked = e===g.lock;
      const color=e.protected?'#a3dadf':e.warningAt!==null?'#ff7558':locked?'#edffc1':'#ffbe92';
      if(frontlineTarget && z<2200){
        const far=z>540;
        this.poly([[x,y-r-9],[x+4,y-r-5],[x,y-r-1],[x-4,y-r-5]],'#452e28',color);
        if(far && z<1650 && !small && (locked || priority===e))text(Math.round(z/10)*10+' M',x,y+r+14,color,'center',9);
      }
      c.strokeStyle=color; c.lineWidth=locked?1.7:frontlineTarget?1.4:1;
      for(const sx of [-1,1])for(const sy of [-1,1]){
        c.beginPath();
        c.moveTo(x+sx*r*.46,y+sy*r);
        c.lineTo(x+sx*r,y+sy*r);
        c.lineTo(x+sx*r,y+sy*r*.46);
        c.stroke();
      }
      if (e.warningAt!==null) {
        const remaining = clamp((e.warningAt-g.time)/WARNING_TIME[e.type],0,1);
        this.line([x-r,y+r+4],[x+r-2*r*remaining,y+r+4],color,2);
      }
      if (e.onlineId) text(e.name+(e.protected?' · SAFE':''),clamp(x,63,w-63),y-r-5,color,'center',10);
      else if (locked || (!small && (z<440 || e.warningAt!==null || (frontlineTarget && z<900 && priority===e)))) {
        text(locked?(g.lockTime>=LOCK_DELAY?'LOCKED':'ACQUIRING'):(e.siteName?TYPES[e.type].name+' · '+e.siteName:TYPES[e.type].name),clamp(x,63,w-63),y-r-5,color,'center',10);
      }
      const maxHull=e.onlineId?100:TYPES[e.type].hp;
      if (e.hp<maxHull) {
        this.line([x-r,y+r+8],[x+r,y+r+8],'#15232d',2);
        this.line([x-r,y+r+8],[x-r+2*r*e.hp/maxHull,y+r+8],color,2);
      }
    }
    const guidedThreat=g.incoming && g.shots.some(s=>s.kind==='seeker' && !s.diverted);
    const warning = g.online?.respawn>0 ? 'RESPAWN IN '+Math.ceil(g.online.respawn) : g.online?.out ? 'RETURN TO ARENA'+(g.online.outTime>0?' · '+Math.ceil(g.online.outTime):'') : g.groundWarning ? 'PULL UP' : guidedThreat ? 'MISSILE INBOUND' : g.incoming ? 'INCOMING FIRE' : '';
    if (warning) text(warning,w/2,Math.max(117,h*.31),'#ffc09c','center',16);
    if(g.hint && !warning) {
      const y=h*.81;
      c.fillStyle='#10232de6';c.fillRect(w/2-78,y-15,156,23);
      text(g.hint,w/2,y,'#ffe4ab','center',12);
    }
    if (this.mouseStick) {
      const x=w*.5+this.mouseStick.x*36,y=h*.5-this.mouseStick.y*36;
      this.line([x-5,y+3],[x,y-3],'#b4ffeb',1.5);
      this.line([x,y-3],[x+5,y+3],'#b4ffeb',1.5);
    }
    const messageY=g.front?104:g.online?77:small?103:g.chain?70:59;
    if(g.front){
      const {push}=g.front;
      const live=push.raiders.filter(unit=>unit.hp>0);
      const advancing=g.time>=push.departAt && live.length>0 && push.postHp<114;
      const escorting=push.defense.every(unit=>unit.hp<=0);
      const action=advancing?'DEFEND ':escorting?'ESCORT ':'CLEAR ';
      const status=action+(advancing?push.defend.name:push.attack.name).toUpperCase();
      const progress=advancing?(push.postHp>0?' · POST '+Math.ceil(push.postHp/114*100)+'%':' · FLAG AT RISK')
        :escorting?' · '+push.convoy.filter(unit=>unit.hp>0).length+'/'+push.convoy.length+' UNITS':' · '+(3-push.attack.sites.filter(site=>site.units.some(unit=>unit.hp>0)).length)+'/3 SITES';
      const away=p.pos[0]<field.left||p.pos[0]>field.right||p.pos[2]<field.north||p.pos[2]>field.south;
      const open=push.attack.sites.filter(site=>site.units.some(unit=>unit.hp>0));
      const focus=open.reduce((nearest,site)=>!nearest || length(sub(site.pos,p.pos))<length(sub(nearest.pos,p.pos))?site:nearest,null);
      const destination=advancing?push.defend.pos:(focus?.pos??push.attack.pos);
      this.objectiveCue(destination,pose,advancing?'#ffaf86':'#ffe3a7');
      const [dx,,dz]=sub(destination,p.pos);
      const heading=(Math.round(Math.atan2(dx,-dz)*180/Math.PI)+360)%360;
      text((away?'RETURN TO BATTLE · '+String(heading).padStart(3,'0')+'° · ':status+' · '+String(heading).padStart(3,'0')+'° · ')+Math.round(Math.hypot(dx,dz))+' M'+(small?'':progress),w/2,83,
        advancing?'#ffb697':'#9af6d8','center',small?10:12);
    }
    if (g.time<g.messageUntil) text(g.message,w/2,messageY,'#fff5d7','center',small?11:14);
    else if(g.online?.safe>0)text('SPAWN PROTECTION',w/2,messageY,'#bee9e3','center',12);
    else if(!g.online) {
      const site=g.sites.get(g.lock?.site) ?? [...g.sites.values()].find(site=>site.name===g.sector);
      text((site?.name ?? g.sector)+(site?.remaining?' · '+site.remaining+' defenses':''),
        w/2,messageY,'#e4f6ed','center',small?10:12);
    }
    const coarse=window.matchMedia('(pointer: coarse)').matches;
    if(g.front) this.drawFrontHud(g, w, h, coarse);
    else this.drawRadar(g,w-48,h-(coarse?144:57));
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
      const scale=29*(g.stats.radar??1);
      const dx=dot(d,side)/scale,dy=-dot(d,f)/scale;
      if (Math.hypot(dx,dy)>r-2) continue;
      c.fillStyle=e.type==='objective'?(e.friendly?'#9af6d8':'#ffe49b'):e.warningAt!==null?'#ff604f':e.type==='jet'||e.type==='chopper'?'#ffdd9b':'#f7a98c';
      const size=e.type==='artillery'||e.type==='destroyer'?4:3;
      c.fillRect(x+dx-size/2,y+dy-size/2,size,size);
    }
  }
}

