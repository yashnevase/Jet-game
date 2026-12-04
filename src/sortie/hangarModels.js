import {airframe,liveries} from './airframe.js';
import {aircraft} from './options.js';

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

// Cross-sections run from exhaust to nose. Wing, tail and canard outlines
// are separate surfaces so the planform reads even at small sprite sizes.
function build(id) {
  if(id==='sukhoi') {
    const mesh=airframe.filter(f=>![7,8,9].includes(f.tone)).map(f=>({...f,points:f.points.map(([x,y,z])=>{
      const breadth=z>1?1+.38*Math.max(0,1-Math.abs(z-5)/6):1;
      return [x*breadth,y,z*(z>0?1.1:1.04)];
    })}));
    glazing(mesh,true,false);
    for(const side of [-1,1]){
      const p=(x,y,z)=>[x*side,y,z];
      mesh.push({tone:1,points:[p(1.6,.6,5.8),p(4.5,.55,3.2),p(3.9,.6,2.2),p(1.8,.7,3.3)]});
      mesh.push({tone:2,points:[p(0,.8,-6.3),p(1.05,.28,-7.8),p(.25,.16,-13.1),p(0,.38,-13.8)]});
      mesh.push({tone:15,points:[p(2,.48,2.2),p(5,.32,.4),p(7.3,.2,-1.55),p(5.6,.30,-1.2),p(4.6,.38,-2),p(2.7,.46,-1)]});
      for(const z of [-3.9,-4.55,-5.2])mesh.push({tone:4,points:[p(1.55,.75,z),p(2.71,.67,z-.25),p(2.72,.66,z-.43),p(1.56,.75,z-.18)]});
    }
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
    if(!stealth)face(10,panel(.9,.65),panel(1,.65),panel(1,1),panel(.9,1));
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
    // The rails and fin caps remain visible when the wing is edge-on.
    if(!stealth){
      face(4,p(tip-.25,.19,-6.5),p(tip+.12,.21,-6.4),p(tip+.12,.21,-3.5),p(tip-.2,.19,-3.15));
      face(10,p(base,4,-6.35),p(base,4.75,-6.8),p(base,4.45,-9.3),p(base,3.93,-9.24));
    }
  }
  glazing(faces,false,stealth);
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
  return faces;
}
export const hangarModels=Object.fromEntries(Object.keys(aircraft).map(id=>[id,build(id)]));
export const paints=Object.fromEntries(Object.entries(aircraft).map(([id,p])=>[id,[...p.paint,...liveries.player.slice(3),'#728d92','#3c797e']]));
