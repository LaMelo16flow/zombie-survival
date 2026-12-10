// Keyboard + mouse (PC) and virtual joystick + buttons (iPhone).
export const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

const keys = new Set();
const held = new Set();      // actions currently held
const pressedQ = new Set();  // actions pressed this frame
const blocked = new Set();   // keys used up by a menu: ignored until released
export const input = { mx: 0, mz: 0, lookX: 0, lookY: 0, enabled: false };

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyE: 'interact', KeyF: 'attack', Space: 'jump', ControlLeft: 'dodge', ControlRight: 'dodge', AltLeft: 'dodge', KeyV: 'block', KeyR: 'shoot',
  KeyB: 'build', KeyM: 'map', KeyQ: 'faction', KeyJ: 'journal', KeyI: 'inventory', Escape: 'menu', KeyP: 'menu',
  Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Digit5: 'slot5', Digit6: 'slot6', Digit7: 'slot7', Digit8: 'slot8', Digit9: 'slot9', KeyC: 'craft', KeyZ: 'nextcat', KeyK: 'skills', KeyO: 'missions', Tab: 'hub',
  KeyG: 'command', KeyL: 'people', KeyT: 'rotate', KeyX: 'demolish', KeyH: 'heavy', KeyU: 'health'
};

export function pressed(a) { return pressedQ.has(a); }
// a key that just closed or switched a menu must not also act in the game (e.g. Escape reopening the pause menu)
export function consumeKey(code) { blocked.add(code); const a = KEYMAP[code]; if (a) { pressedQ.delete(a); held.delete(a); } }
export function down(a) { return held.has(a); }
export function endFrame() { pressedQ.clear(); input.lookX = 0; input.lookY = 0; }
function press(a) { if (!held.has(a)) pressedQ.add(a); held.add(a); }
function release(a) { held.delete(a); }

export function initInput(canvas) {
  addEventListener('keydown', e => {
    const a = KEYMAP[e.code]; if (!a || blocked.has(e.code)) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    keys.add(e.code); press(a); e.preventDefault();
  });
  addEventListener('keyup', e => { blocked.delete(e.code); const a = KEYMAP[e.code]; if (!a) return; keys.delete(e.code); release(a); });
  addEventListener('blur', () => { keys.clear(); held.clear(); });

  // Mouse look with pointer lock
  canvas.addEventListener('click', () => { if (!isTouch && input.enabled && document.pointerLockElement !== canvas) canvas.requestPointerLock?.(); });
  addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) { input.lookX += e.movementX; input.lookY += e.movementY; } });
  const btn = e => e.button === 2 ? 'shoot' : e.button === 1 ? 'heavy' : 'attack';
  canvas.addEventListener('mousedown', e => { if (document.pointerLockElement === canvas) { press(btn(e)); if (e.button === 1) e.preventDefault(); } });
  addEventListener('mouseup', e => release(btn(e)));
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  if (isTouch) initTouch();
}

export function updateMoveFromKeys() {
  if (isTouch && (touchMove.x || touchMove.y)) { input.mx = touchMove.x; input.mz = touchMove.y; return; }
  let x = 0, z = 0;
  if (held.has('up')) z -= 1; if (held.has('down')) z += 1;
  if (held.has('left')) x -= 1; if (held.has('right')) x += 1;
  const l = Math.hypot(x, z) || 1;
  input.mx = x / l; input.mz = z / l;
}

/* ---------- Touch ---------- */
const touchMove = { x: 0, y: 0 };
function initTouch() {
  document.getElementById('touch').classList.remove('hidden');
  const stick = document.getElementById('stick'), knob = document.getElementById('knob');
  let stickId = null, lookId = null, lx = 0, ly = 0;
  const R = 55;
  addEventListener('touchstart', e => {
    if (!input.enabled) return;
    for (const t of e.changedTouches) {
      if (t.target.closest && t.target.closest('#buttons')) continue;
      if (t.clientX < innerWidth * 0.45 && stickId === null) { stickId = t.identifier; placeStick(t); moveStick(t); }
      else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }
  }, { passive: false });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) moveStick(t);
      else if (t.identifier === lookId) { input.lookX += (t.clientX - lx) * 1.6; input.lookY += (t.clientY - ly) * 1.6; lx = t.clientX; ly = t.clientY; }
    }
    if (input.enabled) e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; touchMove.x = touchMove.y = 0; knob.style.transform = ''; release('sprint'); stick.style.left = stick.style.top = stick.style.bottom = ''; }
      if (t.identifier === lookId) lookId = null;
    }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  // the stick jumps to where your thumb lands, so you never start off-centre (it goes back home when you let go)
  function placeStick(t) {
    const w = stick.offsetWidth, h = stick.offsetHeight, m = 8;
    stick.style.left = Math.max(m, Math.min(innerWidth * 0.45 - w / 2, t.clientX - w / 2)) + 'px';
    stick.style.top = Math.max(m, Math.min(innerHeight - h - m, t.clientY - h / 2)) + 'px';
    stick.style.bottom = 'auto';
  }
  const DEAD = 0.12;   // ignore tiny thumb wobble
  function moveStick(t) {
    const b = stick.getBoundingClientRect();
    let dx = t.clientX - (b.left + b.width / 2), dy = t.clientY - (b.top + b.height / 2);
    const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(l, R) / R, k = m < DEAD ? 0 : (m - DEAD) / (1 - DEAD) / (m || 1);
    touchMove.x = dx / R * k; touchMove.y = dy / R * k;
    if (l > R * 1.25) press('sprint'); else release('sprint');  // push the stick far = sprint
  }
}

// Add an on-screen button (touch only). action = name used with pressed()/down().
// Big thumb buttons get icons; everything else lives in the Hub (top-right grid button).
const BIG_ICON = {
  attack: 'M14.5 3l6.5 6.5-2 2-1.5-1.5-8.4 8.4 1.4 1.4-2 2L5 18.3l-2 2L1.7 19l2-2-1.5-3.5 2-2 1.4 1.4L14 4.5 12.5 3z',
  shoot: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 2.1V7h-2V4.1A8 8 0 0 0 4.1 11H7v2H4.1a8 8 0 0 0 6.9 6.9V17h2v2.9a8 8 0 0 0 6.9-6.9H17v-2h2.9A8 8 0 0 0 13 4.1z',
  dodge: 'M12 4a8 8 0 1 1-7.4 5H2l3.5-4L9 9H6.7A6 6 0 1 0 12 6z',
  jump: 'M12 3l7 7h-4.5v5h-5v-5H5zM6 18h12v2.5H6z',
  heavy: 'M13.5 2 4 14h6l-1.5 8L20 9h-6.5z',
  block: 'M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z',
  interact: 'M9 11V5a2 2 0 0 1 4 0v5h1V7a2 2 0 0 1 4 0v8a7 7 0 0 1-7 7c-3 0-5-1.6-6.4-4L2 12.6a1.8 1.8 0 0 1 3-1.8l2 2.6V11z'
};
const BIG_LABEL = { attack: '', shoot: 'Shoot', interact: 'Use', dodge: 'Roll', block: 'Block', jump: 'Jump', heavy: 'Heavy' };
export function trigger(action) { press(action); setTimeout(() => release(action), 60); }
export function addTouchButton(label, action, small = false) {
  if (!isTouch || small) return null;
  const b = document.createElement('div');
  b.className = 'tb'; b.dataset.a = action;
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="${BIG_ICON[action] || BIG_ICON.interact}"/></svg>${BIG_LABEL[action] ? `<small>${BIG_LABEL[action]}</small>` : ''}`;
  b.addEventListener('touchstart', e => { e.preventDefault(); b.classList.add('on'); press(action); }, { passive: false });
  const up = e => { e.preventDefault(); b.classList.remove('on'); release(action); };
  b.addEventListener('touchend', up, { passive: false });
  b.addEventListener('touchcancel', up, { passive: false });   // iOS cancels touches (notifications, edge swipes): never leave a button held
  document.getElementById('buttons').appendChild(b);
  return b;
}
