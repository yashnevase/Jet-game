export const aircraft = {
  sukhoi:{name:'Su-34 Fullback',role:'Armored strike',speed:.96,turn:.91,armor:.78,engines:[-2.38,2.38],paint:['#86b9b4','#519791','#356d72'],
    trait:'Twin bomb racks release a spreading pair per drop. Armored hull, faster repairs, slowest turn.',pairedBombs:true,repair:1.25,spool:3.8},
  rafale:{name:'Rafale M',role:'Agile multirole',speed:1.04,turn:1.13,armor:1,engines:[-1.12,1.12],paint:['#bac5d0','#94a0b2','#6a798a'],
    trait:'Decoy a missile to recover 8 hull per flare volley. Two-second flare reload and tight boosted turns.',flareRepair:8,response:23,boostPenalty:.09,flareCooldown:2},
  tejas:{name:'HAL Tejas',role:'Light interceptor',speed:1.01,turn:1.22,armor:1.12,engines:[0],paint:['#d0d4cf','#aab4bd','#748694'],
    trait:'Roll while boosting for a half-second thrust kick. Tightest turns and lightest hull.',rollKick:58,acceleration:1.45,spool:8},
  lightning:{name:'F-35A Lightning II',role:'Fast interceptor',speed:1.12,turn:.98,armor:.94,engines:[0],paint:['#8a92a1','#636e82','#495469'],
    trait:'Holds an acquired track for 0.85 s as the nose swings away. Fastest cruise, wide radar, broad turns.',trackMemory:.85,radar:1.55,lockRate:1.4},
};
export const defaults={plane:'sukhoi', gun:'rapid', bombs:true, missiles:true,pixels:true,mouseFlight:false,sensitivity:1,invert:false,motion:true};
export function readOptions(key,fallback) {
  try { return {...fallback,...JSON.parse(localStorage.getItem('lowline.'+key))}; } catch {return {...fallback};}
}
export function saveOptions(key,value) {
  try {localStorage.setItem('lowline.'+key,JSON.stringify(value));} catch { /* Private browsing */ }
}
export const defaultKeys={left:'KeyA',right:'KeyD',climb:'KeyW',dive:'KeyS',rollLeft:'KeyQ',rollRight:'KeyE',boost:'ShiftLeft',brake:'KeyR',fire:'Space',missile:'KeyX',bomb:'KeyB',flare:'KeyF',camera:'KeyV',pause:'KeyP',mute:'KeyN'};
export const padActions=['fire','flare','missile','bomb','rollLeft','rollRight','brake','boost','camera','pause'];
export const keyName=code=>code.replace(/^Key|^Digit/,'').replace('ShiftLeft','Left Shift').replace('ShiftRight','Right Shift');
export function samplePad() {
  let pad;
  try {pad=Array.from(navigator.getGamepads?.() || []).find(p=>p?.connected && p.mapping==='standard');} catch { /* Unsupported browser */ }
  const actions=new Set();
  if (!pad) return {actions,x:0,y:0};
  padActions.forEach((name,index)=>{if(pad.buttons[index]?.pressed) actions.add(name);});
  const x=pad.axes[0]||0,y=-(pad.axes[1]||0),radius=Math.hypot(x,y);
  const t=Math.max(0,(Math.min(radius,1)-.12)/.88);
  const response=t*(.65+.35*t)/(radius||1);
  const trigger=i=>Math.max(0,Math.min(1,((pad.buttons[i]?.value??Number(!!pad.buttons[i]?.pressed))-.06)/.94));
  return {actions,x:x*response,y:y*response,boost:trigger(7),brake:trigger(6),buttons:pad.buttons.map(b=>b.pressed)};
}
