import { G } from './state.js';
import { ITEMS, MELEE, GUNS } from './items.js';
import { RECIPES } from './crafting.js';
import { bandage as bandageWound } from './pz.js';
import { toast, icon, openHub } from './ui.js';
import { addTouchButton } from './input.js';

/*
  THE SURVIVAL WHEEL (Melo: "a wheel that slows time for quick healing and crafting, or item selection like weapons";
  like Days Gone's survival wheel). Hold Tab (a quick tap still opens the hub); on a phone, tap the WHEEL button.
  Time slows to a crawl while it's open. Point the mouse (or your finger) at a slice and let go to use it.
  Eight slices: melee weapon, gun, bandage, medkit, food, water, a mask filter or oxygen tank, and quick crafts.
*/
const SLOW = 0.15, TAP = 0.22;
let el, open = false, sel = -1, vx = 0, vy = 0, downT = 0, held = false, heldF = 0, craftI = 0;
const inv = () => G.save.inv;
const next = (list, cur) => { const L = (inv()[list] || []).filter(Boolean); if (!L.length) return null; return L[(L.indexOf(cur) + 1) % L.length]; };
const FOODS = ['stew', 'meat', 'jerky', 'food', 'veg', 'berries'];
const QUICK = ['2 Bandages', 'Mask filter'];   // what the craft slice can make, in turn

function use(k) {   // the same rules as the backpack's Use button
  const I = inv(), st = G.save.stats; if (!I[k]) return false;
  I[k]--; const hp0 = st.hp, hu0 = st.hunger; ITEMS[k].use.fx(st);
  if (st.hp > hp0) st.hp = Math.min(st.maxHp, hp0 + (st.hp - hp0) * (G.skillMul?.('heal') || 1));
  if (st.hunger > hu0) st.hunger = Math.min(100, hu0 + (st.hunger - hu0) * (G.pzMul?.('food') ?? 1));
  if (['meds', 'bandage', 'herbmed'].includes(k)) G.addSkillXP?.('firstaid', 6);
  toast(`${ITEMS[k].name}: <b>${ITEMS[k].use.msg}</b>`, 1.6); G.sfx?.pickup?.(); return true;
}
function slices() {
  const I = inv(), st = G.save.stats, food = FOODS.find(k => I[k] > 0), wounds = G.save.player.pz?.wounds || [];
  const open = wounds.findIndex(w => !w.bandaged), rec = RECIPES.find(r => r.name === QUICK[craftI % QUICK.length]);
  const can = rec && Object.entries(rec.needs).every(([k, n]) => (I[k] || 0) >= n);
  const nm = next('ownedMelee', I.melee), ng = next('ownedGuns', I.gun);
  return [
    { ic: 'bat', label: MELEE[I.melee]?.name || 'Fists', sub: nm && nm !== I.melee ? `Switch to ${MELEE[nm]?.name}` : 'Your melee weapon', ok: !!nm && nm !== I.melee, run: () => { I.melee = nm; } },
    { ic: 'gun', label: I.gun ? GUNS[I.gun]?.name : 'No gun', sub: ng && ng !== I.gun ? `Switch to ${GUNS[ng]?.name}` : I.gun ? `${I.gun === 'crossbow' ? I.bolts || 0 : I.ammo || 0} rounds` : 'Find or craft one', ok: !!ng && ng !== I.gun, run: () => { I.gun = ng; } },
    { ic: 'cloth', label: 'Bandage', n: I.bandage || 0, sub: open >= 0 ? 'Stops the bleeding' : '+20 health', ok: (I.bandage || 0) > 0 || (open >= 0 && (I.cloth || 0) >= 2),
      run: () => { if (open >= 0 && bandageWound(open)) { toast('Wound bandaged.', 1.4); return; } use('bandage'); } },
    { ic: 'meds', label: 'Medkit', n: I.meds || 0, sub: '+45 health', ok: (I.meds || 0) > 0 && st.hp < st.maxHp, run: () => use('meds') },
    { ic: 'food', label: food ? ITEMS[food].name : 'Food', n: food ? I[food] : 0, sub: food ? ITEMS[food].use.msg : 'Nothing to eat', ok: !!food, run: () => use(food) },
    { ic: 'water', label: 'Water', n: I.water || 0, sub: '+40 water', ok: (I.water || 0) > 0, run: () => use('water') },
    { ic: 'air', label: I.tank ? 'Oxygen tank' : 'Mask filter', n: I.tank || I.filter || 0, sub: I.mask ? (I.tank ? 'Breathe anywhere for a while' : 'A fresh filter') : 'You need a gas mask', ok: !!I.mask && ((I.tank || 0) > 0 || (I.filter || 0) > 0),
      run: () => { const k = I.tank ? 'tank' : 'filter'; I[k]--; G.air?.fit(k); toast(k === 'tank' ? 'Oxygen tank connected.' : 'Fresh filter fitted.', 1.6); } },
    { ic: 'hammer', label: rec ? `Craft: ${rec.name}` : 'Quick craft', sub: rec ? Object.entries(rec.needs).map(([k, n]) => `${n} ${ITEMS[k]?.name || k}`).join(', ') + (can ? '' : ' — missing') : '', ok: !!can,
      run: () => { for (const [k, n] of Object.entries(rec.needs)) I[k] -= n; rec.give(); toast(`Crafted <b>${rec.name}</b>.`, 1.6); G.addSkillXP?.('carpentry', 3); }, alt: () => { craftI++; } }
  ];
}
const ICON = n => icon(n);

function draw() {
  const S = slices(), R = 150;
  el.innerHTML = `<div class="wh-ring">${S.map((s, i) => { const a = i / S.length * Math.PI * 2 - Math.PI / 2;
    return `<div class="wh-s${i === sel ? ' on' : ''}${s.ok ? '' : ' off'}" data-i="${i}" style="left:${50 + Math.cos(a) * 36}%;top:${50 + Math.sin(a) * 36}%">${ICON(s.ic)}${s.n !== undefined ? `<em>${s.n}</em>` : ''}</div>`; }).join('')}
    <div class="wh-c">${sel >= 0 ? `<b>${S[sel].label}</b><span>${S[sel].sub}</span>${S[sel].alt ? '<small>Right-click: next recipe</small>' : ''}` : '<b>Survival</b><span>Point at a slice, let go to use it</span>'}</div></div>`;
  void R;
}
function show() {
  if (document.body.classList.contains('lb-pro')) return;   // not during the prologue
  if (open || G.dead || G.creating || !document.getElementById('modal').classList.contains('hidden')) return;
  open = true; sel = -1; vx = vy = 0; G.wheelOpen = true; document.body.classList.add('wheel-open'); el.hidden = false; draw(); G.sfx?.ui?.();
}
function hide(apply) {
  if (!open) return; open = false; G.wheelOpen = false; document.body.classList.remove('wheel-open'); el.hidden = true;
  if (apply && sel >= 0) { const s = slices()[sel]; if (s.ok) s.run(); else toast(s.sub || 'Not now.', 1.4); }
}
G.wheelPick = (dx, dy) => { if (open) pick(dx, dy); };   // the controller's right stick
function pick(dx, dy) { if (Math.hypot(dx, dy) < 18) return; const a = Math.atan2(dy, dx) + Math.PI / 2, n = 8; const i = ((Math.round(a / (Math.PI * 2) * n) % n) + n) % n; if (i !== sel) { sel = i; draw(); } }

export const wheelSystem = {
  init() {
    el = document.createElement('div'); el.id = 'wheel'; el.hidden = true; document.body.appendChild(el);
    // keyboard: hold Tab for the wheel, tap it for the hub (the hub keeps its letter keys too)
    addEventListener('keydown', e => {
      if (e.code !== 'Tab' || e.repeat || !G.running) return; e.preventDefault(); e.stopImmediatePropagation();
      downT = performance.now(); held = true; heldF = 0;   // the wheel opens in update(), once the key has been held for TAP s and a few frames
    }, true);
    addEventListener('keyup', e => {
      if (e.code !== 'Tab' || !G.running) return; e.preventDefault(); e.stopImmediatePropagation(); held = false;
      if (open) hide(true);
      else if (document.getElementById('modal').classList.contains('hidden')) openHub();   // released before the wheel opened: a tap
    }, true);
    // the mouse picks a slice: with the pointer locked, add up the movement; otherwise use the cursor position
    addEventListener('mousemove', e => { if (!open) return; if (document.pointerLockElement) { vx = Math.max(-120, Math.min(120, vx + e.movementX)); vy = Math.max(-120, Math.min(120, vy + e.movementY)); pick(vx, vy); } else pick(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2); }, true);
    addEventListener('mousedown', e => { if (!open) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.button === 2) { const s = slices()[sel]; s?.alt?.(); draw(); } else hide(true); }, true);
    // touch: a WHEEL button opens it; tap a slice to use it, tap the middle to close
    el.addEventListener('pointerdown', e => { const s = e.target.closest('.wh-s'); if (s) { sel = +s.dataset.i; hide(true); } else hide(false); });
    const tb = addTouchButton('WHEEL', 'wheel'); if (tb) tb.addEventListener('touchstart', () => (open ? hide(false) : show()));
  },
  update(dt) {
    if (held && !open && ++heldF >= 3 && performance.now() - downT > TAP * 1000) show();   // counting frames too means a slow frame can't turn a tap into a hold
    if (open && (G.dead || !document.getElementById('modal').classList.contains('hidden'))) hide(false); }
};
export const WHEEL_SLOW = SLOW;
