// Original twin-engine airframe. Local X is starboard and +Z points along the nose.
const faces=[];
const face=(tone,...points)=>faces.push({tone,points});
const join=(a,b,tones)=>{
  for (let i=0;i<a.length;i++) {
    const j=(i+1)%a.length;
    face(tones[i%tones.length],a[i],a[j],b[j],b[i]);
  }
};
const ring=(x,y,z,rx,ry,sides=8)=>Array.from({length:sides},(_,i)=>{
  const a=(i+.5)*2*Math.PI/sides;
  return [x+Math.cos(a)*rx,y+Math.sin(a)*ry,z];
});
const fuselage=[
  ring(0,.12,-8,1.45,1.05),ring(0,.18,-3,2.1,1.38),ring(0,.23,3.8,1.48,1.27),
  ring(0,.08,9.4,.84,.68),ring(0,-.08,13.2,.035,.035),
];
for (let i=1;i<fuselage.length;i++) join(fuselage[i-1],fuselage[i],
  i===4 ? [5,5,5,5,6,6,6,6] : [1,0,0,1,2,3,3,2]);

const glass=[
  ring(0,1.03,1.1,.85,.43),ring(0,1.52,3.8,1.04,.86),
  ring(0,1.20,6.6,.78,.43),ring(0,.91,7.9,.39,.22),
];
for (let i=1;i<glass.length;i++) join(glass[i-1],glass[i],[7,8,7,5,5,5,5,5]);
face(9,[-.87,2.1,3.8],[-.34,2.34,3.72],[-.47,1.61,6.5],[-.63,1.57,6.35]);

for (const s of [-1,1]) {
  const point=(x,y,z)=>[s*x,y,z];
  const wing=[point(1.25,.37,5),point(5.5,.15,1.55),point(10.8,-.02,-4.55),
    point(10.34,-.05,-6.1),point(4.2,.04,-5.65),point(1.9,.12,-6.75)];
  face(0,...wing);
  face(3,...wing.map(([x,y,z])=>[x,y-.25,z]));
  face(2,...wing.slice(3));
  face(10,point(7.46,.14,-.55),point(8.55,.10,-1.77),point(7.04,.13,-5.94),point(6.18,.15,-5.84));
  face(11,point(8.67,.10,-1.92),point(9.05,.08,-2.38),point(7.6,.10,-5.98),point(7.21,.13,-5.95));
  face(5,point(10.19,.04,-4.01),point(10.88,.02,-4.52),point(10.40,.02,-6.16),point(9.93,.03,-6.13));
  face(s<0?12:13,point(10.85,.05,-4.55),point(11.02,.04,-4.64),point(10.86,.04,-5.14),point(10.62,.05,-5.05));
  face(1,point(2.1,.14,-5.4),point(5.42,.06,-7.55),point(5.05,.01,-9.5),point(1.95,.13,-8.5));
  face(2,point(4.1,.13,-4.47),point(8.55,.025,-5.08),point(8.4,.02,-5.43),point(4.01,.12,-4.86));
  face(6,point(1.19,.23,7.35),point(2.72,.17,4.52),point(3.08,-.19,2.08),point(1.93,.03,1.98));
  face(5,point(1.93,.03,1.98),point(3.08,-.19,2.08),point(2.98,-.74,2.06),point(1.82,-.76,2.18));
  face(4,point(2.98,-.74,2.06),point(3.08,-.19,2.08),point(3.19,-.3,-2.4),point(3.02,-.98,-1.8));
  face(4,point(7.83,-.14,-4.96),point(8.28,-.13,-4.96),point(8.28,-.49,-2.55),point(7.83,-.52,-2.55));
  face(10,point(7.83,-.49,-2.54),point(8.28,-.49,-2.54),point(8.04,-.50,-1.69));

  const pod=[
    ring(s*2.38,-.32,-9.9,.94,.87,10),ring(s*2.25,-.31,-7.3,1.22,1.02,10),
    ring(s*2.14,-.34,-2.7,1.17,.83,10),ring(s*2.12,-.44,1.1,.97,.62,10),
  ];
  for (let i=1;i<pod.length;i++) join(pod[i-1],pod[i],i===1 ? [4,4,5,4,5] : [1,0,1,2,3]);
  face(5,...pod.at(-1).map(([x,y,z])=>[x,y,z+.04]));

  for (const d of [-.14,.14]) {
    face(d<0?1:2,point(2.48+d,.45,-3.16),point(3.11+d,4.35,-6.7),
      point(3.74+d,4.20,-8.5),point(3.3+d,.3,-9.08));
    face(10,point(2.97+d,3.54,-5.98),point(3.11+d,4.35,-6.7),
      point(3.74+d,4.20,-8.5),point(3.65+d,3.52,-8.61));
  }
}

// Keep the original swept geometry for the wide player jet. Interceptors
// have clipped wings, a shorter nose and splayed fins.
export const wideAirframe=faces;
export const airframe=faces.map(({points,tone})=>({
  tone,
  points:points.map(([x,y,z])=>{
    const outer=Math.max(0,Math.abs(x)-3.6);
    const cant=y>1 && z<0?Math.sign(x)*(y-1)*.42:0;
    return [x-Math.sign(x)*outer*.19+cant,y,z-outer*.38-Math.max(z-3,0)*.17];
  }),
}));
export const liveries={
  player:['#cbd8e3','#a3b4cb','#657e9c','#394d69','#72869b','#1a2538','#29374d',
    '#2e556d','#528998','#d5fff1','#ed7243','#ffe0a3','#ff6462','#87f4bc'],
  enemy:['#cb5750','#94434d','#623b53','#3d3247','#9d7780','#272435','#483447',
    '#383149','#af7c5b','#ffefbb','#fff2d2','#522d42','#ff6462','#87f4bc'],
};
