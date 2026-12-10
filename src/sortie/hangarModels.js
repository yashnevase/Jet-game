import {wideAirframe,liveries} from './airframe.js';
import {aircraft} from './options.js';

// A repeating motif on each airframe is easier to track in a roll than
// tiny lettering. All panels use the same material indices as the preview.
const squadron={
  sukhoi:['#f17948','#ffe9bf','#144658'],
  tejas:['#ec7840','#fff5cf','#28877c'],
  rafale:['#d34e50','#f5e9d7','#304d81'],
  lightning:['#f3ba4a','#fff2c7','#2f3d57'],
};

function livery(id,plane){
  const paint=[...plane.paint,...liveries.player.slice(3),'#728d92','#3c797e'];
  const [accent,stripe,trim]=squadron[id];
  paint[10]=accent;
  paint[11]=stripe;
  paint[14]=trim;
  if(id==='lightning'){
    paint[7]='#8a5432';
    paint[8]='#d6a04d';
    paint[9]='#fff0af';
  }
  return paint;
}

function glazing(mesh,wide,stealth) {
  // A raised front windscreen, a narrow canopy bow and a tapered rear fairing.
  const width=wide?1.8:stealth?1.35:1.06;
  const sections=[[1.15,.4,1.3,.32],[2.45,.92,1.46,.85],[4.7,1,1.52,1.05],
    [4.94,1,1.52,1.04],[6.6,.78,1.34,.72],[8.25,.3,1.04,.18]];
  const arches=sections.map(([z,w,y,h])=>[-1,-.72,0,.72,1].map((x,i)=>[x*w*width,y+h*[0,.79,1,.79,0][i],z]));
  for(let i=1;i<arches.length;i++)for(let j=0;j<4;j++){
    const tone=i===3?4:[5,8,7,5][j];
    mesh.push({tone,points:[arches[i-1][j],arches[i-1][j+1],arches[i][j+1],arches[i][j]]});
  }
  mesh.push({tone:9,points:[[-width*.66,2.29,3.25],[-width*.43,2.47,4.62],[-width*.27,2.52,4.62],[-width*.54,2.32,3.25]]});
}

function equipment(mesh,id){
  const face=(tone,...points)=>mesh.push({tone,points});
  const stealth=id==='lightning';
  for(const side of [-1,1]){
    const p=(x,y,z)=>[side*x,y,z];
    // Raised intake lips and a darker compressor tunnel retain their depth
    // in a bank. The shoulder vents use broad marks that survive pixel scaling.
    face(4,p(1.7,.64,4),p(3.05,.42,2.18),p(3.23,.1,2.05),p(1.78,.29,3.94));
    for(const z of [-1.2,-1.75,-2.3]){
      face(5,p(1.22,1.42,z),p(1.84,1.14,z-.22),p(1.85,1.13,z-.37),p(1.23,1.42,z-.15));
    }
    if(stealth){
      // Faceted flush weapon doors and a sawtooth border identify the internal bay.
      face(3,p(.34,-1.44,2.7),p(1.7,-1.06,1.5),p(1.6,-1.15,-4.4),p(.35,-1.43,-5));
      face(4,p(.35,-1.46,2.6),p(.55,-1.43,2.1),p(.35,-1.46,1.5),p(.35,-1.46,-4.9));
      face(11,p(2.07,1.12,-.1),p(2.74,.82,-.8),p(2.82,.76,-1.05),p(2.18,1.07,-.37));
      continue;
    }
    const x=id==='sukhoi'?5.65:id==='rafale'?4.55:3.95;
    face(4,p(x-.18,.12,-3.7),p(x+.18,.12,-3.7),p(x+.18,-1.1,-1.6),p(x-.18,-1.1,-1.6));
    // A tapered drop tank, with separate shoulders, nose and stabilizing fins.
    const sections=[[-6.2,.12],[-4.8,.68],[-.9,.72],[1,.36],[1.8,.025]];
    const rings=sections.map(([z,r])=>Array.from({length:6},(_,i)=>{
      const a=(i+.5)*Math.PI/3;
      return p(x+Math.cos(a)*r,-1.12+Math.sin(a)*r*.88,z);
    }));
    for(let k=1;k<rings.length;k++)for(let i=0;i<6;i++){
      const j=(i+1)%6;
      face([1,0,1,2,3,2][i],rings[k-1][i],rings[k-1][j],rings[k][j],rings[k][i]);
    }
    face(4,p(x,-1.35,-4.5),p(x+1,-1.37,-5.75),p(x+.85,-1.37,-6.3),p(x,-1.35,-5.7));
    face(10,p(x-.54,-.68,-1.25),p(x+.54,-.68,-1.25),p(x+.54,-.68,-1.48),p(x-.54,-.68,-1.48));
  }
}

// Cross-sections run from exhaust to nose. Wing, tail and canard outlines
// are separate surfaces so the planform reads even at small sprite sizes.
function build(id) {
  if(id==='sukhoi') {
    const mesh=wideAirframe.filter(f=>![7,8,9].includes(f.tone)).map(f=>({...f,points:f.points.map(([x,y,z])=>{
      const breadth=z>1?1+.38*Math.max(0,1-Math.abs(z-5)/6):1;
      return [x*breadth,y,z*(z>0?1.1:1.04)];
    })}));
    glazing(mesh,true,false);
    for(const side of [-1,1]){
      const p=(x,y,z)=>[x*side,y,z];
      mesh.push({tone:14,points:[p(2.25,.35,-6),p(5.36,.15,-7.96),p(5.25,.12,-8.42),p(2.25,.30,-6.85)]});
      mesh.push({tone:11,points:[p(2.32,.36,-6.9),p(5.25,.14,-8.45),p(5.18,.13,-8.72),p(2.34,.32,-7.26)]});
      mesh.push({tone:1,points:[p(1.6,.6,5.8),p(4.5,.55,3.2),p(3.9,.6,2.2),p(1.8,.7,3.3)]});
      mesh.push({tone:2,points:[p(0,.8,-6.3),p(1.05,.28,-7.8),p(.25,.16,-13.1),p(0,.38,-13.8)]});
      mesh.push({tone:15,points:[p(2,.48,2.2),p(5,.32,.4),p(7.3,.2,-1.55),p(5.6,.30,-1.2),p(4.6,.38,-2),p(2.7,.46,-1)]});
      for(const z of [-3.9,-4.55,-5.2])mesh.push({tone:4,points:[p(1.55,.75,z),p(2.71,.67,z-.25),p(2.72,.66,z-.43),p(1.56,.75,z-.18)]});
    }
    equipment(mesh,id);
    return mesh;
  }
  const faces=[];
  const face=(tone,...points)=>faces.push({tone,points});
  const stealth=id==='lightning', rafale=id==='rafale';
  const sections=[[-9.8,rafale?2.05:1.25,.98],[-6,stealth?3.2:2.2,1.45],[.6,stealth?3.6:2.05,1.65],[5,1.44,1.19],[9,.72,.66],[12.1,.03,.04]];
  const rings=sections.map(([z,w,h])=>Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4)*w,Math.sin(i*Math.PI/4)*h,z]));
  rings.slice(1).forEach((ring,k)=>ring.forEach((v,i)=>{let j=(i+1)%8;face(k===4?5:[0,0,1,1,2,3,3,2][i],rings[k][i],rings[k][j],ring[j],v);}));
  for(const side of [-1,1]){
    const p=(x,y,z)=>[side*x,y,z];
    const tip=stealth?8.2:rafale?10.9:9.7;
    // Chordwise panels let the leading edge, outer panel and control surfaces
    // hold their own shading when the whole aircraft is only 80 pixels wide.
    const panel=(span,chord)=>{
      const root=stealth?3.8:rafale?3.45:5.7;
      const edge=root+((stealth?-.7:rafale?-3.8:-5.2)-root)*span;
      const rear=stealth?-5.7+.85*span:rafale?-7.9+1.95*span:-7.3+span;
      return p(1+(tip-1)*span-.5*chord*span,(1-span)*(.35-.13*chord),edge+(rear-edge)*chord);
    };
    for(const [start,end] of [[0,.42],[.42,.78],[.78,1]]){
      for(const [front,back,tone] of [[0,.12,1],[.12,.7,start===.42?1:0],[.7,.77,4],[.77,1,2]])
        face(tone,panel(start,front),panel(end,front),panel(end,back),panel(start,back));
    }
    // Paint follows the swept wing instead of being a screen-facing decal.
    const band=(tone,from,to,sweep)=>{
      const lift=(s,c)=>{
        const [x,y,z]=panel(s,c);
        return [x,y+.05,z];
      };
      face(tone,lift(from,0),lift(to,0),lift(to+sweep,.96),lift(from+sweep,.96));
    };
    if(stealth){
      band(14,.68,.81,.12);
      band(10,.82,.855,.12);
    }else if(rafale){
      band(14,.51,.60,-.14);
      band(11,.60,.66,-.14);
      band(10,.66,.74,-.14);
      face(14,p(1.7,.96,5.32),p(4.5,.83,3.34),p(4.05,.89,3.4),p(1.65,.96,4.93));
    }else{
      band(10,.66,.73,.09);
      band(11,.73,.79,.09);
      band(14,.79,.86,.09);
    }
    // Recessed access cover and the pair of walkway stripes next to the intake.
    for(const chord of [.32,.42]){
      face(stealth?2:4,panel(.20,chord),panel(.39,chord),panel(.39,chord+.028),panel(.20,chord+.028));
    }
    face(1,panel(.48,.43),panel(.59,.43),panel(.62,.51),panel(.48,.52));
    face(2,p(1.55,.64,4),p(3.1,.4,2),p(3.07,-.7,-1.7),p(1.56,-1,1.8));
    face(5,p(1.55,.64,4),p(3.1,.4,2),p(2.75,-.5,2.3),p(1.56,-.75,3.8));
    if(rafale)face(1,p(1,.94,6.6),p(5.1,.78,4.15),p(4.4,.85,3.25),p(1,.88,4.1));
    if(stealth)face(1,p(1,.4,-4.8),p(5.9,.2,-7.5),p(5,.1,-9.9),p(1.2,.23,-8.9));
    const base=stealth?1.95:.12;
    face(1,p(base,.7,-4),p(base+(stealth?1.45:0),4.7,-6.8),p(base+(stealth?1.65:0),4.4,-9.3),p(base,.6,-9.1));
    if(stealth){
      face(14,p(3.45,4.7,-6.8),p(3.63,4.4,-9.3),p(3.14,3.33,-9.26),p(3.01,3.59,-6.13));
      face(10,p(3.48,4.7,-6.8),p(3.65,4.4,-9.3),p(3.55,4.12,-9.3),p(3.35,4.4,-6.6));
      face(4,p(2.9,.39,-6.2),p(5.9,.23,-7.5),p(5,.19,-9.9),p(4.35,.19,-9.75));
    }else{
      // Close the two sides of the fin, including its rear edge in chase view.
      face(4,p(0,4.4,-9.3),p(base,4.4,-9.3),p(base,.6,-9.1),p(0,.6,-9.1));
      face(14,p(base+.03,3.55,-6.1),p(base+.03,3.3,-9.24),p(base+.03,2.65,-9.21),p(base+.03,3,-5.67));
    }
    // The rails and fin caps remain visible when the wing is edge-on.
    if(!stealth){
      face(4,p(tip-.25,.19,-6.5),p(tip+.12,.21,-6.4),p(tip+.12,.21,-3.5),p(tip-.2,.19,-3.15));
      face(10,p(base,4,-6.35),p(base,4.75,-6.8),p(base,4.45,-9.3),p(base,3.93,-9.24));
    }
  }
  glazing(faces,false,stealth);
  // A dorsal fairing with split shoulder panels links the canopy to the tail.
  for(const sign of [-1,1]){
    face(1,[0,1.89,2.2],[sign*.75,1.5,1.1],[sign*.63,1.35,-4.6],[0,1.66,-4.7]);
    face(4,[0,1.66,-4.7],[sign*.63,1.35,-4.6],[sign*.33,1.18,-7],[0,1.24,-7.2]);
  }
  for(const x of aircraft[id].engines){
    const r=rafale?.93:1.22;
    const ring=(z,radius)=>Array.from({length:10},(_,i)=>{
      const a=i*Math.PI/5;
      return [x+radius*Math.cos(a),-.1+radius*.83*Math.sin(a),z];
    });
    const lip=ring(-10.1,r),root=ring(-8.45,r*1.13);
    lip.forEach((v,i)=>face(i%2?4:6,v,lip[(i+1)%10],root[(i+1)%10],root[i]));
    face(5,...lip);
  }
  equipment(faces,id);
  return faces;
}
export const hangarModels=Object.fromEntries(Object.keys(aircraft).map(id=>[id,build(id)]));
export const paints=Object.fromEntries(Object.entries(aircraft).map(([id,p])=>[id,livery(id,p)]));
