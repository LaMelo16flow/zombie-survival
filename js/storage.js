import { G, newSave, VERSION } from './state.js';
import { pressed, addTouchButton } from './input.js';
import { toast, showHub, closeModal } from './ui.js';
import { audioPrefs, savePrefs } from './audio.js';

/*
  SAVING
  • Autosave to this device every 30 s (localStorage).
  • Saves stay on this computer only (in the Windows app: %APPDATA%\The Last Breath). Nothing goes online.
*/

const LOCAL_KEY = 'lastbreath.save';   // THE LAST BREATH starts fresh; old Dead Ground saves stay under deadground.save

/* ---------- Save data helpers ---------- */
// Fill in anything an older save is missing, so old saves keep working after updates.
function merge(base, data) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return data === undefined ? base : data;
  const out = { ...base };
  for (const k of Object.keys(data || {})) out[k] = k in base ? merge(base[k], data[k]) : data[k];
  return out;
}
export const upgrade = data => { const s = merge(newSave(), data); if (s.difficulty === 'easy') s.difficulty = 'story'; s.version = VERSION; return s; };

export function saveLocal() {
  if (!G.save || G.dead) return;
  G.save.saved = new Date().toISOString();
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(G.save)); } catch {}
}
export function loadLocal() { try { const s = localStorage.getItem(LOCAL_KEY); return s ? upgrade(JSON.parse(s)) : null; } catch { return null; } }
export function clearLocal() { try { localStorage.removeItem(LOCAL_KEY); } catch {} }

export function takeBootSave() { try { const s = sessionStorage.getItem('lastbreath.boot'); sessionStorage.removeItem('lastbreath.boot'); return s ? upgrade(JSON.parse(s)) : null; } catch { return null; } }

export function openPause() {
  showHub('system', `<div class="panel"><h2>Save & settings</h2>
    <p style="font-size:13px;opacity:.7">Day ${G.save.world.day} · Your game saves itself on this computer every 30 seconds.</p>
    <div class="choices">
      <button class="primary" id="p-resume">Resume</button>
      <button id="p-local">Save now</button>
      <button id="p-music">Music: ${audioPrefs.music ? 'on' : 'off'}</button>
      <button id="p-sfx">Sounds: ${audioPrefs.sfx ? 'on' : 'off'}</button>
      <button id="p-game">Settings</button>
      <button id="p-quit">Quit to title</button>
    </div></div>`);
  const on = (id, fn) => document.getElementById(id).onclick = fn;
  on('p-resume', closeModal);
  on('p-local', () => { saveLocal(); toast('Saved on this computer.'); closeModal(); });
  on('p-game', () => G.openGameSettings(openPause));
  on('p-music', () => { audioPrefs.music = !audioPrefs.music; savePrefs(); openPause(); });
  on('p-sfx', () => { audioPrefs.sfx = !audioPrefs.sfx; savePrefs(); openPause(); });
  on('p-quit', () => { saveLocal(); location.reload(); });
}

let autoT = 30;
export const storageSystem = {
  init() { addTouchButton('MENU', 'menu', true); G.openPause = openPause; G.checkpoint = () => { autoT = Math.min(autoT, 1); }; },   // story steps ask for a save soon
  update(dt) {
    if (pressed('menu')) openPause();
    autoT -= dt;
    if (autoT <= 0) {   // checkpoint only when it's safe: never save you into a death (low health, or the Burned on you)
      const st = G.save.stats, P = G.player?.pos, near = P && (G.zombieList?.() || []).some(z => z.alive && Math.hypot(z.pos.x - P.x, z.pos.z - P.z) < 20);
      if (G.dead || st.hp < st.maxHp * 0.3 || near) autoT = 5; else { autoT = 30; saveLocal(); }
    }
  }
};
addEventListener('pagehide', saveLocal);
