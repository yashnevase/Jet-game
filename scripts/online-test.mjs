import { roomSocketUrl } from '../src/online/endpoint.js';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { Deathmatch } from '../server/deathmatch.js';
import { attachDeathmatch } from '../server/rooms.js';
import { SCORE_LIMIT } from '../src/online/protocol.js';

assert.throws(()=>roomSocketUrl('https://jet-game-one.vercel.app/'),/needs a multiplayer server/);
assert.equal(roomSocketUrl('https://jet-game-one.vercel.app/','https://rooms.example.com').href,'wss://rooms.example.com/online');
assert.throws(()=>roomSocketUrl('https://jet-game-one.vercel.app/','ws://rooms.example.com/online'),/secure/);
const game=new Deathmatch();
const a=game.add('a','Harbor','sukhoi');
const b=game.add('b','Blaze','rafale');
game.start();
game.input(a,1,{turn:7,pitch:'no',fire:1,boost:-8});
assert.equal(a.input.turn,1);
assert.equal(a.input.pitch,0);
assert.equal(a.input.fire,false);
game.input(a,0,{turn:-1});
assert.equal(a.input.turn,1);

for(let i=0;i<125;i++)game.step();
const hp=b.sim.p.hp;
game.hit(a,b.target,28);
assert.ok(b.sim.p.hp<hp);
game.hit(a,b.target,500);
assert.ok(b.sim.p.hp>0,'Post-hit invulnerability prevents simultaneous double damage');
b.sim.invulnerable=0;
game.hit(a,b.target,500);
assert.equal(a.kills,1);
assert.equal(b.deaths,1);
const old=b.life;
for(let i=0;i<180;i++)game.step();
assert.equal(b.life,old+1);
assert.equal(b.sim.p.hp,100);
assert.ok(b.spawnGuard>game.time);
a.kills=SCORE_LIMIT-1;
b.sim.invulnerable=0;
game.hit(a,b.target,500);
assert.equal(game.state,'finished');
assert.equal(game.winner,a.id);
game.start();
assert.equal(a.kills,0);
assert.equal(b.deaths,0);

// Route the actual projectile segment through an opponent and then verify a decoy.
game.time=5;
a.sim.time=b.sim.time=5;
a.sim.p.pos=[2040,470,2400];a.sim.p.yaw=0;
b.sim.p.pos=[2040,470,2250]; b.sim.p.yaw=Math.PI;
a.sim.invulnerable=b.sim.invulnerable=0;
a.spawnGuard=b.spawnGuard=0;
game.input(a,1,{fire:true});
for(let i=0;i<15;i++)game.step();
assert.ok(b.sim.p.hp<100,'An authoritative gun hit uses the flight collision path');
const target=b.target;
a.sim.shoot('missile',[2040,470,2460],[0,0,-1],460,3,65,target);
game.input(b,1,{flare:true});
game.step();
assert.ok(a.sim.shots.some(shot=>shot.diverted));
assert.ok(game.events.some(event=>event[2]==='decoy'&&event[3]===b.id));
console.log('PASS authority, projectile collision, decoy, respawn, victory and rematch');

const server=createServer();
const frontend='https://jet-game-one.vercel.app';
const dispose=attachDeathmatch(server,{allowedOrigins:[frontend]});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const host='127.0.0.1:'+server.address().port;
const clients=[];
async function open(origin='http://'+host){
  const ws=new WebSocket('ws://'+host+'/online',{origin});
  clients.push(ws);
  const frames=[];
  ws.on('message',raw=>frames.push(JSON.parse(raw)));
  await once(ws,'open');
  return {ws,frames,send:data=>ws.send(JSON.stringify(data))};
}
async function waitFor(peer,predicate){
  for(let i=0;i<120;i++){
    const frame=peer.frames.find(predicate);
    if(frame)return frame;
    await new Promise(resolve=>setTimeout(resolve,15));
  }
  throw Error('Timed out waiting for room state');
}
try{
  const first=await open(), second=await open(frontend);
  first.send({type:'create',name:'Harbor',plane:'tejas'});
  const hello=await waitFor(first,p=>p.type==='welcome');
  second.send({type:'join',code:hello.code,name:'Blaze',plane:'lightning'});
  const guest=await waitFor(second,p=>p.type==='welcome');
  const lobby=await waitFor(first,p=>p.state==='lobby'&&p.players.length===2);
  assert.deepEqual(lobby.players.map(p=>p.plane),['tejas','lightning']);
  second.send({type:'start'});
  first.send({type:'start'});
  const start=await waitFor(second,p=>p.state==='playing');
  first.send({type:'input',seq:1,input:{turn:.7,boost:1},taps:{fire:true}});
  const next=await waitFor(second,p=>p.state==='playing'&&p.t>.1&&p.players[0].seq===1);
  assert.notDeepEqual(next.players[0].pos,start.players[0].pos);
  assert.equal(next.players[1].id,guest.id);
  assert.ok(Buffer.byteLength(JSON.stringify(next))<4096);
  first.ws.terminate();
  await waitFor(second,p=>p.state==='playing'&&p.players.some(p=>p.id===hello.id && p.connected===false));
  const resumed=await open();
  resumed.send({type:'resume',code:hello.code,token:hello.token});
  const restored=await waitFor(resumed,p=>p.type==='welcome');
  assert.equal(restored.id,hello.id);
  const back=await waitFor(resumed,p=>p.state==='playing'&&p.players.some(p=>p.id===hello.id && p.connected===true));
  assert.equal(back.host,hello.id);
  assert.equal(back.players.find(p=>p.id===hello.id).seq,1);
  assert.ok(back.t>=next.t);
  resumed.send({type:'input',seq:2,input:{turn:-.7}});
  await waitFor(second,p=>p.state==='playing'&&p.players.some(p=>p.id===hello.id&&p.seq===2));
  resumed.send({type:'leave'});
  const end=await waitFor(second,p=>p.state==='finished');
  assert.equal(end.host,guest.id);
  assert.equal(end.winner,guest.id);
  console.log('PASS WebSocket invite, distinct jets, synchronized movement, live reconnect and explicit host transfer');
}finally{
  for(const ws of clients)ws.terminate();
  dispose();
  await new Promise(resolve=>server.close(resolve));
}
