import assert from 'node:assert/strict';
import { MAX_ENEMIES, Sortie, STEP, TOP_SPEED, TYPES, WARNING_TIME } from '../src/sortie/simulation.js';
import { field, frontSurface, middleSector, sectorNames, sectorZ } from '../src/sortie/frontMap.js';
import { updateFront } from '../src/sortie/frontline.js';
import { FlightView } from '../src/sortie/view.js';
import { angle, dot, length, sub, surface, TILE } from '../src/sortie/world.js';

const sound = {
  engine() {}, gpwsWarning() {}, shoot() {}, missileLaunch() {}, flareRelease() {},
  hitmarker() {}, hullHit() {}, explode() {}, incomingTick() {}, lockPing() {}, bombDrop() {}, enemyFire() {},
};
function fly(g, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) g.update(STEP,input);
}

const sortie = new Sortie(sound,12);
fly(sortie,.7);
assert.equal(sortie.lock?.type,'radar');
assert.ok(sortie.lockTime>.36);
fly(sortie,2,{missile:true});
assert.equal(sortie.launches,1);
assert.equal(sortie.kills,1);
assert.equal(sortie.score,TYPES.radar.value);
assert.ok(!sortie.enemies.some(e => e.type==='radar' && e.pos[0]===2020));
console.log('PASS opening radar lock, guided hit, score and held-key missile limit');

const training = new Sortie(sound,12);
training.loadout = {...training.loadout, plane:'tejas', gun:'spread', missiles:false, bombs:false};
training.reset();
training.p.pos[1]=1800;
training.enemies=[];
training.nextSiteCheck=Infinity;
training.damage(20,'Training hit');
training.update(STEP,{fire:true,bomb:true,missile:true});
assert.equal(training.shots.length,3);
assert.ok(training.shots.every(s=>s.kind==='gun'));
assert.equal(training.repairing,false);
fly(training,1);
assert.equal(training.shots.length,0);
const damagedHP=training.p.hp;
fly(training,.45,{boost:true});
assert.ok(training.p.hp>damagedHP);
const boostedHP=training.p.hp;
fly(training,.5,{fire:true});
assert.ok(training.p.hp>boostedHP);
const inbound=[...training.p.pos];
inbound[2]-=100;
training.shoot('seeker',inbound,[0,0,1],225,3,21,training.p);
training.update(STEP,{flare:true});
const diverted=training.shots.find(s=>s.kind==='seeker');
assert.equal(diverted.target,training.flares[0]);
assert.equal(diverted.diverted,true);
training.shots=[];
training.shoot('missile',inbound,[0,0,-1],365,30,65);
for(let i=0;i<190;i++)training.updateShots(STEP);
assert.equal(training.shots.length,0);
console.log('PASS loadout, projectile range, cruise repair and flare diversion');

const radar = new Sortie(sound);
radar.time = 8;
radar.update(STEP,{});
assert.ok(radar.enemies.some(e => e.type==='jet'));
console.log('PASS live radar calls an interceptor');

const pressure = new Sortie(sound,12);
for (const e of pressure.enemies) e.actionAt=Infinity;
const initialCount=pressure.enemies.length;
pressure.time = 30;
pressure.score = 1000;
pressure.update(STEP,{});
assert.equal(pressure.tier,3);
assert.equal(pressure.enemies.length,initialCount+1);
console.log('PASS time and score escalate threats');

const unlimited=new Sortie(sound,12);
for(let i=0;i<25;i++){
  unlimited.weapons({missile:true});
  unlimited.weapons({missile:false});
  unlimited.time+=1;
}
assert.equal(unlimited.launches,25);
assert.equal(unlimited.shots.length,25);
console.log('PASS missiles remain available after 25 launches');

const chain = new Sortie(sound);
const [x,,z] = chain.p.pos;
chain.p.pos[1] = surface(x,z)+32;
for (let i = 0; i < 4; i++) chain.hit(chain.spawn('flak',x+30,z),100);
assert.equal(chain.mult,2);
assert.equal(chain.score,3*Math.round(TYPES.flak.value*1.5)+Math.round(TYPES.flak.value*3));
chain.damage(15,'Airframe lost');
chain.damage(15,'Airframe lost');
assert.equal(chain.p.hp,100-15*chain.stats.armor);
chain.damage(100,'Terrain impact',true);
assert.equal(chain.over,'Terrain impact');
assert.equal(chain.p.hp,0);
chain.reset();
assert.equal(chain.over,'');
assert.equal(chain.score,0);
assert.equal(chain.p.hp,100);
assert.ok(Math.abs(surface(1934,2088)-surface(1934+TILE,2088-TILE))<1e-8);
console.log('PASS combo and low/close bonuses, damage cooldown, retry and seamless terrain');

const handling = new Sortie(sound);
handling.p.pos[1]=350;
fly(handling,.20,{pitch:1,turn:1,boost:true});
assert.ok(handling.p.pitch>.20 && handling.p.yaw>.36 && handling.p.boost>.5);
const fromYaw=handling.p.yaw;
fly(handling,.20,{pitch:-1,turn:-1});
assert.ok(handling.p.pitch<.15 && handling.p.yaw<fromYaw-.10);
const fromPitch=handling.p.pitch;
fly(handling,.30,{roll:1});
assert.ok(handling.p.roll>2 && Math.abs(handling.p.pitch-fromPitch)<.12);
fly(handling,.55,{roll:1});
assert.ok(Math.abs(handling.p.roll-2*Math.PI)<.04);
assert.ok(handling.p.hp>0);
console.log('PASS fast pitch and turn reversals, boost spool and one roll per press');

const loops=new Sortie(sound,12);
const chase=Object.assign(Object.create(FlightView.prototype),{width:1100,height:680,cockpit:false,boom:null});
const cockpit=Object.assign(Object.create(FlightView.prototype),{width:390,height:844,cockpit:true,boom:null});
let rotations=0;
for (let i=0;i<Math.ceil(228/loops.stats.turn);i++) {
  const previous=loops.p.pitch;
  loops.update(STEP,{pitch:1});
  rotations+=angle(loops.p.pitch-previous);
  for (const view of [chase,cockpit]) {
    view.camera(loops.p,STEP,0,loops.time);
    assert.ok(Math.abs(length(view.right)-1)<1e-7);
    assert.ok(Math.abs(dot(view.up,view.forward))<1e-7);
  }
  const [x,y]=chase.project(loops.p.pos);
  assert.ok(x>220 && x<880 && y>220 && y<560);
}
assert.ok(rotations>Math.PI*2 && !loops.over);
const cruiseBoom=length(sub(chase.eye,loops.p.pos));
for (let i=0;i<55;i++) chase.camera({...loops.p,boost:1},STEP,0,loops.time);
assert.ok(length(sub(chase.eye,loops.p.pos))>cruiseBoom+17);
const boosted=new Sortie(sound);
boosted.p.pos[1]=420;
fly(boosted,2,{boost:true});
assert.ok(boosted.p.speed>450 && boosted.p.speed<=TOP_SPEED);
fly(boosted,1,{brake:true});
assert.ok(boosted.p.speed<120);
console.log('PASS full vertical loop, chase framing, cockpit basis, boost pullback and airbrake');

const siege=new Sortie(sound,12);
const fort=[...siege.sites.values()].find(s=>s.name==='Kestrel Ridge');
const battery=siege.enemies.find(e=>e.type==='artillery' && e.site===fort.id);
const escort=siege.enemies.find(e=>e.type==='chopper');
assert.ok(escort && TYPES.artillery.hp>130);
siege.p.pos=[battery.pos[0],battery.pos[1]+75,battery.pos[2]+170];
siege.p.speed=0;
battery.actionAt=0;
siege.updateEnemy(battery,STEP);
assert.equal(battery.warningAt,WARNING_TIME.artillery);
siege.time=battery.warningAt;
siege.updateEnemy(battery,STEP);
assert.ok(siege.shots.some(s=>s.kind==='shell' && s.velocity[1]>0));
for (let i=0;i<65;i++) siege.updateShots(STEP);
assert.ok(siege.p.hp<100);
const original=siege.score;
for (const e of siege.enemies.filter(e=>e.site===fort.id)) siege.hit(e,200);
assert.equal(fort.remaining,0);
assert.ok(siege.score>original+300);
console.log('PASS chopper patrol, armored battery, telegraphed ballistic damage and site capture');

const bomber=new Sortie(sound,12);
bomber.p.pos[1]=600;
const bombCount=()=>bomber.shots.filter(s=>s.kind==='bomb').length;
fly(bomber,.2,{bomb:true});
assert.equal(bombCount(),2);
fly(bomber,.63,{bomb:true});
assert.equal(bombCount(),8);
assert.ok(bomber.shots.some(s=>s.kind==='bomb' && s.velocity[1]<0));
console.log('PASS gravity bombs support a tap and four-bomb ripple');

const frontier=new Sortie(sound,12);
for (let n=-4;n<=4;n++) {
  frontier.p.pos=[1920+n*TILE,500,2640+n*TILE];
  frontier.time+=31;
  frontier.update(STEP,{});
  assert.ok(frontier.enemies.some(e=>e.type==='artillery' && e.pos[0]>1850+n*TILE && e.pos[0]<2240+n*TILE));
  assert.ok(frontier.enemies.length<=MAX_ENEMIES && frontier.sites.size<14);
}
console.log('PASS batteries and patrols stream across sectors with bounded state');

function solo(plane) {
  const g=new Sortie(sound,12);
  g.loadout.plane=plane;
  g.reset();
  g.p.pos=[0,1500,0];
  g.enemies=[];
  g.nextSiteCheck=Infinity;
  g.nextWave=Infinity;
  return g;
}

for(const plane of ['sukhoi','rafale','tejas','lightning']){
  const g=solo(plane);
  for(let i=0;i<30;i++){
    g.weapons({bomb:true}); g.weapons({}); g.time++;
  }
  assert.equal(g.shots.length,plane==='sukhoi'?60:30);
  g.shots=[];
  g.p.hp=60;
  for(let i=0;i<2;i++) g.shoot('seeker',[0,1500,110+i],[0,0,-1],460,3,21,g.p);
  g.update(STEP,{flare:true});
  assert.equal(g.shots.filter(s=>s.diverted).length,2);
  assert.equal(g.incoming,false);
  assert.equal(g.p.hp>65,plane==='rafale');
  const hp=g.p.hp;
  fly(g,1);
  assert.ok(g.p.hp>=hp);
}
const control=solo('tejas'), rolling=solo('tejas');
fly(control,.45,{boost:true});
fly(rolling,.45,{boost:true,roll:1});
assert.ok(rolling.p.speed>control.p.speed+40);
for(const plane of ['lightning','rafale']){
  const g=solo(plane);
  const target=g.spawn('jet',0,-400,1500);
  g.p.yaw=0;
  for(let i=0;i<40;i++){g.time+=STEP;g.acquire(STEP);}
  g.p.yaw=Math.PI/2;
  g.time+=.3;g.acquire(STEP);
  if(plane==='lightning') assert.equal(g.lock,target);
  else assert.equal(g.lock,null);
  g.time+=1;g.acquire(STEP);assert.equal(g.lock,null);
}
console.log('PASS unlimited bomb reserves, paired racks, flare protection, single repair pulse, roll thrust and track memory');

const battle=solo('rafale');
battle.startFront();
battle.p.pos[1]=1400;
assert.equal(battle.surface,frontSurface);
assert.equal(battle.front.points.length,9);
assert.ok(field.south-field.north>15000 && field.right-field.left>8000);
assert.ok(battle.front.points.every(point=>point.sites.length===3));
assert.ok(battle.front.points.every(point=>point.sites[2].pos[0]-point.sites[0].pos[0]>2000));
const run=(g,seconds,until=()=>false,between=()=>{})=>{
  for(let i=0;i<Math.round(seconds/STEP)&&!g.over&&!until();i++){
    g.time+=STEP;
    between();
    updateFront(g,STEP);
  }
};
const clear=units=>units.forEach(unit=>{unit.hp=0;});
const initial=battle.front.line;
const state=battle.front.push;
const friendly=state.convoy[0].pos[2];
run(battle,14);
assert.ok(state.convoy[0].pos[2]<friendly-200);
for(const lane of state.lanes){
  assert.ok(state.convoy.some(unit=>unit.lane===lane.index&&unit.moving));
  assert.ok(state.raiders.some(unit=>unit.lane===lane.index&&unit.moving));
}
run(battle,16);
assert.ok(state.lanes.every(lane=>lane.waves.harbor>=2));
assert.ok(state.lanes.every(lane=>lane.waves.cinder>=1));
assert.ok(state.convoy.length<=18 && state.raiders.length<=18);
assert.ok(battle.front.air.some(unit=>unit.friendly&&unit.type==='jet'));
assert.ok(battle.front.air.some(unit=>!unit.friendly&&unit.type==='chopper'));
clear(state.attack.sites[0].units);
clear(state.attack.sites[1].units);
clear(state.raiders);
run(battle,22);
assert.equal(battle.front.line,initial,'One live site still gates the layer advance');
assert.equal(state.lanes[2].holds.harbor,false);
assert.ok(state.convoy.some(unit=>unit.lane===1&&unit.moving),'The cleared lane advances independently');
clear(state.attack.sites[2].units);
clear(state.raiders);
for(let expected=initial+1;expected<sectorNames.length;expected++){
  clear(battle.front.push.defense);
  clear(battle.front.push.raiders);
  run(battle,68,()=>battle.front.line===expected,()=>clear(battle.front.push.raiders));
  assert.equal(battle.front.line,expected);
}
assert.equal(battle.over,'Cinder HQ captured');

const losing=solo('tejas');
losing.startFront();
losing.p.pos[1]=1500;
const rear=losing.front.points[0].sites[1].units[0];
rear.hp=0;
run(losing,.5);
assert.equal(losing.front.repair?.target,rear);
run(losing,50,()=>rear.hp>0);
assert.ok(rear.hp>0,'A dispatched engineer restores a rear position');
const start=losing.front.line;
clear(losing.front.push.home);
clear(losing.front.push.convoy);
run(losing,74,()=>losing.front.line<start,()=>clear(losing.front.push.convoy));
assert.equal(losing.front.line,start-1);
assert.equal(losing.front.points[start].team,'cinder');
losing.reset();
assert.equal(losing.surface,surface);
console.log('PASS staggered waves in all three lanes, local and layer gates, bounded units, AI air, repair, retreat and victory');
