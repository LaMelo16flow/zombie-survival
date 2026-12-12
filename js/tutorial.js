import { G } from './state.js';
import { input, isTouch } from './input.js';
import { settings } from './settings.js';
import { interactables } from './interact.js';
import { spots, heightAt } from './world.js';
import { spawnZombie } from './zombies.js';

/*
  TUTORIAL — short tips for new players, one at a time, each one disappears when you do it.
  Turn off in Settings. Progress is saved, so tips never repeat.
*/
const T = isTouch;
const STEPS = [
  { id: 'move', text: T ? 'Move with your <b>left thumb</b>. Push it far to sprint.' : 'Move with <b>WASD</b>. Hold <b>Shift</b> to sprint.', done: () => G.player.moving },
  { id: 'heavy', text: T ? 'Tap <b>HIT</b> up to 4 times for a combo. <b>HEAVY</b> hits hard and breaks shields. HIT, HIT, HEAVY = special move.' : 'Click or press <b>F</b> up to 4 times for a combo. <b>H</b> or a middle-click is a heavy hit that breaks shields. Light, light, heavy does a special move.', done: () => !!G.meleeState?.()?.m?.heavy || !!G.meleeState?.()?.m?.spin },
  { id: 'jump', text: T ? 'Tap <b>JUMP</b> to jump. Next to a fence, crate or car it vaults over or climbs up.' : 'Press <b>Space</b> to jump. Next to a fence, a crate or a car, you vault over it or climb up. Roll with <b>Ctrl</b>.', done: () => G.player.air || !!G.player.mantle },
  { id: 'look', text: T ? 'Drag on the <b>right side</b> of the screen to look around.' : '<b>Click</b> the game, then move the mouse to look around.', done: () => Math.abs(input.lookX) > 2 },
  { id: 'loot', text: 'Walk up to crates, cupboards and fridges and press ' + (T ? '<b>USE</b>' : '<b>E</b>') + ' to search them.', ev: 'looted' },
  { id: 'fight', text: 'The Burned! Hit them with ' + (T ? '<b>HIT</b>' : '<b>F</b> or a left click') + '. You turn to face the closest one by yourself.', ev: 'zombieKilled' },
  { id: 'bag', text: 'Open your backpack ' + (T ? 'from the <b>hub</b> (grid button, top right)' : 'with <b>I</b>, or the hub with <b>Tab</b>') + ' to eat, drink and heal. Keep the food and water rings full.', ev: 'bagOpened' },
  { id: 'gather', text: 'Chop trees and break rocks (' + (T ? 'USE' : 'E') + ') to get wood and stone.', ev: 'gathered' },
  { id: 'craft', text: 'Open crafting ' + (T ? 'in the <b>hub</b>' : 'with <b>C</b>') + ' to make bandages, weapons and more.', ev: 'crafted' },
  { id: 'build', text: (T ? 'Tap <b>Build</b> in the hub' : 'Press <b>B</b>') + ' to build a campfire, walls and a workbench.', ev: 'built' },
  { id: 'crew', text: 'Found your own faction ' + (T ? 'in the hub under <b>Faction</b>' : 'with <b>Q</b>') + ' and invite survivors to join you.', ev: 'factionCreated' },
  { id: 'quest', text: 'Talk to faction leaders for missions. Your tracked mission shows as a <b>gold beacon</b>.', ev: 'missionStarted' }
];
/*
  v0.49 FIRST STEPS — a short guided start for a new game: five small goals, each with the gold beacon and
  the star on the minimap. Fewer zombies roam until you've won your first fight.
*/
const GUIDE = [
  { title: 'First steps 1/5', text: 'Search the nearest house for supplies', ev: 'looted',
    target: () => nearest(interactables.filter(it => { try { return /^(Search|Open|Check)/.test(typeof it.label === 'function' ? it.label() : it.label); } catch { return false; } }).map(it => it.getPos ? it.getPos() : it)) },
  { title: 'First steps 2/5', text: 'A lone Hollow is shambling nearby. Take it down', ev: 'zombieKilled', start: () => {
      const P = G.player.pos, a = G.player.rot + (Math.random() - 0.5); const z = spawnZombie(P.x + Math.sin(a) * 24, P.z + Math.cos(a) * 24, 'walker', { state: 'wander' }); guideZ = z; },
    target: () => guideZ?.alive ? guideZ.pos : null },
  { title: 'First steps 3/5', text: 'Open your backpack and eat or drink something', ev: 'bagOpened', target: () => null },
  { title: 'First steps 4/5', text: 'Chop a tree for wood', ev: 'gathered', target: () => nearest(spots.tree) },
  { title: 'First steps 5/5', text: 'Find the survivors at Greyhaven', target: () => ({ x: -330, z: -30 }), done: () => Math.hypot(G.player.pos.x + 330, G.player.pos.z + 30) < 35 }
];
let guideZ = null;
function nearest(list) { const P = G.player.pos; let b = null, bd = 1e9; for (const p of list) { const d = Math.hypot(p.x - P.x, p.z - P.z); if (d < bd) { bd = d; b = p; } } return b; }
function guideStep() { const g = G.save.guide; return g && g.i < GUIDE.length ? GUIDE[g.i] : null; }
function guideNext() {
  const g = G.save.guide; g.i++; const s = guideStep();
  if (s) { s.start?.(); G.guide = { title: s.title, text: s.text, target: s.target }; G.toast?.(s.text, 2.5); }
  else { G.guide = null; G.toast?.('First steps done. You\'re on your own now. Good luck.', 3); G.addXP?.(50, 'first steps'); }
}

let el, cur = null, shownT = 0, spoken = null;
const done = () => (G.save.tutorial = G.save.tutorial || []);

function next() {
  cur = STEPS.find(s => !done().includes(s.id)) || null;
  if (!cur || !settings.tips) { el.classList.add('hidden'); return; }
  el.innerHTML = `<span>${cur.text}</span><button class="small" id="tip-ok">Got it</button>`;
  el.classList.remove('hidden'); shownT = 0;
  if (cur.id !== spoken && !G.voice?.speaking() && !document.body.classList.contains('lb-pro')) { spoken = cur.id; G.voice?.say('lb_narrator', cur.text); }   // the narrator reads the tip (once)
  document.getElementById('tip-ok').onclick = () => finish(cur.id);
}
function finish(id) { if (!done().includes(id)) done().push(id); if (cur && cur.id === id) { el.classList.add('hidden'); cur = null; setTimeout(next, 2500); } }

export const tutorialSystem = {
  init() {
    el = document.createElement('div'); el.id = 'tip'; el.className = 'hidden'; document.getElementById('hud').appendChild(el);
    el.style.pointerEvents = 'auto';
    for (const s of STEPS) if (s.ev) G.on(s.ev, () => finish(s.id));
    setTimeout(next, 4000);
    for (const ev of new Set(GUIDE.map(s => s.ev).filter(Boolean))) G.on(ev, () => { if (guideStep()?.ev === ev) guideNext(); });
    if (!G.save.guide) {   // a brand-new game gets the guide; saves from before v0.49 don't
      const fresh = G.save.world.day <= 1 && !(G.save.stats?.kills) && !(G.save.tutorial?.length > 2);
      G.save.guide = { i: fresh ? -1 : 99 };
      const go = () => document.getElementById('modal')?.classList.contains('hidden') === false ? setTimeout(go, 1500) : guideNext();   // after the opening story card
      if (fresh) setTimeout(go, 5000);
    }
    G.calmStart = () => (G.save.guide?.i ?? 9) < 2;   // fewer zombies until the first fight
  },
  update(dt) {
    const gs = guideStep();
    if (gs && !G.guide) G.guide = { title: gs.title, text: gs.text, target: gs.target };   // reloaded save
    if (gs?.done?.()) guideNext();
    if (gs && gs.title.endsWith('2/5') && !guideZ?.alive && G.guide) { guideZ = null; gs.start(); }   // the guide zombie despawned
    if (!settings.tips) { if (cur) { el.classList.add('hidden'); cur = null; } return; }
    if (!cur) return;
    shownT += dt;
    if (cur.done && shownT > 1.2 && cur.done()) finish(cur.id);
  }
};
