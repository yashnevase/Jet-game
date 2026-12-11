import { add } from './world.js';
import { drive } from './capture.js';
import { centerLine, fieldCenter, frontSurface, middleSector, sectorNames, sectorZ } from './frontMap.js';

const alive = units => units.some(unit=>unit.hp>0);
export const convoyPace = 43;
const advanceSpeed = unit => unit.type==='infantry'?25:unit.type==='tank'?35:convoyPace;
const friendlyHull = {rover:65,tank:115,infantry:38};
const gunRange = {rover:116,tank:143,infantry:83};
const pressure = {rover:10,tank:14,infantry:6};

function groundPosition(base,dx,dz) {
  const x=base[0]+dx,z=base[2]+dz;
  return [x,frontSurface(x,z)+2.4,z];
}

function beginPush(g, front) {
  // Each push only fights over the neighboring strip. The HQs are end caps.
  const attack=front.points[front.line+1];
  const defend=front.points[front.line];
  const first=front.neutral;
  const hq=attack.index===0 || attack.index===front.points.length-1;
  const defense=[['artillery',-55,12],['radar',58,-36],...(hq?[['artillery',91,19]]:[])].map(([kind,dx,dz])=>
    g.spawn(kind,attack.pos[0]+dx,attack.pos[2]+dz));
  const formation=[['tank',-83,-324],['rover',82,-369],['infantry',4,-281]];
  const raiders=formation.map(([type,dx,dz])=>{
    const [x,y,z]=groundPosition(defend.pos,dx,dz);
    const unit=g.spawn(type,x,z,y);
    unit.target=add(defend.pos,[dx*.43,0,-7]);
    return unit;
  });
  const convoy=[['tank',-32,226],['rover',30,253],['infantry',-8,179]].map(([type,dx,dz])=>({
    type,friendly:true,hp:friendlyHull[type],pos:groundPosition(attack.pos,dx,dz),
    yaw:0,pitch:0,roll:0,target:add(attack.pos,[dx*.67,0,10]),baseOffset:[dx,dz],moving:false,
  }));
  front.push={attack,defend,defense,raiders,convoy,departAt:g.time+(first?17:15),readyAt:0,postHp:94,exchangeAt:0,pressureAt:0};
  g.announce(first?'Signal Crossing · Clear the center defenses':'Push '+attack.name+' · Cover '+defend.name);
}

export function startFront(g) {
  g.surface=frontSurface;
  g.enemies=[];
  g.sites.clear();
  g.sector='Breakwater';
  g.p.pos=[fieldCenter,170,centerLine+545];
  g.p.yaw=0;
  g.previous=g.p;
  g.nextWave=8;
  const points=sectorNames.map((name,index)=>{
    const z=sectorZ(index);
    const x=fieldCenter + [0,-172,115,0,158,-125,0][index];
    return {name,index,captures:0,pos:[x,frontSurface(x,z),z]};
  });
  g.front={line:middleSector-1,neutral:true,points,push:null,won:false,pushes:0,losses:0,flashAt:-Infinity};
  beginPush(g,g.front);
}

export function updateFront(g,dt) {
  const front=g.front;
  const push=front.push;
  if (g.time>=push.departAt) {
    // A single surviving rover can raise a flag. Home defenses buy an interception window.
    const active=push.raiders.filter(unit=>unit.hp>0);
    const inRange=active.filter(unit=>Math.hypot(unit.pos[0]-push.defend.pos[0],unit.pos[2]-push.defend.pos[2])<gunRange[unit.type]+9);
    if(inRange.length && push.postHp>0 && g.time>=push.exchangeAt){
      push.exchangeAt=g.time+.42;
      push.postHp=Math.max(0,push.postHp-inRange.reduce((sum,unit)=>sum+pressure[unit.type],0));
      // Outposts delay a push. An unattended single raider still breaks through.
      inRange[0].hp=Math.max(1,inRange[0].hp-3);
      for(const unit of inRange)unit.salvoAt=g.time;
    }
    const arrived=active.map(unit=>{
      const target=push.postHp>0?add(unit.target,[0,0,-gunRange[unit.type]+14]):unit.target;
      unit.moving=!drive(unit,target,advanceSpeed(unit),dt,frontSurface);
      return !unit.moving;
    }).some(Boolean) && push.postHp<=0;
    if(!arrived)push.readyAt=0;
    if (arrived && !push.readyAt) {
      push.readyAt=g.time+4;
      g.announce(push.defend.name+' contested · Stop the column');
    }
    if (arrived && g.time>=push.readyAt) return shiftFront(g,-1);
  }
  if (alive(push.defense)) return;
  // Cover fire chips at the friendly column only while a surviving defender
  // is close enough to it. One pass can clear the lane; the ground crew takes the flag.
  if(g.time>=push.pressureAt){
    push.pressureAt=g.time+1.3;
    const escort=push.convoy.find(unit=>unit.hp>0);
    const approach=escort && push.raiders.find(unit=>unit.hp>0 && Math.hypot(unit.pos[0]-escort.pos[0],unit.pos[2]-escort.pos[2])<123);
    if(approach){escort.hp-=pressure[approach.type];approach.salvoAt=g.time;}
  }
  const survivors=push.convoy.filter(unit=>unit.hp>0);
  if (!survivors.length) {
    // A failed escort costs time and opens a window for the opposing push.
    if (!push.retryAt) {
      push.retryAt=g.time+7;
      g.announce('Convoy lost · Relief column on the way');
    }
    if (g.time>=push.retryAt) {
      push.convoy.forEach(unit=>{
        unit.pos=groundPosition(push.attack.pos,...unit.baseOffset);
        unit.hp=friendlyHull[unit.type];
        unit.moving=false;
      });
      push.retryAt=0;
    }
    return;
  }
  if (survivors.map(unit=>{
    unit.moving=!drive(unit,unit.target,advanceSpeed(unit),dt,frontSurface);
    return !unit.moving;
  }).some(Boolean)) shiftFront(g,1);
}

function shiftFront(g,side) {
  const front=g.front;
  front.neutral=false;
  front.line+=side;
  front.flashAt=g.time;
  if(side>0){
    front.pushes++;
    front.points[front.line].captures++;
    g.score+=350;
  }else front.losses++;
  if(front.line===front.points.length-1 || front.line<0){
    front.won=front.line===front.points.length-1;
    g.over=front.won?'Cinder HQ captured':'Harbor HQ lost';
    return;
  }
  const old=new Set([...front.push.defense,...front.push.raiders]);
  g.enemies=g.enemies.filter(unit=>!old.has(unit));
  beginPush(g,front);
}
