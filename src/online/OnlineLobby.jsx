import { useRef, useState } from 'react';
import { aircraft } from '../sortie/options.js';
import { Preview } from '../sortie/Workshop.jsx';
import { MAX_PLAYERS, SCORE_LIMIT, ROUND_SECONDS } from './protocol.js';

export function OnlineLobby({room,id,error,connecting,options,onConnect,onPlane,onStart,onLeave}) {
  const [name,setName]=useState(()=>{try{return localStorage.getItem('lowline.callsign')||'';}catch{return '';}});
  const [code,setCode]=useState(()=>new URLSearchParams(location.search).get('room')?.slice(0,6)??'');
  const inviteField=useRef(null);
  const [copied,setCopied]=useState(false);
  const [plane,setPlane]=useState(options.plane);
  const selected=room?.players.find(unit=>unit.id===id)?.plane??plane;
  const connect=joining=>{
    try{localStorage.setItem('lowline.callsign',name);}catch{}
    onConnect({type:joining?'join':'create',code,name,plane});
  };
  const invite=room?new URL(location.pathname+'?room='+room.code,location.href).href:'';
  const copy=async()=>{
    try{await navigator.clipboard.writeText(invite);setCopied(true);}
    catch{inviteField.current?.focus();inviteField.current?.select();setCopied(false);}
  };
  const result=room?.state==='finished';
  return <div className="sortie-overlay">
    <section className="sortie-panel online-lobby" aria-labelledby="online-title">
      <p className="sortie-kicker">Private multiplayer · 2–{MAX_PLAYERS} pilots</p>
      <h2 id="online-title">{result?(room.winner?((room.players.find(p=>p.id===room.winner)?.name??'Pilot')+' wins'):'Draw'):'Online Deathmatch'}</h2>
      <p>Free-for-all over the islands. First to {SCORE_LIMIT} kills or best score after {ROUND_SECONDS/60} minutes wins.</p>
      <div className="online-bay">
        <div>
          <Preview plane={selected} motion={options.motion}/>
          <label className="online-field">Your jet
            <select value={selected} onChange={event=>{setPlane(event.target.value);onPlane(event.target.value);}}>
              {Object.entries(aircraft).map(([key,jet])=><option key={key} value={key}>{jet.name}</option>)}
            </select>
          </label>
        </div>
        <div>
          {room?<><label className="online-field">Invite link <input ref={inviteField} value={invite} readOnly onFocus={event=>event.target.select()}/></label>
            {['127.0.0.1','localhost','[::1]'].includes(location.hostname) &&
              <p className="online-lan-hint">For another device, open LOWLINE using this host’s LAN address before copying the invite.</p>}
            <p className="online-code">{room.code} <button onClick={copy}>{copied?'Copied':'Copy link'}</button></p>
            <table className="online-roster">
              <thead><tr><th>Pilot</th><th>{result?'Kills':'Aircraft'}</th>{result&&<th>Deaths</th>}</tr></thead>
              <tbody>{[...room.players].sort((a,b)=>b.k-a.k||a.d-b.d).map(p=><tr key={p.id}><td>{p.name}{p.id===id?' (you)':''}{p.connected===false?' · reconnecting':''}</td>
                <td>{result?p.k:aircraft[p.plane].name}</td>{result&&<td>{p.d}</td>}</tr>)}</tbody>
            </table>
          </>: <>
            <label className="online-field">Callsign<input maxLength={18} value={name} onChange={event=>setName(event.target.value)} placeholder="Pilot"/></label>
            <label className="online-field">Room code<input maxLength={6} value={code} onChange={event=>setCode(event.target.value.toUpperCase())} placeholder="ABC123" autoCapitalize="characters"/></label>
          </>}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="sortie-buttons">
        {room?<>
          {room.host===id?<button className="sortie-primary" disabled={room.players.length<2 || room.players.some(p=>p.connected===false)} onClick={onStart}>{result?'Play again':'Start match'}</button>:<p>Waiting for the host to start.</p>}
          {room.players.length<2 && <p>Invite a friend to start.</p>}
        </>:<>
          <button className="sortie-primary" disabled={connecting} onClick={()=>connect(false)}>{connecting?(error?'Rejoining…':'Connecting…'):'Create room'}</button>
          <button disabled={connecting||code.trim().length!==6} onClick={()=>connect(true)}>Join room</button>
        </>}
        <button onClick={onLeave}>{room?'Leave room':'Back'}</button>
      </div>
    </section>
  </div>;
}
