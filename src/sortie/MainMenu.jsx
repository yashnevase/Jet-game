import {aircraft, keyName} from './options.js';
import {Preview} from './Workshop.jsx';

export function MainMenu({options,bindings,best,error,muted,online,start,capture,frontline,open,toggleSound}) {
  const plane=aircraft[options.plane];
  return <section className="sortie-panel launch-screen" aria-label="Flight menu">
    <div className="launch-briefing">
      <p className="sortie-kicker">Island sortie</p>
      <h1>LOWLINE</h1>
      <p className="launch-objective">Fly low. Chain kills. Survive the response.</p>
      {error && <p role="alert">{error}</p>}
      <div className="launch-actions">
        {!error && <button className="sortie-primary" onClick={start}>Scramble Flight</button>}
        {!error && <button onClick={online}>Online Deathmatch</button>}
        {!error && <button onClick={frontline}>Frontline</button>}
        {!error && <button onClick={capture}>Area Capture</button>}
        <button onClick={()=>open('hangar')}>Modifications</button>
        <button onClick={()=>open('guide')}>Flight guide</button>
        <button onClick={()=>open('settings')}>Settings</button>
        <button aria-pressed={!muted} onClick={toggleSound}>Sound {muted?'off':'on'}</button>
      </div>
      {best>0 && <p className="sortie-record">Personal best · {best.toLocaleString()}</p>}
    </div>
    <figure className="launch-plane">
      <Preview plane={options.plane} hero motion={options.motion}/>
      <figcaption>{plane.name}<span>{plane.role}</span></figcaption>
    </figure>
    <footer className="launch-keys">
      {['climb','dive','fire','missile','bomb','flare','camera'].map(action=>
        <span key={action}><kbd>{keyName(bindings[action])}</kbd> {action}</span>)}
    </footer>
  </section>;
}
