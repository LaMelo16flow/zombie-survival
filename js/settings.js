import { G } from './state.js';
import { showModal, showHub, closeModal } from './ui.js';
import { isTouch } from './input.js';
import { DIFFICULTY } from './difficulty.js';

/*
  SETTINGS — graphics quality (Auto lowers it by itself if the game runs slowly), ink outlines,
  look sensitivity, invert look, FPS counter, tutorial tips. Saved on this device.
*/
const KEY = 'deadground.settings';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const settings = Object.assign({ quality: 'auto', outlines: true, sens: 1, invertY: false, fps: false, tips: true, voices: true, cinematic: true, hudScale: 1, lefty: false, shake: true, people: 'real' }, load());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} };

const LEVELS = ['low', 'medium', 'high'];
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
  return 'high';
}

export function applyGraphics() {
  const r = G.renderer; if (!r) return;
  if (settings.quality === 'auto' && !guessed && !isTouch) { guessed = true; level = guessLevel(r); }
  const dpr = devicePixelRatio || 1;
  r.setPixelRatio({ low: Math.min(dpr, 0.8), medium: Math.min(dpr, isTouch ? 1.1 : 1.25), high: Math.min(dpr, isTouch ? 1.5 : 1.75) }[level]);
  r.setSize(innerWidth, innerHeight);
  G.outline?.setSize();
  if (G.sun) {
    G.sun.castShadow = level !== 'low';
    const size = level === 'high' ? 2048 : 1024;
    if (G.sun.shadow.mapSize.x !== size) { G.sun.shadow.mapSize.set(size, size); G.sun.shadow.map?.dispose(); G.sun.shadow.map = null; }
    const S = isTouch && level !== 'high' ? 30 : 45, sc = G.sun.shadow.camera;   // phones: shadows only near you (fewer objects in the shadow pass)
    if (sc.right !== S) { Object.assign(sc, { left: -S, right: S, top: S, bottom: -S }); sc.updateProjectionMatrix(); }
  }
  for (const m of G.grassMeshes || []) { m.userData.off = level === 'low'; m.visible = level !== 'low'; }
  if (G.scene?.fog) G.drawScale = level === 'low' ? 0.65 : level === 'medium' ? 0.85 : 1;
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

export function openGameSettings(back) {
  const opt = (k, v, label) => `<button class="small ${settings[k] === v ? 'on' : ''}" data-set="${k}" data-v='${JSON.stringify(v)}'>${label}</button>`;
  showHub('system', `<div class="panel"><h2>Settings</h2>
    ${G.save ? (G.save.difficulty === 'nightmare' ? `<h3>Difficulty</h3><p style="font-size:12px;opacity:.7"><b>Nightmare</b> is locked for this survivor. ${DIFFICULTY.nightmare.desc}</p>`
      : `<h3>Difficulty</h3><div class="tabs">${Object.entries(DIFFICULTY).map(([id, d]) => `<button class="small ${G.save.difficulty === id ? 'on' : ''}" data-diff="${id}">${d.name}</button>`).join('')}</div>
    <p style="font-size:12px;opacity:.7">${(DIFFICULTY[G.save.difficulty] || DIFFICULTY.normal).desc}</p>`) : ''}
    <h3>Graphics</h3><div class="tabs">${opt('quality', 'auto', 'Auto')}${opt('quality', 'low', 'Low')}${opt('quality', 'medium', 'Medium')}${opt('quality', 'high', 'High')}</div>
    <p style="font-size:12px;opacity:.7">Now running: ${level}. Low turns off shadows, grass and the film look, and draws less far: best for laptops with built-in graphics.</p>
    <h3>Film look (grade, haze, grain)</h3><div class="tabs">${opt('outlines', true, 'On')}${opt('outlines', false, 'Off (faster)')}</div>
    <h3>Look sensitivity</h3><input type="range" id="st-sens" min="0.3" max="2.5" step="0.1" value="${settings.sens}">
    <h3>Invert look up/down</h3><div class="tabs">${opt('invertY', false, 'Normal')}${opt('invertY', true, 'Inverted')}</div>
    <h3>Show FPS</h3><div class="tabs">${opt('fps', false, 'Off')}${opt('fps', true, 'On')}</div>
    <h3>Voices</h3><div class="tabs">${opt('voices', true, 'On')}${opt('voices', false, 'Off')}</div>
    <h3>Cinematic conversations</h3><div class="tabs">${opt('cinematic', true, 'On')}${opt('cinematic', false, 'Off')}</div>
    <h3>HUD size</h3><div class="tabs">${opt('hudScale', 0.85, 'Small')}${opt('hudScale', 1, 'Normal')}${opt('hudScale', 1.2, 'Large')}</div>
    ${isTouch ? `<h3>Controls</h3><div class="tabs">${opt('lefty', false, 'Right-handed')}${opt('lefty', true, 'Left-handed (mirrored)')}</div>` : ''}
    <h3>Characters</h3><div class="tabs">${opt('people', 'real', 'Realistic')}${opt('people', 'classic', 'Classic (lighter)')}</div>
    <p style="font-size:12px;opacity:.75;margin:2px 0 0">Realistic people download the first time they appear (2–4 MB each). The change shows on people met after it.</p>
    <h3>Screen shake</h3><div class="tabs">${opt('shake', true, 'On')}${opt('shake', false, 'Off')}</div>
    <h3>Tutorial tips</h3><div class="tabs">${opt('tips', true, 'On')}${opt('tips', false, 'Off')}</div>
    <button class="primary" id="st-back">Done</button></div>`);
  document.querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
    const k = b.dataset.set, v = JSON.parse(b.dataset.v); settings[k] = v; save();
    if (k === 'quality') { level = v === 'auto' ? (isTouch ? 'medium' : 'high') : v; applyGraphics(); }
    fpsCounter(); applyUI(); openGameSettings(back);
  });
  document.querySelectorAll('[data-diff]').forEach(b => b.onclick = () => {
    if (b.dataset.diff === 'nightmare' && !confirmNightmare(b)) return;   // one-way: ask twice
    G.save.difficulty = b.dataset.diff; G.toast?.('Difficulty: ' + DIFFICULTY[b.dataset.diff].name); openGameSettings(back);
  });
  document.getElementById('st-sens').oninput = e => { settings.sens = +e.target.value; save(); };
  document.getElementById('st-back').onclick = () => back ? back() : closeModal();
}

// v0.50: HUD size, mirrored touch layout for left thumbs
export function applyUI() {
  document.documentElement.style.setProperty('--hud-scale', settings.hudScale || 1);
  document.body.classList.toggle('lefty', !!settings.lefty);
}
export function initSettings() { applyGraphics(); fpsCounter(); applyUI(); }
