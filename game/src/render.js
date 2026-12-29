// Frostline — all drawing. The arena, stands and ice sheet are pre-rendered
// once to an offscreen canvas (seeded texture, painted house, hog lines,
// boards, crowd); stones, sweepers, particles, aim path and HUD are drawn
// fresh each frame. No images or fonts are loaded: system fonts and vector
// shapes only, so the game runs fully offline.

import {
  BACK_X, BUTTONS, CENTER_Y, ENDS_TOTAL, H, HACK_X, HOG_FAR_X, HOG_NEAR_X,
  HOUSE_R, HOUSE_X, SHEET, STONE_R, STONES_PER_END, TEAMS, W, clamp,
  seededRng, shotName,
} from './config.js';
import { distToButton, stoneSpeed } from './physics.js';

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
let staticLayer = null;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function shadowText(ctx, str, x, y, size, color, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(4,18,38,0.55)';
  ctx.fillText(str, x + 2, y + 3);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// ---------------------------------------------------------------- static ice

function buildStaticLayer() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rng = seededRng(20261229);

  // Arena backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a1e3c');
  bg.addColorStop(0.5, '#10315e');
  bg.addColorStop(1, '#081830');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Floodlight glows
  for (const [gx, gy] of [[180, 96], [640, 80], [1100, 96], [640, 640]]) {
    const g = ctx.createRadialGradient(gx, gy, 10, gx, gy, 340);
    g.addColorStop(0, 'rgba(190,225,255,0.20)');
    g.addColorStop(1, 'rgba(190,225,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - 340, gy - 340, 680, 680);
  }

  drawStands(ctx, rng, 62, 84); // top stands, behind the sheet
  drawStands(ctx, rng, 574, 66); // bottom stands

  // Centre banner in the top stands
  rr(ctx, 442, 76, 396, 52, 10);
  ctx.fillStyle = 'rgba(7,28,56,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,255,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  shadowText(ctx, '❄ FROSTLINE CHAMPIONSHIP ❄', 640, 103, 25, '#dff2ff');

  // Side boards around the sheet with ad panels
  rr(ctx, SHEET.x - 14, SHEET.y - 14, SHEET.w + 28, SHEET.h + 28, 18);
  ctx.fillStyle = '#123a6e';
  ctx.fill();
  ctx.strokeStyle = '#2f6db3';
  ctx.lineWidth = 3;
  ctx.stroke();
  const ads = ['SWEEP!', 'DRAW · GUARD · TAKEOUT', 'HURRY HARD!', 'FROSTLINE', 'ICE IS NICE', 'LAST ROCK'];
  ctx.save();
  ctx.beginPath();
  rr(ctx, SHEET.x - 14, SHEET.y - 14, SHEET.w + 28, SHEET.h + 28, 18);
  ctx.clip();
  ads.forEach((ad, i) => {
    const x = SHEET.x + 40 + i * 196;
    text(ctx, ad, x, SHEET.y - 7, 11, 'rgba(210,235,255,0.85)', 'left', 800);
    text(ctx, ads[(i + 3) % ads.length], x, SHEET.y + SHEET.h + 7, 11, 'rgba(210,235,255,0.85)', 'left', 800);
  });
  ctx.restore();

  // Ice
  const ice = ctx.createLinearGradient(SHEET.x, SHEET.y, SHEET.x + SHEET.w, SHEET.y + SHEET.h);
  ice.addColorStop(0, '#dceefb');
  ice.addColorStop(0.45, '#eef7ff');
  ice.addColorStop(1, '#d3e7f8');
  rr(ctx, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 12);
  ctx.fillStyle = ice;
  ctx.fill();

  ctx.save();
  rr(ctx, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 12);
  ctx.clip();

  // Pebbled texture + skate scratches (seeded, same every load)
  for (let i = 0; i < 5200; i++) {
    const x = SHEET.x + rng() * SHEET.w;
    const y = SHEET.y + rng() * SHEET.h;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(150,190,225,0.35)';
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 130; i++) {
    const x = SHEET.x + rng() * SHEET.w;
    const y = SHEET.y + rng() * SHEET.h;
    const len = 14 + rng() * 70;
    const ang = (rng() - 0.5) * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  // Faint lane sheen down the middle
  const sheen = ctx.createLinearGradient(0, CENTER_Y - 120, 0, CENTER_Y + 120);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(SHEET.x, CENTER_Y - 120, SHEET.w, 240);

  drawHouse(ctx);
  drawLines(ctx);
  ctx.restore();

  rr(ctx, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 12);
  ctx.strokeStyle = 'rgba(90,150,205,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  return c;
}

function drawStands(ctx, rng, y, h) {
  ctx.fillStyle = '#0d2a52';
  ctx.fillRect(0, y, W, h);
  const palette = ['#7fb2e5', '#c9d9ea', '#e8b4b8', '#f4d58d', '#9fd8c9', '#b8a9e8', '#e8e3d5'];
  const rows = Math.floor(h / 13);
  for (let r = 0; r < rows; r++) {
    for (let x = 8 + (r % 2) * 7; x < W - 6; x += 15) {
      if (rng() < 0.16) continue; // empty seats
      const cx = x + rng() * 4;
      const cy = y + 9 + r * 13 + rng() * 3;
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.beginPath();
      ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(10,30,60,0.35)';
      ctx.fillRect(cx - 3.4, cy + 2.6, 6.8, 3);
    }
  }
  ctx.fillStyle = 'rgba(120,190,255,0.25)';
  ctx.fillRect(0, y + h - 3, W, 3);
}

function drawHouse(ctx) {
  const rings = [
    [HOUSE_R, '#1d5fb8'], // 12-foot, blue
    [HOUSE_R * 0.68, '#f4f9ff'], // 8-foot, white
    [HOUSE_R * 0.38, '#d7263d'], // 4-foot, red
    [15, '#f4f9ff'], // button
  ];
  for (const [r, color] of rings) {
    ctx.beginPath();
    ctx.arc(HOUSE_X, CENTER_Y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,50,90,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(HOUSE_X, CENTER_Y, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#123a6e';
  ctx.fill();
  text(ctx, 'HOUSE', HOUSE_X, CENTER_Y + HOUSE_R + 22, 13, 'rgba(30,80,140,0.75)', 'center', 800);
}

function drawLines(ctx) {
  const top = SHEET.y + 4;
  const bottom = SHEET.y + SHEET.h - 4;
  // Centre line
  ctx.strokeStyle = 'rgba(40,100,170,0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(SHEET.x + 8, CENTER_Y);
  ctx.lineTo(SHEET.x + SHEET.w - 8, CENTER_Y);
  ctx.stroke();
  // Hog lines (red) and back line
  for (const [x, label] of [[HOG_NEAR_X, 'HOG LINE'], [HOG_FAR_X, 'HOG LINE'], [BACK_X, 'BACK LINE']]) {
    ctx.strokeStyle = x === BACK_X ? 'rgba(40,100,170,0.8)' : 'rgba(215,38,61,0.85)';
    ctx.lineWidth = x === BACK_X ? 3 : 7;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    text(ctx, label, x, top + 16, 11, x === BACK_X ? 'rgba(30,80,140,0.8)' : 'rgba(180,25,50,0.85)', 'center', 800);
  }
  // Tee line through the house
  ctx.strokeStyle = 'rgba(40,100,170,0.5)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(HOUSE_X, top);
  ctx.lineTo(HOUSE_X, bottom);
  ctx.stroke();
  // Hack (delivery foothold)
  rr(ctx, HACK_X - 26, CENTER_Y - 30, 14, 60, 5);
  ctx.fillStyle = '#274b73';
  ctx.fill();
  rr(ctx, HACK_X - 26, CENTER_Y - 30, 14, 26, 5);
  ctx.fillStyle = '#3d6ea8';
  ctx.fill();
  text(ctx, 'HACK', HACK_X - 19, CENTER_Y + 52, 11, 'rgba(30,80,140,0.8)', 'center', 800);
}

// ------------------------------------------------------------------- stones

export function drawStone(ctx, s, time, opts = {}) {
  const team = TEAMS[s.team];
  // Shadow
  ctx.beginPath();
  ctx.ellipse(s.x + 4, s.y + 6, STONE_R * 0.98, STONE_R * 0.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15,45,85,0.30)';
  ctx.fill();

  // Granite body
  const body = ctx.createRadialGradient(s.x - 6, s.y - 7, 3, s.x, s.y, STONE_R);
  body.addColorStop(0, '#f2f5f8');
  body.addColorStop(0.55, '#c3ccd5');
  body.addColorStop(0.85, '#8b96a2');
  body.addColorStop(1, '#67727e');
  ctx.beginPath();
  ctx.arc(s.x, s.y, STONE_R, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,55,70,0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Speckles (seeded per stone)
  const rng = seededRng(s.seed);
  ctx.fillStyle = 'rgba(70,85,100,0.5)';
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const r = 4 + rng() * (STONE_R - 6);
    ctx.fillRect(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 1.7, 1.7);
  }

  // Running band + top cap
  ctx.beginPath();
  ctx.arc(s.x, s.y, STONE_R * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s.x, s.y, STONE_R * 0.58, 0, Math.PI * 2);
  ctx.fillStyle = '#dde4ea';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,105,120,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Handle, rotated by the stone's spin
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  rr(ctx, -STONE_R * 0.62, -4.6, STONE_R * 1.24, 9.2, 4.6);
  const grip = ctx.createLinearGradient(0, -5, 0, 5);
  grip.addColorStop(0, team.handleLight);
  grip.addColorStop(0.5, team.handle);
  grip.addColorStop(1, team.handleDark);
  ctx.fillStyle = grip;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,20,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = '#eef2f6';
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,70,80,0.7)';
  ctx.stroke();
  ctx.restore();

  if (opts.counting) {
    const pulse = 3 + Math.sin(time * 5) * 1.6;
    ctx.beginPath();
    ctx.arc(s.x, s.y, STONE_R + 5 + pulse, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,196,0,0.95)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }
  if (opts.shot) {
    shadowText(ctx, '★', s.x, s.y - STONE_R - 13, 17, '#ffc400');
  }
}

// Sweepers: two top-down figures brushing the ice just ahead of the stone.
function drawSweepers(ctx, stone, time, teamId) {
  const speed = stoneSpeed(stone);
  if (speed < 12) return;
  const ux = stone.vx / speed;
  const uy = stone.vy / speed;
  const px = -uy;
  const py = ux;
  const team = TEAMS[teamId];
  for (const side of [-1, 1]) {
    const bx = stone.x + ux * 36 + px * side * 37;
    const by = stone.y + uy * 36 + py * side * 37;
    const sway = Math.sin(time * 21 + side * 2.1) * 13;
    const brushX = stone.x + ux * 30 + px * sway;
    const brushY = stone.y + uy * 30 + py * sway;
    // Broom shaft + brush head on the ice
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(brushX, brushY);
    ctx.stroke();
    ctx.save();
    ctx.translate(brushX, brushY);
    ctx.rotate(Math.atan2(uy, ux));
    rr(ctx, -4, -15, 8, 30, 3);
    ctx.fillStyle = '#e8c15a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,85,20,0.8)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    // Body (jacket), head, skating legs
    const legSwing = Math.sin(time * 13 + side) * 7;
    ctx.strokeStyle = '#22344d';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - ux * 16 + px * legSwing, by - uy * 16 + py * legSwing);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - ux * 16 - px * legSwing, by - uy * 16 - py * legSwing);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(bx, by, 15.5, 12, Math.atan2(uy, ux), 0, Math.PI * 2);
    ctx.fillStyle = team.handle;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,20,30,0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx + ux * 7, by + uy * 7, 7.4, 0, Math.PI * 2);
    ctx.fillStyle = '#f2c9a0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx + ux * 7, by + uy * 7, 7.4, Math.PI, Math.PI * 2);
    ctx.fillStyle = team.handleDark;
    ctx.fill();
  }
  ctx.lineCap = 'butt';
}

// ---------------------------------------------------------------------- HUD

function drawHammerIcon(ctx, x, y, scale = 1, color = '#ffc400') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  rr(ctx, -3, -2, 6, 20, 3); // handle
  ctx.fill();
  rr(ctx, -13, -13, 26, 12, 3); // head
  ctx.fill();
  ctx.restore();
}

function drawTopBar(ctx, state) {
  ctx.fillStyle = 'rgba(6,22,46,0.96)';
  ctx.fillRect(0, 0, W, 62);
  ctx.fillStyle = 'rgba(110,180,255,0.5)';
  ctx.fillRect(0, 62, W, 2);

  shadowText(ctx, '❄ FROSTLINE', 18, 24, 27, '#eaf6ff', 'left');
  text(ctx, 'a curling duel · you vs the AI skip', 20, 48, 13, '#9fc6ee', 'left', 600);

  // Centre: end, hammer, running score
  const cx = 640;
  rr(ctx, cx - 252, 7, 504, 48, 12);
  ctx.fillStyle = 'rgba(16,48,92,0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,195,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, `END ${state.end} / ${ENDS_TOTAL}`, cx - 238, 31, 21, '#ffffff', 'left', 800);
  drawHammerIcon(ctx, cx - 96, 30, 0.95);
  text(ctx, `HAMMER: ${TEAMS[state.hammer].short}`, cx - 78, 31, 16, '#ffd166', 'left', 800);
  text(ctx, `${TEAMS.red.short} ${state.totals.red}`, cx + 66, 31, 22, TEAMS.red.ui, 'left', 900);
  text(ctx, '—', cx + 152, 31, 20, '#cfe6ff', 'center', 800);
  text(ctx, `${state.totals.gold} ${TEAMS.gold.short}`, cx + 170, 31, 22, TEAMS.gold.ui, 'left', 900);

  for (const key of ['mute', 'help']) {
    const b = BUTTONS[key];
    rr(ctx, b.x, b.y, b.w, b.h, 9);
    ctx.fillStyle = 'rgba(22,60,110,0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,200,255,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const label = key === 'mute' ? (state.muted ? 'MUTED' : 'SOUND') : 'HELP';
    text(ctx, label, b.x + b.w / 2, b.y + b.h / 2, 12, '#e6f3ff', 'center', 800);
  }
}

// Stones-left panel (top-left stands) and scoreboard (top-right stands).
function drawSidePanels(ctx, state) {
  // Stones remaining
  rr(ctx, 14, 70, 292, 72, 12);
  ctx.fillStyle = 'rgba(6,26,54,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,195,255,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, 'STONES LEFT THIS END', 28, 86, 12.5, '#a9d2f7', 'left', 800);
  ['red', 'gold'].forEach((teamId, row) => {
    const y = 108 + row * 24;
    text(ctx, TEAMS[teamId].short, 28, y, 14, TEAMS[teamId].ui, 'left', 900);
    const left = STONES_PER_END - state.thrownCount[teamId];
    for (let i = 0; i < STONES_PER_END; i++) {
      const x = 92 + i * 25;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fillStyle = i < left ? '#dfe7ee' : 'rgba(150,175,205,0.30)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,40,70,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (i < left) {
        ctx.beginPath();
        ctx.arc(x, y, 4.6, 0, Math.PI * 2);
        ctx.fillStyle = TEAMS[teamId].handle;
        ctx.fill();
      }
    }
    if (state.hammer === teamId) drawHammerIcon(ctx, 288, y, 0.72);
  });

  // Scoreboard by end
  const px = 958;
  rr(ctx, px, 70, 308, 72, 12);
  ctx.fillStyle = 'rgba(6,26,54,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,195,255,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, 'SCOREBOARD', px + 14, 86, 12.5, '#a9d2f7', 'left', 800);
  const colX = (i) => px + 122 + i * 32;
  for (let i = 0; i < ENDS_TOTAL; i++) {
    text(ctx, String(i + 1), colX(i), 86, 12.5, state.end === i + 1 ? '#ffd166' : '#7fa8cf', 'center', 800);
  }
  text(ctx, 'TOT', px + 282, 86, 12.5, '#a9d2f7', 'center', 800);
  ['red', 'gold'].forEach((teamId, row) => {
    const y = 108 + row * 24;
    text(ctx, TEAMS[teamId].short, px + 14, y, 14, TEAMS[teamId].ui, 'left', 900);
    for (let i = 0; i < ENDS_TOTAL; i++) {
      const v = state.scores[teamId][i];
      text(ctx, v === undefined ? '·' : String(v), colX(i), y, 15, '#ffffff', 'center', 800);
    }
    text(ctx, String(state.totals[teamId]), px + 282, y, 17, '#ffd166', 'center', 900);
  });
}

function drawTurnPill(ctx, state, time) {
  let label = '';
  let color = '#ffffff';
  if (state.mode === 'aim') { label = '● YOUR TURN — RED TO THROW'; color = '#ffb3ba'; }
  else if (state.mode === 'aiAim') { label = '● AI SKIP IS READING THE ICE…'; color = '#ffd98a'; }
  else if (state.mode === 'sliding') {
    label = state.turnTeam === 'red' ? '● YOUR STONE IS SLIDING' : '● AI STONE IS SLIDING';
    color = TEAMS[state.turnTeam].ui;
  } else if (state.mode === 'endScore') label = `● END ${state.end} COMPLETE`;
  else if (state.mode === 'menu') label = '● 4 ENDS · 8 STONES EACH · LAST ROCK WINS';
  if (!label) return;
  const pulse = 0.92 + Math.sin(time * 4) * 0.08;
  ctx.font = `800 16px ${FONT}`;
  const w = ctx.measureText(label).width + 36;
  rr(ctx, 640 - w / 2, 132, w, 30, 15);
  ctx.fillStyle = `rgba(6,26,54,${0.88 * pulse})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,210,255,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, label, 640, 148, 16, color, 'center', 800);
}

// Bottom control bar: message, power meter / sweep stamina, spin control.
function drawBottomBar(ctx, state, time) {
  ctx.fillStyle = 'rgba(6,22,46,0.96)';
  ctx.fillRect(0, 646, W, H - 646);
  ctx.fillStyle = 'rgba(110,180,255,0.5)';
  ctx.fillRect(0, 646, W, 2);

  text(ctx, state.message || '', 20, 672, 17.5, '#eaf6ff', 'left', 700);
  text(ctx, state.hint || '', 20, 700, 13.5, '#8fb9e2', 'left', 600);

  if (state.mode === 'aim' || state.mode === 'aiAim') {
    drawPowerMeter(ctx, state);
    drawSpinControl(ctx, state);
  } else if (state.mode === 'sliding') {
    drawSweepMeter(ctx, state, time);
  } else if (state.mode !== 'menu') {
    text(ctx, 'Mouse aim · hold to charge · A/D spin · SPACE sweep · H help · M mute',
      640, 684, 15, '#8fb9e2', 'center', 600);
  }
}

function drawPowerMeter(ctx, state) {
  const x = 468; const y = 676; const w = 352; const h = 20;
  const power = state.mode === 'aiAim' ? state.aiAim.power : state.aim.power;
  text(ctx, 'POWER', x, y - 18, 13, '#a9d2f7', 'left', 800);
  text(ctx, `${Math.round(power)}% · ${shotName(power)}`, x + w, y - 18, 14, '#ffffff', 'right', 800);
  // Zones: guard / draw / hit / takeout
  const zones = [[0, 34, '#5a6b7d'], [34, 43, '#3d7dc4'], [43, 58, '#2fae5f'], [58, 72, '#e8b93c'], [72, 100, '#d7263d']];
  for (const [lo, hi, color] of zones) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.4;
    ctx.fillRect(x + (lo / 100) * w, y, ((hi - lo) / 100) * w, h);
    ctx.globalAlpha = 1;
  }
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#57b6ff');
  grad.addColorStop(0.5, '#39d98a');
  grad.addColorStop(0.78, '#ffc400');
  grad.addColorStop(1, '#ff4757');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, (power / 100) * w, h);
  rr(ctx, x, y, w, h, 6);
  ctx.strokeStyle = 'rgba(200,230,255,0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Draw-weight tick at 46%
  const tickX = x + 0.46 * w;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(tickX - 1, y - 4, 2.5, h + 8);
  text(ctx, 'GUARD', x + 0.385 * w, y + h + 13, 11, '#7fb2e5', 'center', 800);
  text(ctx, 'DRAW', tickX + 38, y + h + 13, 11, '#5fd68f', 'center', 800);
  text(ctx, 'TAKEOUT', x + 0.86 * w, y + h + 13, 11, '#ff8b96', 'center', 800);
  if (state.mode === 'aim' && state.aim.charging) {
    rr(ctx, x + w / 2 - 108, 618, 216, 26, 13);
    ctx.fillStyle = 'rgba(6,26,54,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.7)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, 'RELEASE TO THROW!', x + w / 2, 632, 15.5, '#ffd166', 'center', 900);
  }
}

function drawSpinControl(ctx, state, spinOverride = null) {
  const spin = spinOverride !== null ? spinOverride
    : state.mode === 'aiAim' ? state.aiAim.spin : state.aim.spin;
  const cx = 1125; const cy = 684;
  text(ctx, 'CURL / SPIN', cx, 656, 13, '#a9d2f7', 'center', 800);
  for (const key of ['spinMinus', 'spinPlus']) {
    const b = BUTTONS[key];
    rr(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = 'rgba(22,60,110,0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,200,255,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 - 1, 24, '#e6f3ff', 'center', 800);
  }
  // Pips -3..+3
  for (let i = -3; i <= 3; i++) {
    const x = cx + i * 17;
    ctx.beginPath();
    ctx.arc(x, cy, i === 0 ? 5 : 6.5, 0, Math.PI * 2);
    const lit = spin !== 0 && Math.sign(i) === Math.sign(spin) && Math.abs(i) <= Math.abs(spin);
    ctx.fillStyle = lit ? '#ffc400' : i === 0 ? '#cfe6ff' : 'rgba(120,160,205,0.45)';
    ctx.fill();
  }
  const label = spin === 0 ? 'straight' : spin > 0 ? `curls right ×${spin}` : `curls left ×${-spin}`;
  text(ctx, label, cx, cy + 24, 12.5, '#cfe6ff', 'center', 700);
}

function drawSweepMeter(ctx, state, time) {
  const x = 468; const y = 676; const w = 352; const h = 20;
  const mine = state.turnTeam === 'red';
  const active = state.sweep.active;
  text(ctx, mine ? 'SWEEP STAMINA' : 'AI SWEEPERS', x, y - 18, 13, '#a9d2f7', 'left', 800);
  const speed = state.thrownStone ? Math.round(stoneSpeed(state.thrownStone)) : 0;
  text(ctx, `stone speed ${speed}`, x + w, y - 18, 14, '#ffffff', 'right', 800);
  ctx.fillStyle = 'rgba(30,70,120,0.9)';
  ctx.fillRect(x, y, w, h);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#ff9f43');
  grad.addColorStop(1, '#39d98a');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, (state.sweep.stamina / 100) * w, h);
  rr(ctx, x, y, w, h, 6);
  ctx.strokeStyle = 'rgba(200,230,255,0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  if (mine) {
    const flash = Math.sin(time * 7) > -0.2;
    text(ctx, active ? 'SWEEPING! ICE POLISHED — STONE RUNS FARTHER'
      : 'HOLD SPACE OR MOUSE TO SWEEP!',
    x + w / 2, y + h + 14, 14.5, active ? '#5fd68f' : flash ? '#ffd166' : '#a9d2f7', 'center', 900);
  } else {
    text(ctx, active ? 'AI is sweeping…' : 'Watch the line…', x + w / 2, y + h + 14, 14, '#a9d2f7', 'center', 700);
  }
  drawSpinControl(ctx, state, Math.round(state.thrownStone?.spin ?? 0));
}

// ------------------------------------------------------------------ overlays

function panel(ctx, x, y, w, h, alpha = 0.92) {
  rr(ctx, x, y, w, h, 20);
  ctx.fillStyle = `rgba(6,26,54,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,205,255,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawMenu(ctx, state, time) {
  panel(ctx, 84, 196, 580, 330, 0.9);
  shadowText(ctx, '❄ FROSTLINE ❄', 374, 248, 58, '#ffffff');
  text(ctx, 'A CURLING DUEL', 374, 292, 24, '#ffd166', 'center', 900);
  const lines = [
    'You skip the RED stones against the AI. 4 ends,',
    '8 stones each, alternate throws — closest to the',
    'button scores. Last rock (the hammer) is king.',
    '',
    '🖱 Mouse aims · hold & release sets power',
    'A / D or wheel adds curl · SPACE sweeps',
  ];
  lines.forEach((line, i) => {
    if (line) text(ctx, line, 374, 332 + i * 27, 18, '#dcefff', 'center', 600);
  });
  const pulse = 0.75 + Math.sin(time * 4.5) * 0.25;
  ctx.globalAlpha = pulse;
  shadowText(ctx, '▶ CLICK OR PRESS ENTER TO PLAY', 374, 496, 22, '#5fd68f');
  ctx.globalAlpha = 1;
}

function drawEndScore(ctx, state, time) {
  const r = state.lastEndResult;
  panel(ctx, 390, 212, 500, 268);
  shadowText(ctx, `END ${state.end} — ${r.team ? `${TEAMS[r.team].short} SCORES ${r.points}` : 'BLANK END'}`,
    640, 256, 34, r.team ? TEAMS[r.team].ui : '#ffffff');
  text(ctx, r.team
    ? `${r.points} counting stone${r.points > 1 ? 's' : ''} ringed in gold ★ = shot stone`
    : 'No stone in the house — hammer stays put',
  640, 294, 17, '#dcefff', 'center', 600);
  // Mini score table
  const colX = (i) => 592 + i * 50;
  for (let i = 0; i < ENDS_TOTAL; i++) text(ctx, String(i + 1), colX(i), 332, 15, '#7fa8cf', 'center', 800);
  text(ctx, 'TOTAL', 806, 332, 15, '#7fa8cf', 'center', 800);
  ['red', 'gold'].forEach((teamId, row) => {
    const y = 362 + row * 34;
    text(ctx, TEAMS[teamId].label, 452, y, 17, TEAMS[teamId].ui, 'left', 900);
    for (let i = 0; i < ENDS_TOTAL; i++) {
      const v = state.scores[teamId][i];
      text(ctx, v === undefined ? '·' : String(v), colX(i), y, 19, '#ffffff', 'center', 800);
    }
    text(ctx, String(state.totals[teamId]), 806, y, 22, '#ffd166', 'center', 900);
  });
  if (state.nextHammer) {
    drawHammerIcon(ctx, 512, 442, 0.85);
    text(ctx, `Hammer next end: ${TEAMS[state.nextHammer].short}`, 532, 444, 16, '#ffd166', 'left', 800);
  }
  const pulse = 0.75 + Math.sin(time * 4.5) * 0.25;
  ctx.globalAlpha = pulse;
  shadowText(ctx, state.end >= ENDS_TOTAL && state.totals.red !== state.totals.gold
    ? '▶ CLICK FOR THE FINAL RESULT' : '▶ CLICK OR PRESS ENTER — NEXT END', 640, 470, 19, '#5fd68f');
  ctx.globalAlpha = 1;
}

function drawMatchEnd(ctx, state, time) {
  panel(ctx, 340, 196, 600, 316);
  const won = state.winner === 'red';
  shadowText(ctx, won ? '🏆 YOU WIN THE FROSTLINE CUP!' : '🥌 THE AI SKIP TAKES IT',
    640, 252, 36, won ? '#ffd166' : '#ffffff');
  text(ctx, `Final score — RED ${state.totals.red} · ${state.totals.gold} GOLD`, 640, 300, 24, '#dcefff', 'center', 800);
  const lines = won
    ? ['Ice-cold draws, brave takeouts, perfect sweeping.', 'The crowd is on its feet. Champion!']
    : ['The AI read the ice a touch better today.', 'Rematch? The sheet is already pebbled.'];
  lines.forEach((line, i) => text(ctx, line, 640, 344 + i * 30, 18, '#bcd9f5', 'center', 600));
  // Final per-end line
  const summary = ['red', 'gold'].map((t) =>
    `${TEAMS[t].short}: ${state.scores[t].map((v) => v ?? '·').join(' · ')}`).join('    ');
  text(ctx, summary, 640, 424, 16, '#8fb9e2', 'center', 700);
  const pulse = 0.75 + Math.sin(time * 4.5) * 0.25;
  ctx.globalAlpha = pulse;
  shadowText(ctx, '▶ CLICK OR PRESS R FOR A REMATCH', 640, 472, 21, '#5fd68f');
  ctx.globalAlpha = 1;
}

function drawHelp(ctx) {
  panel(ctx, 290, 118, 700, 492, 0.96);
  shadowText(ctx, 'HOW TO PLAY FROSTLINE', 640, 156, 32, '#ffffff');
  const rows = [
    ['Goal', 'After 8 stones each, the team closest to the button'],
    ['', 'scores 1 per stone nearer than the rival’s best.'],
    ['Aim', 'Move the mouse — dotted line previews the curl.'],
    ['Power', 'Hold mouse (or SPACE), release to throw. The white'],
    ['', 'tick is draw weight; far right is takeout weight.'],
    ['Curl', 'A / D, arrow keys, wheel or − / + buttons set spin.'],
    ['Sweep', 'Hold SPACE or mouse while your stone slides: the'],
    ['', 'brooms polish the ice so it runs farther & straighter.'],
    ['Hammer', 'Last throw of the end. Losing an end earns it next.'],
    ['Hog line', 'Simplified: stop short of the far hog line without'],
    ['', 'touching a stone and your stone is removed.'],
    ['Guards', 'Park a stone in front of the house to protect counters;'],
    ['', 'smash rival counters out with takeout weight.'],
    ['Keys', 'H help · M mute · R restart · Enter confirm'],
  ];
  rows.forEach(([k, v], i) => {
    const y = 198 + i * 27;
    if (k) text(ctx, k, 340, y, 17, '#ffd166', 'left', 900);
    text(ctx, v, 452, y, 17, '#dcefff', 'left', 600);
  });
  text(ctx, 'Click or press H / Esc to close', 640, 588, 15, '#8fb9e2', 'center', 700);
}

function drawBanner(ctx, state) {
  if (state.bannerT <= 0 || !state.banner) return;
  const a = clamp(state.bannerT / 0.35, 0, 1);
  ctx.globalAlpha = a;
  shadowText(ctx, state.banner.text, 640, 196, 40, state.banner.color || '#ffffff');
  if (state.banner.sub) shadowText(ctx, state.banner.sub, 640, 232, 19, '#dcefff');
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------- main

export function draw(ctx, state, time) {
  if (!staticLayer) staticLayer = buildStaticLayer();
  ctx.drawImage(staticLayer, 0, 0);

  // Polished sweep trail behind the sliding stone
  const trail = state.sweep.trail;
  if (trail.length > 1) {
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const t = i / trail.length;
      ctx.strokeStyle = `rgba(255,255,255,${0.16 + t * 0.5})`;
      ctx.lineWidth = 8 + t * 26;
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  // Aim preview: dotted predicted path + contact / stopping marker
  if ((state.mode === 'aim' || state.mode === 'aiAim') && state.aim.path?.length > 1) {
    const path = state.aim.path;
    const teamColor = state.mode === 'aiAim' ? TEAMS.gold.handle : TEAMS.red.handle;
    path.forEach((p, i) => {
      const t = i / path.length;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.2 - t * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = teamColor;
      ctx.globalAlpha = 0.9 - t * 0.45;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
  }

  // Stones (the one at the hack is drawn last, on top)
  const counting = new Set(state.countingIds || []);
  const shotId = state.shotStoneId;
  for (const s of state.stones) {
    if (!s.active || s === state.hackStone) continue;
    drawStone(ctx, s, time, { counting: counting.has(s.id), shot: s.id === shotId });
  }
  if (state.hackStone && (state.mode === 'aim' || state.mode === 'aiAim')) {
    drawStone(ctx, state.hackStone, time, {});
    // Delivery arrow at the hack
    const a = state.aim.angle;
    const x1 = HACK_X + Math.cos(a) * 30;
    const y1 = CENTER_Y + Math.sin(a) * 30;
    const x2 = HACK_X + Math.cos(a) * 62;
    const y2 = CENTER_Y + Math.sin(a) * 62;
    ctx.strokeStyle = TEAMS[state.turnTeam].handle;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // Predicted stopping ring / contact marker, above the stones
  if ((state.mode === 'aim' || state.mode === 'aiAim') && state.aim.path?.length > 1) {
    const end = state.aim.path[state.aim.path.length - 1];
    ctx.beginPath();
    ctx.arc(end.x, end.y, STONE_R, 0, Math.PI * 2);
    ctx.strokeStyle = state.aim.contact ? '#ff4757' : 'rgba(20,90,50,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (state.aim.contact) {
      shadowText(ctx, '✕ CONTACT', end.x, end.y - STONE_R - 18, 15, '#ff4757');
    }
  }

  // Sweepers + brush spray particles
  if (state.mode === 'sliding' && state.thrownStone?.active && state.sweep.active) {
    drawSweepers(ctx, state.thrownStone, time, state.turnTeam);
  }
  for (const p of state.particles) {
    const t = p.life / p.maxLife;
    ctx.globalAlpha = t * 0.85;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * t + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Distance readout for the shot stone
  if (state.shotStoneId && state.mode !== 'menu') {
    const shot = state.stones.find((s) => s.id === state.shotStoneId);
    if (shot?.active) {
      const feet = (distToButton(shot) / HOUSE_R * 6).toFixed(1);
      text(ctx, `shot stone ${feet} ft from button`, HOUSE_X, CENTER_Y - HOUSE_R - 24,
        13.5, 'rgba(30,80,140,0.9)', 'center', 800);
    }
  }

  drawTopBar(ctx, state);
  drawSidePanels(ctx, state);
  drawTurnPill(ctx, state, time);
  drawBottomBar(ctx, state, time);
  drawBanner(ctx, state);

  if (state.mode === 'menu') drawMenu(ctx, state, time);
  if (state.mode === 'endScore') drawEndScore(ctx, state, time);
  if (state.mode === 'matchEnd') drawMatchEnd(ctx, state, time);
  if (state.help) drawHelp(ctx);
}
