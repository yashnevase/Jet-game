import { add, angle, scale, sub, surface } from './world.js';

// Ground units follow points on the island and hug the height field.
export function drive(unit, target, speed, dt, height=surface) {
  const delta = sub(target, unit.pos);
  const distance = Math.hypot(delta[0], delta[2]);
  if (distance <= speed * dt) return true;
  unit.yaw = angle(Math.atan2(delta[0], -delta[2]));
  const step = speed * dt / distance;
  unit.pos = add(unit.pos, scale([delta[0], 0, delta[2]], step));
  unit.pos[1] = height(unit.pos[0], unit.pos[2]) + 2.4;
  return false;
}
