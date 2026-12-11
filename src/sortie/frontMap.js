import { SIZE, TILE, clamp, surface } from './world.js';

export const field = { left: 1080, right: 3020, north: 500, south: 3550 };
export const sectorNames = ['Harbor HQ','Orchard','Canal Lock','Signal Crossing','Rail Yard','Quarry','Cinder HQ'];
export const middleSector = Math.floor(sectorNames.length/2);
export const sectorDepth = (field.south-field.north)/sectorNames.length;
export const centerLine = (field.north+field.south)/2;
export const fieldCenter = (field.left+field.right)/2;
export const sectorZ = index => field.south-(index+.5)*sectorDepth;
let pixels;

export function frontTexture() {
  if (pixels) return pixels;
  pixels=new Uint8Array(SIZE*SIZE*4);
  for(let row=0;row<SIZE;row++)for(let col=0;col<SIZE;col++){
    const x=(col+.5)*TILE/SIZE,z=(row+.5)*TILE/SIZE;
    const edge=Math.min(x-field.left,field.right-x,z-field.north,field.south-z);
    const rise=clamp((edge+108)/170,0,1);
    const lane=Math.min(1,Math.abs(x-fieldCenter)/600);
    const folds=Math.cos(z*.010+x*.002)*6 + Math.sin(z*.021-x*.013)*2;
    const hills=lane**2*(15+16*Math.sin(z*.004+x*.002));
    const escarpment=Math.exp(-(((x-fieldCenter-535)/230)**2)-(((z-1120)/490)**2))*39;
    const terraces=Math.round(escarpment/7)*7;
    const coast=Math.sin(z*.009)*17+Math.cos(x*.012)*11;
    const west=Math.exp(-(((x-field.left-242)/192)**2)-(((z-1715)/335)**2));
    const east=Math.exp(-(((x-field.right+263)/203)**2)-(((z-1170)/398)**2));
    const relief=Math.max(west,east)*rise*(.78+.22*Math.cos(z*.018+x*.009));
    const channels=8*Math.exp(-(((z-centerLine)/88)**2));
    const h=32+rise*(54+folds+hills+terraces-channels)+coast*(1-rise)*.33;
    const i=(row*SIZE+col)*4;
    pixels[i]=Math.round(clamp(h/140,0,1)*255);
    pixels[i+1]=Math.round(128+48*Math.sin(x*.011+Math.cos(z*.018))+24*Math.sin(z*.056+x*.025));
    pixels[i+2]=Math.round(127+52*Math.cos(x*.018-z*.013)+20*Math.sin(x*.092+z*.19));
    pixels[i+3]=Math.round(relief*93);
  }
  return pixels;
}

export const frontSurface = (x,z) => surface(x,z,frontTexture());

