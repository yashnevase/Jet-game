import {useEffect,useRef,useState} from 'react';
import {aircraft,defaultKeys,keyName} from './options.js';
import {hangarModels,paints} from './hangarModels.js';
import {litFace} from './meshLighting.js';

export function Preview({plane,hero=false,motion=true}) {
  const ref=useRef(null);
  useEffect(()=>{
    const c=ref.current.getContext('2d');
    const moving=motion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame;
    const draw=t=>{
      c.clearRect(0,0,320,184);
      const elapsed=moving?(t-start)/1000:0;
      const a=hero?1.04+Math.sin(elapsed*.47)*.21:elapsed*.29+.85;
      const co=Math.cos(a),si=Math.sin(a);
      const bank=hero ? .12+.08*Math.sin(elapsed*.83) : 0;
      const center=94+(hero?Math.sin(elapsed*1.4)*4:0);
      const project=([x,y,z])=>{
        const d=x*si+z*co;
        const horizontal=x*co-z*si;
        return [160+horizontal*10.6,center+(d*.51-y*.86+horizontal*bank)*10.6,d*.86+y*.51];
      };
      const light=[-.7*co+.34*si,.63,.7*si+.34*co];
      const viewer=[si*.84,.54,co*.84];
      const faces=hangarModels[plane].map(face=>{
        const ps=face.points.map(project);
        return {ps,fill:litFace(face,paints[plane][face.tone],light,viewer),z:ps.reduce((a,v)=>a+v[2],0)/ps.length};
      }).sort((a,b)=>a.z-b.z);
      for(const {ps,fill} of faces){c.beginPath();ps.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill();}
      if(moving)frame=requestAnimationFrame(draw);
    };
    const start=performance.now();
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[plane,hero,motion]);
  return <canvas className={hero?'hero-preview':'hangar-preview'} ref={ref} width="320" height="184" aria-label={aircraft[plane].name+' preview'}/>;
}

export function Workshop({settings,options,change,bindings,rebind,back}) {
  const [capture,setCapture]=useState(null);
  useEffect(()=>{
    if(!capture)return;
    function listen(e){
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat)return;
      if(e.code!=='Escape' && e.code!=='Tab') {
        const next={...bindings};
        const other=Object.keys(next).find(a=>next[a]===e.code);
        if(other)next[other]=next[capture];
        next[capture]=e.code;rebind(next);
      }
      setCapture(null);
    }
    window.addEventListener('keydown',listen,true);
    return ()=>window.removeEventListener('keydown',listen,true);
  },[capture,bindings,rebind]);
  const jet=aircraft[options.plane];
  return <div className="sortie-overlay"><section className="sortie-panel workshop flight-workshop">
    <header>
      <h2>{settings?'Settings':'Modifications'}</h2>
      <button className="sortie-primary" onClick={back}>Done</button>
    </header>
    {settings ? <>
      <div className="flight-options">
        <label>Steering
          <select value={options.sensitivity} onChange={e=>change({sensitivity:Number(e.target.value)})}>
            <option value="0.7">Gentle</option>
            <option value="1">Standard</option>
            <option value="1.3">Sharp</option>
          </select>
        </label>
        <label><input type="checkbox" checked={options.invert} onChange={e=>change({invert:e.target.checked})}/> Invert pitch</label>
        <label><input type="checkbox" checked={options.mouseFlight} onChange={e=>change({mouseFlight:e.target.checked})}/> Mouse flight</label>
        <label><input type="checkbox" checked={options.motion} onChange={e=>change({motion:e.target.checked})}/> Camera motion</label>
        <label><input type="checkbox" checked={options.pixels} onChange={e=>change({pixels:e.target.checked})}/> Pixel terrain</label>
      </div>
      <h3>Keyboard</h3>
      <p>Choose an action and press a key. Conflicting bindings swap.</p>
      <div className="bind-grid">{Object.entries(bindings).map(([a,k])=><button key={a} onClick={()=>setCapture(a)}>{a.replace(/([A-Z])/g,' $1')} <kbd>{capture===a?'Press key…':keyName(k)}</kbd></button>)}</div>
      <button onClick={()=>{setCapture(null);rebind({...defaultKeys});}}>Reset bindings</button>
      <p>Controller · Left stick steers. A fires, B releases flares, X fires a missile, Y drops bombs. Bumpers roll. LT brakes, RT boosts. View changes camera, Start pauses. D-pad navigates menus.</p>
    </> : <>
      <div className="aircraft-bay">
      <div className="aircraft-stand">
        <Preview plane={options.plane} motion={options.motion}/>
        <h3>{jet.name}</h3>
        <p className="sortie-kicker">{jet.role}</p>
        <p>{jet.trait}</p>
      </div>
      <div>
      <div className="plane-list">{Object.entries(aircraft).map(([id,p])=><button key={id} aria-pressed={id===options.plane} onClick={()=>change({plane:id})}>{p.name}</button>)}</div>
      <dl className="aircraft-stats">
        {[['Speed',jet.speed],['Turn',jet.turn],['Durability',1/jet.armor]].map(([label,value])=>
          <div key={label}><dt>{label}</dt><dd><i style={{width:Math.min(100,value*76)+'%'}}/></dd><dd>{Math.round(value*100)}%</dd></div>)}
      </dl>
      <h3>Loadout</h3>
      <label>Cannon <select value={options.gun} onChange={e=>change({gun:e.target.value})}><option value="rapid">Rapid fire</option><option value="heavy">Heavy cannon</option><option value="spread">Spread shot</option></select></label>
      <label><input type="checkbox" checked={options.bombs} onChange={e=>change({bombs:e.target.checked})}/> Equip bombs</label>
      <label><input type="checkbox" checked={options.missiles} onChange={e=>change({missiles:e.target.checked})}/> Equip auto-lock missiles</label>
      </div>
      </div>
    </>}
  </section></div>;
}
