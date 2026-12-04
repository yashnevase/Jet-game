import {useEffect,useRef,useState} from 'react';
import {aircraft,defaultKeys,keyName} from './options.js';
import {hangarModels,paints} from './hangarModels.js';
import {litFace} from './meshLighting.js';

function Preview({plane}) {
  const ref=useRef(null);
  useEffect(()=>{
    const c=ref.current.getContext('2d');
    let frame;
    const draw=t=>{
      c.clearRect(0,0,360,134);
      const a=(t-start)*.00023+.85,co=Math.cos(a),si=Math.sin(a);
      const project=([x,y,z])=>{
        const d=x*si+z*co;
        return [180+(x*co-z*si)*8.2,72+(d*.54-y*.84)*8.2,d*.84+y*.54];
      };
      const light=[-.7*co+.34*si,.63,.7*si+.34*co];
      const viewer=[si*.84,.54,co*.84];
      const faces=hangarModels[plane].map(face=>{
        const ps=face.points.map(project);
        return {ps,fill:litFace(face,paints[plane][face.tone],light,viewer),z:ps.reduce((a,v)=>a+v[2],0)/ps.length};
      }).sort((a,b)=>a.z-b.z);
      for(const {ps,fill} of faces){c.beginPath();ps.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill();}
      frame=requestAnimationFrame(draw);
    };
    const start=performance.now();
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[plane]);
  return <canvas className="hangar-preview" ref={ref} width="360" height="134" aria-label={aircraft[plane].name+' rotating preview'}/>;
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
  return <div className="sortie-overlay"><section className="sortie-panel workshop">
    <h2>{settings?'Settings':'Modifications'}</h2>
    {settings ? <>
      <p>Choose an action and press a key. Conflicting bindings swap.</p>
      <div className="bind-grid">{Object.entries(bindings).map(([a,k])=><button key={a} onClick={()=>setCapture(a)}>{a.replace(/([A-Z])/g,' $1')} <kbd>{capture===a?'Press key…':keyName(k)}</kbd></button>)}</div>
      <button onClick={()=>{setCapture(null);rebind({...defaultKeys});}}>Reset bindings</button>
      <p>Controller · Left stick steers. A fires, B releases flares, X fires a missile, Y drops bombs. Bumpers roll. LT brakes, RT boosts. View changes camera, Start pauses. D-pad navigates menus.</p>
      <label><input type="checkbox" checked={options.pixels} onChange={e=>change({pixels:e.target.checked})}/> Pixel terrain</label>
    </> : <>
      <Preview plane={options.plane}/>
      <div className="plane-list">{Object.entries(aircraft).map(([id,p])=><button key={id} aria-pressed={id===options.plane} onClick={()=>change({plane:id})}>{p.name}</button>)}</div>
      <p>{jet.role} · Speed {Math.round(jet.speed*100)}% · Turn {Math.round(jet.turn*100)}% · Damage taken {Math.round(jet.armor*100)}%</p>
      <label>Cannon <select value={options.gun} onChange={e=>change({gun:e.target.value})}><option value="rapid">Rapid fire</option><option value="heavy">Heavy cannon</option><option value="spread">Spread shot</option></select></label>
      <label><input type="checkbox" checked={options.bombs} onChange={e=>change({bombs:e.target.checked})}/> Equip bombs</label>
      <label><input type="checkbox" checked={options.missiles} onChange={e=>change({missiles:e.target.checked})}/> Equip auto-lock missiles</label>
    </>}
    <button className="sortie-primary" onClick={back}>Done</button>
  </section></div>;
}
