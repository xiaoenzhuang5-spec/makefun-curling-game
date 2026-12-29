// Frostline — the AI skip. It searches a grid of angles, powers and spins,
// simulating each candidate delivery with the real physics on clones, then
// scores the resulting position: points counting now, stones near the
// button, guards in front of its own counting stones, and penalties for
// throwing its stone away. A small execution error keeps it beatable, and
// the error grows when the AI is comfortably ahead (it relaxes) and shrinks
// in the last end (it focuses).

import { CENTER_Y, HOG_FAR_X, HOUSE_R, HOUSE_X, clamp } from './config.js';
import { distToButton, inHouse, scoreEnd, simulateShot } from './physics.js';

function evaluate(stones, aiTeam, thrown) {
  const foe = aiTeam === 'red' ? 'gold' : 'red';
  const result = scoreEnd(stones);
  let value = 0;
  if (result.team === aiTeam) value += 100 + result.points * 55;
  if (result.team === foe) value -= 100 + result.points * 55;

  for (const s of stones) {
    if (!s.active) continue;
    const d = distToButton(s);
    const sign = s.team === aiTeam ? 1 : -1;
    if (d <= HOUSE_R + 17) value += sign * (46 - d * 0.3); // in the house
    else if (d <= HOUSE_R + 90) value += sign * 7; // knocking on the door
    // A guard sitting between the hog line and the house protects counters.
    if (s.x > HOG_FAR_X - 130 && s.x < HOUSE_X - HOUSE_R - 6 &&
        Math.abs(s.y - CENTER_Y) < 78) {
      value += sign * (result.team === s.team ? 20 : 8);
    }
  }
  if (!thrown.active) value -= 26; // threw it through the house / out
  else if (!inHouse(thrown) && thrown.x < HOG_FAR_X) value -= 14; // hogged
  return value;
}

function gaussian() {
  let u = 0; let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Choose a delivery for `aiTeam`. `context` carries score/end pressure.
export function chooseShot(stones, aiTeam, context = {}) {
  const angles = [];
  for (let a = -0.096; a <= 0.0961; a += 0.016) angles.push(a);
  const powers = [34, 38, 41, 44, 46, 48, 52, 59, 67, 76, 85];
  const spins = [-2, 0, 2];

  const candidates = [];
  for (const angle of angles) {
    for (const power of powers) {
      for (const spin of spins) {
        const sim = simulateShot(stones, aiTeam, angle, power, spin, 1 / 30);
        candidates.push({
          angle, power, spin,
          value: evaluate(sim.stones, aiTeam, sim.thrown) + Math.random() * 4,
          contacted: sim.contacted,
        });
      }
    }
  }
  candidates.sort((a, b) => b.value - a.value);

  // Mostly take the best shot found; occasionally a near-best one, so the
  // AI's strategy varies (draw, guard, freeze, takeout) game to game.
  const pick = Math.random() < 0.82
    ? candidates[0]
    : candidates[Math.min(candidates.length - 1, 1 + Math.floor(Math.random() * 6))];

  // Execution error: tighter late, looser with a big lead.
  const lead = (context.aiTotal ?? 0) - (context.foeTotal ?? 0);
  const pressure = context.lastEnd ? 0.7 : 1;
  const relax = lead >= 4 ? 1.5 : 1;
  const err = pressure * relax;
  const angle = pick.angle + gaussian() * 0.0042 * err;
  const power = clamp(pick.power + gaussian() * 1.5 * err, 8, 100);
  const spin = pick.spin;

  const label = pick.contacted
    ? (power >= 62 ? 'takeout' : 'hit-and-roll')
    : power < 43 ? 'guard' : power < 58 ? 'draw' : 'through the house';
  return { angle, power, spin, label };
}
