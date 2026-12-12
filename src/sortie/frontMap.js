import { SIZE, clamp, surface } from './world.js';

export const FRONT_SPAN=24576;
export const FRONT_RELIEF=780;
export const field={left:8100,right:16640,north:4320,south:20260};
export const sectorNames=['Harbor HQ','Juniper Shelf','Orchard','Canal Lock','Signal Crossing','Rail Yard','Quarry','High Pass','Cinder HQ'];
export const middleSector=Math.floor(sectorNames.length/2);
export const sectorDepth=(field.south-field.north)/sectorNames.length;
export const centerLine=(field.north+field.south)/2;
export const fieldCenter=(field.left+field.right)/2;
export const sectorZ=index=>field.south-(index+.5)*sectorDepth;
export const roadX=z=>fieldCenter+Math.sin((z-centerLine)*.0011)*230+Math.sin((z-centerLine)*.0025)*82;
export const frontOffsets=[0,-280,-370,270,0,350,-295,210,0];
export const siteOffsets=[-1120,0,1120];
let pixels;

const smooth=(lo,hi,value)=>{
  const q=clamp((value-lo)/(hi-lo),0,1);
  return q*q*(3-2*q);
};
const bell=(v,width)=>Math.exp(-((v/width)**2));

export function frontTexture(){
  if(pixels)return pixels;
  pixels=new Uint8Array(SIZE*SIZE*4);
  const ranges=[
    [-1,2790,1120,555],[-1,1800,2840,436],[-1,3370,1860,665],[-1,4850,1590,560],[-1,6400,2310,376],
    [1,2920,1240,625],[1,1550,2430,325],[1,2550,2250,544],[1,4160,1770,620],[1,5920,1810,562],[1,6700,2110,324],
  ];
  for(let row=0;row<SIZE;row++)for(let col=0;col<SIZE;col++){
    const x=(col+.5)*FRONT_SPAN/SIZE,z=(row+.5)*FRONT_SPAN/SIZE;
    const edge=Math.min(x-field.left,field.right-x,z-field.north,field.south-z);
    const base=smooth(-198,170,edge);
    const axis=roadX(z),offset=x-axis;
    const az=2025+(z-centerLine)*.42;
    const valley=smooth(450,2650,Math.abs(offset));
    const rolling=8*Math.sin(z*.0041+x*.0027)+4*Math.sin(z*.012-x*.007);
    const basin=9*bell(z-sectorZ(3)+68+Math.sin(offset*.004)*60,85);
    let alpine=0;
    for(const [side,mid,distance,peak] of ranges){
      const spine=axis+side*(distance*1.43+Math.sin(z*.0042+side)*105);
      const gullies=.82+.12*Math.cos(z*.010+(x-spine)*.009)+.06*Math.cos(z*.026-x*.021);
      const shape=bell(x-spine,1250)*bell(az-mid,660);
      alpine=Math.max(alpine,peak*shape*gullies);
    }
    const rockShelf=valley*(18+12*Math.cos(z*.003+x*.004));
    const height=31+base*(56+rolling+rockShelf-basin);
    const i=(row*SIZE+col)*4;
    pixels[i]=Math.round(clamp(height/140,0,1)*255);
    pixels[i+1]=Math.round(128+43*Math.sin(x*.004+Math.cos(z*.008))+28*Math.sin(z*.023+x*.019));
    pixels[i+2]=Math.round(127+51*Math.cos(x*.027-z*.016)+22*Math.sin(x*.084+z*.12));
    pixels[i+3]=Math.round(clamp(alpine*smooth(-310,110,edge)/FRONT_RELIEF,0,1)*255);
  }
  return pixels;
}

export const frontSurface=(x,z)=>surface(x,z,frontTexture(),FRONT_SPAN,FRONT_RELIEF);
