import { useEffect, useRef, useState } from 'react';
import { audio } from '../game/audio.js';
import { Sortie, STEP, TOP_SPEED } from './simulation.js';
import { FlightView } from './view.js';
import './sortie.css';

const ACTIONS = {
  KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right',
  KeyW:'climb', ArrowUp:'climb', KeyS:'dive', ArrowDown:'dive',
  ShiftLeft:'boost', ShiftRight:'boost', Space:'fire', KeyZ:'fire', KeyX:'missile', KeyM:'missile',
  KeyQ:'rollLeft', KeyE:'rollRight',
  KeyB:'bomb', KeyC:'bomb', KeyR:'brake',
};
const TOUCH = [['left','◀','Turn left'],['right','▶','Turn right'],['climb','▲','Climb'],['dive','▼','Dive'],
  ['boost','BOOST','Afterburner'],['fire','GUN','Cannon'],['missile','AGM','Missile'],['bomb','GBU','Bomb']];
const BEST_KEY = 'lowline.sortie.best';
const Controls = () => <p className="sortie-controls">
  <b>WASD</b> steer / loop <b>Q / E</b> roll <b>Shift</b> boost <b>R</b> airbrake <b>Space</b> cannon <b>X</b> missile <b>B</b> bomb <b>V</b> camera
</p>;
function bestScore() {
  try { return Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0); }
  catch { return 0; }
}

export function SortieApp({ onClassic }) {
  const world = useRef(null);
  const hud = useRef(null);
  const runtime = useRef(null);
  const phase = useRef('menu');
  const keys = useRef(new Set());
  const pointers = useRef(new Map());
  const [screen,setScreen] = useState('menu');
  const [error,setError] = useState('');
  const [result,setResult] = useState(null);
  const [best,setBest] = useState(bestScore);
  const [muted,setMuted] = useState(audio.muted);
  const [cockpit,setCockpit] = useState(false);

  useEffect(() => {
    let view;
    try { view = new FlightView(world.current,hud.current); }
    catch (err) {
      console.error(err);
      setError('The 3D renderer could not start. Classic Flight is available below.');
      return;
    }
    const sim = new Sortie();
    let dirty = true;
    let acc = 0;
    let last = performance.now();
    let frameId;

    const clearInput = () => { keys.current.clear(); pointers.current.clear(); };
    const setMode = mode => {
      phase.current = mode;
      setScreen(mode);
      clearInput();
      acc = 0;
      dirty = true;
      audio.setPaused(mode !== 'play',true);
      if (mode !== 'play') audio.engine(false,0,0,0,0);
    };
    const reset = () => { sim.reset(); view.reset(); };
    runtime.current = {
      start() { audio.resume(); reset(); setMode('play'); },
      pause() { if (phase.current === 'play') setMode('paused'); },
      resume() { audio.resume(); setMode('play'); },
      menu() { reset(); setMode('menu'); },
      camera() { setCockpit(view.switchCamera()); dirty = true; },
    };

    const frame = now => {
      const dt = Math.min(.10,(now-last)/1000);
      last = now;
      if (phase.current === 'play') {
        const held = new Set([...keys.current].map(code => ACTIONS[code]).concat([...pointers.current.values()]));
        const input = {
          turn: +held.has('right') - +held.has('left'),
          pitch: +held.has('climb') - +held.has('dive'),
          roll: +held.has('rollRight') - +held.has('rollLeft'),
          boost: held.has('boost'), brake:held.has('brake'), fire: held.has('fire'), missile: held.has('missile'), bomb:held.has('bomb'),
        };
        acc += dt;
        while (acc >= STEP && !sim.over) { sim.update(STEP,input); acc-=STEP; }
        const p=sim.p;
        audio.engine(!sim.over,p.speed/TOP_SPEED,.36+.64*p.boost,p.boost,Math.max(0,-Math.sin(p.pitch)));
        if (sim.over) {
          const record = Math.max(bestScore(),sim.score);
          try { localStorage.setItem(BEST_KEY,String(record)); } catch { /* storage is optional */ }
          setBest(record);
          setResult({ score:sim.score, kills:sim.kills, seconds:Math.floor(sim.time), reason:sim.over });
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
      if (event.code==='Escape' || event.code==='KeyP') {
        if (event.repeat) return;
        if (phase.current==='play') runtime.current.pause();
        else if (phase.current==='paused') runtime.current.resume();
        return;
      }
      if (event.code==='KeyN' && !event.repeat) setMuted(audio.toggleMute());
      if (event.code==='KeyV' && !event.repeat && phase.current==='play') runtime.current.camera();
      if (phase.current!=='play' || !ACTIONS[event.code]) return;
      event.preventDefault();
      if (!event.repeat) keys.current.add(event.code);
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
            {cockpit?'Cockpit':'Chase'} <kbd>V</kbd>
          </button>
          <button aria-label="Pause flight" onClick={() => runtime.current?.pause()}>Ⅱ</button>
        </div>
        <div className="sortie-touch">
          <div>{TOUCH.slice(0,4).map(([id,label,name]) =>
            <button key={id} aria-label={name} onPointerDown={event => touchStart(event,id)}
              onPointerUp={touchEnd} onPointerCancel={touchEnd} onLostPointerCapture={touchEnd}>{label}</button>)}</div>
          <div>{TOUCH.slice(4).map(([id,label,name]) =>
            <button key={id} aria-label={name} onPointerDown={event => touchStart(event,id)}
              onPointerUp={touchEnd} onPointerCancel={touchEnd} onLostPointerCapture={touchEnd}>{label}</button>)}</div>
        </div>
      </>}
      {screen==='menu' && <section className="sortie-panel sortie-menu" aria-label="Flight menu">
        <p className="sortie-kicker">Island sortie</p>
        <h1>LOWLINE</h1>
        <p>Hit the island radar. Stay low, chain kills, and survive the response.</p>
        {best>0 && <p className="sortie-record">Best {best.toLocaleString()}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="sortie-buttons">
          {!error && <button className="sortie-primary" onClick={() => runtime.current?.start()}>Scramble Flight</button>}
          <button onClick={onClassic}>Classic Flight</button>
          <button aria-pressed={!muted} onClick={() => setMuted(audio.toggleMute())}>Sound {muted?'off':'on'}</button>
        </div>
        {!error && <Controls />}
      </section>}
      {screen==='paused' && <div className="sortie-overlay"><section className="sortie-panel" aria-label="Pause menu">
        <h2>Flight paused</h2>
        <Controls />
        <div className="sortie-buttons">
          <button className="sortie-primary" autoFocus onClick={() => runtime.current?.resume()}>Resume</button>
          <button onClick={() => runtime.current?.start()}>Restart</button>
          <button onClick={() => runtime.current?.menu()}>Main menu</button>
          <button aria-pressed={!muted} onClick={() => setMuted(audio.toggleMute())}>Sound {muted?'off':'on'}</button>
        </div>
      </section></div>}
      {screen==='over' && result && <div className="sortie-overlay"><section className="sortie-panel" aria-label="Sortie results">
        <p className="sortie-kicker">{result.reason}</p>
        <h2>Sortie complete</h2>
        <p className="sortie-score">{result.score.toLocaleString()} points</p>
        <p>{result.kills} downed · {Math.floor(result.seconds/60)}m {result.seconds%60}s airborne · Best {best.toLocaleString()}</p>
        <div className="sortie-buttons">
          <button className="sortie-primary" autoFocus onClick={() => runtime.current?.start()}>Fly again</button>
          <button onClick={() => runtime.current?.menu()}>Main menu</button>
        </div>
      </section></div>}
    </main>
  );
}
