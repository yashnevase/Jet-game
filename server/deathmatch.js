import { Sortie, STEP, REPAIR_DELAY } from '../src/sortie/simulation.js';
import { aircraft, defaults } from '../src/sortie/options.js';
import { surface } from '../src/sortie/world.js';
import { ARENA, ROUND_SECONDS, SCORE_LIMIT, outsideArena, cleanInput } from '../src/online/protocol.js';

const silent = new Proxy({}, { get: () => () => {} });
const round = n => Number(n.toFixed(3));
const vec = v => v.map(round);

export class Deathmatch {
  constructor() {
    this.players=new Map();
    this.state='lobby';
    this.time=0;
    this.serial=0;
    this.events=[];
  }

  add(id,name,plane) {
    const pilot={id,name,plane,connected:true,kills:0,deaths:0,seq:0,input:{},inputAt:0,life:0};
    this.players.set(id,pilot);
    return pilot;
  }

  start() {
    this.state='playing';
    this.time=0;
    this.winner=null;
    this.events=[];
    const pilots=[...this.players.values()];
    pilots.forEach((pilot,index)=>{
      Object.assign(pilot,{kills:0,deaths:0,input:{},inputAt:0,seq:0});
      this.spawn(pilot,index,pilots.length);
    });
  }

  spawn(pilot,index,total) {
    const sim=new Sortie(silent);
    sim.loadout={...defaults,plane:pilot.plane,bombs:false};
    sim.reset();
    sim.enemies=[];
    sim.sites.clear();
    sim.time=this.time;
    sim.duelHit=(target,damage)=>this.hit(pilot,target,damage);
    const theta=index/Math.max(total,2)*Math.PI*2 + pilot.life*.91;
    const x=ARENA.x+Math.sin(theta)*630,z=ARENA.z-Math.cos(theta)*630;
    sim.p.pos=[x,Math.max(surface(x,z)+110,245),z];
    sim.p.yaw=theta+Math.PI;
    pilot.spawnGuard=this.time+1.7;
    sim.invulnerable=pilot.spawnGuard;
    pilot.sim=sim;
    pilot.life++;
    pilot.target={type:'jet', warningAt:null, onlineId:pilot.id, name:pilot.name};
    pilot.target.countered=born=>{
      if(sim.lastDiversion===born)return;
      sim.lastDiversion=born;
      if(sim.stats.flareRepair)sim.p.hp=Math.min(100,sim.p.hp+sim.stats.flareRepair);
      this.event('decoy',pilot.id);
    };
    pilot.pending=null;
    pilot.respawnAt=0;
    pilot.outAt=null;
  }

  input(pilot, seq, input, taps) {
    if (!Number.isSafeInteger(seq) || seq<=pilot.seq) return;
    pilot.seq=seq;
    pilot.input=cleanInput(input);
    pilot.pending={...pilot.pending};
    for(const action of ['missile','flare']){
      if(taps?.[action]===true) pilot.pending[action]=true;
    }
    if(taps?.roll===-1 || taps?.roll===1)pilot.pending.roll=taps.roll;
    if(taps?.fire===true)pilot.pending.fire=true;
    pilot.inputAt=this.time;
  }

  hit(shooter,target,damage) {
    const victim=this.players.get(target.onlineId);
    if(!victim || victim.target!==target || victim.sim.p.hp<=0)return;
    const sim=victim.sim, hp=sim.p.hp;
    sim.damage(damage,'Shot down');
    target.hp=sim.p.hp;
    if(sim.p.hp===hp)return;
    shooter.sim.lastHit=this.time;
    this.event('hit',shooter.id,victim.id);
    if(sim.p.hp===0){
      shooter.sim.lastKill=this.time;
      shooter.kills++;
      this.kill(victim,shooter);
    }
  }

  kill(victim,shooter) {
    victim.deaths++;
    victim.respawnAt=this.time+2.8;
    this.event('down',shooter?.id??null,victim.id,victim.sim.p.pos);
    if(shooter && shooter.kills>=SCORE_LIMIT) this.finish(shooter.id);
  }

  event(kind,source,target,pos) {
    this.events.push([++this.serial,this.time,kind,source,target,pos&&vec(pos)]);
  }

  finish(winner) {
    this.state='finished';
    this.winner=winner;
  }

  step() {
    if (this.state!=='playing')return;
    this.time+=STEP;
    const pilots=[...this.players.values()];
    for(let index=0;index<pilots.length;index++){
      const pilot=pilots[index];
      if(pilot.respawnAt && this.time>=pilot.respawnAt)this.spawn(pilot,index,pilots.length);
      const sim=pilot.sim;
      if(sim.p.hp<=0) continue;
      const input=this.time-pilot.inputAt<.32?{...pilot.input,...pilot.pending}:{};
      pilot.pending=null;
      sim.time=this.time;
      sim.effects=[];
      const before=sim.nextFlare;
      sim.fly(STEP,input);
      if(outsideArena(sim.p.pos)){
        pilot.outAt??=this.time;
        if(this.time-pilot.outAt>6)sim.damage(100,'Left the arena',true);
      }else pilot.outAt=null;
      if(sim.p.hp<=0){this.kill(pilot,null);continue;}
      if(this.time-sim.lastDamage>=REPAIR_DELAY+2.25)sim.p.hp=Math.min(100,sim.p.hp+STEP*5);
      sim.updateFlares(STEP,input);
      if(sim.nextFlare>before)this.event('flare',pilot.id,null,sim.p.pos);
      pilot.current=input;
    }
    for(const pilot of pilots){
      Object.assign(pilot.target,pilot.sim.p,{decoys:pilot.sim.flares});
    }
    for(const pilot of pilots){
      const sim=pilot.sim;
      if(sim.p.hp<=0)continue;
      sim.enemies=pilots.filter(other=>other!==pilot && other.sim.p.hp>0).map(other=>other.target);
      sim.acquire(STEP);
      if(this.time<pilot.spawnGuard && (pilot.current.fire || pilot.current.missile)){
        sim.invulnerable=this.time;
        pilot.spawnGuard=this.time;
      }
      const muzzle=sim.lastGun,launch=sim.launches;
      sim.weapons(pilot.current);
      if(sim.lastGun!==muzzle)this.event('gun',pilot.id);
      if(sim.launches!==launch)this.event('missile',pilot.id);
      if(sim.shots.length>36)sim.shots.splice(0,sim.shots.length-36);
      for(const shot of sim.shots) shot.netId??=++this.serial;
      sim.updateShots(STEP);
      if(this.state!=='playing')break;
    }
    this.events=this.events.filter(event=>this.time-event[1]<.85);
    if(this.state==='playing' && this.time>=ROUND_SECONDS){
      const ranks=pilots.sort((a,b)=>b.kills-a.kills || a.deaths-b.deaths);
      const [best,next]=ranks;
      this.finish(best && (!next || best.kills!==next.kills || best.deaths!==next.deaths)?best.id:null);
    }
  }

  snapshot() {
    const shots=[],flares=[];
    const players=[...this.players.values()].map(p=>{
      const s=p.sim;
      if(!s) return {id:p.id,name:p.name,plane:p.plane,connected:p.connected,k:p.kills,d:p.deaths};
      const f=s.p;
      if(this.state==='playing' || this.state==='finished') {
        if(f.hp>0) for(const shot of s.shots)shots.push([shot.netId,p.id,shot.kind,vec(shot.pos),vec(shot.dir),round(shot.born),shot.target?.onlineId??null]);
        for(const flare of s.flares)flares.push([p.id,round(flare.born),vec(flare.pos)]);
      }
      return {id:p.id,name:p.name,plane:p.plane,connected:p.connected,k:p.kills,d:p.deaths,life:p.life,seq:p.seq,
        pos:vec(f.pos),r:vec([f.yaw,f.pitch,f.roll,f.bank]),motion:vec([f.speed,f.boost,f.turnRate,f.pitchRate]),hp:Math.ceil(f.hp),
        safe:Math.max(0,round(p.spawnGuard-this.time)),out:p.outAt===null?0:Math.max(0,round(6-(this.time-p.outAt))),respawn:Math.max(0,round(p.respawnAt-this.time)),
        cd:vec([s.nextMissile,s.nextFlare]),lock:s.lock?.onlineId??null,lockTime:round(s.lockTime)};
    });
    return {type:'state', state:this.state,t:round(this.time),players,shots,flares,events:this.events,winner:this.winner};
  }
}
