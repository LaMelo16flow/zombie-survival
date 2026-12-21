import { G } from './state.js';
import { ITEMS, MELEE, GUNS, ARMOR } from './items.js';
import { showModal, closeModal, toast, icon } from './ui.js';
import { sfx } from './audio.js';
import { LOOT } from './locations.js';
import { scaleCount, diff } from './difficulty.js';
import { PERISH } from './decay.js';

/* ---------- Containers, weight and bags (Project Zomboid style) ----------
  - Every cupboard, fridge, crate and car boot holds real things. Its contents are rolled the first time
    you open it and saved; nothing refills. What you put in stays there.
  - Everything you carry has a weight. You can carry 8 + a little for Fitness, plus what your bag holds.
    Over that you're "Heavy load": slower, and you tire faster (the heavy moodle in pz.js).
  - Bags (school bag, duffel, hiking bag, military backpack) are found in houses, shops and camps. */

export const WEIGHT = {
  food: 0.6, water: 1, meds: 0.3, bandage: 0.1, disinfect: 0.3, suture: 0.05, splint: 0.4, herbmed: 0.2, rawmeat: 0.5, meat: 0.4,
  jerky: 0.2, stew: 0.6, berries: 0.1, veg: 0.3, wood: 2, stone: 1.5, scrap: 0.5, metal: 1.5, cloth: 0.1, hide: 1, leather: 0.5,
  bone: 0.3, herbs: 0.05, seeds: 0.02, rope: 0.3, ammo: 0.02, bolts: 0.05, fuel: 3, lakewater: 1, mag: 0.2,
};
const BOOK_W = 0.5;
const MELEE_W = { fists: 0, bat: 1.5, spear: 1.2, machete: 1.2, axe: 3, sledge: 5, katana: 1.2 };
const GUN_W = { crossbow: 2.5, pistol: 1, shotgun: 3.5, rifle: 4 };
const ARMOR_W = { none: 0, leather: 1, riot: 2.5, military: 3.5 };   // worn: it counts for less than carried
export const BAGS = {
  none:     { name: 'No bag', cap: 0 },
  school:   { name: 'School bag', cap: 7 },
  duffel:   { name: 'Duffel bag', cap: 12 },
  hiking:   { name: 'Hiking bag', cap: 17 },
  military: { name: 'Military backpack', cap: 21 },
};
export const itemWeight = k => WEIGHT[k] ?? (k.startsWith('book_') ? BOOK_W : 0.3);
export function carried(inv = G.save.inv) {
  let w = 0;
  for (const k of Object.keys(ITEMS)) w += (inv[k] || 0) * itemWeight(k);
  for (const m of inv.ownedMelee || []) w += MELEE_W[m] ?? 1.5;
  for (const g of inv.ownedGuns || []) w += GUN_W[g] ?? 2;
  return w + (ARMOR_W[inv.armor || 'none'] ?? 1);
}
export function capacity() {
  const t = G.save.player?.traits || [], fit = G.save.player?.pz?.skills?.fitness || 0;
  return 8 + fit * 0.5 + (t.includes('strong') ? 2 : t.includes('weak') ? -2 : 0) + (BAGS[G.save.inv.bag || 'none']?.cap || 0);
}
export const load = () => carried() / capacity();

// ---------- Rolling loot (once per container) ----------
const BAG_ODDS = { wardrobe: ['school', 0.08], bed: ['school', 0.05], clothes: ['duffel', 0.12], mall: ['duffel', 0.15], school: ['school', 0.3],
  campsite: ['hiking', 0.15], lodge: ['hiking', 0.2], military: ['military', 0.2], police: ['duffel', 0.15], storage: ['duffel', 0.08], truck: ['duffel', 0.1] };
const BOOK_ODDS = { living: 0.12, desk: 0.12, nightstand: 0.08, school: 0.3, offices: 0.15, shop: 0.06, apartment: 0.1, church: 0.08 };
export function rollLoot(type) {
  const t = LOOT[type] || LOOT.town, out = {};
  const add = (k, n) => { if (n > 0) out[k] = (out[k] || 0) + n; };
  for (const [k, v] of Object.entries(t)) {
    if (k === 'gun') { if (Math.random() < v * diff('loot') * (G.placeMods?.loot() ?? 1)) { add('gun:' + (Math.random() < 0.4 ? 'rifle' : Math.random() < 0.5 ? 'shotgun' : 'pistol'), 1); add('ammo', scaleCount(6)); } continue; }
    if (k === 'armor') { if (Math.random() < v * diff('loot') * (G.placeMods?.loot() ?? 1)) add('armor:riot', 1); continue; }
    if (k === 'melee') { if (Math.random() < v * diff('loot') * (G.placeMods?.loot() ?? 1)) add('melee:machete', 1); continue; }
    if (MELEE[k] && typeof v === 'number') { if (Math.random() < v * diff('loot') * (G.placeMods?.loot() ?? 1)) add('melee:' + k, 1); continue; }
    if (v.length > 2 && Math.random() > v[2]) continue;   // [min, max, chance]: often there's none
    let n = v[0] + Math.floor(Math.random() * (v[1] - v[0] + 1));
    if (G.skillMul && Math.random() < G.skillMul('loot') - 1) n++;   // scavengers find a bit more
    add(k, scaleCount(n));
  }
  const b = BAG_ODDS[type]; if (b && Math.random() < b[1] * diff('loot') * (G.placeMods?.loot() ?? 1)) add('bag:' + b[0], 1);
  if (BOOK_ODDS[type] && Math.random() < BOOK_ODDS[type]) { const books = Object.keys(ITEMS).filter(k => k.startsWith('book_')); add(Math.random() < 0.4 ? 'mag' : books[Math.floor(Math.random() * books.length)], 1); }
  return out;
}

// ---------- Names and giving things ----------
export function nameOf(key) {
  const [kind, id] = key.split(':');
  if (id) return (kind === 'gun' ? GUNS[id] : kind === 'melee' ? MELEE[id] : kind === 'armor' ? ARMOR[id] : BAGS[id])?.name || id;
  return ITEMS[key]?.name || key;
}
const iconOf = key => { const [kind, id] = key.split(':'); return id ? { gun: 'gun', melee: 'bat', armor: 'shield', bag: 'bag' }[kind] : ITEMS[key]?.icon || 'bag'; };
const weightOf = key => { const [kind, id] = key.split(':'); return id ? (kind === 'gun' ? GUN_W[id] : kind === 'melee' ? MELEE_W[id] : kind === 'armor' ? ARMOR_W[id] : 0.5) ?? 1 : itemWeight(key); };
// put n of key into your bag; returns what you gave up in exchange (a bag you swap out), if anything
export function grant(key, n = 1) {
  const inv = G.save.inv, [kind, id] = key.split(':');
  const own = (list, w) => { inv[list] = inv[list] || []; if (!inv[list].includes(w)) { inv[list].push(w); return true; } return false; };
  if (!id) { inv[key] = (inv[key] || 0) + n; return null; }
  if (kind === 'gun') { own('ownedGuns', id); inv.gun = inv.gun || id; return null; }
  if (kind === 'melee') { own('ownedMelee', id); if (!inv.melee || inv.melee === 'fists' || (MELEE[inv.melee]?.tier || 0) < MELEE[id].tier) inv.melee = id; return null; }
  if (kind === 'armor') { own('ownedArmor', id); if (!inv.armor || inv.armor === 'none' || (ARMOR[inv.armor]?.block || 0) < ARMOR[id].block) inv.armor = id; return null; }
  if (kind === 'bag') { const old = inv.bag || 'none'; inv.bag = id; return old !== 'none' ? 'bag:' + old : null; }
  return null;
}
// the older instant loot (airdrops, rewards): straight into your bag
export function giveLootNow(type) {
  const got = rollLoot(type), names = [];
  for (const [k, n] of Object.entries(got)) { grant(k, n); names.push(k.includes(':') ? nameOf(k) : `${n} ${nameOf(k).toLowerCase()}`); }
  return names.length ? 'Found: ' + names.join(', ') : 'Nothing useful.';
}

// ---------- Containers ----------
const store = () => (G.save.world.cont ||= {});
export function contents(id, type) {
  const s = store(); if (s[id]) return s[id];
  const c = s[id] = rollLoot(type), f = G.freshness?.(type) ?? 1;
  for (const k of PERISH) if (c[k]) c[k] = Math.round(c[k] * f);   // fresh food that has sat here a while has gone off
  if (type === 'fridge') G.markFridge?.(id);
  return c;
}
export const isEmpty = id => { const c = store()[id]; return !!c && !Object.values(c).some(n => n > 0); };
export const containerLabel = (id, label) => isEmpty(id) ? label.replace(/^(Search|Open|Check|Look in)\b/i, 'Empty:').replace(/^Empty: the /, 'Empty ') : label;

let cur = null;
export function openContainer(id, type, title = 'Container') {
  const first = !store()[id], c = contents(id, type);
  cur = { id, type, title };
  if (first) G.emit('looted', { id, type });
  sfx.rummage?.() || sfx.pickup?.();
  draw();
}
function draw() {
  if (!cur) return;
  const c = contents(cur.id, cur.type), inv = G.save.inv;
  const rows = Object.entries(c).filter(([, n]) => n > 0);
  const w = carried(), cap = capacity(), f = w / cap;
  const mine = Object.keys(ITEMS).filter(k => (inv[k] || 0) > 0);
  const row = (k, n, btn) => `<div class="lt-row"><span class="lt-ic">${icon(iconOf(k))}</span><b>${nameOf(k)}</b><em>${n > 1 ? '×' + n : ''}</em><small>${(weightOf(k) * n).toFixed(1)}</small>${btn}</div>`;
  showModal(`<div class="panel loot"><h2>${cur.title.replace(/^(Search|Open|Check|Look in) (the )?/i, '').replace(/^./, s => s.toUpperCase())}</h2>
    <div class="lt-cols">
      <section><header><h3>Inside</h3>${rows.length ? '<button class="small primary" id="lt-all">Take all</button>' : ''}</header>
        ${rows.length ? rows.map(([k, n]) => row(k, n, `<button class="small" data-take="${k}">Take</button>`)).join('') : '<p class="kit-dim">Empty.</p>'}</section>
      <section><header><h3>${BAGS[inv.bag || 'none'].name}</h3></header>
        <div class="lt-load ${f > 1 ? 'over' : ''}"><i style="width:${Math.min(100, f * 100).toFixed(0)}%"></i><span>${w.toFixed(1)} / ${cap.toFixed(1)}</span></div>
        <div class="lt-mine">${mine.length ? mine.map(k => row(k, inv[k], `<button class="small" data-put="${k}">Put</button>`)).join('') : '<p class="kit-dim">Nothing to put in.</p>'}</div></section>
    </div><button id="lt-close">Close</button></div>`, 'loot-screen');
  const take = k => {
    const n = c[k]; if (!n) return;   // the whole stack
    const back = grant(k, n); c[k] = 0; if (back) c[back] = (c[back] || 0) + 1;
    if (k.includes(':')) toast(`You take the <b>${nameOf(k)}</b>.`, 1.4);
  };
  document.querySelectorAll('[data-take]').forEach(b => b.onclick = () => { take(b.dataset.take); sfx.pickup?.(); draw(); });
  document.querySelectorAll('[data-put]').forEach(b => b.onclick = () => { const k = b.dataset.put; if (!inv[k]) return; const n = inv[k]; inv[k] = 0; c[k] = (c[k] || 0) + n; sfx.pickup?.(); draw(); });
  document.getElementById('lt-all')?.addEventListener('click', () => { for (const [k] of rows) take(k); sfx.pickup?.(); draw(); });
  document.getElementById('lt-close').onclick = () => { cur = null; closeModal(); };
}
export const containerOpen = () => !!cur;

export const containerSystem = {
  init() {
    const inv = G.save.inv;
    if (inv.bag === undefined) inv.bag = G.save.world.day > 1 || (G.save.stats.kills || 0) > 0 ? 'hiking' : 'school';   // older saves: a bag big enough for what they carried
    G.openContainer = openContainer; G.containerContents = contents; G.containerLabel = containerLabel; G.pzLoad = load; G.carried = carried; G.capacity = capacity;
  },
  update() {
    if (cur && document.getElementById('modal').classList.contains('hidden')) cur = null;   // closed some other way (Esc)
  }
};
