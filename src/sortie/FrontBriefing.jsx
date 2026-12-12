import { useEffect, useRef } from 'react';
import { field, frontSurface, middleSector, sectorNames } from './frontMap.js';

function FrontChart() {
  const canvas=useRef(null);
  useEffect(()=>{
    const c=canvas.current.getContext('2d');
    if(!c)return;
    const {width,height}=c.canvas;
    const dx=(field.right-field.left)/width,dz=(field.south-field.north)/height;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const h=frontSurface(field.left+x*dx,field.north+y*dz);
      c.fillStyle=h<54?'#183c47':h<80?'#8a8c66':h<140?'#687658':h<240?'#91836b':h<375?'#a6aaa4':'#d8e0dc';
      c.fillRect(x,y,1,1);
    }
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
  },[]);
  return <canvas ref={canvas} width="204" height="216" className="front-chart" role="img"
    aria-label="Breakwater chart with nine sectors and the center line at Signal Crossing"/>;
}

export function FrontBriefing({start,back}){
  return <div className="sortie-overlay">
    <section className="sortie-panel front-briefing" aria-labelledby="front-heading">
      <p className="sortie-kicker">Breakwater · Frontline</p>
      <h2 id="front-heading">Hold the Line</h2>
      <p>Harbor and Cinder are fighting for the alpine corridor. Fly cover for your column as it pushes north through nine sectors.</p>
      <div className="front-briefing-grid">
        <FrontChart/>
        <ol>
          <li><strong>Clear the defenses</strong><span>Three lanes send staggered waves. Clear a site to let its column through. Secure all three lanes to move the front.</span></li>
          <li><strong>Cover your column</strong><span>Tanks, carriers, and infantry march toward each other. Friendly jets and helicopters fly support. Engineers rebuild rear posts.</span></li>
          <li><strong>Take Cinder HQ</strong><span>Win the valley one sector at a time. Low passes over a forward flag speed up repairs.</span></li>
        </ol>
      </div>
      <div className="sortie-buttons">
        <button className="sortie-primary" autoFocus onClick={start}>Launch mission</button>
        <button onClick={back}>Back</button>
      </div>
    </section>
  </div>;
}
