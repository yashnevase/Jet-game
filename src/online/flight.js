import { audio } from '../game/audio.js';
import { aircraft } from '../sortie/options.js';
import { angle, length, mix, sub } from '../sortie/world.js';
import { outsideArena, cleanInput, ROUND_SECONDS } from './protocol.js';

const blendPose=(a,b,t)=>({
  pos:b.pos.map((n,i)=>mix(a.pos[i],n,t)),
  yaw:a.r[0]+angle(b.r[0]-a.r[0])*t,
  pitch:a.r[1]+angle(b.r[1]-a.r[1])*t,
  roll:a.r[2]+angle(b.r[2]-a.r[2])*t,
  bank:mix(a.r[3],b.r[3],t),
  speed:b.motion[0],boost:mix(a.motion[1],b.motion[1],t),
  turnRate:b.motion[2],pitchRate:b.motion[3],
  hp:b.hp,plane:b.plane,
});

export class OnlineFlight {
  constructor(socket,id) {
    this.socket=socket;
    this.id=id;
    this.seq=0;
    this.frames=[];
    this.lastSend=0;
    this.lastEvent=0;
    this.trails=new Map();
    this.pending={};
    this.held={};
  }

  receive(packet) {
    if(packet.state!=='playing')return;
    if(this.frames.at(-1)?.t>packet.t){
      this.frames=[];
      this.life=null;
      this.trails.clear();
      this.pending={};
      this.held={};
    }
    const now=performance.now();
    const latest=this.frames.at(-1);
    if(latest?.t===packet.t)return;
    this.seq=Math.max(this.seq,packet.players.find(p=>p.id===this.id)?.seq??0);
    this.frames.push({...packet,at:now});
    if(this.frames.length>8)this.frames.shift();
    const keep=new Set();
    for(const [id,,,pos] of packet.shots) {
      let points=this.trails.get(id);
      if(!points){points=[];this.trails.set(id,points);}
      points.push(pos);
      if(points.length>8)points.shift();
      keep.add(id);
    }
    for(const id of this.trails.keys())if(!keep.has(id))this.trails.delete(id);
  }

  sendInput(input) {
    for(const action of ['fire','roll','missile','flare']){
      if(input[action] && input[action]!==this.held[action])this.pending[action]=input[action];
    }
    this.held=input;
    const now=performance.now();
    if(now-this.lastSend<31 || this.socket.readyState!==WebSocket.OPEN || this.socket.bufferedAmount>4096)return;
    this.socket.send(JSON.stringify({type:'input',seq:++this.seq,input,taps:this.pending}));
    this.pending={};
    this.lastSend=now;
  }

  frame(g,dt,input) {
    this.sendInput(input);
    const latest=this.frames.at(-1);
    const self=latest?.players.find(p=>p.id===this.id);
    if(!self?.pos)return;
    const now=performance.now();
    const since=Math.min(.12,(now-latest.at)/1000);
    const clock=latest.t+since;
    const renderTime=clock-.105;
    const index=this.frames.findIndex(f=>f.t>=renderTime);
    const right=Math.max(1,index<0?this.frames.length-1:index);
    const a=this.frames[Math.min(right-1,this.frames.length-1)];
    const b=this.frames[right]??latest;
    const t=a===b?1:Math.max(0,Math.min(1,(renderTime-a.t)/(b.t-a.t)));
    g.time=clock;
    g.online={out:outsideArena(g.p.pos),outTime:self.out,respawn:self.respawn,safe:self.safe,
      seconds:Math.max(0,ROUND_SECONDS-latest.t),roster:latest.players, id:this.id};
    g.stats=aircraft[self.plane];
    g.loadout={plane:self.plane,gun:'rapid',missiles:true,bombs:false};
    g.score=self.k;
    g.nextMissile=self.cd[0];g.nextFlare=self.cd[1];
    const serverPose=blendPose(self,self,1);
    if(this.life!==self.life || length(sub(g.p.pos,self.pos))>175){
      this.life=self.life;
      g.p=serverPose;
      g.previous=g.p;
      g.rollStart=-Infinity;
      g.rollSide=0;
      g.rollHeld=false;
      g.effects=[];
    }else {
      // Predict only motion. The server still owns HP, weapon state and impacts.
      g.p.hp=self.hp;
      g.previous={...g.p};
      if(self.hp>0){
        const oldDamage=g.damage;
        g.damage=()=>{};
        g.fly(dt,cleanInput(input));
        g.damage=oldDamage;
        const blend=1-Math.exp(-dt*4.6);
        const networkLag=Math.min(.1,.035+since);
        const lead=serverPose.speed*networkLag;
        const tolerance=34;
        const dx=Math.sin(serverPose.yaw)*Math.cos(serverPose.pitch)*lead;
        const dy=Math.sin(serverPose.pitch)*lead;
        const dz=-Math.cos(serverPose.yaw)*Math.cos(serverPose.pitch)*lead;
        const intended=[self.pos[0]+dx,self.pos[1]+dy,self.pos[2]+dz];
        const error=length(sub(intended,g.p.pos));
        if(error>tolerance)g.p.pos=g.p.pos.map((n,i)=>mix(n,intended[i],blend));
        if(Math.abs(angle(serverPose.yaw-g.p.yaw))>.21)
          g.p.yaw+=angle(serverPose.yaw-g.p.yaw)*blend;
        if(Math.abs(angle(serverPose.pitch-g.p.pitch))>.21)
          g.p.pitch+=angle(serverPose.pitch-g.p.pitch)*blend;
      }
    }
    const older=new Map(a.players.map(p=>[p.id,p]));
    g.enemies=b.players.filter(p=>p.id!==this.id && p.hp>0 && p.pos).map(p=>{
      const old=older.get(p.id);
      return {...blendPose(old?.life===p.life?old:p,p,t),type:'jet',warningAt:null,name:p.name,onlineId:p.id,protected:p.safe>0};
    });
    g.lock=g.enemies.find(p=>p.onlineId===self.lock);
    g.lockTime=self.lockTime;
    const previousShots=new Map(a.shots.map(s=>[s[0],s]));
    g.shots=b.shots.map(([id,owner,kind,pos,dir,born,target])=>{
      const previous=previousShots.get(id)?.[3];
      const shotKind=owner===this.id?kind:kind==='gun'?'hostile':'seeker';
      return {kind:shotKind,pos:previous?pos.map((n,i)=>mix(previous[i],n,t)):pos,dir,born,trail:this.trails.get(id),targetId:target};
    });
    g.incoming=g.shots.some(s=>s.kind==='seeker'&&s.targetId===this.id);
    g.flares=b.flares.map(([,born,pos])=>({born,pos,trail:[pos]}));
    g.effects=g.effects.filter(e=>clock-e.start<e.duration);
    g.shake*=Math.exp(-dt*9);
    for(const [serial,when,kind,source,target,pos] of latest.events) {
      if(serial<=this.lastEvent)continue;
      this.lastEvent=serial;
      if(clock-when>.32)continue;
      if(kind==='down'){
        g.burst(pos,32);
        const names=latest.players;
        const victim=names.find(p=>p.id===target)?.name??'Pilot';
        const winner=names.find(p=>p.id===source)?.name;
        if(source===this.id) g.lastKill=clock;
        g.announce(winner?winner+' downed '+victim:victim+' was lost');
      }else if(kind==='hit'){
        if(source===this.id){g.lastHit=clock;audio.hitmarker(false);}
        if(target===this.id){g.lastDamage=clock;g.shake=.7;audio.hullHit(.7);}
      }else if(source===this.id){
        if(kind==='gun'){g.lastGun=clock;audio.shoot('mg');}
        if(kind==='missile')audio.missileLaunch();
        if(kind==='flare')audio.flareRelease();
        if(kind==='decoy'){audio.flareBreak();g.announce('Missile diverted');}
      }
    }
  }
}
