import {cross,dot,sub,unit} from './world.js';

// The same low sun as the terrain shader. Evaluate it in model space so each
// face keeps its material identity while the aircraft banks under the light.
export const sunset=[-.52,.26,-.814];
const normals=new WeakMap();
const ramps=new Map();

function ramp(color) {
  if(ramps.has(color))return ramps.get(color);
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const shades=Array.from({length:8},(_,band)=>{
    const light=band/7;
    const shadow=[.65,.72,.86],warm=[.64,.45,.22];
    const values=rgb.map((v,i)=>Math.min(255,Math.round(v*(shadow[i]+warm[i]*light)+light*[18,11,6][i])));
    return 'rgb('+values.join(',')+')';
  });
  ramps.set(color,shades);
  return shades;
}

export function litFace(face,color,light,viewer) {
  let n=normals.get(face);
  if(!n){
    const [a,b,c]=face.points;
    n=unit(cross(sub(b,a),sub(c,a)));
    normals.set(face,n);
  }
  // Thin fins and wing panels are visible from either side.
  const facing=dot(n,viewer)<0?-1:1;
  const diffuse=dot(n,light)*facing;
  return ramp(color)[Math.min(7,Math.max(0,Math.round((diffuse+.48)*4.9)))];
}
