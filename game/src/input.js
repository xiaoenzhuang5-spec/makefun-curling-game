// Frostline — mouse and keyboard input, translated into the game's fixed
// 1280x720 logical coordinates so aiming feels the same at any window size.

import { H, W } from './config.js';

export function attachInput(canvas, handlers) {
  const toLogical = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * W,
      y: ((event.clientY - rect.top) / rect.height) * H,
    };
  };

  canvas.addEventListener('mousemove', (e) => {
    const p = toLogical(e);
    handlers.onMove(p.x, p.y);
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toLogical(e);
    handlers.onDown(p.x, p.y);
  });
  window.addEventListener('mouseup', (e) => {
    const p = toLogical(e);
    handlers.onUp(p.x, p.y);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    handlers.onWheel(Math.sign(e.deltaY));
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Touch: drag to aim, lift to throw / tap to confirm.
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const p = toLogical(e.touches[0]);
    handlers.onMove(p.x, p.y);
    handlers.onDown(p.x, p.y);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    const p = toLogical(e.touches[0]);
    handlers.onMove(p.x, p.y);
  }, { passive: false });
  canvas.addEventListener('touchend', (e) => {
    e.preventDefault();
    handlers.onUp(0, 0);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    handlers.onKey(e.code, true, e.repeat);
  });
  window.addEventListener('keyup', (e) => handlers.onKey(e.code, false, false));
}
