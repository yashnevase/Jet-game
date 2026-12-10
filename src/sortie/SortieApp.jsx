import {TouchStick} from './TouchStick.jsx';
import { useEffect, useRef, useState } from 'react';
import { audio } from '../game/audio.js';
import { Sortie, STEP, TOP_SPEED } from './simulation.js';
import { FlightView } from './view.js';
import {Workshop} from './Workshop.jsx';
import {MainMenu} from './MainMenu.jsx';
import {defaults,defaultKeys,keyName,readOptions,saveOptions,samplePad} from './options.js';
import './sortie.css';

const ACTIONS = {
  KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right',
  KeyW:'climb', ArrowUp:'climb', KeyS:'dive', ArrowDown:'dive',
  ShiftLeft:'boost', ShiftRight:'boost', Space:'fire', KeyZ:'fire', KeyX:'missile', KeyM:'missile',
  KeyQ:'rollLeft', KeyE:'rollRight',
  KeyB:'bomb', KeyC:'bomb', KeyR:'brake',
};
const TOUCH = [
  ['boost','BOOST','Afterburner'],['fire','GUN','Cannon'],['missile','AGM','Missile'],['bomb','GBU','Bomb'],['flare','FLR','Flares'],['brake','BRK','Airbrake'],['rollLeft','↶','Roll left'],['rollRight','↷','Roll right']];
const BEST_KEY = 'lowline.sortie.best';
const Controls=({bindings})=><p className="sortie-controls">{['climb','fire','missile','bomb','flare','camera'].map(a=><span key={a}><b>{keyName(bindings[a])}</b> {a} </span>)}</p>;
function bestScore() {
  try { return Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0); }
  catch { return 0; }
}

function FlightGuide({bindings,back,start,paused}){
  const rows=[
    ['Turn','left','right','Left stick','Stick'],
    ['Pitch','climb','dive','Left stick','Stick'],
    ['Boost / brake','boost','brake','RT / LT','BOOST / BRK'],
    ['Roll','rollLeft','rollRight','LB / RB','↶ / ↷'],
    ['Cannon','fire',null,'A','GUN'],
    ['Missile','missile',null,'X','AGM'],
    ['Bombs','bomb',null,'Y','GBU'],
    ['Flares','flare',null,'B','FLR'],
    ['Camera','camera',null,'View','Chase'],
  ];
  return <div className="sortie-overlay"><section className="sortie-panel workshop guide">
    <h2>Flight guide</h2>
    <p>Fly freely. Score extra for low passes and close finishes. Chain kills within 3.6 seconds to build your multiplier.</p>
    <table><thead><tr><th>Action</th><th>Keys</th><th>Pad</th><th>Touch</th></tr></thead>
      <tbody>{rows.map(([label,a,b,pad,touch])=><tr key={a}><td>{label}</td>
        <td>{keyName(bindings[a])}{b && ' / '+keyName(bindings[b])}</td><td>{pad}</td><td>{touch}</td></tr>)}</tbody>
    </table>
    <p>Hull repair starts automatically after 0.75 seconds without a hit. Missiles are unlimited and recharge between taps.</p>
    <div className="sortie-buttons">
      {!paused && <button className="sortie-primary" onClick={start}>Fly with hints</button>}
      <button onClick={back}>Back</button>
    </div>
  </section></div>;
}

export function SortieApp() {
  const world = useRef(null);
  const hud = useRef(null);
  const runtime = useRef(null);
  const phase = useRef('menu');
  const keys = useRef(new Set());
  const axes=useRef({x:0,y:0});
  const pointers = useRef(new Map());
  const taps=useRef(new Set());
  const [screen,setScreen] = useState('menu');
  const [error,setError] = useState('');
  const [result,setResult] = useState(null);
  const [best,setBest] = useState(bestScore);
  const [muted,setMuted] = useState(audio.muted);
  const [cockpit,setCockpit] = useState(false);

  const [options,setOptions]=useState(()=>readOptions('loadout',defaults));
  const [bindings,setBindings]=useState(()=>readOptions('bindings',defaultKeys));
  const prefs=useRef({options,bindings});
  prefs.current={options,bindings};
  const origin=useRef('menu');
  const change=patch=>{const next={...options,...patch};setOptions(next);saveOptions('loadout',next);};
  const rebind=next=>{setBindings(next);saveOptions('bindings',next);};
  useEffect(() => {
    let view;
    try { view = new FlightView(world.current,hud.current); }
    catch (err) {
      console.error(err);
      setError('The flight display could not start. Reload this page to retry.');
      return;
    }
    const sim = new Sortie();
    let dirty = true;
    let acc = 0;
    let last = performance.now();
    let frameId;

    const clearInput = () => { keys.current.clear(); taps.current.clear(); pointers.current.clear(); axes.current={x:0,y:0}; };
    const setMode = mode => {
      phase.current = mode;
      setScreen(mode);
      clearInput();
      acc = 0;
      dirty = true;
      audio.setPaused(mode !== 'play',true);
      if (mode !== 'play') audio.engine(false,0,0,0,0);
    };
    const reset = () => { sim.loadout={...prefs.current.options};sim.reset(); view.reset(); };
    runtime.current = {
      start(hints=false) {
        audio.resume(); reset();
        sim.lesson=hints || !readOptions('guide',{seen:false}).seen ? 1 : 0;
        setMode('play');
      },
      pause() { if (phase.current === 'play') setMode('paused'); },
      resume() { audio.resume(); setMode('play'); },
      menu() { reset(); setMode('menu'); },
      open(mode) {origin.current=phase.current;setMode(mode);},
      back() {setMode(origin.current);},
      camera() { setCockpit(view.switchCamera()); dirty = true; },
    };

    let lastButtons=[];
    const resolve=code=>{
      const map=prefs.current.bindings;
      return Object.keys(map).find(a=>map[a]===code) || (ACTIONS[code] && !Object.values(defaultKeys).includes(code)?ACTIONS[code]:null);
    };
    const frame = now => {
      const dt = Math.min(.10,(now-last)/1000);
      last = now;
      const pad=samplePad(),buttons=pad.buttons||[];
      const pressed=i=>buttons[i]&&!lastButtons[i];
      const mode=phase.current;
      if(pressed(9) && mode==='play')runtime.current.pause();
      else if(pressed(1) && ['settings','hangar','guide'].includes(mode))runtime.current.back();
      else if(pressed(9) && mode==='paused')runtime.current.resume();
      else if(mode==='play' && pressed(8))runtime.current.camera();
      else if(mode!=='play'){
        const items=[...document.querySelectorAll('.sortie-panel button:not(:disabled),.sortie-panel select,.sortie-panel input')];
        const at=items.indexOf(document.activeElement);
        const step=pressed(13)||pressed(15)?1:pressed(12)||pressed(14)?-1:0;
        if(step && items.length)items[at<0?(step>0?0:items.length-1):(at+step+items.length)%items.length].focus();
        if(pressed(0)){
          const item=items[at]||items[0];
          if(item?.tagName==='SELECT'){item.selectedIndex=(item.selectedIndex+1)%item.options.length;item.dispatchEvent(new Event('change',{bubbles:true}));}
          else item?.click();
        }
      }
      lastButtons=buttons;
      view.pixels=prefs.current.options.pixels;
      view.motion=prefs.current.options.motion;
      if (phase.current === 'play') {
        const {sensitivity,invert}=prefs.current.options;
        const manual=new Set([...keys.current].map(resolve).concat([...pointers.current.values()], [...taps.current]));
        const held=new Set([...manual,...pad.actions]);
        const input = {
          flare:held.has('flare'),turn:(axes.current.x+pad.x)*sensitivity + +held.has('right') - +held.has('left'),
          pitch:((axes.current.y+pad.y)*sensitivity + +held.has('climb') - +held.has('dive'))*(invert?-1:1),
          roll: +held.has('rollRight') - +held.has('rollLeft'),
          boost:manual.has('boost')?1:pad.boost||0, brake:manual.has('brake')?1:pad.brake||0, fire: held.has('fire'), missile: held.has('missile'), bomb:held.has('bomb'),
        };
        acc += dt;
        if(acc>=STEP)taps.current.clear();
        while (acc >= STEP && !sim.over) { sim.update(STEP,input); acc-=STEP; }
        const p=sim.p;
        if(sim.lesson){
          const key=a=>keyName(prefs.current.bindings[a]);
          const touch=window.matchMedia('(pointer:coarse)').matches;
          const guide=pad.buttons?['A · Fire','Left stick · Turn','RT · Boost']:
            touch?['GUN · Fire','Drag the stick to turn','Hold BOOST']:
            [key('fire')+' · Fire',key('left')+' / '+key('right')+' · Turn',key('boost')+' · Boost'];
          sim.hint=guide[sim.lesson-1];
          if([input.fire,Math.abs(input.turn)>.24,p.boost>.45][sim.lesson-1])sim.lesson++;
          if(sim.lesson>3 || sim.time>18){
            sim.hint='';sim.lesson=0;saveOptions('guide',{seen:true});
          }
        }
        audio.engine(!sim.over,p.speed/TOP_SPEED,.36+.64*p.boost,p.boost,Math.max(0,-Math.sin(p.pitch)));
        if (sim.over) {
          const record = Math.max(bestScore(),sim.score);
          try { localStorage.setItem(BEST_KEY,String(record)); } catch { /* storage is optional */ }
          setBest(record);
          setResult({ score:sim.score, kills:sim.kills, chain:sim.bestChain, seconds:Math.floor(sim.time), reason:sim.over });
          setMode('over');
        }
        dirty = true;
      }
      if (dirty) {
        const active=phase.current==='play';
        view.draw(sim,dt,active,active ? Math.min(1,acc/STEP) : 1);
        dirty = false;
      }
      frameId = requestAnimationFrame(frame);
    };
    const down = event => {
      if (event.code==='Escape' || resolve(event.code)==='pause') {
        if (event.repeat) return;
        if(['hangar','settings','guide'].includes(phase.current))return runtime.current.back();
        if (phase.current==='play') runtime.current.pause();
        else if (phase.current==='paused') runtime.current.resume();
        return;
      }
      if (resolve(event.code)==='mute' && !event.repeat) setMuted(audio.toggleMute());
      if (resolve(event.code)==='camera' && !event.repeat && phase.current==='play') runtime.current.camera();
      if (phase.current!=='play' || !resolve(event.code)) return;
      event.preventDefault();
      if (!event.repeat) {keys.current.add(event.code);taps.current.add(resolve(event.code));}
    };
    const up = event => keys.current.delete(event.code);
    const blur = () => { clearInput(); runtime.current.pause(); };
    const resize = () => { dirty = true; };
    const contextLost = event => {
      event.preventDefault();
      view.loseWorld();
      dirty=true;
    };
    const contextRestored = () => { view.restoreWorld(); dirty=true; };
    const canvas = world.current;
    canvas.addEventListener('webglcontextlost',contextLost);
    canvas.addEventListener('webglcontextrestored',contextRestored);
    window.addEventListener('keydown',down);
    window.addEventListener('keyup',up);
    window.addEventListener('blur',blur);
    window.addEventListener('resize',resize);
    frameId = requestAnimationFrame(frame);
    return () => {
      runtime.current = null;
      cancelAnimationFrame(frameId);
      canvas.removeEventListener('webglcontextlost',contextLost);
      canvas.removeEventListener('webglcontextrestored',contextRestored);
      window.removeEventListener('keydown',down);
      window.removeEventListener('keyup',up);
      window.removeEventListener('blur',blur);
      window.removeEventListener('resize',resize);
      audio.engine(false,0,0,0,0);
      audio.setPaused(false,true);
      view.destroy();
    };
  },[]);

  function touchStart(event,action) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId,action);
    taps.current.add(action);
  }
  function touchEnd(event) {
    pointers.current.delete(event.pointerId);
  }

  return (
    <main className="sortie">
      <canvas ref={world} className="sortie-world" aria-hidden="true" />
      <canvas ref={hud} className="sortie-hud" aria-label="Island sortie view and flight instruments" />
      {screen==='play' && <>
        <div className="sortie-flight-actions">
          <button className="sortie-camera" aria-pressed={cockpit} onClick={() => runtime.current?.camera()}>
            {cockpit?'Cockpit':'Chase'} <kbd>{keyName(bindings.camera)}</kbd>
          </button>
          <button aria-label="Pause flight" onClick={() => runtime.current?.pause()}>Ⅱ</button>
        </div>
        <div className="sortie-touch">
          <TouchStick axes={axes}/>
          <div>{TOUCH.map(([id,label,name]) =>
            <button key={id} aria-label={name} disabled={(id==='bomb'&&!options.bombs)||(id==='missile'&&!options.missiles)} onPointerDown={event => touchStart(event,id)}
              onPointerUp={touchEnd} onPointerCancel={touchEnd} onLostPointerCapture={touchEnd}>{label}</button>)}</div>
        </div>
      </>}
      {/* Classic Flight is preserved in App.jsx. */}
      {screen==='menu' && <MainMenu options={options} bindings={bindings} best={best} error={error} muted={muted}
        start={()=>runtime.current?.start()} open={mode=>runtime.current?.open(mode)} toggleSound={()=>setMuted(audio.toggleMute())}/>}
      {screen==='guide' && <FlightGuide bindings={bindings} back={()=>runtime.current.back()} paused={origin.current==='paused'} start={()=>runtime.current.start(true)}/>}
      {(screen==='settings'||screen==='hangar') && <Workshop settings={screen==='settings'} options={options} change={change} bindings={bindings} rebind={rebind} back={()=>runtime.current.back()}/>}
      {screen==='paused' && <div className="sortie-overlay"><section className="sortie-panel" aria-label="Pause menu">
        <h2>Flight paused</h2>
        <Controls bindings={bindings}/>
        <div className="sortie-buttons">
          <button className="sortie-primary" autoFocus onClick={() => runtime.current?.resume()}>Resume</button>
          <button onClick={()=>runtime.current.open('guide')}>Flight guide</button>
          <button onClick={()=>runtime.current.open('settings')}>Settings</button>
          <button onClick={() => runtime.current?.start()}>Restart</button>
          <button onClick={() => runtime.current?.menu()}>Main menu</button>
          <button aria-pressed={!muted} onClick={() => setMuted(audio.toggleMute())}>Sound {muted?'off':'on'}</button>
        </div>
      </section></div>}
      {screen==='over' && result && <div className="sortie-overlay"><section className="sortie-panel" aria-label="Sortie results">
        <p className="sortie-kicker">{result.reason}</p>
        <h2>Sortie complete</h2>
        <p className="sortie-score">{result.score.toLocaleString()} points</p>
        <p>{result.kills} downed · {result.chain} best chain · {Math.floor(result.seconds/60)}m {result.seconds%60}s airborne · Best {best.toLocaleString()}</p>
        <div className="sortie-buttons">
          <button className="sortie-primary" autoFocus onClick={() => runtime.current?.start()}>Fly again</button>
          <button onClick={() => runtime.current?.menu()}>Main menu</button>
        </div>
      </section></div>}
    </main>
  );
}
