import { add, angle, scale, sub, surface } from './world.js';

export const objectives = [
  ['Shore Gate', 2040, 2080, [['radar', 2020, 2080]]],
  ['Relay Ridge', 2090, 1870, [['artillery', 2130, 1880], ['radar', 2050, 1845]]],
  ['North Battery', 2020, 1610, [['artillery', 2050, 1600], ['artillery', 1990, 1640]]],
];

export function startCapture(g) {
  g.enemies = [];
  g.sites.clear();
  g.sector = 'Kestrel Island';
  const points = objectives.map(([name, x, z, units]) => ({
    name, pos: [x, surface(x, z), z], held: false, counterSent: false, captures: 0,
    defenders: units.map(([kind, a, b]) => g.spawn(kind, a, b)),
  }));
  g.mission = { points, convoy: [], counters: [], next: points[0], won: false, sitesLost: 0 };
  g.announce('Harbor Control · Open the way for the relief convoy');
}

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

export function updateCapture(g, dt) {
  const mission = g.mission;
  for (const unit of mission.counters) {
    if (unit.hp <= 0 || !drive(unit, unit.objective.pos, 16, dt)) continue;
    unit.hp = 0;
    const point = unit.objective;
    if (!point.held) continue;
    point.held = false;
    mission.sitesLost++;
    point.defenders = [g.spawn('artillery', point.pos[0], point.pos[2])];
    g.announce(point.name + ' retaken');
  }
  mission.counters = mission.counters.filter(unit => unit.hp > 0);
  const next = mission.points.find(point => !point.held);
  if (mission.next !== next) mission.convoy = [];
  mission.next = next;
  if (!next) {
    if (!mission.counters.length) {
      mission.won = true;
      g.over = 'Kestrel Island secured';
    }
    return;
  }
  if (next.defenders.some(unit => unit.hp > 0)) return;
  if (!mission.convoy.length) {
    mission.convoy = [-9, 9].map(offset => {
      const x = next.pos[0] + offset, z = next.pos[2] + 112;
      return { type: 'rover', friendly: true, pos: [x, surface(x, z) + 2.4, z],
        yaw: 0, pitch: 0, roll: 0, target: add(next.pos, [offset, 0, 0]) };
    });
    g.announce('Convoy advancing on ' + next.name);
  }
  const arrivals = mission.convoy.map(unit => drive(unit, unit.target, 21, dt));
  if (!arrivals.every(Boolean)) return;
  next.held = true;
  next.captures++;
  mission.convoy = [];
  g.score += 350;
  g.announce(next.name + ' captured');
  if (!next.counterSent) {
    next.counterSent = true;
    const last = next === mission.points.at(-1);
    for (const [dx, dz] of last ? [[210, -144], [245, 125]] : [[70, -230]]) {
      const x = next.pos[0] + dx, z = next.pos[2] + dz;
      const unit = g.spawn('rover', x, z, surface(x, z) + 2.4);
      unit.objective = next;
      mission.counters.push(unit);
    }
    g.announce(last?'Harbor Control · Hold North Battery':'Counterattack headed for ' + next.name);
  }
}
