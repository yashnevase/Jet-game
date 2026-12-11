import {field, frontSurface, middleSector, sectorNames} from './frontMap.js';
import { useEffect, useRef } from 'react';
import { objectives } from './capture.js';
import { surface, WATER } from './world.js';

const objectiveNotes = [
  'Silence the shore radar so the convoy can land.',
  'Clear the relay and cover the route inland.',
  'Raise the final flag and stop both approaching rovers.',
];

function IslandChart({frontline}) {
  const canvas = useRef(null);
  useEffect(() => {
    const c = canvas.current.getContext('2d');
    if (!c) return;
    const { width, height } = c.canvas;
    const left = frontline?field.left:1560, top = frontline?field.north:1300;
    const dx=frontline?(field.right-field.left)/width:5;
    const dz=frontline?(field.south-field.north)/height:5;
    const heightAt=frontline?frontSurface:surface;
    for (let y=0;y<height;y++) {
      for (let x=0;x<width;x++) {
        const h=heightAt(left+x*dx,top+y*dz);
        c.fillStyle=h<=WATER?h>WATER-9?'#286066':'#173e4b'
          :h<62?'#b9a278':h<88?'#73836a':h<112?'#55745e':h<130?'#3c6055':'#2d524b';
        c.fillRect(x,y,1,1);
      }
    }
    if(frontline){
      const depth=height/sectorNames.length;
      c.font='bold 10px monospace';c.textAlign='center';
      sectorNames.forEach((name,i)=>{
        const y=(sectorNames.length-1-i)*depth;
        c.fillStyle=i<middleSector?'#256c66aa':i===middleSector?'#8a673eab':'#994530aa';
        c.fillRect(0,y,width,depth-1);
        c.fillStyle='#fff4d4';
        c.fillText(name.toUpperCase(),width/2,y+depth*.5+3);
      });
      c.fillStyle='#ffe1a0';
      for(let x=0;x<width;x+=10)c.fillRect(x,height/2,6,1);
      return;
    }
    const markers=objectives.map(([,x,z])=>[Math.round((x-left)/dx),Math.round((z-top)/dz)]);
    c.strokeStyle='#ffe2a2';
    c.setLineDash([3,3]);
    c.beginPath();
    c.moveTo(markers[0][0],height-1);
    for(const [x,y] of markers)c.lineTo(x,y);
    c.stroke();
    c.font='bold 8px monospace';
    c.textAlign='center';
    c.textBaseline='middle';
    markers.forEach(([x,y],index)=>{
      c.fillStyle='#121f2a';
      c.fillRect(x-6,y-6,13,13);
      c.fillStyle='#ffe2a2';
      c.fillText(index+1,x,y+1);
    });
    c.fillStyle='#e1ece4';
    c.fillText('N',12,12);
    c.fillRect(12,19,1,8);
    c.fillRect(10,21,5,1);
  },[frontline]);
  return <canvas ref={canvas} width="204" height="192" className="capture-chart" role="img"
    aria-label={frontline?'Breakwater chart with seven sectors and the center line at Signal Crossing':'Kestrel Island chart showing the convoy route from Shore Gate north through Relay Ridge to North Battery'}/>;
}

export function CaptureBriefing({start,back,frontline}) {
  return <div className="sortie-overlay">
    <section className="sortie-panel capture-briefing" aria-labelledby="capture-heading">
      <p className="sortie-kicker">{frontline?'Breakwater · Frontline':'Kestrel Island · Area Capture'}</p>
      <h2 id="capture-heading">{frontline?'Hold the Line':'Open the Channel'}</h2>
      <p>{frontline?'Two convoys meet at Signal Crossing. Fly cover for Harbor and push the line to Cinder HQ.':'Harbor Control has relief ships waiting offshore. Clear a route across the island so the convoy can reopen the channel.'}</p>
      <div className="capture-briefing-grid">
        <IslandChart frontline={frontline}/>
        {frontline?<ol>
          <li><strong>Open the next sector</strong><span>Clear its defenders so your ground column can move in and raise the flag.</span></li>
          <li><strong>Hold the current sector</strong><span>Stop amber formations before they take your flag. Use the colored map to see who owns each strip.</span></li>
          <li><strong>Take Cinder HQ</strong><span>Push to their headquarters before they reach Harbor HQ. Low passes over your forward flag speed up repairs.</span></li>
        </ol>:<ol>
          {objectives.map(([name],index)=><li key={name}><strong>{name}</strong><span>{objectiveNotes[index]}</span></li>)}
        </ol>}
      </div>
      <div className="sortie-buttons">
        <button className="sortie-primary" autoFocus onClick={start}>Launch mission</button>
        <button onClick={back}>Back</button>
      </div>
    </section>
  </div>;
}
