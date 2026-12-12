import { randomBytes, randomInt } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { aircraft } from '../src/sortie/options.js';
import { MAX_PLAYERS, SNAPSHOT_HZ } from '../src/online/protocol.js';
import { STEP } from '../src/sortie/simulation.js';
import { Deathmatch } from './deathmatch.js';

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode=()=>Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('');
const planeOf=value=>Object.hasOwn(aircraft,value)?value:'sukhoi';
const pilotName=value=>typeof value==='string'?value.trim().replace(/[^\p{L}\p{N} ._'-]/gu,'').slice(0,18)||'Pilot':'Pilot';
const REJOIN_MS=18000;
const isOpen=ws=>ws.readyState===WebSocket.OPEN;

export function attachDeathmatch(httpServer, {allowedOrigins=[]}={}) {
  const origins=new Set(allowedOrigins);
  const sockets=new WebSocketServer({noServer:true,maxPayload:1024,perMessageDeflate:false});
  const rooms=new Map();
  const send=(ws,data)=>{if(isOpen(ws))ws.send(JSON.stringify(data));};
  const fail=(ws,message)=>send(ws,{type:'error',message});
  function broadcast(room) {
    const frame=JSON.stringify({...room.game.snapshot(),code:room.code,host:room.host});
    for(const ws of room.peers.values()){
      if(isOpen(ws) && ws.bufferedAmount<64*1024)ws.send(frame);
    }
  }

  function removePilot(room,id) {
    const seat=room.seats.get(id);
    if(!seat)return;
    clearTimeout(seat.expiry);
    room.seats.delete(id);
    room.peers.delete(id);
    room.game.players.delete(id);
    if(!room.seats.size){rooms.delete(room.code);return;}
    if(room.host===id)room.host=room.peers.keys().next().value ?? room.seats.keys().next().value;
    if(room.game.state==='playing' && room.seats.size<2)room.game.finish(room.host);
    broadcast(room);
  }

  function upgrade(request, socket, head) {
    if (request.url!=='/online') return;
    let permitted=false;
    try {
      const origin=new URL(request.headers.origin);
      permitted=origin.host===request.headers.host || origins.has(origin.origin);
    } catch {}
    if (!permitted || sockets.clients.size>=144) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request,socket,head,ws=>sockets.emit('connection',ws));
  }

  sockets.on('connection',ws=>{
    let id=randomBytes(6).toString('hex');
    let room,pilot,rateAt=0,messages=0;
    ws.alive=true;
    ws.on('error',()=>{});
    ws.on('pong',()=>{ws.alive=true;});
    const joinDeadline=setTimeout(()=>{if(!room)ws.close(1008,'Room selection expired');},20000);
    ws.on('message',(raw,isBinary)=>{
      if(isBinary)return;
      const now=performance.now();
      if(now-rateAt>1000){messages=0;rateAt=now;}
      if(++messages>95){ws.close(1008,'Message rate exceeded');return;}
      let data;
      try {data=JSON.parse(raw.toString());} catch {return;}
      if(!data || typeof data!=='object')return;
      if(!room && data.type==='resume'){
        const found=typeof data.code==='string' && rooms.get(data.code);
        const seat=found && typeof data.token==='string' && [...found.seats.values()].find(seat=>seat.token===data.token);
        if(!seat){fail(ws,'Rejoin window has ended. Ask the host for a new invite.');return;}
        room=found;
        id=seat.id;
        pilot=room.game.players.get(id);
        clearTimeout(seat.expiry);
        clearTimeout(joinDeadline);
        const previous=room.peers.get(id);
        room.peers.set(id,ws);
        if(previous && previous!==ws)previous.close(4001,'Replaced by a new connection');
        pilot.connected=true;
        send(ws,{type:'welcome',id,code:room.code,token:seat.token});
        broadcast(room);
        return;
      }
      if(!room && ['create','join'].includes(data.type)){
        if(data.type==='create'){
          if(rooms.size>=28){fail(ws,'Server is full. Try again shortly.');return;}
          let code=makeCode();
          while(rooms.has(code))code=makeCode();
          rooms.set(code,{code,host:id,game:new Deathmatch(),peers:new Map(),seats:new Map()});
          room=rooms.get(code);
        }else{
          const found=typeof data.code==='string' && rooms.get(data.code.trim().toUpperCase());
          if(!found){fail(ws,'Room code was not found.');return;}
          if(found.seats.size>=MAX_PLAYERS){fail(ws,'That room is full.');return;}
          if(found.game.state==='playing'){fail(ws,'A round is in progress. Join after it ends.');return;}
          room=found;
        }
        clearTimeout(joinDeadline);
        pilot=room.game.add(id,pilotName(data.name),planeOf(data.plane));
        const token=randomBytes(24).toString('base64url');
        room.seats.set(id,{id,token});
        room.peers.set(id,ws);
        send(ws,{type:'welcome',id,code:room.code,token});
        broadcast(room);
        return;
      }
      if(!room || room.peers.get(id)!==ws)return;
      if(data.type==='leave'){
        removePilot(room,id);
        room=null;
        ws.close(1000,'Left room');
        return;
      }
      const game=room.game;
      if(data.type==='input' && game.state==='playing')game.input(pilot,data.seq,data.input,data.taps);
      if(data.type==='plane' && game.state!=='playing'){
        pilot.plane=planeOf(data.plane);
        broadcast(room);
      }
      if(data.type==='start' && room.host===id && game.state!=='playing' && room.peers.size>=2 && room.peers.size===room.seats.size){
        game.start();
        broadcast(room);
      }
    });
    ws.on('close',()=>{
      clearTimeout(joinDeadline);
      if(disposed || !room || room.peers.get(id)!==ws)return;
      room.peers.delete(id);
      pilot.connected=false;
      pilot.input={};
      pilot.pending=null;
      const seat=room.seats.get(id);
      const reserved=room;
      seat.expiry=setTimeout(()=>removePilot(reserved,id),REJOIN_MS);
      seat.expiry.unref();
      broadcast(room);
    });
  });

  httpServer.on('upgrade',upgrade);
  let last=performance.now(),acc=0,broadcastAcc=0;
  const loop=setInterval(()=>{
    const now=performance.now(),elapsed=Math.min(.1,(now-last)/1000);
    last=now;
    acc+=elapsed;
    while(acc>=STEP){
      for(const room of rooms.values())room.game.step();
      acc-=STEP;
    }
    broadcastAcc+=elapsed;
    if(broadcastAcc>=1/SNAPSHOT_HZ){
      broadcastAcc%=1/SNAPSHOT_HZ;
      for(const room of rooms.values()){
        if(room.game.state==='playing' || room.game.state!==room.lastState)broadcast(room);
        room.lastState=room.game.state;
      }
    }
  },8);
  const heartbeat=setInterval(()=>{
    for(const ws of sockets.clients){
      if(!ws.alive){ws.terminate();continue;}
      ws.alive=false;
      ws.ping();
    }
  },15000);
  loop.unref();
  heartbeat.unref();

  let disposed=false;
  const dispose=()=>{
    if(disposed)return;
    disposed=true;
    clearInterval(loop);clearInterval(heartbeat);
    for(const room of rooms.values())for(const seat of room.seats.values())clearTimeout(seat.expiry);
    httpServer.off('upgrade',upgrade);
    for(const ws of sockets.clients)ws.terminate();
    sockets.close();
  };
  httpServer.once('close',dispose);
  return dispose;
}
