import {startFront, updateFront} from './frontline.js';
import {field, fieldCenter, centerLine} from './frontMap.js';
import { startCapture, updateCapture } from './capture.js';
import {aircraft,defaults} from './options.js';
import { audio } from '../game/audio.js';
import { COMBAT, ORDNANCE } from '../game/constants.js';
import { add, angle, clamp, clearLine, direction, dot, flightBasis, length, mix, nearbySites, scale, sub, surface, unit, WATER } from './world.js';

export const TYPES = {
  infantry: { name: 'INFANTRY SQUAD', hp: 38, radius: 14, value: 120 },
  tank: { name: 'ARMORED COLUMN', hp: 110, radius: 15, value: 280 },
  rover: { name: 'COUNTERATTACK', hp: 56, radius: 13, value: 180 },
  radar: { name: 'RADAR OUTPOST', hp: 65, radius: 19, value: 250 },
  flak: { name: 'FLAK CUTTER', hp: 82, radius: 18, value: 225 },
  destroyer: { name: 'DESTROYER', hp: 190, radius: 29, value: 510 },
  artillery: { name: 'COASTAL BATTERY', hp: 155, radius: 23, value: 380 },
  jet: { name: 'INTERCEPTOR', hp: 58, radius: 12, value: 200 },
  chopper: { name: 'ATTACK CHOPPER', hp: 74, radius: 15, value: 285 },
};
export const STEP = 1 / 60;
export const CHAIN_WINDOW = 3.6;
export const REPAIR_DELAY = .75;
export const CRUISE_SPEED = 280;
export const BOOST_SPEED = 235;
export const TOP_SPEED = 590;
export const MAX_ENEMIES = 24;
export const WARNING_TIME = { artillery:.93, destroyer:.82, flak:.68, chopper:.55, jet:.55 };
const aimAt = (p, q) => unit(sub(q, p));
const toward = (a,b,rate,dt) => mix(a,b,1-Math.exp(-rate*dt));
const yawOf = d => Math.atan2(d[0], -d[2]);
const isShip = type => type === 'flak' || type === 'destroyer';
const isAir = type => type === 'jet' || type === 'chopper';
const BOMB_GRAVITY = 104;
const SHOT_RANGE = {gun:500, missile:1120, seeker:670, hostile:740};
export const LOCK_DELAY = .36;

export function bombImpact(p,height=surface) {
  const v=scale(direction(p.yaw,p.pitch),p.speed);
  for (let t=.12;t<=8;t+=.12) {
    const x=p.pos[0]+v[0]*t,z=p.pos[2]+v[2]*t;
    const y=height(x,z);
    if (p.pos[1]-3+(v[1]-11)*t-BOMB_GRAVITY*t*t*.5<=y) return [x,y+1,z];
  }
  return null;
}

export class Sortie {
  constructor(sound = audio, seed = Math.floor(Math.random()*0x100000000)) {
    this.sound = sound;
    this.seed = seed;
    this.loadout={...defaults};
    this.reset();
  }

  reset() {
    this.mission = null;
    this.front = null;
    this.surface = surface;
    this.time = 0;
    this.score = 0;
    this.kills = 0;
    this.chain = 0;
    this.chainUntil = 0;
    this.mult = 1;
    this.tier = 1;
    this.nextWave = 9;
    this.rng = this.seed;
    this.nextSiteCheck=0;
    this.sites=new Map();
    this.sector='';
    this.launches = 0;
    this.bestChain = 0;
    this.rollKickUntil = 0;
    this.trackUntil = 0;
    this.lastDiversion = -Infinity;
    this.nextBomb=0;
    this.bombSince=null;
    this.bombRipple=0;
    this.stats=aircraft[this.loadout.plane] || aircraft.sukhoi;
    this.flares=[];
    this.nextFlare=0;
    this.repairing=false;
    this.nextGun = 0;
    this.nextMissile = 0;
    this.missileHeld = false;
    this.invulnerable = 0;
    this.groundWarning = false;
    this.groundAlarm = 0;
    this.lastDamage = -Infinity;
    this.lastHit = -Infinity;
    this.lastKill = -Infinity;
    this.lastGun = -Infinity;
    this.shake = 0;
    this.rollStart = -Infinity;
    this.rollSide = 0;
    this.rollHeld = false;
    this.lock = null;
    this.lockTime = 0;
    this.shots = [];
    this.effects = [];
    this.enemies = [];
    this.message = 'Destroy the radar before it calls reinforcements';
    this.messageUntil = 7;
    this.p = { pos: [1920, 166, 2640], yaw: .16, pitch: 0, roll: 0, bank: 0, turnRate: 0, pitchRate:0, speed: CRUISE_SPEED*this.stats.speed, boost: 0, hp: 100 };
    this.p.plane=this.loadout.plane;
    this.previous = this.p;
    this.spawn('flak', 2460, 2180);
    this.spawn('chopper',1680,2220,this.surface(1680,2220)+74).actionAt=4.6;
    this.refreshSites();
    this.incoming = false;
    this.over = '';
  }

  visibleLine(a,b) { return clearLine(a,b,this.surface); }

  startFront() { startFront(this); }

  startCapture() { startCapture(this); }

  random() {
    this.rng=(Math.imul(this.rng,1664525)+1013904223)>>>0;
    return this.rng/0x100000000;
  }

  spawn(type, x, z, y = this.surface(x,z) + (isShip(type) ? 6 : 11)) {
    const e = { type, pos: [x,y,z], yaw: this.p.yaw+Math.PI, aimYaw:0, pitch: 0, roll: 0, hp: TYPES[type].hp,
      actionAt: this.time + (type === 'radar' ? 7.5 : 1.6+this.random()), warningAt: null,
      side:this.random()<.5?-1:1, home:[x,z], phase:this.random()*Math.PI*2, burst:0, breakUntil:0 };
    if(type==='jet')e.flanker=this.enemies.filter(other=>other.type==='jet').length%2===1;
    this.enemies.push(e);
    return e;
  }

  refreshSites() {
    if (this.mission || this.front || this.time<this.nextSiteCheck) return;
    this.nextSiteCheck=this.time+.85;
    const close=nearbySites(this.p.pos,1330).sort((a,b)=>
      Math.hypot(a.x-this.p.pos[0],a.z-this.p.pos[2])-Math.hypot(b.x-this.p.pos[0],b.z-this.p.pos[2]));
    this.sector=close[0]?.name || 'Open water';
    const active=nearbySites(this.p.pos,2500);
    const keep=new Set(active.map(site=>site.id));
    for (const id of this.sites.keys()) if (!keep.has(id)) this.sites.delete(id);
    for (const site of close) {
      if (this.sites.has(site.id) || this.enemies.length+site.units.length>MAX_ENEMIES) continue;
      // A cleared site can re-arm once the player has traveled out of its sector.
      this.sites.set(site.id,{ ...site, remaining:site.units.length });
      for (const [kind,x,z] of site.units) this.spawn(kind,x,z).site=site.id;
    }
  }

  announce(text) {
    this.message = text;
    this.messageUntil = this.time + 2.8;
  }

  update(dt, input) {
    if (this.over) return;
    this.previous = { ...this.p };
    this.time += dt;
    this.shake *= Math.exp(-9*dt);
    if (this.time >= this.chainUntil) this.chain = 0;
    this.mult = Math.min(8, 1 + Math.floor(Math.max(0,this.chain-1)/3));
    const tier = 1 + Math.min(11, Math.floor(this.time/30) + Math.floor(this.score/1000));
    if (tier > this.tier) {
      this.tier = tier;
      this.announce('Threat level ' + tier);
    }
    this.fly(dt,input);
    if (this.over) return;
    this.refreshSites();
    this.acquire(dt);
    this.weapons(input);
    const staging=this.front?.points[this.front.line];
    const nearPad=staging && length(sub(staging.pos,this.p.pos))<112;
    this.repairing=this.p.hp<100 && this.time-this.lastDamage>=REPAIR_DELAY;
    if(this.repairing)this.p.hp=Math.min(100,this.p.hp+dt*(14-7*this.p.boost+(nearPad?20:0))*(this.stats.repair??1));
    this.updateFlares(dt,input);
    this.director();
    this.enemies.forEach(enemy => this.updateEnemy(enemy,dt));
    this.updateShots(dt);
    if (this.mission && !this.over) updateCapture(this,dt);
    if (this.front && !this.over) updateFront(this,dt);
    this.enemies = this.enemies.filter(e=>e.hp>0 && ((this.mission || this.front) && !isAir(e.type) ? true : e.site?this.sites.has(e.site):length(sub(e.pos,this.p.pos))<2250));
    this.incoming=this.enemies.some(e=>e.warningAt!==null) ||
      this.shots.some(s=>(s.kind==='seeker' && !s.diverted) || (s.kind==='shell' && length(sub(s.pos,this.p.pos))<285));
    this.effects = this.effects.filter(e => this.time-e.start < e.duration);
  }

  updateFlares(dt,input) {
    this.flares=this.flares.filter(f=>this.time-f.born<2.1);
    if(input.flare && this.time>=this.nextFlare){
      const basis=flightBasis(this.p.yaw,this.p.pitch,this.p.roll);
      this.nextFlare=this.time+(this.stats.flareCooldown??3);
      this.sound.flareRelease();
      for(const side of [-1,1])for(const fan of [0,1,2]){
        const pos=add(add(this.p.pos,scale(basis.forward,-8)),scale(basis.right,side*3.5));
        const drift=add(scale(basis.right,side*(32+fan*14)),scale(basis.up,10-fan*11));
        this.flares.push({born:this.time,pos,velocity:add(drift,scale(basis.forward,this.p.speed*(.86-.05*fan))),trail:[pos],nextSample:this.time+.05});
      }
    }
    for(const f of this.flares){
      f.velocity=scale(f.velocity,Math.exp(-dt*.56));f.velocity[1]-=20*dt;
      f.pos=add(f.pos,scale(f.velocity,dt));
      if(this.time>=f.nextSample){f.nextSample=this.time+.05;f.trail.push(f.pos);if(f.trail.length>14)f.trail.shift();}
    }
  }

  fly(dt,input) {
    const p = this.p;
    const turn = clamp(input.turn || 0,-1,1);
    const pitch = clamp(input.pitch || 0,-1,1);
    const turnPower=1.74-p.boost*(this.stats.boostPenalty??.30)+.24*(input.brake||0);
    p.turnRate = toward(p.turnRate,turn*this.stats.turn*turnPower,this.stats.response??15,dt);
    p.yaw = angle(p.yaw + p.turnRate*dt);
    p.bank = toward(p.bank, -turn*1.14, turn ? 13 : 7, dt);
    const roll = Math.sign(input.roll || 0);
    if (roll && !this.rollHeld && this.time-this.rollStart>.78) {
      this.rollStart = this.time;
      this.rollSide = roll;
      if (this.stats.rollKick && input.boost && !input.brake) this.rollKickUntil=this.time+.55;
    }
    this.rollHeld = Boolean(roll);
    const spin = clamp((this.time-this.rollStart)/.61,0,1);
    p.roll = p.bank + this.rollSide*2*Math.PI*spin*spin*(3-2*spin);
    p.boost = toward(p.boost, input.brake?0:Number(input.boost||0), input.boost ? (this.stats.spool??5.6) : 3.5, dt);
    const forward = direction(p.yaw,p.pitch);
    let clearance = Infinity;
    for (const seconds of [.2,.45,.75]) {
      const ahead = add(p.pos,scale(forward,p.speed*seconds));
      clearance = Math.min(clearance,ahead[1]-this.surface(ahead[0],ahead[2]));
    }
    this.groundWarning = clearance < 28;
    if (this.groundWarning && this.time >= this.groundAlarm) {
      this.sound.gpwsWarning();
      this.groundAlarm = this.time + .65;
    }
    const trim = !pitch && clearance<15 && Math.abs(p.pitch)<.45 ? clamp((15-clearance)*.05,0,.85) : 0;
    p.pitchRate=toward(p.pitchRate,pitch*this.stats.turn*(1.73-p.boost*.14)+trim,pitch?15:19,dt);
    p.pitch=angle(p.pitch+p.pitchRate*dt);
    // Thin air bleeds thrust during a climb while keeping the controls free.
    const climb=Math.sin(p.pitch);
    const thinAir=clamp((p.pos[1]-440)/450,0,1)*Math.max(0,climb);
    const response=(input.boost||input.brake?3.8:2.2)*(this.stats.acceleration??1);
    p.speed=toward(p.speed,clamp(this.stats.speed*(CRUISE_SPEED+BOOST_SPEED*p.boost)+(this.time<this.rollKickUntil && input.boost && !input.brake?this.stats.rollKick:0)-climb*65-thinAir*78-195*(input.brake||0),74,TOP_SPEED),response,dt);
    p.pos = add(p.pos,scale(direction(p.yaw,p.pitch),p.speed*dt));
    const ground = this.surface(p.pos[0],p.pos[2]);
    if (p.pos[1] < ground+4) {
      const impact = -Math.sin(p.pitch)*p.speed;
      if (impact > 70) this.damage(100, 'Terrain impact', true);
      else {
        p.pos[1] = ground+7;
        p.pitch = Math.cos(p.pitch)>=0?.15:Math.PI-.15;
        p.pitchRate=0;
        this.damage(24,'Airframe lost');
      }
    }
  }

  acquire(dt) {
    const p = this.p;
    const f = direction(p.yaw,p.pitch);
    let best = null, quality = 0;
    for (const e of this.enemies) {
      const delta = sub(e.pos,p.pos);
      const d = length(delta);
      const alignment = dot(f,unit(delta));
      const q = alignment - d*.00016;
      if (d < 880 && alignment > .938 && q > quality && this.visibleLine(p.pos,e.pos)) {
        best = e;
        quality = q;
      }
    }
    if (this.stats.trackMemory && this.loadout.missiles) {
      if (best && best===this.lock && this.lockTime>=LOCK_DELAY) this.trackUntil=this.time+this.stats.trackMemory;
      else if (!best && this.lock?.hp>0 && this.time<this.trackUntil && length(sub(this.lock.pos,p.pos))<880 && this.visibleLine(p.pos,this.lock.pos)) best=this.lock;
      if (best!==this.lock) this.trackUntil=0;
    }
    if(!this.loadout.missiles)best=null;
    const hadLock = best === this.lock && this.lockTime >= LOCK_DELAY;
    this.lockTime = best && best === this.lock ? this.lockTime+dt*(this.stats.lockRate??1) : 0;
    this.lock = best;
    if (!hadLock && this.lockTime >= LOCK_DELAY) this.sound.lockPing(true);
  }

  weapons(input) {
    const p = this.p;
    const f = direction(p.yaw,p.pitch);
    if (input.fire && this.time >= this.nextGun) {
      const gun=this.loadout.gun;
      this.nextGun=this.time+(gun==='heavy'?.32:gun==='spread'?.26:.105);
      this.lastGun = this.time;
      this.shake = Math.min(.42,this.shake+.15);
      const target = this.lock;
      const delta = target && sub(target.pos,p.pos);
      const aim = target && length(delta)<460 && dot(f,unit(delta))>.982 ? unit(delta) : f;
      const side=flightBasis(p.yaw,p.pitch,p.roll).right;
      for(const offset of (gun==='spread'?[-.062,0,.062]:[0])){
        this.shoot('gun',add(p.pos,scale(aim,9)),unit(add(aim,scale(side,offset))),p.speed+780,.68,gun==='heavy'?40:gun==='spread'?10:13);
      }
      this.sound.shoot(gun==='heavy'?'cannon':gun==='spread'?'scatter':'mg');
    }
    if (this.loadout.missiles && input.missile && !this.missileHeld && this.time >= this.nextMissile) {
      this.nextMissile = this.time+ORDNANCE.MISSILE_CD;
      this.launches++;
      this.shake = Math.max(this.shake,.44);
      this.shoot('missile',add(p.pos,scale(f,10)),f,p.speed+280,3.4,65,this.lockTime>=LOCK_DELAY ? this.lock : null);
      this.sound.missileLaunch();
    }
    this.missileHeld = Boolean(input.missile);
    if (this.loadout.bombs && input.bomb) {
      if (this.bombSince===null) {
        this.bombSince=this.time;
        this.bombRipple=0;
        if (this.time>=this.nextBomb) this.dropBomb(ORDNANCE.BOMB_TAP_CD);
      } else if (this.bombRipple>0 && this.bombRipple<=ORDNANCE.BOMB_SALVO &&
                 this.time>=this.nextBomb && this.time-this.bombSince>=ORDNANCE.BOMB_HOLD_T) {
        this.dropBomb(ORDNANCE.BOMB_RIPPLE_T);
      }
    } else this.bombSince=null;
  }

  dropBomb(cooldown) {
    const p=this.p,basis=flightBasis(p.yaw,p.pitch,p.roll);
    const velocity=add(scale(basis.forward,p.speed),[0,-11,0]);
    const rails=this.stats.pairedBombs?[-1,1]:[this.bombRipple%2?1:-1];
    for(const rail of rails){
      const pos=add(add(p.pos,scale(basis.right,rail*3)),[0,-3,0]);
      const release=add(velocity,scale(basis.right,this.stats.pairedBombs?rail*12:0));
      this.shots.push({kind:'bomb',pos,velocity:release,dir:unit(release),life:9,born:this.time});
    }
    this.bombRipple++;
    this.nextBomb=this.time+cooldown;
    this.sound.bombDrop();
  }

  shoot(kind,pos,dir,speed,life,damage,target = null) {
    const shot={kind,pos,dir,speed,life,damage,target,born:this.time};
    if(kind==='missile'||kind==='seeker'){shot.trail=[pos];shot.nextTrail=this.time+.05;}
    this.shots.push(shot);
  }

  director() {
    if(this.front && (Math.abs(this.p.pos[0]-fieldCenter)>(field.right-field.left)/2+120 || Math.abs(this.p.pos[2]-centerLine)>(field.south-field.north)/2+90)) return;
    if (this.time < this.nextWave || (this.mission && Math.hypot(this.p.pos[0]-2060,this.p.pos[2]-1850)>1250)) return;
    this.nextWave = this.time + Math.max(3.2,9.6-this.tier*.59);
    if (this.enemies.length>=MAX_ENEMIES || this.enemies.filter(e=>isAir(e.type)).length>=Math.min(9,2+this.tier)) return;
    const p=this.p;
    const heading=p.yaw+(Math.cos(p.pitch)<0?Math.PI:0)+(this.random()-.5)*2.9;
    const [x,,z]=add(p.pos,scale(direction(heading,0),530+this.random()*235));
    const ground=this.surface(x,z);
    if (ground<WATER+.05 && this.tier>=3 && this.random()<.33 &&
        this.enemies.filter(e=>isShip(e.type)).length<3) {
      this.spawn(this.tier>=5?'destroyer':'flak',x,z);
      return;
    }
    const type=this.tier>=2 && this.random()<.44?'chopper':'jet';
    const altitude=type==='chopper'?ground+64:Math.min(p.pos[1]+30,Math.max(ground+90,650));
    this.spawn(type,x,z,Math.max(ground+45,altitude));
  }

  updateEnemy(e,dt) {
    if (e.hp<=0 || ['rover','infantry','tank'].includes(e.type)) return;
    const p=this.p;
    const delta=sub(p.pos,e.pos);
    const distance=length(delta);
    if (e.type==='radar') {
      if (this.time>=e.actionAt && distance<990 && this.enemies.length<MAX_ENEMIES &&
          this.enemies.filter(unit=>isAir(unit.type)).length<Math.min(10,3+this.tier)) {
        const x=e.pos[0]+138,z=e.pos[2]-110;
        this.spawn('jet',x,z,Math.max(this.surface(x,z)+58,Math.min(p.pos[1]+26,650)));
        if (this.tier>=3 && this.enemies.length<MAX_ENEMIES) this.spawn('chopper',x-210,z+70,this.surface(x-210,z+70)+61);
        e.actionAt=this.time+Math.max(7,14-this.tier*.55);
        this.announce('Radar has called in reinforcements');
      }
      return;
    }
    if (isAir(e.type)) this.flyEnemy(e,dt,delta,distance);
    if (isShip(e.type)) this.sail(e,dt);
    e.aimYaw=yawOf(delta);

    const range={ artillery:650,destroyer:600,flak:460,jet:445,chopper:385 }[e.type];
    const forward=direction(e.yaw,e.pitch);
    const aligned=!isAir(e.type) || dot(forward,unit(delta))>(e.type==='jet'?.84:.77);
    const breakingOff=e.type==='jet' && e.breakUntil>this.time;
    const visible=!breakingOff && aligned && distance<range && this.visibleLine(e.pos,p.pos);
    // The coastal guns can lob over intervening ridges.
    const canShoot=e.type==='artillery'?distance<range && delta[1]<345:visible;
    if (e.warningAt!==null) {
      if (this.time<e.warningAt) return;
      e.warningAt=null;
      if (canShoot) this.enemySalvo(e,distance);
      e.actionAt=this.time+Math.max(1.2,(e.type==='artillery'?4.1:e.type==='destroyer'?3.6:2.75)-this.tier*.13);
    } else if (this.time>=e.actionAt && canShoot) {
      e.warningAt=this.time+WARNING_TIME[e.type];
      this.sound.incomingTick(.55);
    }
  }

  flyEnemy(e,dt,delta,distance) {
    const heli=e.type==='chopper',p=this.p;
    let goal=add(delta,scale(direction(p.yaw,p.pitch),p.speed*clamp(distance/(heli?460:560),.12,.85)));
    const pass=!heli && (this.time<e.breakUntil || distance<84);
    if (!heli && distance<84 && this.time>=e.breakUntil) e.breakUntil=this.time+1.12;
    if (pass) goal=direction(e.yaw+e.side*.8,.20);
    else if (distance>210 && e.flanker) {
      const offset=direction(p.yaw+e.side*Math.PI/2,0);
      goal=add(goal,scale(offset,Math.min(225,(distance-210)*.65)));
    }
    const rate=heli?2.0:Math.min(2.15,1.25+this.tier*.10);
    const turn=clamp(angle(yawOf(goal)-e.yaw)*2.3,-rate,rate);
    e.yaw=angle(e.yaw+turn*dt);
    e.roll=toward(e.roll,-turn*(heli?.18:.41),5,dt);
    const [x,y,z]=e.pos;
    const ground=this.surface(x,z);
    const reference=heli?Math.min(ground+145,p.pos[1]-12):p.pos[1]+(pass?55:8);
    const ahead=add(e.pos,scale(direction(e.yaw,0),heli?54:140));
    const ridge=this.surface(ahead[0],ahead[2]);
    const targetY=Math.max(ground+(heli?60:37),ridge+32,reference+(e.flanker?42:0));
    e.pitch=toward(e.pitch,clamp((targetY-y)/(heli?104:145),-.54,.54),heli?4:3,dt);
    const speed=heli ? clamp((distance-125)*.78,-36,105+this.tier*4)
      : Math.min(262,135+this.tier*10+clamp((distance-180)*.13,-32,38));
    const horizontal=scale(direction(e.yaw,0),speed);
    if(heli){
      const strafe=e.side*Math.sin(this.time*.71+e.phase)*clamp((260-distance)/120,0,1);
      const lateral=direction(e.yaw+Math.PI/2,0);
      horizontal[0]+=lateral[0]*strafe*34;
      horizontal[2]+=lateral[2]*strafe*34;
      e.roll=toward(e.roll,-turn*.18-strafe*.22,7,dt);
    }
    const vertical=heli?clamp((targetY-y)*1.2,-45,50):Math.sin(e.pitch)*speed;
    e.pos=add(e.pos,[horizontal[0]*dt,vertical*dt,horizontal[2]*dt]);
    e.pos[1]=Math.max(e.pos[1],this.surface(e.pos[0],e.pos[2])+(heli?30:18));
    if(e.hp<TYPES[e.type].hp*.55 && this.time>=(e.nextSmoke??0)){
      e.nextSmoke=this.time+.095;
      const trail=e.smoke??(e.smoke=[]);
      trail.push({p:e.pos,t:this.time});
      if(trail.length>9)trail.shift();
    }
  }

  sail(e,dt) {
    const [x,z]=e.home;
    const t=e.phase+this.time*.125;
    const desired=[x+Math.cos(t)*87,e.pos[1],z+Math.sin(t)*87];
    const target=sub(desired,e.pos);
    const turn=angle(yawOf(target)-e.yaw);
    e.yaw=angle(e.yaw+clamp(turn,-1.3*dt,1.3*dt));
    const speed=(e.type==='destroyer'?15:26)*clamp(1-Math.abs(turn)*.26,.25,1);
    const next=add(e.pos,scale(direction(e.yaw,0),speed*dt));
    if (this.surface(next[0],next[2])>WATER+.03 || length(target)<2) return;
    e.pos=next;
  }

  enemySalvo(e,distance) {
    const p=this.p;
    const v=scale(direction(p.yaw,p.pitch),p.speed);
    const muzzle=add(e.pos,[0,e.type==='artillery'?6:2,0]);
    const damage=10+Math.min(this.tier*2,20);
    const heavy=e.type==='artillery' || e.type==='destroyer';
    this.sound.enemyFire(heavy,distance);
    e.salvoAt=this.time;
    if ((e.type==='artillery'||e.type==='jet') && this.tier>=2 && distance>125 && this.time>=(e.nextSeeker??0)){
      e.nextSeeker=this.time+13;
      this.shoot('seeker',muzzle,aimAt(muzzle,p.pos),Math.min(620,p.speed+105),3,21,p);
      this.announce('Missile inbound · release flares');
      return;
    }
    if (heavy) {
      const flight=clamp(distance/(e.type==='destroyer'?385:315),.85,1.95);
      const lead=add(p.pos,scale(v,flight*.89));
      const shellVelocity=scale(sub(lead,muzzle),1/flight);
      shellVelocity[1]+=BOMB_GRAVITY*flight*.5;
      this.shots.push({kind:'shell',pos:muzzle,velocity:shellVelocity,dir:unit(shellVelocity),life:flight,damage:damage+12,born:this.time});
      this.burst(muzzle,5);
      return;
    }
    const aim=add(p.pos,scale(v,distance/475*(.66+this.tier*.021)));
    const forward=aimAt(muzzle,aim);
    const count=e.type==='chopper'?3:e.type==='flak'?2:1;
    for (let i=0;i<count;i++) {
      const spread=(i-(count-1)*.5)*(e.type==='flak'?.075:.034);
      const dir=unit(add(forward,scale(flightBasis(yawOf(forward),0).right,spread)));
      this.shoot('hostile',muzzle,dir,475,1.6,damage);
    }
    this.burst(muzzle,4);
  }

  updateShots(dt) {
    for (const s of this.shots) {
      s.life-=dt;
      const decoys=s.target===this.p?this.flares:s.target?.decoys;
      if((s.kind==='seeker' || s.kind==='missile') && decoys?.length && length(sub(s.pos,s.target.pos))<480){
        const defender=s.target;
        s.target=decoys[0];
        s.diverted=true;
        defender.countered?.(s.target.born);
        if(defender===this.p && this.lastDiversion!==s.target.born){
          this.lastDiversion=s.target.born;
          this.sound.flareBreak?.();
          if(this.stats.flareRepair) this.p.hp=Math.min(100,this.p.hp+this.stats.flareRepair);
          this.announce(this.stats.flareRepair?'Flare decoy · repair pulse':'Flare decoy · lock broken');
        }
      }
      if(s.diverted && length(sub(s.pos,s.target.pos))<18){
        this.burst(s.pos,14);s.life=0;continue;
      }
      if (s.target?.hp>0 || s.diverted) {
        const desired=aimAt(s.pos,s.target.pos);
        s.dir=unit(s.dir.map((v,i)=>toward(v,desired[i],4.6,dt)));
      }
      if (s.velocity) {
        s.velocity[1]-=BOMB_GRAVITY*dt;
        s.dir=unit(s.velocity);
      }
      const motion=s.velocity || scale(s.dir,s.speed);
      const maxRange=SHOT_RANGE[s.kind];
      const travel=length(motion)*dt;
      s.traveled=(s.traveled||0)+travel;
      if(maxRange && (s.traveled>maxRange || s.life<=0)){s.life=0;continue;}
      const next=add(s.pos,scale(motion,dt));
      const hostile=s.kind==='hostile' || s.kind==='shell' || s.kind==='seeker';
      const convoy=this.front?.push.convoy ?? [];
      const targets=s.diverted?[]:hostile?[this.p,...convoy]:this.enemies;
      const segment=sub(next,s.pos);
      const ground=this.surface(next[0],next[2]);
      if (next[1]<=ground || !this.visibleLine(s.pos,next)) {
        if (s.kind==='missile' || s.kind==='shell' || s.kind==='bomb') {
          this.detonate(s,[next[0],Math.max(ground,next[1]),next[2]]);
        }
        s.life=0;
        continue;
      }
      for (const e of targets) {
        const t=clamp(dot(sub(e.pos,s.pos),segment)/Math.max(.001,dot(segment,segment)),0,1);
        const closest=add(s.pos,scale(segment,t));
        if (e.hp<=0 || length(sub(e.pos,closest))>(hostile?10:TYPES[e.type].radius)) continue;
        if (s.kind==='shell' || s.kind==='bomb') this.detonate(s,closest);
        else if (e.friendly) e.hp-=s.damage;
        else if (hostile) this.damage(s.damage,'Airframe lost');
        else this.hit(e,s.damage);
        s.life=0;
        break;
      }
      if (s.kind==='shell' && s.life<=0 && s.fuse!==false) this.detonate(s,next);
      if (s.kind==='bomb' && s.life<=0 && s.fuse!==false) this.detonate(s,next);
      s.pos=next;
      if(s.trail && this.time>=s.nextTrail){
        s.nextTrail=this.time+.05;
        s.trail.push(next);
        if(s.trail.length>12)s.trail.shift();
      }
    }
    this.shots=this.shots.filter(s=>s.life>0);
  }

  detonate(shot,pos) {
    shot.fuse=false;
    this.burst(pos,shot.kind==='bomb'?42:28);
    if (shot.kind==='shell') {
      const d=length(sub(this.p.pos,pos));
      if (d<64 && this.visibleLine(pos,this.p.pos)) this.damage(Math.round(shot.damage*(1-d/90)),'Airframe lost');
      for(const rover of this.front?.push.convoy ?? []){
        const range=length(sub(rover.pos,pos));
        if(range<55 && this.visibleLine(pos,rover.pos)) rover.hp-=Math.round(shot.damage*(1-range/75));
      }
    } else if (shot.kind==='bomb') {
      for (const e of this.enemies) {
        const d=length(sub(e.pos,pos));
        if (e.hp>0 && d<57) this.hit(e,Math.round(117*(1-d/80)));
      }
    }
  }

  hit(e,damage) {
    if(this.duelHit) return this.duelHit(e,damage);
    e.hp -= damage;
    this.lastHit = this.time;
    this.sound.hitmarker(e.hp <= 0);
    if (e.hp > 0) {
      if(e.type==='jet' && this.time>=(e.nextBreak??0)){
        e.breakUntil=this.time+.95;
        e.nextBreak=this.time+3.5;
        e.warningAt=null;
      }
      this.burst(e.pos,5,true);
      return;
    }
    this.burst(e.pos,32);
    this.lastKill = this.time;
    const distance = length(sub(e.pos,this.p.pos));
    this.shake = Math.max(this.shake, .65/(1+distance/220));
    const altitude = this.p.pos[1]-this.surface(this.p.pos[0],this.p.pos[2]);
    const low = altitude < COMBAT.LOW_ALT;
    const close = length(sub(e.pos,this.p.pos)) < COMBAT.CLOSE_RANGE;
    this.chain++;
    this.bestChain=Math.max(this.bestChain,this.chain);
    this.sound.chainCue?.(this.chain);
    this.chainUntil = this.time+CHAIN_WINDOW;
    this.mult = Math.min(8, 1 + Math.floor((this.chain-1)/3));
    const points = Math.round(TYPES[e.type].value*this.mult*(1+(low ? .25 : 0)+(close ? .25 : 0)));
    this.score += points;
    this.kills++;
    const site=this.sites.get(e.site);
    if (site && --site.remaining===0) {
      this.score+=300;
      this.announce(site.name+' secured · +300');
      return;
    }
    this.announce('+'+points+(low ? ' · LOW' : '')+(close ? ' · CLOSE' : ''));
  }

  burst(pos,size,hitSpark=false) {
    this.effects.push({ pos: pos.slice(), start: this.time, duration: size > 12 ? 2.6 : .24, size,
      hitSpark, water: this.surface(pos[0],pos[2])<54 && pos[1]<68 });
    if (size > 12) this.sound.explode(size/24, length(sub(this.p.pos,pos)));
  }

  damage(n,reason,force = false) {
    if (this.over || (!force && this.time < this.invulnerable)) return;
    this.p.hp = Math.max(0,this.p.hp-(force?n:n*this.stats.armor));
    this.invulnerable = this.time+COMBAT.HULL_INV;
    this.lastDamage = this.time;
    this.repairing=false;
    this.shake = Math.max(this.shake,.9);
    this.sound.hullHit(Math.min(1,n/30));
    if (this.p.hp === 0) {
      this.over = reason;
      this.burst(this.p.pos,44);
      this.sound.engine(false,0,0,0,0);
    }
  }
}

