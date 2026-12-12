import { G } from './state.js';
import { pressed, addTouchButton } from './input.js';
import { ITEMS, MELEE, GUNS, ARMOR, UPG_MAX, upgLevel, upgDmg, upgCost } from './items.js';
import { toast, showModal, showHub, closeModal, icon } from './ui.js';
import { sfx } from './audio.js';

/*
  CRAFTING — press C (CRAFT on iPhone).
  Some recipes need a station nearby: Workbench, Campfire or Forge (build them with B).
  Tier 1 = by hand / workbench, tier 2 = workbench + metal, tier 3 = forge.
*/

const STATION_NAME = { bench: 'Workbench', fire: 'Campfire', forge: 'Forge', tanning: 'Tanning rack', smoke: 'Smokehouse' };
const own = (list, k) => { const inv = G.save.inv; inv[list] = inv[list] || []; if (!inv[list].includes(k)) inv[list].push(k); };
const gear = (kind, k) => () => {
  const inv = G.save.inv;
  if (kind === 'melee') { own('ownedMelee', k); inv.melee = k; }
  if (kind === 'gun') { own('ownedGuns', k); inv.gun = k; }
  if (kind === 'armor') { own('ownedArmor', k); inv.armor = k; }
};
const add = (k, n) => () => { G.save.inv[k] = (G.save.inv[k] || 0) + n; };
const owns = (list, k) => (G.save.inv[list] || []).includes(k);

export const RECIPES = [
  // ---- Basics (by hand)
  { cat: 'Basics', name: '2 Bandages', needs: { cloth: 2 }, give: add('bandage', 2) },
  { cat: 'Basics', name: 'Mask filter', needs: { cloth: 1, wood: 1, scrap: 1 }, give: add('filter', 1) },   // THE LAST BREATH: cloth, charcoal and a scrap housing
  { cat: 'Basics', name: 'Rope', needs: { cloth: 3 }, give: add('rope', 1) },
  { cat: 'Basics', name: 'Herbal remedy', needs: { herbs: 3, water: 1 }, give: add('herbmed', 1) },
  { cat: 'Basics', name: 'Bone spear', needs: { wood: 2, bone: 2 }, give: gear('melee', 'spear'), have: () => owns('ownedMelee', 'spear') },
  // ---- Workbench
  { cat: 'Weapons', name: '6 Crossbow bolts', needs: { wood: 2, scrap: 1 }, station: 'bench', give: add('bolts', 6) },
  { cat: 'Weapons', name: 'Crossbow', needs: { wood: 4, rope: 1, scrap: 3 }, station: 'bench', give: gear('gun', 'crossbow'), have: () => owns('ownedGuns', 'crossbow') },
  { cat: 'Weapons', name: '6 Bullets', needs: { scrap: 3 }, station: 'bench', give: add('ammo', 6) },
  { cat: 'Weapons', name: 'Machete', needs: { scrap: 5, wood: 2 }, station: 'bench', give: gear('melee', 'machete'), have: () => owns('ownedMelee', 'machete') },
  { cat: 'Weapons', name: 'Fire axe (chops trees faster)', needs: { metal: 2, wood: 3 }, station: 'bench', give: gear('melee', 'axe'), have: () => owns('ownedMelee', 'axe') },
  { cat: 'Weapons', name: 'Pistol', needs: { scrap: 8, metal: 1 }, station: 'bench', give: gear('gun', 'pistol'), have: () => owns('ownedGuns', 'pistol') },
  { cat: 'Armour', name: 'Leather jacket (blocks 15%)', needs: { leather: 6, cloth: 2 }, station: 'bench', give: gear('armor', 'leather'), have: () => owns('ownedArmor', 'leather') },
  { cat: 'Materials', name: 'Tan leather', needs: { hide: 2 }, station: 'tanning', give: add('leather', 1) },
  { cat: 'Cooking', name: 'Smoke 2 jerky', needs: { rawmeat: 2, wood: 1 }, station: 'smoke', give: add('jerky', 2) },
  { cat: 'Medicine', name: 'Medkit', needs: { cloth: 2, herbs: 2, scrap: 1 }, station: 'bench', give: add('meds', 1) },
  // ---- Forge (tier 2–3)
  { cat: 'Materials', name: 'Smelt metal bar', needs: { scrap: 3, wood: 1 }, station: 'forge', give: add('metal', 1) },
  { cat: 'Weapons', name: 'Shotgun', needs: { metal: 4, wood: 3 }, station: 'forge', give: gear('gun', 'shotgun'), have: () => owns('ownedGuns', 'shotgun') },
  { cat: 'Weapons', name: 'Rifle', needs: { metal: 6, wood: 3, scrap: 4 }, station: 'forge', give: gear('gun', 'rifle'), have: () => owns('ownedGuns', 'rifle') },
  { cat: 'Weapons', name: 'Sledgehammer (slam staggers everyone near)', needs: { metal: 5, wood: 2 }, station: 'forge', give: gear('melee', 'sledge'), have: () => owns('ownedMelee', 'sledge') },
  { cat: 'Weapons', name: 'Katana', needs: { metal: 6, leather: 1 }, station: 'forge', give: gear('melee', 'katana'), have: () => owns('ownedMelee', 'katana') },
  { cat: 'Armour', name: 'Riot gear (blocks 30%)', needs: { metal: 4, leather: 3, cloth: 2 }, station: 'forge', give: gear('armor', 'riot'), have: () => owns('ownedArmor', 'riot') },
  { cat: 'Armour', name: 'Military armour (blocks 45%)', needs: { metal: 8, leather: 4, cloth: 4 }, station: 'forge', give: gear('armor', 'military'), have: () => owns('ownedArmor', 'military') },
  // ---- Campfire cooking
  { cat: 'Cooking', name: 'Cook meat', needs: { rawmeat: 1, wood: 1 }, station: 'fire', give: add('meat', 1) },
  { cat: 'Cooking', name: 'Hearty stew', needs: { meat: 1, veg: 1, water: 1 }, station: 'fire', give: add('stew', 2) },
  { cat: 'Cooking', name: 'Hunter\'s stew', needs: { rawmeat: 2, herbs: 1, water: 1 }, station: 'fire', give: add('stew', 2) },
  { cat: 'Cooking', name: 'Boil lake water', needs: { wood: 1 }, station: 'fire', give: add('water', 1), cond: () => G.save.inv.lakewater > 0, pay: () => { G.save.inv.lakewater--; } }
];
export const recipesFor = station => RECIPES.filter(r => (r.station || null) === station);

const nameOf = k => (ITEMS[k] || {}).name || k;
const has = needs => Object.entries(needs).every(([k, v]) => (G.save.inv[k] || 0) >= v);
const stationNear = st => !st || (G.nearStation && G.nearStation(st));
const CATS = ['Basics', 'Weapons', 'Upgrades', 'Armour', 'Medicine', 'Materials', 'Cooking'];

// "Missing 2 Cloth", "Missing 1 Herbs, 2 Cloth", or the station you still need
function missingText(r, okStation) {
  const short = Object.entries(r.needs).filter(([k, v]) => (G.save.inv[k] || 0) < v).map(([k, v]) => `${v - (G.save.inv[k] || 0)} ${nameOf(k)}`);
  if (r.cond && !r.cond()) short.push('lake water');
  if (short.length) return 'Missing ' + short.slice(0, 2).join(', ') + (short.length > 2 ? '…' : '');
  return okStation ? 'Craft' : 'Needs ' + STATION_NAME[r.station];
}
let tab = 'Basics';
export function openCrafting(focus, tabName) {
  if (tabName) tab = tabName;
  if (focus) tab = { bench: 'Weapons', forge: 'Weapons', fire: 'Cooking', smoke: 'Cooking', tanning: 'Materials' }[focus] || tab;
  const inv = G.save.inv;
  if (tab === 'Upgrades') return openUpgrades();
  // v0.50: what you can make right now comes first, then what needs a station, then what's missing materials
  const rank = r => { const m = has(r.needs) && (!r.cond || r.cond()), st = stationNear(r.station); return m && st ? 0 : m ? 1 : 2; };
  const list = RECIPES.filter(r => r.cat === tab && !(r.have && r.have())).sort((a, b) => rank(a) - rank(b));
  const CAT_IC = { Basics: 'cloth', Weapons: 'bat', Upgrades: 'hammer', Armour: 'shield', Medicine: 'meds', Materials: 'wood', Cooking: 'meat' };
  const cards = list.map(r => {
    const okStation = stationNear(r.station), okMat = has(r.needs) && (!r.cond || r.cond()), ok = okStation && okMat;
    const chips = Object.entries(r.needs).map(([k, v]) => `<span class="${(inv[k] || 0) >= v ? 'ok' : 'no'}">${nameOf(k)} <b>${inv[k] || 0}/${v}</b></span>`).join('')
      + (r.cond && !r.cond() ? '<span class="no">Lake water</span>' : '')
      + (r.station ? `<span class="st ${okStation ? 'ok' : 'no'}">${STATION_NAME[r.station]}${okStation ? '' : ' needed'}</span>` : '');
    return `<div class="kit-recipe${ok ? ' ready' : ''}"><div class="kit-recipe-h"><span class="kit-ic">${icon(CAT_IC[r.cat] || 'hammer')}</span><b>${r.name}</b></div>
      <div class="kit-need">${chips}</div><button class="${ok ? 'primary' : ''}" data-r="${RECIPES.indexOf(r)}" ${ok ? '' : 'disabled'}>${ok ? 'Craft' : missingText(r, okStation)}</button></div>`;
  }).join('') || '<p class="kit-dim">Nothing new to craft here — you own everything in this list.</p>';
  showHub('craft', `<div class="kit-craft"><div class="kit-head"><h2>Crafting</h2>
    <div class="kit-cats">${CATS.map(c => `<button class="${c === tab ? 'on' : ''}" data-t="${c}">${icon(CAT_IC[c] || 'hammer')}${c}</button>`).join('')}</div></div>
    <div class="kit-recipes">${cards}</div>
    <p class="kit-dim">Stations nearby: ${['bench', 'fire', 'forge', 'tanning', 'smoke'].filter(s => stationNear(s)).map(s => STATION_NAME[s]).join(', ') || 'none — build them with B'}</p></div>`);
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; openCrafting(); });
  document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
    const r = RECIPES[+b.dataset.r];
    for (const [k, v] of Object.entries(r.needs)) inv[k] -= v;
    r.pay?.(); r.give(); sfx.pickup(); toast(`Crafted <b>${r.name}</b>`); G.emit('crafted', r); openCrafting();
  });
}

// Workbench upgrades: every weapon you own can be raised to level 3 (+15% damage a level; guns also fire faster)
const CAT_IC2 = { Basics: 'cloth', Weapons: 'bat', Upgrades: 'hammer', Armour: 'shield', Medicine: 'meds', Materials: 'wood', Cooking: 'meat' };
function openUpgrades() {
  const inv = G.save.inv, atBench = stationNear('bench');
  const owned = [...new Set([...(inv.ownedMelee || []), inv.melee].filter(k => k && k !== 'fists' && MELEE[k]))].map(k => ['melee', k, MELEE[k]])
    .concat([...new Set([...(inv.ownedGuns || []), inv.gun].filter(k => k && GUNS[k]))].map(k => ['gun', k, GUNS[k]]));
  const cards = owned.map(([kind, id, w]) => {
    const lvl = upgLevel(inv, id), max = lvl >= UPG_MAX, cost = max ? {} : upgCost(lvl + 1), okMat = has(cost), ok = !max && okMat && atBench;
    const stars = '★'.repeat(lvl) + '☆'.repeat(UPG_MAX - lvl);
    const chips = max ? '<span class="ok">Fully upgraded</span>' : Object.entries(cost).map(([k, v]) => `<span class="${(inv[k] || 0) >= v ? 'ok' : 'no'}">${nameOf(k)} <b>${inv[k] || 0}/${v}</b></span>`).join('')
      + `<span class="st ${atBench ? 'ok' : 'no'}">Workbench${atBench ? '' : ' needed'}</span>`;
    const now = Math.round(w.dmg * upgDmg(inv, id)), next = Math.round(w.dmg * (1 + 0.15 * (lvl + 1)));
    return `<div class="kit-recipe${ok ? ' ready' : ''}"><div class="kit-recipe-h"><span class="kit-ic">${icon(kind === 'gun' ? 'ammo' : 'bat')}</span><b>${w.name} <span class="kit-stars">${stars}</span></b></div>
      <p class="kit-dim">Damage ${now}${max ? '' : ` → ${next}`}${kind === 'gun' && !max ? ', fires faster' : ''}</p>
      <div class="kit-need">${chips}</div><button class="${ok ? 'primary' : ''}" data-up="${id}" ${ok ? '' : 'disabled'}>${max ? 'Maxed' : ok ? 'Upgrade' : missingText({ needs: cost, station: 'bench' }, atBench)}</button></div>`;
  }).join('') || '<p class="kit-dim">Craft or find a weapon first.</p>';
  showHub('craft', `<div class="kit-craft"><div class="kit-head"><h2>Upgrades</h2>
    <div class="kit-cats">${CATS.map(c => `<button class="${c === tab ? 'on' : ''}" data-t="${c}">${icon(CAT_IC2[c] || 'hammer')}${c}</button>`).join('')}</div></div>
    <div class="kit-recipes">${cards}</div><p class="kit-dim">Upgrade at a workbench with scrap, and metal for levels 2 and 3.</p></div>`);
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; openCrafting(); });
  document.querySelectorAll('[data-up]').forEach(b => b.onclick = () => {
    const id = b.dataset.up, lvl = upgLevel(inv, id), cost = upgCost(lvl + 1);
    for (const [k, v] of Object.entries(cost)) inv[k] -= v;
    inv.upg = { ...(inv.upg || {}), [id]: lvl + 1 }; sfx.pickup(); toast(`<b>${(MELEE[id] || GUNS[id]).name}</b> upgraded to level ${lvl + 1}`); G.emit('upgraded', id); openCrafting();
  });
}

export const craftingSystem = {
  init() { addTouchButton('CRAFT', 'craft', true); G.openCrafting = openCrafting; },
  update() { if (pressed('craft')) openCrafting(); }
};
