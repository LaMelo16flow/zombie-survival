import { G } from './state.js';
import { MELEE, GUNS } from './items.js';
import { icon, toast } from './ui.js';
import { pressed } from './input.js';

/* ---------- The hotbar (Project Zomboid style) ----------
  A row of slots along the bottom of the screen: every weapon you own (melee first, then guns),
  the equipped ones lit. Keys 1–9 (or a slot click) equip one. At the right end, how heavy your load is. */

let el = null, key = '';
const slots = () => {
  const inv = G.save.inv;
  return [...(inv.ownedMelee || []).filter(m => m !== 'fists').map(id => ({ kind: 'melee', id, name: MELEE[id]?.name || id, on: inv.melee === id })),
    ...(inv.ownedGuns || []).map(id => ({ kind: 'gun', id, name: GUNS[id]?.name || id, on: inv.gun === id, ammo: inv[GUNS[id]?.ammo] || 0 }))].slice(0, 9);
};
function equip(s) {
  const inv = G.save.inv;
  if (s.kind === 'melee') { inv.melee = inv.melee === s.id ? 'fists' : s.id; toast(inv.melee === 'fists' ? 'Bare hands.' : `<b>${s.name}</b> in hand.`, 1.1); }
  else { inv.gun = inv.gun === s.id ? null : s.id; toast(inv.gun ? `<b>${s.name}</b> ready.` : 'Gun put away.', 1.1); }
  G.sfx?.ui?.(); key = '';
}
function draw() {
  const list = slots(), load = G.carried ? G.carried() / G.capacity() : 0;
  const k = JSON.stringify(list) + '|' + load.toFixed(2); if (k === key) return; key = k;
  el.innerHTML = list.map((s, i) => `<button class="hb-slot${s.on ? ' on' : ''}" data-i="${i}" title="${s.name}">${icon(s.kind === 'gun' ? 'gun' : 'bat')}<kbd>${i + 1}</kbd><span>${s.name}</span>${s.kind === 'gun' ? `<em>${s.ammo}</em>` : ''}</button>`).join('')
    + (G.carried ? `<div class="hb-load${load > 1 ? ' over' : ''}" title="Carried weight">${icon('bag')}<span>${G.carried().toFixed(1)} / ${G.capacity().toFixed(0)}</span></div>` : '');
  el.querySelectorAll('.hb-slot').forEach(b => b.onclick = () => equip(list[+b.dataset.i]));
}
let t = 0;
export const hotbarSystem = {
  init() {
    el = document.getElementById('hotbar');
    if (!el) { el = document.createElement('div'); el.id = 'hotbar'; document.getElementById('hud').appendChild(el); }
    key = ''; draw();
  },
  update(dt) {
    if (!G.building) for (let i = 1; i <= 9; i++) if (pressed('slot' + i)) { const s = slots()[i - 1]; if (s) equip(s); }
    el.hidden = !!G.building;   // the build bar sits there while you build
    if ((t -= dt) <= 0) { t = 0.25; draw(); }
  }
};
