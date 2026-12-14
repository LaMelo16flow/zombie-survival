import { G } from './state.js';
import { showModal, showHub, closeModal } from './ui.js';
import { DIFFICULTY } from './difficulty.js';
import { isTouch, binds, setBind, resetBinds, keyName, pad } from './input.js';
import { audioPrefs, savePrefs } from './audio.js';

/*
  SETTINGS — graphics quality (Auto lowers it by itself if the game runs slowly), ink outlines,
  look sensitivity, invert look, FPS counter, tutorial tips. Saved on this device.
*/
const KEY = 'deadground.settings';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const settings = Object.assign({ quality: 'auto', outlines: true, sens: 1, invertY: false, fps: false, tips: true, voices: true, cinematic: true, camera: 'iso', hudScale: 1, lefty: false, shake: true, people: 'real',
  view: 1, fpsCap: 0, padSens: 1, padInvert: false, padDead: 0.18, padAutoSprint: true }, load());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} };

const LEVELS = ['low', 'medium', 'high', 'ultra'];
let level = settings.quality === 'auto' ? (isTouch ? 'medium' : 'high') : settings.quality;
export const quality = () => level;
// Auto on a PC: guess a starting level from the graphics chip, so a laptop with built-in graphics
// doesn't start on High and stutter until Auto catches up.
let guessed = false;
function guessLevel(r) {
  let name = '';
  try { const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch {}
  name = String(name).toLowerCase(); G.gpuName = name;
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  // e.g. "ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 ...)": old Intel HD and software rendering → Low; newer built-in chips → Medium
  if (/swiftshader|llvmpipe|software|basic render|(^|[^u])hd graphics|gma /.test(name) || mem <= 2) return 'low';
  if (/intel|uhd|iris|radeon\(tm\) graphics|radeon graphics|vega [0-9]+ graphics|apple m1|adreno|mali/.test(name) || mem <= 4 || cores <= 4) return 'medium';
  if (/rtx|geforce gtx 1[0-9]{3}|gtx 16|radeon rx [5-9][0-9]{3}|rx [67][0-9]{3}|arc a[0-9]/.test(name)) return 'ultra';   // gaming graphics cards
  return 'high';
}

export function applyGraphics() {
  const r = G.renderer; if (!r) return;
  if (settings.quality === 'auto' && !guessed && !isTouch) { guessed = true; level = guessLevel(r); }
  const dpr = devicePixelRatio || 1;
  r.setPixelRatio({ low: Math.min(dpr, 0.8), medium: Math.min(dpr, isTouch ? 1.1 : 1.25), high: Math.min(dpr, isTouch ? 1.5 : 1.75), ultra: Math.min(dpr, 2) }[level]);
  if (G.outline) G.outline.mat.uniforms.aoAmt.value = level === 'ultra' ? 1 : level === 'high' ? 0.8 : 0;   // shading in corners and under things (screen-space)
  r.setSize(innerWidth, innerHeight);
  G.outline?.setSize();
  if (G.sun) {
    G.sun.castShadow = level !== 'low';
    const size = level === 'ultra' ? 4096 : level === 'high' ? 2048 : 1024;
    if (G.sun.shadow.mapSize.x !== size) { G.sun.shadow.mapSize.set(size, size); G.sun.shadow.map?.dispose(); G.sun.shadow.map = null; }
    const S = isTouch && level !== 'high' ? 30 : 45, sc = G.sun.shadow.camera;   // phones: shadows only near you (fewer objects in the shadow pass)
    if (sc.right !== S) { Object.assign(sc, { left: -S, right: S, top: S, bottom: -S }); sc.updateProjectionMatrix(); }
  }
  for (const m of G.grassMeshes || []) { m.userData.off = level === 'low'; m.visible = level !== 'low'; }
  if (G.scene?.fog) G.drawScale = (level === 'low' ? 0.65 : level === 'medium' ? 0.85 : level === 'ultra' ? 1.2 : 1) * (settings.view || 1);   // Settings → Graphics → view distance
}

// Auto quality: if the frame rate stays low, step down (never back up in the same session, to avoid flicker)
let acc = 0, frames = 0, slow = 0, fpsEl = null;
let last = 0;
export function trackFrame() {   // v0.49: real time, not the game's capped frame step (that hid how slow a slow phone really was)
  const now = performance.now(); if (last) acc += Math.min(1, (now - last) / 1000); last = now; frames++;
  if (acc >= 2) {
    const fps = frames / acc; acc = 0; frames = 0;
    if (fpsEl) fpsEl.textContent = Math.round(fps) + ' FPS · ' + level;
    if (settings.quality === 'auto' && G.running && !G.paused) {
      slow = fps < 30 ? slow + 1 : 0;
      if (slow >= 2 && level !== 'low') { level = LEVELS[LEVELS.indexOf(level) - 1]; slow = 0; applyGraphics(); G.toast?.(`Graphics lowered to ${level} to keep it smooth.`, 2); }
    }
  }
}
function fpsCounter() {
  if (settings.fps && !fpsEl) { fpsEl = document.createElement('div'); fpsEl.id = 'fps'; document.body.appendChild(fpsEl); }
  if (!settings.fps && fpsEl) { fpsEl.remove(); fpsEl = null; }
}

// Nightmare can't be undone, so the first tap only arms the button.
function confirmNightmare(b) {
  if (b.dataset.armed) return true;
  b.dataset.armed = '1'; b.textContent = 'Tap again: no way back'; b.classList.add('on');
  return false;
}

let setTab = 'graphics', waitBind = null;   // which settings tab is open; the key slot waiting for a new key
const ACTION_NAMES = { up: 'Move forward', down: 'Move back', left: 'Move left', right: 'Move right', sprint: 'Sprint', sneak: 'Sneak (toggle)', jump: 'Jump', dodge: 'Roll', interact: 'Use / pick up',
  attack: 'Attack', heavy: 'Heavy attack', block: 'Block', shoot: 'Shoot', hub: 'Survival wheel (hold) / menu (tap)', inventory: 'Backpack', craft: 'Crafting', build: 'Build', map: 'Map',
  journal: 'Journal', missions: 'Missions', people: 'People', faction: 'Faction', skills: 'Skills', health: 'Health', menu: 'Pause menu', command: 'Command your crew',
  rotate: 'Rotate (building)', demolish: 'Demolish (building)', nextcat: 'Next category (building)', slot1: 'Weapon slot 1', slot2: 'Weapon slot 2', slot3: 'Weapon slot 3', slot4: 'Weapon slot 4' };
export function openGameSettings(back) {
  const opt = (k, v, label) => `<button class="small ${settings[k] === v ? 'on' : ''}" data-set="${k}" data-v='${JSON.stringify(v)}'>${label}</button>`;
  const row = (title, body, note = '') => `<div class="st-row"><h3>${title}</h3><div class="tabs">${body}</div>${note ? `<p class="st-note">${note}</p>` : ''}</div>`;
  const slider = (id, label, v, min = 0, max = 100, step = 1, unit = '%') => `<div class="st-row"><h3>${label} <output id="${id}-o">${v}${unit}</output></h3><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></div>`;
  const TABS = [['graphics', 'Graphics'], ['sound', 'Sound'], ['input', 'Keyboard & mouse'], ['pad', 'Controller'], ['gameplay', 'Gameplay']];
  const V = audioPrefs.vol, gp = pad.on ? pad.name.replace(/\(.*\)/, '').trim() || 'Controller' : null;
  const body = {
    graphics: row('Quality', opt('quality', 'auto', 'Auto') + opt('quality', 'low', 'Low') + opt('quality', 'medium', 'Medium') + opt('quality', 'high', 'High') + opt('quality', 'ultra', 'Ultra'),
        `Now running: <b>${level}</b>${G.gpuName ? ` on ${G.gpuName.replace(/^angle \(|\)$/g, '').split(',').slice(0, 2).join(',')}` : ''}. Low turns off shadows, grass and the film look and draws less far: best for laptops with built-in graphics.`)
      + row('View distance', opt('view', 0.75, 'Near (faster)') + opt('view', 1, 'Normal') + opt('view', 1.25, 'Far'))
      + row('Frame limit', opt('fpsCap', 30, '30 FPS') + opt('fpsCap', 60, '60 FPS') + opt('fpsCap', 0, 'No limit'), 'A limit keeps a laptop cooler and quieter.')
      + row('Film look (grade, haze, grain)', opt('outlines', true, 'On') + opt('outlines', false, 'Off (faster)'))
      + row('Screen', `<button class="small ${document.fullscreenElement ? 'on' : ''}" id="st-full">${document.fullscreenElement ? 'Full screen' : 'Window'}</button>`, 'F11 also switches.')
      + row('Show FPS', opt('fps', false, 'Off') + opt('fps', true, 'On')),
    sound: slider('v-master', 'Master volume', V.master) + slider('v-music', 'Music', V.music) + slider('v-sfx', 'Effects', V.sfx) + slider('v-amb', 'Ambience (wind, weather)', V.amb) + slider('v-voice', 'Voices', V.voice)
      + row('Voices', opt('voices', true, 'On') + opt('voices', false, 'Off')),
    input: slider('st-sens', 'Mouse sensitivity', settings.sens, 0.3, 2.5, 0.1, '×') + row('Invert look up/down', opt('invertY', false, 'Normal') + opt('invertY', true, 'Inverted'))
      + `<div class="st-row"><h3>Keys</h3><p class="st-note">Click a key, then press the new one. Esc always opens the pause menu.</p><div class="st-keys">${Object.keys(ACTION_NAMES).map(a => `<div><span>${ACTION_NAMES[a]}</span>${[0, 1].map(i => `<button class="small key ${waitBind && waitBind[0] === a && waitBind[1] === i ? 'on' : ''}" data-bind="${a}" data-slot="${i}">${waitBind && waitBind[0] === a && waitBind[1] === i ? 'Press a key…' : keyName(binds[a][i])}</button>`).join('')}</div>`).join('')}</div>
      <button class="small" id="st-keyreset">Reset all keys</button></div>`,
    pad: `<p class="st-note">${gp ? `Connected: <b>${gp}</b>` : 'No controller found. Plug one in (or connect it by Bluetooth) and press any button.'}</p>`
      + slider('st-psens', 'Look sensitivity', settings.padSens, 0.3, 2.5, 0.1, '×') + slider('st-pdead', 'Stick dead zone', Math.round(settings.padDead * 100), 5, 40, 1, '%')
      + row('Invert look up/down', opt('padInvert', false, 'Normal') + opt('padInvert', true, 'Inverted'))
      + row('Sprint', opt('padAutoSprint', true, 'Push the stick all the way') + opt('padAutoSprint', false, 'Click the left stick only'))
      + `<div class="st-row"><h3>Buttons</h3><div class="st-keys pad">${[['Left stick', 'Move (click: sprint)'], ['Right stick', 'Look / point at a wheel slice'], ['RT', 'Attack'], ['LT', 'Block'], ['RB', 'Shoot'], ['LB', 'Hold: survival wheel · tap: menu'], ['A / ✕', 'Jump · press in menus'], ['B / ◯', 'Roll · back in menus'], ['X / ▢', 'Use / pick up'], ['Y / △', 'Heavy attack'], ['D-pad', 'Weapon slots · move in menus'], ['Start', 'Pause menu'], ['Back / View', 'Map']].map(([b, d]) => `<div><kbd>${b}</kbd><span>${d}</span></div>`).join('')}</div></div>`,
    gameplay: (G.save ? (G.save.difficulty === 'nightmare' ? `<div class="st-row"><h3>Difficulty</h3><p class="st-note"><b>Nightmare</b> is locked for this survivor. ${DIFFICULTY.nightmare.desc}</p></div>`
      : `<div class="st-row"><h3>Difficulty</h3><div class="tabs">${Object.entries(DIFFICULTY).map(([id, d]) => `<button class="small ${G.save.difficulty === id ? 'on' : ''}" data-diff="${id}">${d.name}</button>`).join('')}</div><p class="st-note">${(DIFFICULTY[G.save.difficulty] || DIFFICULTY.normal).desc}</p></div>`) : '')
      + row('Camera', opt('camera', 'iso', 'Isometric (from above)') + opt('camera', 'third', 'Behind you'), 'From above: WASD moves on the screen, the mouse aims, walls near you are cut away. Behind you: the mouse turns the camera.')
      + row('HUD size', opt('hudScale', 0.85, 'Small') + opt('hudScale', 1, 'Normal') + opt('hudScale', 1.2, 'Large'))
      + row('Screen shake', opt('shake', true, 'On') + opt('shake', false, 'Off'))
      + row('Cinematic conversations', opt('cinematic', true, 'On') + opt('cinematic', false, 'Off'))
      + row('Tutorial tips', opt('tips', true, 'On') + opt('tips', false, 'Off'))
      + row('Characters', opt('people', 'real', 'Realistic') + opt('people', 'classic', 'Classic (lighter)'), 'Realistic people download the first time they appear (2–4 MB each). The change shows on people met after it.')
      + (isTouch ? row('Touch controls', opt('lefty', false, 'Right-handed') + opt('lefty', true, 'Left-handed (mirrored)')) : '')
  };
  showHub('system', `<div class="panel st"><h2>Settings</h2>
    <div class="tabs st-tabs">${TABS.map(([id, n]) => `<button class="${id === setTab ? 'on' : ''}" data-stab="${id}">${n}</button>`).join('')}</div>
    <div class="st-body">${body[setTab]}</div>
    <button class="primary" id="st-back">Done</button></div>`);
  const $ = id => document.getElementById(id), again = () => openGameSettings(back);
  document.querySelectorAll('[data-stab]').forEach(b => b.onclick = () => { setTab = b.dataset.stab; waitBind = null; again(); });
  document.querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
    const k = b.dataset.set, v = JSON.parse(b.dataset.v); settings[k] = v; save();
    if (k === 'quality') { level = v === 'auto' ? (isTouch ? 'medium' : 'high') : v; guessed = false; }
    if (k === 'quality' || k === 'view') applyGraphics();
    if (k === 'camera') dispatchEvent(new Event('resize'));   // the lens changes (view.js)
    fpsCounter(); applyUI(); again();
  });
  document.querySelectorAll('[data-diff]').forEach(b => b.onclick = () => {
    if (b.dataset.diff === 'nightmare' && !confirmNightmare(b)) return;   // one-way: ask twice
    G.save.difficulty = b.dataset.diff; G.toast?.('Difficulty: ' + DIFFICULTY[b.dataset.diff].name); again();
  });
  const live = (id, fn, unit = '%') => { const el = $(id); if (el) el.oninput = e => { fn(+e.target.value); $(id + '-o').textContent = e.target.value + unit; }; };
  live('st-sens', v => { settings.sens = v; save(); }, '×');
  live('st-psens', v => { settings.padSens = v; save(); }, '×');
  live('st-pdead', v => { settings.padDead = v / 100; save(); });
  for (const k of ['master', 'music', 'sfx', 'amb', 'voice']) live('v-' + k, v => { audioPrefs.vol[k] = v; savePrefs(); });
  const full = $('st-full'); if (full) full.onclick = async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch {} setTimeout(again, 150); };
  document.querySelectorAll('[data-bind]').forEach(b => b.onclick = () => { waitBind = [b.dataset.bind, +b.dataset.slot]; again(); });
  const rk = $('st-keyreset'); if (rk) rk.onclick = () => { resetBinds(); waitBind = null; again(); };
  $('st-back').onclick = () => { waitBind = null; back ? back() : closeModal(); };
}
// the next key pressed goes to the key slot that's waiting (Settings → Keyboard & mouse)
addEventListener('keydown', e => {
  if (!waitBind) return; e.preventDefault(); e.stopImmediatePropagation();
  if (e.code !== 'Escape') setBind(waitBind[0], waitBind[1], e.code);
  waitBind = null; openGameSettings(G.openPause);
}, true);

// v0.50: HUD size, mirrored touch layout for left thumbs
export function applyUI() {
  document.documentElement.style.setProperty('--hud-scale', settings.hudScale || 1);
  document.body.classList.toggle('lefty', !!settings.lefty);
}
export function initSettings() { applyGraphics(); fpsCounter(); applyUI(); }
