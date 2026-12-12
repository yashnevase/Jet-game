import { add, angle, direction, length, scale, sub } from './world.js';
import { drive } from './groundMovement.js';
import { centerLine, fieldCenter, frontOffsets, frontSurface, middleSector, roadX, sectorDepth, sectorNames, sectorZ, siteOffsets } from './frontMap.js';

const alive=units=>units.some(unit=>unit.hp>0);
const pace={rover:55,tank:46,infantry:33};
const hull={rover:65,tank:115,infantry:38,artillery:155,bunker:124,radar:65};
const range={rover:170,tank:228,infantry:124};
const power={rover:10,tank:14,infantry:6};
const label=['WEST OUTPOST','COMMAND POST','EAST OUTPOST'];

function ground(base,dx=0,dz=0,lift=2.4){
  const x=base[0]+dx,z=base[2]+dz;
  return [x,frontSurface(x,z)+lift,z];
}

function makeDefense(g,point,team) {
  const from=team==='harbor'?1:-1;
  for(const site of point.sites){
    const layout=[['bunker',-76,112],['artillery',87,47],['tank',8,-105]];
    if(site.index===1)layout.push(['radar',-13,18]);
    site.units=layout.map(([type,dx,dz])=>{
      const lift=type==='tank'?2.4:type==='bunker'?4:11;
      return {type,pos:ground(site.pos,dx,dz*from,lift),hp:hull[type],team,friendly:team==='harbor',fort:true,siteName:label[site.index],
        point,siteIndex:site.index,warningAt:null,aimYaw:team==='harbor'?0:Math.PI,actionAt:Infinity,yaw:team==='harbor'?0:Math.PI,pitch:0,roll:0,phase:0};
    });
  }
}

function defenses(point){return point.sites.flatMap(site=>site.units);}

const waveLayouts=[
  [['tank',-55,154],['rover',54,125],['infantry',3,94]],
  [['tank',49,146],['infantry',-52,114],['infantry',-8,85]],
];

function sendWave(push,lane,team,time) {
  const friendly=team==='harbor';
  const from=friendly?lane.home:lane.attack,to=friendly?lane.attack:lane.home;
  const heading=friendly?-1:1;
  const index=lane.waves[team]++;
  const units=friendly?push.convoy:push.raiders;
  for(const [type,dx,dz] of waveLayouts[index%waveLayouts.length]){
    const start=ground(from.pos,dx,heading*dz);
    units.push({type,team,friendly,hp:hull[type],pos:[...start],lane:lane.index,
      yaw:friendly?0:Math.PI,pitch:0,roll:0,phase:index,warningAt:null,moving:false,
      target:ground(to.pos,dx*.68,-heading*24),start,
    });
  }
  lane.depart[team]=time+22;
}

function beginPush(g,front) {
  const attack=front.points[front.line+1],defend=front.points[front.line];
  const lanes=attack.sites.map((site,index)=>({
    index,attack:site,home:defend.sites[index],holds:{harbor:false,cinder:false},
    waves:{harbor:0,cinder:0},depart:{harbor:g.time+[2,0,4][index],cinder:g.time+[7,4,10][index]},
  }));
  front.push={attack,defend,lanes,defense:defenses(attack),home:defenses(defend),
    raiders:[],convoy:[],pressureAt:0,readyAt:0,postHp:114};
  sendWave(front.push,lanes[1],'harbor',g.time);
  g.announce('Clear three sites at '+attack.name+' · Cover '+defend.name);
}

export function startFront(g) {
  g.surface=frontSurface;
  g.enemies=[];
  g.sites.clear();
  g.sector='Breakwater';
  g.p.pos=[fieldCenter,285,centerLine+1950];
  g.p.yaw=0;
  g.previous=g.p;
  const points=sectorNames.map((name,index)=>{
    const z=sectorZ(index),x=roadX(z)+frontOffsets[index];
    const pos=ground([x,0,z],0,0,0);
    return {name,index,pos,captures:0,team:index<middleSector?'harbor':'cinder',
      sites:siteOffsets.map((dx,i)=>({index:i,pos:ground(pos,dx,i===1?0:(i===0?-224:226),0),units:[]}))};
  });
  points.forEach(point=>makeDefense(g,point,point.team));
  g.front={line:middleSector-1,neutral:true,points,push:null,won:false,pushes:0,losses:0,flashAt:-Infinity,air:[],airAt:0,rebuildAt:0};
  beginPush(g,g.front);
  refreshFrontTargets(g);
}

export function refreshFrontTargets(g) {
  const front=g.front;
  const staticEnemies=front.points.filter(point=>point.team==='cinder').flatMap(defenses);
  g.enemies=[...staticEnemies.filter(unit=>unit.hp>0),...front.push.raiders.filter(unit=>unit.hp>0),
    ...front.air.filter(unit=>unit.team==='cinder'&&unit.hp>0)];
}

function exchange(source,targets,time) {
  for(const unit of source){
    if(unit.hp<=0)continue;
    let target=null,closest=range[unit.type];
    for(const enemy of targets){
      if(enemy.hp<=0)continue;
      const distance=Math.hypot(unit.pos[0]-enemy.pos[0],unit.pos[2]-enemy.pos[2]);
      if(distance<closest){target=enemy;closest=distance;}
    }
    if(!target)continue;
    unit.salvoAt=time;
    unit.fireTarget=target;
    target.hp-=power[unit.type]*.62;
  }
}

function advanceColumn(units,enemy,from,to,blocked,dt) {
  let arrived=false;
  for(const unit of units){
    if(unit.hp<=0)continue;
    const staging=from.pos.map((value,index)=>value+(to.pos[index]-value)*.49);
    staging[0]+=(unit.start[0]-from.pos[0])*.95;
    if(unit.arrived){arrived ||= !blocked;continue;}
    const engaged=enemy.some(other=>other.hp>0 && Math.hypot(other.pos[0]-unit.pos[0],other.pos[2]-unit.pos[2])<98);
    unit.moving=!engaged && !drive(unit,blocked?staging:unit.target,pace[unit.type],dt,frontSurface);
    unit.arrived=!blocked && !engaged && !unit.moving;
    arrived ||= unit.arrived;
  }
  return arrived;
}

function reinforce(push,lane,team,units,time) {
  const count=units.filter(unit=>unit.hp>0 && unit.lane===lane.index).length;
  if (time<lane.depart[team] || lane.holds[team] || count>3) return;
  sendWave(push,lane,team,time);
}

function updateAir(g,dt) {
  const {front}=g;
  front.air=front.air.filter(unit=>unit.hp>0);
  if(g.time>=front.airAt){
    front.airAt=g.time+9;
    for(const team of ['harbor','cinder']){
      const base=team==='harbor'?front.push.defend:front.push.attack;
      for(let index=0;index<4;index++){
        if(front.air.some(unit=>unit.team===team&&unit.phase===index))continue;
        const type=index<2?'jet':'chopper',side=index%2===0?-1:1;
        const site=base.sites[[0,2,0,2][index]];
        const pos=ground(site.pos,side*(310+index*110),(team==='harbor'?1:-1)*(320+index*150),type==='jet'?245:95);
        front.air.push({type,team,friendly:team==='harbor',pos,hp:type==='jet'?85:95,yaw:team==='harbor'?0:Math.PI,
          pitch:0,roll:0,phase:index,warningAt:null,airSupport:true,actionAt:g.time+3+index});
      }
    }
  }
  for(const unit of front.air){
    const raid=Math.floor(g.time/24+unit.phase)%3===2;
    const pointBehind=front.points[front.line+(unit.team==='harbor'?2:-1)];
    const enemy=raid && pointBehind?defenses(pointBehind):unit.team==='harbor'?front.push.defense:front.push.home;
    const lane=(Math.floor(g.time/21)+unit.phase)%3;
    const live=enemy.filter(target=>target.hp>0);
    const sectorTargets=live.filter(target=>target.siteIndex===lane);
    const raw=sectorTargets.length?sectorTargets:live;
    const air=front.air.filter(target=>target.team!==unit.team&&target.hp>0);
    const duel=(unit.phase===1 || !raw.length) && air.length;
    const challenge=unit.team==='cinder' && unit.phase===0 && Math.floor(g.time/12)%2===1
      && length(sub(unit.pos,g.p.pos))<1000;
    const options=challenge?[g.p]:duel?air:raw;
    const victim=options.length?options[Math.floor(g.time/8+unit.phase)%options.length]:null;
    const point=unit.team==='harbor'?front.push.attack:front.push.defend;
    const waypoint=victim?.pos??point.pos;
    const delta=sub(waypoint,unit.pos);
    const distance=Math.hypot(delta[0],delta[2]);
    const heli=unit.type==='chopper';
    const pass=!heli && distance<150;
    const wanted=Math.atan2(delta[0],-delta[2])+(pass?1.05:0);
    const yawRate=Math.max(-1.3,Math.min(1.3,angle(wanted-unit.yaw)*2.2));
    unit.yaw=angle(unit.yaw+yawRate*dt);
    unit.roll=-yawRate*(heli?.2:.37);
    const speed=heli?Math.min(110,Math.max(15,distance*.28)):255;
    const ahead=add(unit.pos,scale(direction(unit.yaw,0),speed*dt));
    const predicted=add(unit.pos,scale(direction(unit.yaw,0),speed*.7));
    const groundY=Math.max(frontSurface(ahead[0],ahead[2]),frontSurface(predicted[0],predicted[2]));
    const wantY=Math.max(groundY+(heli?74:155),duel?waypoint[1]+12:0);
    unit.pitch=Math.max(-.29,Math.min(.29,(wantY-unit.pos[1])*.009));
    ahead[1]=Math.max(groundY+13,unit.pos[1]+unit.pitch*speed*dt);
    unit.pos=ahead;
    if(victim && distance<530 && distance>95 && g.time>=unit.actionAt && Math.abs(angle(wanted-unit.yaw))<.36 && g.visibleLine(unit.pos,victim.pos)){
      unit.actionAt=g.time+(heli?4.1:3.3);
      unit.salvoAt=g.time;
      unit.fireTarget=victim;
      if(victim===g.p)g.damage(18,'Airframe lost');
      else victim.hp-=duel?18:heli?20:26;
      if(victim!==g.p && victim.hp<=0)g.burst(victim.pos,victim.fort?26:19);
    }
  }
}

function rebuild(g) {
  const front=g.front;
  if(g.time<front.rebuildAt)return;
  front.rebuildAt=g.time+6;
  const rear=front.points.slice(0,front.line).reverse();
  for(const point of rear){
    const broken=defenses(point).find(unit=>unit.hp<hull[unit.type]);
    if(!broken)continue;
    const base=front.points[Math.max(0,point.index-1)];
    if(!front.repair)front.repair={type:'rover',friendly:true,pos:ground(base.pos,0,-115),yaw:0,pitch:0,roll:0,hp:65,moving:true,target:broken};
    return;
  }
}

function artillerySupport(g,push){
  // Ground batteries fight over the approach. Fixed posts fall to air strikes.
  for(const [posts,targets] of [[push.home,push.raiders],[push.defense,push.convoy]]){
    for(const post of posts){
      if(post.type!=='artillery'||post.hp<=0)continue;
      const target=targets.find(unit=>unit.hp>0 && unit.lane===post.siteIndex && length(sub(unit.pos,post.pos))<1080);
      if(!target || g.time<(post.nextShell??0))continue;
      post.nextShell=g.time+7+post.siteIndex*.55;
      post.salvoAt=g.time;
      post.fireTarget=target;
      post.aimYaw=Math.atan2(target.pos[0]-post.pos[0],post.pos[2]-target.pos[2]);
      target.hp-=14;
      g.burst(target.pos,6);
      if(target.hp<=0)g.burst(target.pos,19);
    }
  }
}

export function updateFront(g,dt) {
  const front=g.front,push=front.push;
  updateAir(g,dt);
  rebuild(g);
  if(front.repair){
    const truck=front.repair;
    if(truck.target.point.team!=='harbor')front.repair=null;
    else if(drive(truck,truck.target.pos,64,dt,frontSurface)){
      truck.target.hp=hull[truck.target.type];
      g.announce('Engineers rebuilt '+truck.target.point.name);
      front.repair=null;
    }
  }
  push.convoy=push.convoy.filter(unit=>unit.hp>0);
  push.raiders=push.raiders.filter(unit=>unit.hp>0);
  for(const lane of push.lanes){
    reinforce(push,lane,'harbor',push.convoy,g.time);
    reinforce(push,lane,'cinder',push.raiders,g.time);
  }
  if(g.time>=push.pressureAt){
    push.pressureAt=g.time+.9;
    exchange(push.convoy,push.raiders,g.time);
    exchange(push.raiders,push.convoy,g.time);
    artillerySupport(g,push);
  }
  push.postHp=Math.ceil(114*push.home.filter(unit=>unit.hp>0).length/push.home.length);
  for(const lane of push.lanes){
    const friendly=push.convoy.filter(unit=>unit.lane===lane.index);
    const hostile=push.raiders.filter(unit=>unit.lane===lane.index);
    lane.holds.harbor=advanceColumn(friendly,hostile,lane.home,lane.attack,alive(lane.attack.units),dt);
    lane.holds.cinder=advanceColumn(hostile,friendly,lane.attack,lane.home,alive(lane.home.units),dt);
  }
  if(push.lanes.every(lane=>lane.holds.harbor))return shiftFront(g,1);
  if(push.lanes.every(lane=>lane.holds.cinder)){
    push.readyAt ||= g.time+4;
    if(g.time>=push.readyAt)return shiftFront(g,-1);
  }else push.readyAt=0;
  refreshFrontTargets(g);
}

function shiftFront(g,side) {
  const front=g.front;
  const taken=side>0?front.push.attack:front.push.defend;
  taken.team=side>0?'harbor':'cinder';
  makeDefense(g,taken,taken.team);
  front.neutral=false;
  front.line+=side;
  front.flashAt=g.time;
  if(side>0){
    front.pushes++;
    taken.captures++;
    g.score+=350;
  }else front.losses++;
  if(front.line===front.points.length-1 || front.line<0){
    front.won=front.line===front.points.length-1;
    g.over=front.won?'Cinder HQ captured':'Harbor HQ lost';
    return;
  }
  beginPush(g,front);
  refreshFrontTargets(g);
}
