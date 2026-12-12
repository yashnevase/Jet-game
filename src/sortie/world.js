export const TILE = 4096;
export const WATER = 53.2;
export const ALPINE_RELIEF = 296;
export const SIZE = 384;
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
export const mix = (a, b, t) => a + (b - a) * t;
export const add = (a, b) => a.map((n, i) => n + b[i]);
export const sub = (a, b) => a.map((n, i) => n - b[i]);
export const scale = (a, k) => a.map(n => n * k);
export const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
export const length = a => Math.hypot(...a);
export const unit = a => scale(a, 1 / (length(a) || 1));
export const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
export const direction = (yaw, pitch) => [Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw)*Math.cos(pitch)];
export const angle = n => Math.atan2(Math.sin(n), Math.cos(n));
// The right vector stays continuous through vertical and inverted flight.
export function flightBasis(yaw,pitch,roll=0) {
  const forward=direction(yaw,pitch);
  const lateral=[Math.cos(yaw),0,Math.sin(yaw)];
  const vertical=cross(lateral,forward);
  const right=add(scale(lateral,Math.cos(roll)),scale(vertical,Math.sin(roll)));
  return { forward,right,up:cross(right,forward) };
}
const wrap = (n, size) => ((n % size) + size) % size;
const islands = [
  [2060, 1790, 460, 680, 98], [2280, 1520, 340, 390, 43],
  [3070, 2290, 440, 530, 96], [1090, 1420, 440, 290, 81],
  [1540, 620, 340, 470, 95], [3290, 760, 530, 280, 72],
  [1160, 3010, 580, 350, 91], [3460, 3370, 490, 280, 84],
  [1820,1990,240,250,23], [2200,1870,170,405,26],
  [3190,2450,250,410,28], [947,1550,250,165,36],
  [1390,2950,210,240,30], [2850,2390,220,190,19],
  [654,2820,120,210,35], [2575,1280,105,150,34],
];
const SITES = [
  { name:'Kestrel Ridge', x:2060,z:1790, units:[['radar',2020,2080],['artillery',2205,1970],['artillery',1980,1640]] },
  { name:'Ember Head', x:3070,z:2290, units:[['artillery',3080,2450],['radar',3170,2190]] },
  { name:'Westwatch', x:1090,z:1420, units:[['artillery',1080,1460],['artillery',950,1640]] },
  { name:'Lantern Point', x:1540,z:620, units:[['radar',1480,755],['artillery',1580,605]] },
  { name:'Copper Reach', x:3290,z:760, units:[['artillery',3270,750],['artillery',3090,770]] },
  { name:'Bramble Bay', x:1160,z:3010, units:[['artillery',1335,3000],['radar',1070,3040]] },
  { name:'Far Beacon', x:3460,z:3370, units:[['radar',3310,3350],['artillery',3490,3400]] },
];

export function nearbySites(pos,radius) {
  const result=[];
  for (let tx=Math.floor((pos[0]-radius)/TILE);tx<=Math.floor((pos[0]+radius)/TILE);tx++) {
    for (let tz=Math.floor((pos[2]-radius)/TILE);tz<=Math.floor((pos[2]+radius)/TILE);tz++) {
      SITES.forEach((site,index)=>{
        const x=site.x+tx*TILE,z=site.z+tz*TILE;
        if (Math.hypot(x-pos[0],z-pos[2])>radius) return;
        result.push({ id:tx+','+tz+':'+index,name:site.name,x,z,
          units:site.units.map(([type,a,b])=>[type,a+tx*TILE,b+tz*TILE]) });
      });
    }
  }
  return result;
}
function hash(x, z) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function noise(x, z, period) {
  const i = Math.floor(x), j = Math.floor(z);
  const fx = x-i, fz = z-j;
  const a = fx*fx*(3-2*fx), b = fz*fz*(3-2*fz);
  const h = (u,v) => hash(wrap(u,period),wrap(v,period));
  return mix(mix(h(i,j),h(i+1,j),a), mix(h(i,j+1),h(i+1,j+1),a), b);
}

let map;
export function terrainTexture() {
  if (map) return map;
  map = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const u = (i+.5)/SIZE, v = (j+.5)/SIZE;
    const x = u*TILE, z = v*TILE;
    const warpX=(noise(u*18+.3,v*18+6.2,18)-.5)*97;
    const warpZ=(noise(u*18+7.8,v*18+.17,18)-.5)*97;
    let peak = 0;
    for (const [cx,cz,rx,rz,h] of islands) {
      const dx = Math.abs(wrap(x+warpX-cx+TILE/2,TILE)-TILE/2)/rx;
      const dz = Math.abs(wrap(z+warpZ-cz+TILE/2,TILE)-TILE/2)/rz;
      peak += h*Math.exp(-2.4*(dx*dx+dz*dz));
    }
    const n = noise(u*30,v*30,30), detail = noise(u*85,v*85,85);
    const ridge=1-Math.abs(noise(u*48+.14,v*48+5.7,48)*2-1);
    const height = 28 + peak + (n-.5)*17 + (detail-.5)*6 + Math.min(1,peak/73)*(ridge-.5)*15;
    // Two folded ridges on either side of the opening approach. Fade before
    // the edge of the repeating tile to keep the neighbouring passes seamless.
    const bend=Math.sin(z*.0035)*110+Math.sin(z*.0092)*35;
    const wall=Math.min(Math.abs(x-1340-bend)/345,Math.abs(x-2680-bend*.72)/360);
    const ridgeEnd=clamp((1-Math.abs(z-1510)/1230)*3,0,1);
    const spur=Math.max(0,1-wall);
    const folds=.64+.25*Math.cos(z*.0082)+.11*Math.cos(z*.024+wall*3);
    const alpine=spur*spur*(3-2*spur)*ridgeEnd*clamp(folds+(n-.5)*.22+ridge*.09,0,1);
    const p = (j*SIZE+i)*4;
    map[p] = Math.round(clamp(height/140,0,1)*255);
    map[p+1] = Math.round(255*(.7*noise(u*9,v*9,9)+.3*detail));
    map[p+2] = Math.round(255*n);
    map[p+3] = Math.round(alpine*255);
  }
  return map;
}

export function surface(x, z, data=terrainTexture(),span=TILE,relief=ALPINE_RELIEF) {
  const u = x/span*SIZE-.5, v = z/span*SIZE-.5;
  const i = Math.floor(u), j = Math.floor(v);
  const h = (a,b) => {
    const p=4*(wrap(b,SIZE)*SIZE+wrap(a,SIZE));
    return (data[p]*140+data[p+3]*relief)/255;
  };
  const value = mix(mix(h(i,j),h(i+1,j),u-i),mix(h(i,j+1),h(i+1,j+1),u-i),v-j);
  return Math.max(WATER,value);
}

export function clearLine(from, to, height=surface) {
  const ray = sub(to, from);
  const steps = Math.min(80, Math.ceil(length(ray)/24));
  for (let i = 1; i < steps; i++) {
    const [x,y,z] = add(from,scale(ray,i/steps));
    if (y < height(x,z)) return false;
  }
  return true;
}
