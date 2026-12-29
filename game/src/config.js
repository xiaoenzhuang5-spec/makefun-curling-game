// Frostline — shared constants for the sheet, teams, physics and HUD layout.
// Everything is drawn in a fixed 1280x720 logical space and scaled to fit the
// window, so screenshots and gameplay look identical at any window size.

export const W = 1280;
export const H = 720;

// The ice sheet, seen from above. Stones are thrown left to right, from the
// hack toward the house (the target rings) on the right.
export const SHEET = { x: 64, y: 150, w: 1152, h: 416 };
export const CENTER_Y = SHEET.y + SHEET.h / 2; // 358
export const HACK_X = 190; // where every stone is released
export const HOUSE_X = 1020; // centre of the house ("the button")
export const HOUSE_R = 116; // outer ring (the 12-foot)
export const HOG_NEAR_X = 372; // near hog line
export const HOG_FAR_X = 838; // far hog line: a stone must cross it to count
export const BACK_X = 1168; // back line: fully past it and the stone is out
export const STONE_R = 17;

export const STONES_PER_END = 8; // per team, alternating throws
export const ENDS_TOTAL = 4; // plus a sudden-death extra end if tied

export const TEAMS = {
  red: {
    id: 'red',
    label: 'YOU · RED',
    short: 'RED',
    handle: '#d7263d',
    handleDark: '#8f1424',
    handleLight: '#ff6b7a',
    ui: '#ff5566',
  },
  gold: {
    id: 'gold',
    label: 'AI · GOLD',
    short: 'GOLD',
    handle: '#f2a007',
    handleDark: '#9a6400',
    handleLight: '#ffd166',
    ui: '#ffb703',
  },
};
export const otherTeam = (team) => (team === 'red' ? 'gold' : 'red');

// Physics tuning (pixels, seconds). A draw to the button needs about 46%
// power; a firm takeout lives around 70-85%.
export const FRICTION = 58; // constant deceleration of a sliding stone
export const SWEEP_FRICTION_FACTOR = 0.88; // sweeping polishes the ice
export const CURL_COEFF = 3.6; // lateral accel per unit of spin, grows late
export const RESTITUTION = 0.94; // stone-on-stone bounce
export const STOP_SPEED = 7; // below this a stone is considered stopped
export const POWER_MIN_SPEED = 165; // release speed at 0% power
export const POWER_MAX_SPEED = 482; // release speed at 100% power
export const MAX_SPIN = 3; // spin steps each way (A/D, wheel, buttons)
export const MAX_AIM_ANGLE = 0.24; // radians either side of the centre line

export const speedForPower = (power) =>
  POWER_MIN_SPEED + (POWER_MAX_SPEED - POWER_MIN_SPEED) * (power / 100);

// Clickable HUD regions (logical coords), shared by render and input.
export const BUTTONS = {
  mute: { x: 1152, y: 12, w: 52, h: 38, label: 'SOUND' },
  help: { x: 1212, y: 12, w: 52, h: 38, label: 'HELP' },
  spinMinus: { x: 1018, y: 664, w: 44, h: 40, label: '−' },
  spinPlus: { x: 1188, y: 664, w: 44, h: 40, label: '+' },
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

// Deterministic RNG so ice texture, crowd and stone granite look the same on
// every load (and in every screenshot).
export function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Shot-type names used in messages, keyed by release power.
export function shotName(power) {
  if (power < 34) return 'light — hog risk!';
  if (power < 43) return 'guard';
  if (power < 58) return 'draw';
  if (power < 72) return 'hit-and-roll weight';
  return 'takeout weight';
}
