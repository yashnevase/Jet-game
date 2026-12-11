export const MAX_PLAYERS = 6;
export const SCORE_LIMIT = 10;
export const ROUND_SECONDS = 240;
export const SNAPSHOT_HZ = 20;
export const ARENA = { x: 2090, z: 1990, radius: 1220, ceiling: 970 };

const number=(x,min,max)=>Number.isFinite(x)?Math.max(min,Math.min(max,x)):0;
export function cleanInput(input) {
  return {
    turn:number(input?.turn,-1,1),pitch:number(input?.pitch,-1,1),
    roll:Math.sign(number(input?.roll,-1,1)),
    boost:number(input?.boost,0,1),brake:number(input?.brake,0,1),
    fire:input?.fire===true,missile:input?.missile===true,flare:input?.flare===true,
  };
}

export function outsideArena(pos,margin=0) {
  return Math.hypot(pos[0]-ARENA.x,pos[2]-ARENA.z)>ARENA.radius+margin || pos[1]>ARENA.ceiling+margin;
}
