import {useRef} from 'react';

export function TouchStick({axes}) {
  const active=useRef(null);
  const move=e=>{
    if(e.pointerId!==active.current)return;
    const el=e.currentTarget,box=el.getBoundingClientRect();
    const x=(e.clientX-box.left-box.width/2)/(box.width*.39);
    const y=(e.clientY-box.top-box.height/2)/(box.height*.39);
    const radius=Math.max(1,Math.hypot(x,y));
    axes.current={x:x/radius,y:-y/radius};
    el.style.setProperty('--dx',x/radius*27+'px');
    el.style.setProperty('--dy',y/radius*27+'px');
  };
  const release=e=>{
    if(e.pointerId!==active.current)return;
    active.current=null;axes.current={x:0,y:0};
    e.currentTarget.style.removeProperty('--dx');e.currentTarget.style.removeProperty('--dy');
  };
  return <div className="touch-stick" role="group" aria-label="Flight stick" onPointerDown={e=>{
    if(active.current!==null)return;
    e.preventDefault();active.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);move(e);
  }} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}><i/></div>;
}
