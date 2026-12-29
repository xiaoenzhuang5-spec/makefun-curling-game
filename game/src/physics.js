// Frostline — stone physics: sliding friction, curl from spin, elastic
// stone-on-stone collisions, hog/back/side removal and end scoring.
// Pure functions over plain stone objects, so the AI and the aim predictor
// can simulate shots on clones without touching the live game.

import {
  BACK_X, CENTER_Y, CURL_COEFF, FRICTION, HACK_X, HOG_FAR_X, HOUSE_R, HOUSE_X,
  RESTITUTION, SHEET, STOP_SPEED, STONE_R, SWEEP_FRICTION_FACTOR, clamp,
  speedForPower,
} from './config.js';

let nextId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextId++,
    team,
    x, y,
    vx: 0, vy: 0,
    spin: 0, // -3..3, sign = curl direction
    angle: 0, // handle rotation, purely visual
    active: true, // still in play (not removed)
    thrown: false, // the stone currently being delivered
    contacted: false, // touched another stone during this delivery
    seed: (nextId * 7919) % 100000, // granite speckle pattern
  };
}

export const stoneSpeed = (s) => Math.hypot(s.vx, s.vy);
export const isMoving = (s) => s.active && stoneSpeed(s) > STOP_SPEED;
export const anyMoving = (stones) => stones.some(isMoving);

// A stone is out when it has fully crossed a side board or the back line.
export function isOut(s) {
  return (
    s.y - STONE_R > SHEET.y + SHEET.h ||
    s.y + STONE_R < SHEET.y ||
    s.x - STONE_R > BACK_X + 26 ||
    s.x + STONE_R < SHEET.x - 10
  );
}

// Advance every stone by dt. `sweeping` is the id of the stone being swept
// (its friction drops); returns collision events for sound and effects.
export function stepWorld(stones, dt, sweepingId = -1) {
  const events = [];
  for (const s of stones) {
    if (!s.active) continue;
    const speed = stoneSpeed(s);
    if (speed <= 0) continue;

    // Curl: lateral acceleration perpendicular to travel. It bites harder as
    // the stone slows, which is what makes late curl so dramatic in curling.
    if (s.spin !== 0 && speed > STOP_SPEED) {
      const late = clamp(1.28 - speed / 360, 0.3, 1.18);
      // Sweeping also holds the line: a swept stone curls less.
      const a = s.spin * CURL_COEFF * late * (s.id === sweepingId ? 0.55 : 1);
      s.vx += (-s.vy / speed) * a * dt;
      s.vy += (s.vx / speed) * a * dt;
    }

    // Friction: constant deceleration along the direction of travel.
    const friction = FRICTION * (s.id === sweepingId ? SWEEP_FRICTION_FACTOR : 1);
    const newSpeed = Math.max(0, speed - friction * dt);
    if (newSpeed === 0) {
      s.vx = 0; s.vy = 0;
    } else {
      const k = newSpeed / speed;
      s.vx *= k; s.vy *= k;
    }

    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += (s.spin * 0.85 + newSpeed * 0.0016) * dt;
  }

  // Collisions: equal masses, impulse along the line of centres, a little
  // tangential drag so hit stones do not slide forever sideways.
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.active) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.active) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const minD = STONE_R * 2;
      if (d2 >= minD * minD || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // Separate the overlap so stones never interpenetrate visually.
      const push = (minD - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;

      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = (-(1 + RESTITUTION) * rel) / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // Tangential friction and a hint of spin transfer.
        const tx = -ny; const ty = nx;
        const tang = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty;
        a.vx += tang * 0.04 * tx; a.vy += tang * 0.04 * ty;
        b.vx -= tang * 0.04 * tx; b.vy -= tang * 0.04 * ty;
        a.spin = clamp(a.spin + tang * 0.004, -3, 3);
        b.spin = clamp(b.spin - tang * 0.004, -3, 3);
        a.contacted = true;
        b.contacted = true;
        events.push({
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          strength: clamp(-rel / 320, 0.08, 1),
        });
      }
    }
  }
  return events;
}

// Release a stone from the hack. angle is radians from the centre line.
export function releaseStone(s, angle, power, spin) {
  const speed = speedForPower(power);
  s.vx = Math.cos(angle) * speed;
  s.vy = Math.sin(angle) * speed;
  s.spin = spin;
  s.thrown = true;
  s.contacted = false;
}

export const cloneStones = (stones) => stones.map((s) => ({ ...s }));

// Simulate one delivery on clones. Used for the player's dotted aim path and
// for the AI's shot search. Returns the final stones, the thrown stone's
// path, and whether it made contact.
export function simulateShot(stones, team, angle, power, spin, dt = 1 / 60) {
  const sim = cloneStones(stones);
  const thrown = makeStone(team, HACK_X, CENTER_Y);
  thrown.id = -999;
  releaseStone(thrown, angle, power, spin);
  sim.push(thrown);
  const path = [{ x: thrown.x, y: thrown.y }];
  let contactPoint = null;
  let steps = 0;
  while (anyMoving(sim) && steps < 60 * 16) {
    stepWorld(sim, dt);
    steps++;
    for (const s of sim) if (s.active && isOut(s)) { s.active = false; s.vx = 0; s.vy = 0; }
    if (steps % 3 === 0) path.push({ x: thrown.x, y: thrown.y });
    if (thrown.contacted && !contactPoint) {
      contactPoint = { x: thrown.x, y: thrown.y };
    }
  }
  path.push({ x: thrown.x, y: thrown.y });
  return { stones: sim, thrown, path, contacted: thrown.contacted, contactPoint };
}

// Simplified hog-line rule: a delivered stone that stops short of the far
// hog line without touching another stone is removed from play.
export function hogViolation(thrown) {
  return thrown.active && !thrown.contacted && thrown.x + STONE_R < HOG_FAR_X;
}

export const distToButton = (s) => Math.hypot(s.x - HOUSE_X, s.y - CENTER_Y);
export const inHouse = (s) => s.active && distToButton(s) <= HOUSE_R + STONE_R;

// Score an end: the team with the stone closest to the button scores one
// point for each of its stones closer than the opponent's best.
export function scoreEnd(stones) {
  const live = stones.filter(inHouse).sort((a, b) => distToButton(a) - distToButton(b));
  if (live.length === 0) return { team: null, points: 0, counting: [], shot: null };
  const winner = live[0].team;
  const oppBest = live.find((s) => s.team !== winner);
  const limit = oppBest ? distToButton(oppBest) : Infinity;
  const counting = live.filter((s) => s.team === winner && distToButton(s) < limit);
  return { team: winner, points: counting.length, counting: counting.map((s) => s.id), shot: live[0] };
}

// Who is counting right now, and by how much (for HUD and AI evaluation).
export function countingNow(stones) {
  const r = scoreEnd(stones);
  return r.team ? { team: r.team, points: r.points } : { team: null, points: 0 };
}
