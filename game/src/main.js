// Frostline — game state machine and main loop.
// Flow: menu -> aim (player) / aiAim (AI) -> sliding (sweep!) -> settle ->
// next throw ... -> endScore -> next end or matchEnd -> rematch.
// URL params ?scene=cover|aim|slide|score stage deterministic screenshots.

import {
  BUTTONS, CENTER_Y, ENDS_TOTAL, FRICTION, HACK_X, HOG_FAR_X, HOUSE_R, HOUSE_X,
  MAX_AIM_ANGLE, MAX_SPIN, STONES_PER_END, TEAMS, clamp, otherTeam, shotName,
} from './config.js';
import {
  anyMoving, countingNow, distToButton, hogViolation, inHouse, isOut,
  makeStone, releaseStone, scoreEnd, simulateShot, stepWorld, stoneSpeed,
} from './physics.js';
import { chooseShot } from './ai.js';
import { SoundBank } from './audio.js';
import { draw } from './render.js';
import { attachInput } from './input.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundBank();

const state = {
  mode: 'menu',
  stones: [],
  hackStone: null,
  thrownStone: null,
  end: 1,
  hammer: 'gold', // AI holds last rock in end 1; player throws first
  scores: { red: [], gold: [] },
  totals: { red: 0, gold: 0 },
  thrownCount: { red: 0, gold: 0 },
  turnTeam: 'red',
  aim: { angle: 0, power: 46, spin: 1, charging: false, chargeDir: 1, path: [], contact: false },
  aiAim: { angle: 0, power: 46, spin: 0, label: 'draw', t: 0 },
  aiSweepPlan: false,
  sweep: { active: false, stamina: 100, trail: [] },
  particles: [],
  message: '',
  hint: '',
  banner: null,
  bannerT: 0,
  countingIds: [],
  shotStoneId: null,
  lastEndResult: null,
  nextHammer: null,
  winner: null,
  help: false,
  muted: false,
  sceneFreeze: false,
  settleT: 0,
  mouseDown: false,
  spaceDown: false,
  keys: new Set(),
  lastSpin: 1,
};

function banner(text, sub = '', color = '#ffffff', seconds = 1.6) {
  state.banner = { text, sub, color };
  state.bannerT = seconds;
}

function burst(x, y, color, n = 14, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
      life: 0.45 + Math.random() * 0.4, maxLife: 0.85,
      size: 2.4 + Math.random() * 2.6, color,
    });
  }
}

function confetti() {
  const colors = ['#ff5566', '#ffc400', '#39d98a', '#57b6ff', '#ffffff'];
  for (let i = 0; i < 130; i++) {
    state.particles.push({
      x: 240 + Math.random() * 800, y: 120 + Math.random() * 160,
      vx: (Math.random() - 0.5) * 90, vy: 40 + Math.random() * 110,
      life: 1.6 + Math.random() * 1.4, maxLife: 3,
      size: 3 + Math.random() * 3.4,
      color: colors[i % colors.length],
    });
  }
}

// ------------------------------------------------------------- match flow

function newMatch() {
  state.scores = { red: [], gold: [] };
  state.totals = { red: 0, gold: 0 };
  state.end = 1;
  state.hammer = 'gold';
  state.winner = null;
  startEnd();
  banner('END 1', 'You throw first — the AI holds the hammer', '#ffffff', 1.8);
}

function startEnd() {
  state.stones = [];
  state.thrownCount = { red: 0, gold: 0 };
  state.countingIds = [];
  state.shotStoneId = null;
  state.sweep.trail = [];
  state.turnTeam = otherTeam(state.hammer);
  beginTurn();
}

function beginTurn() {
  if (state.thrownCount.red >= STONES_PER_END &&
      state.thrownCount.gold >= STONES_PER_END) {
    finishEnd();
    return;
  }
  state.sweep.trail = [];
  state.sweep.active = false;
  state.sweep.stamina = 100;
  state.thrownStone = null;
  state.hackStone = makeStone(state.turnTeam, HACK_X, CENTER_Y);
  const throwNo = state.thrownCount[state.turnTeam] + 1;
  const isLast = throwNo === STONES_PER_END;

  if (state.turnTeam === 'red') {
    state.mode = 'aim';
    state.aim.angle = 0;
    state.aim.power = 46;
    state.aim.spin = state.lastSpin;
    state.aim.charging = false;
    const now = countingNow(state.stones);
    state.message = now.team === 'red'
      ? `You're counting ${now.points}. Guard it, or add another!`
      : now.team === 'gold'
        ? `Gold is counting ${now.points} — take it out or draw in.`
        : 'House is open. Draw to the button!';
    state.hint = isLast
      ? 'LAST RED STONE · hold & release to throw'
      : 'Mouse aims · hold & release throws · A/D curl';
    if (isLast) banner('LAST ROCK — RED', state.hammer === 'red' ? 'You hold the hammer!' : '', TEAMS.red.ui, 1.4);
  } else {
    state.mode = 'aiAim';
    const shot = chooseShot(state.stones, 'gold', {
      aiTotal: state.totals.gold,
      foeTotal: state.totals.red,
      lastEnd: state.end >= ENDS_TOTAL,
    });
    state.aiAim = { ...shot, t: 1.25 };
    state.aiSweepPlan = Math.random() < 0.75;
    state.message = `AI skip calls: “${shot.label}”${isLast ? ' — last gold stone' : ''}`;
    state.hint = 'Watch the gold line… you sweep only your own stones';
    if (isLast) banner('LAST ROCK — GOLD', state.hammer === 'gold' ? 'AI holds the hammer' : '', TEAMS.gold.ui, 1.4);
  }
  updateAimPath();
}

function throwStone(angle, power, spin) {
  const stone = state.hackStone;
  state.stones.push(stone);
  state.hackStone = null;
  releaseStone(stone, angle, power, spin);
  state.thrownStone = stone;
  state.thrownCount[state.turnTeam]++;
  state.mode = 'sliding';
  state.settleT = 0;
  state.sweep.trail = [{ x: stone.x, y: stone.y }];
  sound.ensure();
  sound.release();
  const who = state.turnTeam === 'red' ? 'Red' : 'Gold';
  state.message = `${who} throws a ${shotName(power)} at ${Math.round(power)}%…`;
  state.hint = state.turnTeam === 'red'
    ? 'Hold SPACE or mouse to sweep — farther and straighter!'
    : 'Gold stone sliding…';
}

function resolveThrow() {
  const stone = state.thrownStone;
  if (stone?.active && hogViolation(stone)) {
    stone.active = false;
    burst(stone.x, stone.y, '#bcd9f5', 10, 80);
    banner('HOGGED!', 'Stopped short of the hog line — stone removed', '#ff8b96', 1.6);
    state.message = 'Hogged! That stone never crossed the far hog line.';
  } else if (stone && !stone.active) {
    state.message = stone.contacted
      ? 'Through the house and out the back!'
      : 'That one sailed right through — too much weight.';
  } else if (stone?.active && inHouse(stone)) {
    const feet = (distToButton(stone) / HOUSE_R * 6).toFixed(1);
    state.message = stone.contacted
      ? `Hit and stayed! ${feet} ft from the button.`
      : `Drawn in — ${feet} ft from the button.`;
  } else if (stone?.active && stone.x > HOG_FAR_X - 150) {
    state.message = 'Guard is up in front of the house.';
  }

  refreshCounting();
  const now = countingNow(state.stones);
  if (now.team) {
    state.hint = now.team === 'red'
      ? `★ Red counting ${now.points} right now`
      : `★ Gold counting ${now.points} right now`;
  } else {
    state.hint = 'Nobody counting yet — house is open';
  }

  state.turnTeam = otherTeam(state.turnTeam);
  beginTurn();
}

function refreshCounting() {
  const r = scoreEnd(state.stones);
  state.countingIds = r.counting;
  state.shotStoneId = r.shot ? r.shot.id : null;
}

function finishEnd() {
  const r = scoreEnd(state.stones);
  state.lastEndResult = r;
  state.scores.red[state.end - 1] = r.team === 'red' ? r.points : 0;
  state.scores.gold[state.end - 1] = r.team === 'gold' ? r.points : 0;
  state.totals.red = state.scores.red.reduce((a, b) => a + (b || 0), 0);
  state.totals.gold = state.scores.gold.reduce((a, b) => a + (b || 0), 0);
  state.nextHammer = r.team ? otherTeam(r.team) : state.hammer;
  refreshCounting();
  state.mode = 'endScore';
  state.message = r.team
    ? `${TEAMS[r.team].label} scores ${r.points} in end ${state.end}.`
    : `Blank end ${state.end} — nobody scores.`;
  state.hint = 'Click or press Enter to continue';
  if (r.team === 'red') { sound.score(r.points); confetti(); }
  else if (r.team === 'gold') sound.concede();
}

function advanceFromEndScore() {
  const tied = state.totals.red === state.totals.gold;
  if (state.end >= ENDS_TOTAL && !tied) {
    state.winner = state.totals.red > state.totals.gold ? 'red' : 'gold';
    state.mode = 'matchEnd';
    state.message = state.winner === 'red' ? 'Champions of the Frostline!' : 'The AI skip wins this one.';
    state.hint = 'Click or press R for a rematch';
    if (state.winner === 'red') { sound.win(); confetti(); } else sound.lose();
    return;
  }
  state.hammer = state.nextHammer;
  state.end++;
  if (state.end > ENDS_TOTAL) {
    banner('EXTRA END!', 'Tied match — winner takes the cup', '#ffd166', 2);
  } else {
    banner(`END ${state.end}`, `Hammer: ${TEAMS[state.hammer].short}`, '#ffffff', 1.6);
  }
  startEnd();
}

// ------------------------------------------------------------------- aim

function updateAimPath() {
  const shot = state.mode === 'aiAim' ? state.aiAim : state.aim;
  const sim = simulateShot(state.stones, state.turnTeam, shot.angle, shot.power, shot.spin);
  let path = sim.path;
  if (sim.contactPoint) {
    const cp = sim.contactPoint;
    let cut = path.findIndex((p) => Math.hypot(p.x - cp.x, p.y - cp.y) < 26);
    if (cut === -1) cut = path.length - 1;
    path = path.slice(0, cut + 1);
    path.push(cp);
  }
  state.aim.path = path;
  state.aim.contact = Boolean(sim.contactPoint);
  if (state.mode === 'aim') state.aim.angle = shot.angle;
}

// ----------------------------------------------------------------- update

function update(dt, time) {
  if (state.bannerT > 0) state.bannerT -= dt;

  // Particles always animate (also in frozen screenshot scenes).
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 60 * dt;
    p.vx *= 0.985;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  if (state.sceneFreeze) {
    if (state.mode === 'sliding' && state.thrownStone) spawnSweepSpray(dt);
    return;
  }

  if (state.mode === 'aim') {
    // Held arrow keys fine-tune the aim.
    if (state.keys.has('ArrowUp')) state.aim.angle -= 0.14 * dt;
    if (state.keys.has('ArrowDown')) state.aim.angle += 0.14 * dt;
    state.aim.angle = clamp(state.aim.angle, -MAX_AIM_ANGLE, MAX_AIM_ANGLE);
    if (state.aim.charging) {
      state.aim.power += state.aim.chargeDir * 58 * dt;
      if (state.aim.power >= 100) { state.aim.power = 100; state.aim.chargeDir = -1; }
      if (state.aim.power <= 4) { state.aim.power = 4; state.aim.chargeDir = 1; }
      sound.chargeTick(Math.round(state.aim.power));
    }
    updateAimPath();
  } else if (state.mode === 'aiAim') {
    state.aiAim.t -= dt;
    if (state.aiAim.t <= 0) {
      throwStone(state.aiAim.angle, state.aiAim.power, state.aiAim.spin);
    }
  } else if (state.mode === 'sliding') {
    updateSliding(dt);
  }
}

function spawnSweepSpray(dt) {
  const s = state.thrownStone;
  if (!s?.active) return;
  const speed = stoneSpeed(s);
  if (speed < 12) return;
  const ux = s.vx / speed;
  const uy = s.vy / speed;
  const n = Math.random() < dt * 90 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const side = (Math.random() - 0.5) * 44;
    state.particles.push({
      x: s.x + ux * 30 - uy * side,
      y: s.y + uy * 30 + ux * side,
      vx: ux * 60 + (Math.random() - 0.5) * 90,
      vy: uy * 60 + (Math.random() - 0.5) * 90,
      life: 0.3 + Math.random() * 0.3, maxLife: 0.6,
      size: 1.8 + Math.random() * 2.4, color: '#ffffff',
    });
  }
}

function updateSliding(dt) {
  const stone = state.thrownStone;
  // The AI sweeps only when its stone is tracking short of the house —
  // sweeping a stone that already has draw weight sends it through.
  const aiNeedsSweep = stone && stone.x > 420 && stoneSpeed(stone) < 300 &&
    stone.x + (stoneSpeed(stone) ** 2) / (2 * FRICTION) < HOUSE_X - 26;
  const wantSweep = state.turnTeam === 'red'
    ? (state.mouseDown || state.spaceDown)
    : state.aiSweepPlan && aiNeedsSweep;
  state.sweep.active = Boolean(
    wantSweep && stone?.active && stoneSpeed(stone) > 26 && state.sweep.stamina > 0,
  );
  if (state.sweep.active) {
    state.sweep.stamina = Math.max(0, state.sweep.stamina - 24 * dt);
    spawnSweepSpray(dt);
    const last = state.sweep.trail[state.sweep.trail.length - 1];
    if (!last || Math.hypot(stone.x - last.x, stone.y - last.y) > 9) {
      state.sweep.trail.push({ x: stone.x, y: stone.y });
    }
  } else {
    state.sweep.stamina = Math.min(100, state.sweep.stamina + 13 * dt);
  }

  // Fixed substeps keep collisions stable at takeout speed.
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const sub = dt / steps;
  for (let i = 0; i < steps; i++) {
    const events = stepWorld(state.stones, sub, state.sweep.active ? stone.id : -1);
    for (const e of events) {
      sound.clack(e.strength);
      burst(e.x, e.y, '#eaf6ff', Math.round(6 + e.strength * 14), 90 + e.strength * 120);
      if (e.strength > 0.55) banner('CRACK!', 'Granite on granite', '#ffffff', 0.7);
    }
    for (const s of state.stones) {
      if (s.active && isOut(s)) {
        s.active = false;
        s.vx = 0; s.vy = 0;
        burst(clamp(s.x, 90, 1190), clamp(s.y, 175, 545), '#bcd9f5', 8, 70);
      }
    }
  }

  sound.updateSlide(stone?.active ? stoneSpeed(stone) : 0, state.sweep.active);

  if (!anyMoving(state.stones)) {
    state.sweep.active = false;
    sound.updateSlide(0, false);
    state.settleT += dt;
    if (state.settleT > 0.55) resolveThrow();
  } else {
    state.settleT = 0;
  }
}

// ------------------------------------------------------------------ input

function inButton(x, y, b) {
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

function setSpin(spin) {
  state.aim.spin = clamp(spin, -MAX_SPIN, MAX_SPIN);
  state.lastSpin = state.aim.spin;
  sound.click();
}

const handlers = {
  onMove(x, y) {
    if (state.mode === 'aim' && !state.help && x > HACK_X + 30) {
      state.aim.angle = clamp(
        Math.atan2(y - CENTER_Y, x - HACK_X), -MAX_AIM_ANGLE, MAX_AIM_ANGLE,
      );
    }
  },
  onDown(x, y) {
    sound.ensure();
    if (state.help) { state.help = false; return; }
    if (inButton(x, y, BUTTONS.mute)) {
      state.muted = !state.muted;
      sound.setMuted(state.muted);
      return;
    }
    if (inButton(x, y, BUTTONS.help)) { state.help = true; return; }
    if (state.mode === 'aim' && inButton(x, y, BUTTONS.spinMinus)) { setSpin(state.aim.spin - 1); return; }
    if (state.mode === 'aim' && inButton(x, y, BUTTONS.spinPlus)) { setSpin(state.aim.spin + 1); return; }

    if (state.mode === 'menu') { sound.click(); newMatch(); return; }
    if (state.mode === 'endScore') { sound.click(); advanceFromEndScore(); return; }
    if (state.mode === 'matchEnd') { sound.click(); newMatch(); return; }

    state.mouseDown = true;
    if (state.mode === 'aim' && !state.aim.charging) {
      state.aim.charging = true;
      state.aim.chargeDir = 1;
      state.aim.power = 6;
    }
  },
  onUp() {
    const wasDown = state.mouseDown;
    state.mouseDown = false;
    if (state.mode === 'aim' && state.aim.charging && wasDown) {
      state.aim.charging = false;
      throwStone(state.aim.angle, state.aim.power, state.aim.spin);
    }
  },
  onWheel(dir) {
    if (state.mode === 'aim') setSpin(state.aim.spin + (dir > 0 ? 1 : -1));
  },
  onKey(code, down, repeat) {
    if (down) state.keys.add(code); else state.keys.delete(code);
    if (!down) {
      if (code === 'Space') {
        state.spaceDown = false;
        if (state.mode === 'aim' && state.aim.charging) {
          state.aim.charging = false;
          throwStone(state.aim.angle, state.aim.power, state.aim.spin);
        }
      }
      return;
    }
    if (repeat) return;
    sound.ensure();
    if (code === 'KeyH') { state.help = !state.help; return; }
    if (code === 'Escape') { state.help = false; return; }
    if (code === 'KeyM') {
      state.muted = !state.muted;
      sound.setMuted(state.muted);
      return;
    }
    if (state.help) return;
    if (code === 'Enter') {
      if (state.mode === 'menu') newMatch();
      else if (state.mode === 'endScore') advanceFromEndScore();
      else if (state.mode === 'matchEnd') newMatch();
      return;
    }
    if (code === 'KeyR' && state.mode !== 'menu') { newMatch(); return; }
    if (state.mode === 'aim') {
      if (code === 'KeyA' || code === 'ArrowLeft') setSpin(state.aim.spin - 1);
      if (code === 'KeyD' || code === 'ArrowRight') setSpin(state.aim.spin + 1);
      if (code === 'Space') {
        state.spaceDown = true;
        if (!state.aim.charging) {
          state.aim.charging = true;
          state.aim.chargeDir = 1;
          state.aim.power = 6;
        }
      }
    } else if (code === 'Space') {
      state.spaceDown = true;
    }
  },
};

// ------------------------------------------------- staged screenshot scenes

function stagedStone(team, x, y, angle = 0.6) {
  const s = makeStone(team, x, y);
  s.angle = angle;
  state.stones.push(s);
  return s;
}

function setupScene(scene) {
  state.sceneFreeze = true;
  if (scene === 'cover') {
    state.mode = 'menu';
    state.end = 2;
    state.hammer = 'red';
    state.scores = { red: [2], gold: [1] };
    state.totals = { red: 2, gold: 1 };
    state.thrownCount = { red: 4, gold: 3 };
    stagedStone('red', HOUSE_X - 18, CENTER_Y - 26, 0.4);
    stagedStone('gold', HOUSE_X + 44, CENTER_Y + 34, 2.2);
    stagedStone('red', HOUSE_X - 66, CENTER_Y + 52, 1.1);
    stagedStone('gold', HOUSE_X - 150, CENTER_Y - 58, 2.8); // guard
    stagedStone('red', HOG_FAR_X + 66, CENTER_Y + 96, 0.9);
    refreshCounting();
    state.message = 'Four ends. Eight stones each. Closest to the button scores.';
    state.hint = 'Mouse aim · hold to charge · A/D curl · SPACE sweep';
  } else if (scene === 'aim') {
    state.mode = 'aim';
    state.end = 2;
    state.hammer = 'gold';
    state.scores = { red: [2], gold: [1] };
    state.totals = { red: 2, gold: 1 };
    state.thrownCount = { red: 5, gold: 6 };
    state.turnTeam = 'red';
    stagedStone('gold', HOUSE_X - 10, CENTER_Y + 14, 2.4); // shot stone
    stagedStone('red', HOUSE_X + 58, CENTER_Y - 48, 0.7);
    stagedStone('gold', HOUSE_X - 168, CENTER_Y - 34, 1.9); // guard
    stagedStone('red', HOUSE_X - 96, CENTER_Y + 78, 1.3);
    state.hackStone = makeStone('red', HACK_X, CENTER_Y);
    state.aim.angle = 0.012;
    state.aim.power = 68;
    state.aim.spin = 2;
    state.aim.charging = true;
    refreshCounting();
    updateAimPath();
    state.message = 'Gold counting 1 — take it out, or draw in.';
    state.hint = 'Mouse aims · hold & release throws · A/D curl';
  } else if (scene === 'slide') {
    state.mode = 'sliding';
    state.end = 3;
    state.hammer = 'red';
    state.scores = { red: [2, 0], gold: [1, 1] };
    state.totals = { red: 2, gold: 2 };
    state.thrownCount = { red: 6, gold: 6 };
    state.turnTeam = 'red';
    stagedStone('gold', HOUSE_X - 22, CENTER_Y - 18, 2.1);
    stagedStone('red', HOUSE_X + 40, CENTER_Y + 44, 0.5);
    stagedStone('gold', HOUSE_X - 158, CENTER_Y + 62, 2.9);
    const thrown = stagedStone('red', 648, CENTER_Y - 34, 0.8);
    thrown.vx = 252;
    thrown.vy = 26;
    thrown.spin = 2;
    thrown.thrown = true;
    state.thrownStone = thrown;
    state.aim.spin = 2;
    state.sweep.active = true;
    state.sweep.stamina = 71;
    state.sweep.trail = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      state.sweep.trail.push({
        x: HACK_X + (648 - HACK_X) * t,
        y: CENTER_Y - 34 * t * t + Math.sin(t * 5) * 3,
      });
    }
    refreshCounting();
    state.message = 'Red draw on its way — sweepers polishing the ice!';
    state.hint = 'Hold SPACE or mouse to sweep — farther and straighter!';
  } else if (scene === 'score') {
    state.mode = 'endScore';
    state.end = 3;
    state.hammer = 'red';
    state.scores = { red: [2, 0, 2], gold: [1, 1, 0] };
    state.totals = { red: 4, gold: 2 };
    state.thrownCount = { red: 8, gold: 8 };
    state.turnTeam = 'gold';
    stagedStone('red', HOUSE_X - 14, CENTER_Y - 12, 0.4);
    stagedStone('red', HOUSE_X + 36, CENTER_Y + 30, 1.2);
    stagedStone('gold', HOUSE_X - 72, CENTER_Y + 58, 2.3);
    stagedStone('gold', HOUSE_X + 88, CENTER_Y - 62, 2.9);
    stagedStone('red', HOUSE_X - 150, CENTER_Y - 84, 0.9);
    state.lastEndResult = scoreEnd(state.stones);
    state.nextHammer = 'gold';
    refreshCounting();
    state.message = 'YOU · RED scores 2 in end 3.';
    state.hint = 'Click or press Enter to continue';
  }
}

// --------------------------------------------------------------------- boot

function setupMenu() {
  state.mode = 'menu';
  state.end = 1;
  state.hammer = 'gold';
  state.message = 'Four ends. Eight stones each. Closest to the button scores.';
  state.hint = 'Click or press Enter to play · H for help';
  stagedStone('red', HOUSE_X - 18, CENTER_Y - 26, 0.4);
  stagedStone('gold', HOUSE_X + 44, CENTER_Y + 34, 2.2);
  stagedStone('red', HOUSE_X - 66, CENTER_Y + 52, 1.1);
  stagedStone('gold', HOUSE_X - 150, CENTER_Y - 58, 2.8);
  refreshCounting();
}

const scene = new URLSearchParams(location.search).get('scene');
if (scene && ['cover', 'aim', 'slide', 'score'].includes(scene)) setupScene(scene);
else setupMenu();

attachInput(canvas, handlers);
window.__frostline = state; // handy for automated playtests

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt, now / 1000);
  draw(ctx, state, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
