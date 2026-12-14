import { consumeKey } from './input.js';
import { DIFFICULTY } from './difficulty.js';
import { loadLocal, clearLocal } from './storage.js';
import { G, newSave } from './state.js';
import { clockText, isNight } from './daynight.js';
import { pressed, addTouchButton } from './input.js';
import { LOCATIONS } from './locations.js';
import { WORLD_SIZE, heightAt, WATER } from './world.js';
import { ITEMS, MELEE, GUNS, ARMOR } from './items.js';

const $ = id => document.getElementById(id);
let toastTimer = 0, bannerTimer = 0;

/* ---------- Icons (inline SVG, 24×24) ---------- */
const PATHS = {
  air: 'M11 3h2v7l3 3c2-1 5 1 5 5v2c0 1-1 2-2 2-3 0-6-2-6-6v-2l-1-1-1 1v2c0 4-3 6-6 6-1 0-2-1-2-2v-2c0-4 3-6 5-5l3-3z',
  mask: 'M4 8c0-2 3-4 8-4s8 2 8 4v4c0 4-4 8-8 8s-8-4-8-8zm4 2a2 2 0 1 0 0 4 2 2 0 1 0 0-4zm8 0a2 2 0 1 0 0 4 2 2 0 1 0 0-4zm-6 6h4v2h-4z',
  heart: 'M12 21s-7-4.4-9.5-9C.8 8.6 2.6 4.5 6.5 4.5c2.2 0 3.6 1.3 4.5 2.6.9-1.3 2.3-2.6 4.5-2.6 3.9 0 5.7 4.1 4 7.5C19 16.6 12 21 12 21z',
  food: 'M5 7h14l-1.2 12.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8zM4 4h16v2H4z',
  water: 'M12 2s7 7.6 7 12.5A7 7 0 0 1 5 14.5C5 9.6 12 2 12 2z',
  bolt: 'M13 2 4 14h6l-1 8 9-12h-6z',
  meds: 'M4 7h16v13H4zM9 3h6v4H9zm1.5 7v2.5H8v3h2.5V18h3v-2.5H16v-3h-2.5V10z',
  wood: 'M3 8h18v4H3zm2 6h14v4H5zM6 4h12v2H6z',
  scrap: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9 3h-2.1a7 7 0 0 0-.9-2.2l1.5-1.5-1.8-1.8-1.5 1.5a7 7 0 0 0-2.2-.9V3h-2v2.1a7 7 0 0 0-2.2.9L7.3 4.5 5.5 6.3 7 7.8a7 7 0 0 0-.9 2.2H4v2h2.1c.2.8.5 1.5.9 2.2l-1.5 1.5 1.8 1.8 1.5-1.5c.7.4 1.4.7 2.2.9V21h2v-2.1c.8-.2 1.5-.5 2.2-.9l1.5 1.5 1.8-1.8-1.5-1.5c.4-.7.7-1.4.9-2.2H21z',
  ammo: 'M7 22V10l2-6 2 6v12zm6 0V10l2-6 2 6v12z',
  skull: 'M12 2a8 8 0 0 0-8 8c0 3 1.6 5.4 4 6.7V20h8v-3.3c2.4-1.3 4-3.7 4-6.7a8 8 0 0 0-8-8zM9 9.5a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zm6 0a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zM10 20h1v2h-1zm3 0h1v2h-1z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v4h-2zm0 18h2v4h-2zM1 11h4v2H1zm18 0h4v2h-4zM4.2 2.8l2.8 2.8-1.4 1.4-2.8-2.8zm14.2 14.2 2.8 2.8-1.4 1.4-2.8-2.8zM2.8 19.8l2.8-2.8 1.4 1.4-2.8 2.8zM17 5.6l2.8-2.8 1.4 1.4-2.8 2.8z',
  moon: 'M14.5 2A9.5 9.5 0 1 0 22 16.5 8 8 0 0 1 14.5 2z',
  bat: 'M17.6 3.6 20.4 6.4 9 17.8l-2.8-2.8zM6.2 15 9 17.8 5.4 21.4 2.6 18.6z',
  gun: 'M3 7h16l2 2v3h-6l-1 2h-3l-1 6H6l1-6H3z',
  meat: 'M15.5 3a5.5 5.5 0 0 1 3.9 9.4l-5 5a4 4 0 0 1-5.4.2L6.6 20a2 2 0 1 1-2.8-2.8l2.4-2.4a4 4 0 0 1 .2-5.4l5-5A5.5 5.5 0 0 1 15.5 3z',
  leaf: 'M20 3C9 3 4 9 4 16c0 1.5.3 3 .8 4l1.6-1.6C9 12 13 9 17 8c-4 2-7.5 6-9 11 1 .3 2 .5 3 .5 7 0 10-7 9-16.5z',
  stone: 'M7 6l6-3 7 5 1 8-6 5H8l-5-6 1-6z',
  metal: 'M3 15l4-6h14l-4 6zm0 2h14v3H3z',
  cloth: 'M4 5c3 2 5 2 8 0s5-2 8 0v14c-3-2-5-2-8 0s-5 2-8 0z',
  leather: 'M6 3h12l2 5-3 13H7L4 8zm3 5a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  bone: 'M7 3a2.5 2.5 0 0 1 2.3 3.5l8.2 8.2A2.5 2.5 0 1 1 21 17a2.5 2.5 0 1 1-3.5 3.3l-8.2-8.2A2.5 2.5 0 1 1 6 7.5 2.5 2.5 0 0 1 7 3z',
  shield: 'M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z',
  bag: 'M8 7V6a4 4 0 0 1 8 0v1h3l1 14H4L5 7zm2 0h4V6a2 2 0 0 0-4 0z',
  radio: 'M4 9h16v11H4zM7 9l9-5M8 13a2.5 2.5 0 1 0 0 .01M14 12h4M14 15h4',
  hammer: 'M14 3l7 7-3 3-2-2-9.5 9.5-2.8-2.8L13.2 8.2l-2-2z',
  home: 'M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-1v13l6 3V8z',
  target: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM1 20c0-4 4-6 8-6s8 2 8 6zm16-5c3 0 6 1.5 6 5h-4c0-2-1-3.6-2-5z',
  star: 'M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z',
  book: 'M4 4c3-1 6-1 8 1 2-2 5-2 8-1v15c-3-1-6-1-8 1-2-2-5-2-8-1z',
  gear: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9.4 5.5-2-.3-.6 1.5 1.2 1.7-2 2-1.7-1.2-1.5.6-.3 2h-3l-.3-2-1.5-.6-1.7 1.2-2-2 1.2-1.7-.6-1.5-2-.3v-3l2-.3.6-1.5L4.4 6.6l2-2 1.7 1.2 1.5-.6.3-2h3l.3 2 1.5.6 1.7-1.2 2 2-1.2 1.7.6 1.5 2 .3z',
  snow: 'M11 2h2v4.2l2.6-1.5 1 1.7L13 8.6V11h2.4l2.2-3.6 1.7 1-1.5 2.6H22v2h-4.2l1.5 2.6-1.7 1L15.4 13H13v2.4l3.6 2.2-1 1.7-2.6-1.5V22h-2v-4.2l-2.6 1.5-1-1.7L11 15.4V13H8.6l-2.2 3.6-1.7-1L6.2 13H2v-2h4.2L4.7 8.4l1.7-1L8.6 11H11V8.6L7.4 6.4l1-1.7L11 6.2z',
  x: 'M6 4.6 12 10.6l6-6L19.4 6l-6 6 6 6-1.4 1.4-6-6-6 6L4.6 18l6-6-6-6z'
};
export const icon = n => `<svg class="i" viewBox="0 0 24 24"><path d="${PATHS[n] || PATHS.scrap}"/></svg>`;

export function toast(msg, secs = 2.5) {
  const t = $('toast'); t.innerHTML = msg; t.style.opacity = 1; t.style.transform = 'translateX(-50%) skewX(-8deg)'; toastTimer = secs;
}
// Big cinematic banner (new place, new day…)
export function banner(big, small = '', secs = 3.2) {
  $('banner-big').textContent = big; $('banner-small').textContent = small;
  $('banner').classList.add('on'); bannerTimer = secs;
}

/* ---------- Floating damage numbers ---------- */
import * as THREE from '../lib/three.module.min.js';
const dmgList = [], v3 = new THREE.Vector3();
export function damageNumber(x, y, z, amount, crit = false) {
  const el = document.createElement('span'); el.textContent = typeof amount === 'string' ? amount : Math.round(amount); if (crit) el.className = 'crit';   // words too: BLOCKED, GUARD BREAK
  $('dmg').appendChild(el); dmgList.push({ el, x: x + (Math.random() - 0.5) * 0.6, y, z, t: 0 });
  if (dmgList.length > 20) dmgList.shift().el.remove();
}
function updateDamageNumbers(dt) {
  for (let i = dmgList.length - 1; i >= 0; i--) {
    const d = dmgList[i]; d.t += dt;
    if (d.t > 0.9) { d.el.remove(); dmgList.splice(i, 1); continue; }
    v3.set(d.x, d.y + d.t * 1.4, d.z).project(G.camera);
    if (v3.z > 1) { d.el.style.display = 'none'; continue; }
    d.el.style.display = '';
    d.el.style.left = ((v3.x + 1) / 2 * innerWidth) + 'px'; d.el.style.top = ((1 - v3.y) / 2 * innerHeight) + 'px';
    d.el.style.opacity = d.t < 0.6 ? 1 : 1 - (d.t - 0.6) / 0.3;
    d.el.style.transform = `translate(-50%,-50%) scale(${d.t < 0.1 ? 0.6 + d.t * 6 : 1.2 - Math.min(0.2, d.t)})`;
  }
}

/* ---------- Status bars ---------- */
// v0.50: slanted bars, each with its own icon (shape, not only colour): health (with its number), food, water, stamina, warmth.
// Food and water step back (dim) while they're above 60%; stamina and warmth hide when full.
const GAUGES = [['hp', 'Health', 'var(--hp)', 'heart'], ['hunger', 'Food', 'var(--food)', 'food'], ['thirst', 'Water', 'var(--water)', 'water'], ['stamina', 'Stamina', 'var(--stam)', 'bolt'], ['warmth', 'Warmth', '#bfe3ff', 'snow']];
const gEls = {};
export function initHUD() {
  const wrap = $('bars'); wrap.innerHTML = '';
  for (const [k, label, color, ic] of GAUGES) {
    const g = document.createElement('div'); g.className = 'gauge'; g.title = label; g.style.setProperty('--c', color);
    g.innerHTML = icon(ic) + '<i></i>' + (k === 'hp' ? '<b></b>' : ''); g.dataset.k = k; wrap.appendChild(g); gEls[k] = g;
  }
  $('initial').textContent = (G.save.player.name || 'S')[0].toUpperCase();
  $('hubbtn').onclick = () => openHub();
  banner('The Ruins of Ashford', 'Day ' + G.save.world.day);
}

export function showDeath(cause) {
  const s = G.save, d0 = (DIFFICULTY[s.difficulty] || DIFFICULTY.normal).death, death = cause === 'turned' && d0 === 'revive' ? 'reload' : d0;   // nobody gets back up from turning
  showModal(`<div class="panel center death"><h2>YOU DIED</h2>
    <p>${cause === 'turned' ? 'The fever took you. A while later, you got back up as one of the Burned.' : cause === 'zombie' ? 'The Burned got you.' : cause === 'starving' ? 'Hunger and thirst took you.' : cause === 'raider' ? 'Raiders cut you down.' : cause === 'crash' ? 'You crashed.' : cause === 'wolf' ? 'The wolves got you.' : cause === 'explosion' ? 'Blown apart by an exploder.' : cause === 'boss' ? 'The boss was too strong — this time.' : cause === 'acid' ? 'Melted by acid.' : cause === 'cold' ? 'You froze to death.' : cause === 'air' ? 'The air ran out.' : cause === 'stag' ? 'A stag ran you down.' : 'You did not make it.'}</p>
    <p class="ab-big">${G.fmtSurvived ? 'You lasted ' + G.fmtSurvived(G.hoursSurvived()) + '.' : 'Survived to day ' + s.world.day + '.'}</p><p>${s.stats.kills} zombies killed</p>
    ${DEATH_TEXT[death]}
    ${DEATH_BUTTONS[death]}</div>`);
  G.lockModal = true;
  const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  on('d-again', () => G.newGame());
  on('d-load', () => location.reload());   // title screen offers Continue from the last autosave
  on('d-up', () => {                       // Story: get back up where you fell
    const st = s.stats; st.hp = Math.max(st.hp, 60); st.hunger = Math.max(st.hunger, 40); st.thirst = Math.max(st.thirst, 40);
    G.player.iframes = 4; G.dead = false; G.lockModal = false; closeModal(); toast('You got back up.');
    const P = G.player.pos;   // the Burned around you are thrown back, so you don't go straight down again
    for (const z of G.zombieList?.() || []) { if (!z.alive) continue; const dx = z.pos.x - P.x, dz = z.pos.z - P.z, d = Math.hypot(dx, dz); if (d < 10) { z.stagger = 3; z.kx = dx / (d || 1) * 9; z.kz = dz / (d || 1) * 9; } }
  });
  on('d-hard', () => {                     // Hard: last save, minus half of every supply
    const last = loadLocal();
    if (last) { const inv = last.inv; for (const k of [...Object.keys(ITEMS), 'ammo']) if (typeof inv[k] === 'number') inv[k] = Math.floor(inv[k] / 2);
      try { localStorage.setItem('lastbreath.save', JSON.stringify(last)); } catch {} }
    location.reload();
  });
  if (death === 'permadeath') clearLocal();
}
const DEATH_TEXT = {
  revive: '<p>Story: you can get back up right here.</p>',
  reload: '',
  halve: '<p>Hard: going back to your last save costs half of your supplies.</p>',
  permadeath: '<p><b>Nightmare: this survivor is gone, and so is the save.</b></p>'
};
const DEATH_BUTTONS = {
  revive: '<button class="primary" id="d-up">Get back up</button> <button id="d-load">Load last save</button>',
  reload: '<button class="primary" id="d-again">Start again</button> <button id="d-load">Load last save</button>',
  halve: '<button class="primary" id="d-hard">Last save (lose half your supplies)</button> <button id="d-again">Start again</button>',
  permadeath: '<button class="primary" id="d-again">Start again</button>'
};

export function showModal(html, cls = '') { const m = $('modal'); m.className = 'screen ' + cls; m.innerHTML = html; G.paused = true; document.exitPointerLock?.(); }

/* ---------- The Hub: every menu in one place ---------- */
const HUB = [
  ['bag', 'Backpack', 'bag', () => openInventory()], ['craft', 'Crafting', 'hammer', () => G.openCrafting?.()],
  ['build', 'Build', 'home', () => { closeModal(); G.trigger?.('build'); }], ['map', 'Map', 'map', () => openMap()],
  ['missions', 'Missions', 'target', () => G.openMissions?.()], ['people', 'People', 'heart', () => G.openPeople?.()], ['crew', 'Faction', 'users', () => G.openFactionMenu?.()],
  ['skills', 'Skills', 'star', () => G.openSkills?.()], ['health', 'Health', 'heart', () => G.openHealth?.()], ['journal', 'Journal', 'book', () => G.openJournal?.()],
  ['system', 'Save & settings', 'gear', () => G.openPause?.()]
];
let hubTab = 'bag';
export function showHub(tab, html) {
  if (document.body.classList.contains('lb-pro')) return;   // no menus over the prologue (its titles showed through the backpack)
  hubTab = tab;
  const KEYS = { bag: 'I', craft: 'C', build: 'B', map: 'M', missions: 'O', people: 'L', crew: 'Q', skills: 'K', health: 'U', journal: 'J', system: 'P' }, pc = G.view?.device === 'pc';
  const rail = HUB.map(([id, label, ic]) => `<button data-hub="${id}" class="${id === tab ? 'on' : ''}">${icon(ic)}<span>${label}</span>${pc ? `<kbd>${KEYS[id]}</kbd>` : ''}</button>`).join('');
  // v0.44 "field kit": survivor card · tabs across the top · clock + close; content gets the whole screen below
  const st = G.save.stats, lvl = st.level || 1, xpNeed = Math.round(100 * Math.pow(lvl, 1.35)), name = G.save.player?.name || 'Survivor';
  const me = `<div class="kit-me"><div class="kit-av">${esc(name[0] || 'S')}</div><div><b>${esc(name)}</b><small>Level ${lvl}${st.points ? ` · <em>${st.points} skill point${st.points > 1 ? 's' : ''}</em>` : ''}</small><i class="kit-xp"><u style="width:${Math.min(100, (st.xp || 0) / xpNeed * 100)}%"></u></i></div></div>`;
  showModal(`<div class="hub kit"><header class="kit-top">${me}<nav class="rail">${rail}</nav><div class="kit-end"><span class="kit-clock">${icon(isNight() ? 'moon' : 'sun')}${clockText()}</span><button class="close kit-x" data-hub="close" aria-label="Close">${icon('x')}</button></div></header><section class="kit-body tab-${tab}">${html}</section></div>`, 'kitwrap');
  document.querySelectorAll('[data-hub]').forEach(b => b.onclick = () => { const id = b.dataset.hub; if (id === 'close') return closeModal(); HUB.find(h => h[0] === id)[3](); });
}
export function openHub(tab = hubTab) { (HUB.find(h => h[0] === tab) || HUB[0])[3](); }
export function closeModal() { $('modal').classList.add('hidden'); G.paused = false; document.querySelectorAll('.morehint').forEach(h => h.remove()); }

let mmT = 0;
export function updateHUD(dt) {
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) { $('toast').style.opacity = 0; $('toast').style.transform = 'translate(-50%, -8px)'; } }
  if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) $('banner').classList.remove('on'); }
  const st = G.save.stats;
  for (const [k] of GAUGES) {
    const f = Math.max(0, Math.min(1, k === 'hp' ? st.hp / st.maxHp : (st[k] ?? 100) / 100)), g = gEls[k];
    g.style.setProperty('--v', (f * 100) + '%'); g.classList.toggle('low', f < (k === 'hp' ? 0.25 : 0.2));
    if (k === 'stamina' || k === 'warmth') g.classList.toggle('full', f > 0.99);
    if (k === 'hunger' || k === 'thirst') g.classList.toggle('ok', f > 0.6);
    if (k === 'hp') { const n = Math.ceil(st.hp); if (g._n !== n) { g._n = n; g.lastChild.textContent = n; } }
  }
  $('portrait').style.setProperty('--hp-p', (st.hp / st.maxHp * 100) + '%');
  $('portrait').classList.toggle('low', st.hp / st.maxHp < 0.25);
  $('hubbtn').classList.toggle('alert', !!st.points);
  $('lvl').textContent = (st.points ? '+' : '') + (st.level || 1); $('lvl').classList.toggle('pts', !!st.points);
  $('xpfill').style.width = ((st.xp || 0) / Math.round(100 * Math.pow(st.level || 1, 1.35)) * 100) + '%';
  const inv = G.save.inv;
  const html = `<div class="t">${icon(isNight() ? 'moon' : 'sun')}${clockText()}</div>
    <div class="s"><span>${icon('skull')}${st.kills}</span>${inv.gun ? `<span>${icon('ammo')}${inv[(GUNS[inv.gun] || GUNS.pistol).ammo] || 0}</span>` : ''}</div>`;
  if ($('clock')._h !== html) { $('clock').innerHTML = html; $('clock')._h = html; }
  updateDamageNumbers(dt);
  $('crosshair').style.display = G.driving || G.building ? 'none' : '';
  mmT -= dt; if (mmT <= 0) { mmT = 0.1; drawMinimap(); }
}

/* ---------- Painted map image of the whole world (made once) ---------- */
let mapImg = null;
function mapImage() {
  if (mapImg) return mapImg;
  const S = 360, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d'), img = c.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const h = heightAt((i + 0.5) / S * WORLD_SIZE - WORLD_SIZE / 2, (j + 0.5) / S * WORLD_SIZE - WORLD_SIZE / 2);
    const wx = (i + 0.5) / S * WORLD_SIZE - WORLD_SIZE / 2, wz = (j + 0.5) / S * WORLD_SIZE - WORLD_SIZE / 2, bm = G.biomeAt ? G.biomeAt(wx, wz) : {};
    const col = h < WATER - 1.2 ? [58, 82, 92] : h < WATER ? [86, 110, 112] : bm.city > 0.6 ? [96, 92, 90] : h < WATER + 0.9 ? [150, 136, 112] : h > 46 || bm.ridge > 0.6 && h > 30 ? [110, 92, 80] : bm.dust > 0.5 ? [178, 150, 108] : h > 30 ? [128, 112, 80] : [142, 126, 88];   // THE LAST BREATH: ash, dust and dead grass
    const o = (j * S + i) * 4; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return (mapImg = cv);
}

/* ---------- Minimap: 70 m around you, turns with the camera ---------- */
function drawMinimap() {
  const cv = $('minimap'), c = cv.getContext('2d'), W = cv.width, R = W / 2, P = G.player, range = 70, k = R / range;
  const yaw = P.camYaw + Math.PI;           // direction the camera looks
  c.clearRect(0, 0, W, W);
  c.save(); c.beginPath(); c.arc(R, R, R, 0, 7); c.clip();
  const cs0 = Math.cos(yaw), sn0 = Math.sin(yaw);
  // screen right = the camera's right (in this world that is (-cos, +sin) of the look direction); up = where the camera looks
  c.setTransform(-k * cs0, -k * sn0, k * sn0, -k * cs0, R + k * (cs0 * P.pos.x - sn0 * P.pos.z), R + k * (sn0 * P.pos.x + cs0 * P.pos.z));
  c.drawImage(mapImage(), -WORLD_SIZE / 2, -WORLD_SIZE / 2, WORLD_SIZE, WORLD_SIZE);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = 'rgba(21,18,28,.25)'; c.fillRect(0, 0, W, W);
  const put = (x, z) => { const dx = x - P.pos.x, dz = z - P.pos.z; const cs = Math.cos(yaw), sn = Math.sin(yaw);
    return [R + (dz * sn - dx * cs) * k, R - (dx * sn + dz * cs) * k]; };
  for (const L of LOCATIONS) {
    const [x, y] = put(L.x, L.z); if (Math.hypot(x - R, y - R) > R + L.r * k) continue;
    c.fillStyle = G.save.world.discovered.includes(L.id) ? (G.locationColor ? G.locationColor(L) : '#ffc94a') + '88' : 'rgba(255,255,255,.12)';
    c.beginPath(); c.arc(x, y, L.r * k, 0, 7); c.fill();
  }
  const dot = (x, z, col, r = 4) => { const [a, b] = put(x, z); c.fillStyle = col; c.beginPath(); c.arc(a, b, r, 0, 7); c.fill(); };
  for (const zb of G.zombieList?.() || []) if (zb.alive && !zb.hidden) dot(zb.pos.x, zb.pos.z, '#e8364a', zb.k.scale ? 5 : 3.5);
  for (const n of G.npcList?.() || []) if (n.alive) dot(n.pos.x, n.pos.z, n.role === 'member' ? '#4aa3ff' : (G.relation && n.faction && G.relation(n.faction) === 'hostile') ? '#ff8a3a' : '#7ad35a', 4);
  for (const v of G.vehicleList?.() || []) dot(v.pos.x, v.pos.z, '#ffc94a', 5);
  if (G.missionTarget) { const [sx, sy] = put(G.missionTarget.x, G.missionTarget.z), dd = Math.hypot(sx - R, sy - R), k2 = dd > R - 10 ? (R - 10) / dd : 1;
    const mx = R + (sx - R) * k2, my = R + (sy - R) * k2; c.fillStyle = '#ffc94a'; c.strokeStyle = '#15121c'; c.lineWidth = 2; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? 3.5 : 8; c.lineTo(mx + Math.cos(a) * rr, my + Math.sin(a) * rr); } c.closePath(); c.fill(); c.stroke(); }
  for (const a of G.animalList?.() || []) if (a.alive) dot(a.pos.x, a.pos.z, a.kind === 'wolf' || a.kind === 'stag' ? '#c9372c' : '#e8d7a0', 3);
  const edge = (x, z) => { const [sx, sy] = put(x, z), dd = Math.hypot(sx - R, sy - R), k2 = dd > R - 10 ? (R - 10) / dd : 1; return [R + (sx - R) * k2, R + (sy - R) * k2]; };
  if (G.rescueTarget) { const [mx, my] = edge(G.rescueTarget.x, G.rescueTarget.z); c.fillStyle = '#3a8ee6'; c.strokeStyle = '#15121c'; c.lineWidth = 2; c.beginPath(); c.arc(mx, my, 6, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.fillRect(mx - 1, my - 3.5, 2, 5); c.fillRect(mx - 1, my + 2.5, 2, 1.5); }   // v0.49: rescue
  if (G.hordeTarget) { const h = G.hordeTarget, [mx, my] = edge(h.x, h.z);   // v0.49: roaming horde
    c.fillStyle = 'rgba(200,40,40,0.45)'; c.beginPath(); c.arc(mx, my, 11, 0, 7); c.fill();
    const [ax, ay] = put(h.x + (h.tx - h.x) / (Math.hypot(h.tx - h.x, h.tz - h.z) || 1) * 30, h.z + (h.tz - h.z) / (Math.hypot(h.tx - h.x, h.tz - h.z) || 1) * 30), [bx, by] = put(h.x, h.z), an = Math.atan2(ay - by, ax - bx);
    c.strokeStyle = '#c9372c'; c.lineWidth = 3; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + Math.cos(an) * 14, my + Math.sin(an) * 14); c.stroke();
    c.beginPath(); c.moveTo(mx + Math.cos(an) * 17, my + Math.sin(an) * 17); c.lineTo(mx + Math.cos(an + 2.5) * 8 + Math.cos(an) * 14, my + Math.sin(an + 2.5) * 8 + Math.sin(an) * 14); c.lineTo(mx + Math.cos(an - 2.5) * 8 + Math.cos(an) * 14, my + Math.sin(an - 2.5) * 8 + Math.sin(an) * 14); c.fillStyle = '#c9372c'; c.fill(); }
  if (G.dropTarget) { const [mx, my] = edge(G.dropTarget.x, G.dropTarget.z);   // v0.48: supply crate
    c.fillStyle = '#d8473a'; c.strokeStyle = '#15121c'; c.lineWidth = 2; c.fillRect(mx - 6, my - 6, 12, 12); c.strokeRect(mx - 6, my - 6, 12, 12); c.fillStyle = '#f4efe4'; c.fillRect(mx - 1.5, my - 4, 3, 8); c.fillRect(mx - 4, my - 1.5, 8, 3); }
  c.restore();
  // you
  const arrow = Math.atan2(Math.sin(yaw - P.rot), Math.cos(yaw - P.rot)); G.minimapArrow = arrow;   // the tip points where you face/move (0 = up = where the camera looks)
  c.save(); c.translate(R, R); c.rotate(arrow);
  c.fillStyle = '#fff8ec'; c.strokeStyle = '#15121c'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 8); c.lineTo(0, 4); c.lineTo(-8, 8); c.closePath(); c.stroke(); c.fill(); c.restore();
  // north marker
  const [nx, ny] = put(P.pos.x, P.pos.z - 1000); const a = Math.atan2(ny - R, nx - R);
  c.fillStyle = '#ffc94a'; c.font = '800 20px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('N', R + Math.cos(a) * (R - 14), R + Math.sin(a) * (R - 14));
}

/* ---------- Inventory ---------- */
const GROUPS = [
  ['Food & medicine', ['food', 'water', 'meds', 'bandage', 'disinfect', 'suture', 'splint', 'herbmed', 'meat', 'jerky', 'stew', 'berries', 'veg', 'rawmeat', 'lakewater']],
  ['Materials', ['wood', 'stone', 'scrap', 'metal', 'cloth', 'hide', 'leather', 'bone', 'herbs', 'seeds', 'rope', 'fuel']],
  ['Reading & radio', ['radio', 'book_firstaid', 'book_carpentry', 'book_cooking', 'book_foraging', 'book_aiming', 'book_sneaking', 'mag']],
  ['Ammo', ['ammo', 'bolts']]
];
const TIER = ['common', 'uncommon', 'rare', 'epic'], TIER_NAME = ['Common', 'Uncommon', 'Rare', 'Epic'];
const bar = (label, v) => `<div class="kit-stat"><span>${label}</span><i><u style="width:${Math.round(Math.max(0.06, Math.min(1, v)) * 100)}%"></u></i></div>`;
export function openInventory() {
  const inv = G.save.inv, st = G.save.stats; G.emit('bagOpened');
  // loadout: one big card per slot, with stats; other owned weapons as chips to swap
  const slot = (kind, label, ic, list, cur, table, stats) => {
    const it = table[cur] || null, tier = it?.tier ?? 0, own = [...new Set([...(list || []), cur].filter(Boolean))];
    return `<div class="kit-slot t-${TIER[Math.min(3, tier)]}">
      <div class="kit-slot-h"><span class="kit-ic">${icon(ic)}</span><div><small>${label}</small><b>${it ? it.name : 'Nothing'}${it && kind !== 'armor' && (inv.upg || {})[cur] ? ` <span class="kit-stars">${'★'.repeat(inv.upg[cur])}</span>` : ''}</b>${it ? `<em>${TIER_NAME[Math.min(3, tier)]}</em>` : ''}</div></div>
      ${it ? stats(it) : '<p class="kit-dim">Find or craft one.</p>'}
      ${own.length > 1 ? `<div class="kit-chips">${own.map(k => `<button class="${k === cur ? 'on' : ''}" data-eq="${kind}:${k}">${(table[k] || {}).name || k}</button>`).join('')}</div>` : ''}
    </div>`;
  };
  const loadout = slot('melee', 'Melee', 'bat', inv.ownedMelee, inv.melee || 'fists', MELEE, w => bar('Damage', w.dmg / 70) + bar('Speed', (0.85 - w.cd) / 0.4) + bar('Reach', w.range / 3.1))
    + slot('gun', 'Ranged', 'gun', inv.ownedGuns, inv.gun, GUNS, g => bar('Damage', g.dmg * (g.pellets || 1) / 132) + bar('Fire rate', (1.2 - g.cd) / 0.9) + `<div class="kit-stat"><span>Ammo</span><b>${inv[g.ammo] || 0}</b></div>`)
    + slot('armor', 'Armour', 'shield', inv.ownedArmor, inv.armor && inv.armor !== 'none' ? inv.armor : null, ARMOR, a => bar('Protection', a.block / 0.45))
    + (G.carried ? `<div class="kit-slot kit-weight"><h3>${icon('bag')} ${({ none: 'No bag', school: 'School bag', duffel: 'Duffel bag', hiking: 'Hiking bag', military: 'Military backpack' })[inv.bag || 'none']}</h3>
      <div class="lt-load ${G.carried() > G.capacity() ? 'over' : ''}"><i style="width:${Math.min(100, G.carried() / G.capacity() * 100).toFixed(0)}%"></i><span>${G.carried().toFixed(1)} / ${G.capacity().toFixed(1)} kg</span></div></div>` : '');
  const vit = (k, label, ic, v, max = 100) => `<div class="kit-vit v-${k}">${icon(ic)}<div><small>${label}</small><i><u style="width:${Math.max(0, Math.min(100, v / max * 100))}%"></u></i></div><b>${Math.round(v)}</b></div>`;
  const vitals = vit('hp', 'Health', 'heart', st.hp, st.maxHp) + vit('food', 'Food', 'food', st.hunger) + vit('water', 'Water', 'water', st.thirst) + vit('stam', 'Stamina', 'bolt', st.stamina);
  const tile = k => { const it = ITEMS[k]; if (!it) return ''; const n = inv[k] || 0;
    return `<div class="kit-tile${n ? '' : ' empty'}"><span class="kit-ic">${icon(it.icon)}</span><em>${n}</em><b>${it.name}</b>${it.use ? `<button data-use="${k}" ${n ? '' : 'disabled'}>${it.use.label}</button>` : ''}</div>`; };
  const groups = GROUPS.map(([title, keys]) => { const have = keys.filter(k => inv[k] > 0 || ['food', 'water'].includes(k)); return have.length ? `<h3>${title}</h3><div class="kit-grid">${have.map(tile).join('')}</div>` : ''; }).join('');
  showHub('bag', `<div class="kit-bag"><aside class="kit-load"><h2>Loadout</h2>${loadout}</aside>
    <div class="kit-sup"><div class="kit-vits">${vitals}</div>${groups || '<p class="kit-dim">Your bag is empty. Search crates in towns.</p>'}
    <div class="kit-actions"><button id="inv-craft">${icon('hammer')} Crafting</button></div></div></div>`);
  document.querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
    const k = b.dataset.use; if (!inv[k]) return;
    if (ITEMS[k].use.keep) return ITEMS[k].use.fx(G.save.stats);   // used, not used up (the radio)
    inv[k]--; const st = G.save.stats, hp0 = st.hp, hu0 = st.hunger; ITEMS[k].use.fx(st); if (st.hp > hp0) { st.hp = Math.min(st.maxHp, hp0 + (st.hp - hp0) * (G.skillMul?.('heal') || 1)); if (k === 'meds' || k === 'bandage' || k === 'herbmed') G.addSkillXP?.('firstaid', 8); }
    if (st.hunger > hu0) { st.hunger = Math.min(100, hu0 + (st.hunger - hu0) * (G.pzMul?.('food') ?? 1)); G.emit('ate', k); }   // v0.51 cooking skill
    toast(`${ITEMS[k].name}: <b>${ITEMS[k].use.msg}</b>`); G.sfx?.pickup(); openInventory();
  });
  document.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => { const [kind, k] = b.dataset.eq.split(':'); inv[kind] = k; openInventory(); });
  $('inv-craft').onclick = () => G.openCrafting?.();
}

/* ---------- Map ---------- */
export function openMap() {
  const wide = innerWidth > 760, size = Math.max(220, Math.min(innerWidth - (wide ? 360 : 32), innerHeight - (wide ? 120 : 170)));
  showHub('map', `<div class="kit-map"><canvas id="mapc" width="${size}" height="${size}" style="width:${size}px;height:${size}px"></canvas>
    <aside><h2>Map</h2><p class="kit-dim">Only places you have found are named.</p>${G.mapLegend ? `<div class="kit-legend">${G.mapLegend()}</div>` : ''}<button class="primary" id="map-close">Close</button></aside></div>`);
  const c = $('mapc').getContext('2d'), k = size / WORLD_SIZE, toM = v => (v + WORLD_SIZE / 2) * k;
  c.imageSmoothingEnabled = true; c.drawImage(mapImage(), 0, 0, size, size);
  c.font = '800 12px sans-serif';
  for (const L of LOCATIONS) {
    const found = G.save.world.discovered.includes(L.id);
    c.fillStyle = found ? (G.locationColor ? G.locationColor(L) : '#e0a34a') : 'rgba(21,18,28,.35)';
    c.beginPath(); c.arc(toM(L.x), toM(L.z), Math.max(4, L.r * k), 0, 7); c.fill();
    if (found) { c.lineWidth = 3; c.strokeStyle = '#15121c'; c.strokeText(L.name, toM(L.x) + 8, toM(L.z) + 4); c.fillStyle = '#fff8ec'; c.fillText(L.name, toM(L.x) + 8, toM(L.z) + 4); }
  }
  const P = G.player;
  c.fillStyle = '#e8364a'; c.save(); c.translate(toM(P.pos.x), toM(P.pos.z)); c.rotate(-P.rot);
  c.beginPath(); c.moveTo(0, 8); c.lineTo(-5, -5); c.lineTo(5, -5); c.fill(); c.restore();
  $('map-close').onclick = closeModal;
}

export const uiSystem = {
  init() { addTouchButton('BAG', 'inventory', true); addTouchButton('MAP', 'map', true); },
  update() {
    if (pressed('hub')) openHub();
    if (pressed('inventory')) openInventory();
    if (pressed('map')) openMap();
  }
};
// Close windows with the same key
// Menu keys while a menu is open: the same key closes it, another menu key switches tab, Escape closes.
// Story decisions and endings (G.lockModal) can't be closed this way. Text fields keep their letters.
const HUB_KEYS = { KeyI: 'bag', KeyC: 'craft', KeyM: 'map', KeyO: 'missions', KeyL: 'people', KeyQ: 'crew', KeyK: 'skills', KeyU: 'health', KeyJ: 'journal', KeyP: 'system' };
addEventListener('keydown', e => {
  if (!G.paused || G.dead || G.lockModal || $('modal').classList.contains('hidden')) return;
  if (document.querySelector('#modal .choices [data-c]')) return;   // a story decision has to be answered
  const typing = document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA';
  if (e.code === 'Escape') { document.activeElement?.blur?.(); closeModal(); consumeKey(e.code); return; }
  if (typing) return;
  const tab = HUB_KEYS[e.code]; if (!tab) return;
  const inHub = !!document.querySelector('#modal .hub');
  if (!inHub || tab === hubTab) closeModal(); else openHub(tab);      // outside the hub (e.g. 'found a faction'), a menu key just closes the dialog
  consumeKey(e.code);
});

/* ---------- Choice dialog (used by factions and story) ---------- */
// When a dialog is taller than the screen (sideways phones), fade its bottom edge and show a "More choices" chip until it is scrolled down.
function moreHint(panel) {
  document.querySelectorAll('.morehint').forEach(h => h.remove());
  if (!panel) return;
  const hint = document.createElement('div'); hint.className = 'morehint'; hint.textContent = 'More choices \u25BE';
  const check = () => {
    if (!panel.isConnected || $('modal').classList.contains('hidden')) { hint.remove(); return; }
    const last = [...panel.querySelectorAll('[data-c]')].pop();   // only when a choice is really cut off
    const more = !!last && last.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom - 4;
    panel.classList.toggle('more-below', more);
    if (more) { const r = panel.getBoundingClientRect(); hint.style.left = (r.left + r.width / 2) + 'px'; hint.style.top = (r.bottom - 11) + 'px'; if (!hint.isConnected) document.body.appendChild(hint); }
    else hint.remove();
  };
  panel.addEventListener('scroll', check, { passive: true });
  requestAnimationFrame(check); setTimeout(check, 400);
  const obs = new MutationObserver(() => { if (!panel.isConnected) { hint.remove(); obs.disconnect(); } });
  obs.observe(document.getElementById('modal'), { childList: true });
}

// choices: [{ label, fn, disabled?, note? }]
export function showChoice(title, text, choices, { lock = false } = {}) {
  G.lockModal = lock;
  if (G.narrateNext) { G.narrateNext = false; G.cinematic?.narrate(); G.voice?.narrate(text); }
  showModal(`<div class="panel"><h2>${title}</h2><p>${text}</p><div class="choices">
    ${choices.map((c, i) => `<button data-c="${i}" ${c.disabled ? 'disabled' : ''}><span class="k">${i + 1}</span><span>${c.label}${c.note ? `<small>${c.note}</small>` : ''}</span></button>`).join('')}
    </div></div>`, 'dialog');
  G.sfx?.ui();
  moreHint(document.querySelector('#modal .panel'));
  let chosen = false;   // a choice fires once, even on a double tap
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
    const c = choices[+b.dataset.c]; if (c.disabled || chosen) return; chosen = true; G.sfx?.ui();
    G.lockModal = false; closeModal(); c.fn && c.fn();
  });
}
// Number keys pick a choice in any open dialog
addEventListener('keydown', e => {
  if (!G.paused || !/^Digit[1-9]$/.test(e.code) || document.querySelector('#modal input:focus')) return;
  document.querySelector(`#modal [data-c="${+e.code.slice(5) - 1}"]:not([disabled])`)?.click();
});
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
