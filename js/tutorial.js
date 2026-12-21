import { G } from './state.js';
import { input, isTouch } from './input.js';
import { settings } from './settings.js';
import { interactables } from './interact.js';
import { tvs } from './town.js';
import { spawnZombie } from './zombies.js';

/*
  TUTORIAL — short tips for new players, one at a time, each one disappears when you do it.
  Turn off in Settings. Progress is saved, so tips never repeat.
*/
const T = isTouch;
const STEPS = [
  { id: 'move', text: T ? 'Move with your <b>left thumb</b>. Push it far to sprint.' : 'Move with <b>WASD</b>. Hold <b>Shift</b> to sprint.', done: () => G.player.moving },
  { id: 'loot', text: 'Press ' + (T ? '<b>USE</b>' : '<b>E</b>') + ' to open cupboards, fridges and wardrobes. What you leave in them stays there.', ev: 'looted' },
  { id: 'heavy', text: T ? 'Tap <b>HIT</b> to swing. <b>HEAVY</b> hits hard.' : 'You face the <b>mouse</b>. Click or press <b>F</b> to swing at it, <b>H</b> or a middle-click for a heavy hit.', ev: 'zombieKilled' },
  { id: 'sneak', text: (T ? 'Tap <b>SNEAK</b>' : 'Press <b>N</b>') + ' to sneak. Zombies only see what\'s in front of them, and running is loud.', done: () => !!G.player.sneak },
  { id: 'bag', text: (T ? 'Open the <b>hub</b>' : 'Press <b>I</b> for your backpack') + ' to eat, drink, read and listen to the radio.', ev: 'bagOpened' },
  { id: 'health', text: 'Hurt? ' + (T ? 'Open <b>Health</b> in the hub' : 'Press <b>U</b> for Health') + ' to bandage, clean or splint each wound.', done: () => (G.save.player?.pz?.wounds || []).length > 0 && document.querySelector('.pz-health') },
  { id: 'build', text: (T ? 'Tap <b>Build</b> in the hub' : 'Press <b>B</b>') + ' and pick <b>Board up</b> to nail planks over a window.', ev: 'built' },
  { id: 'journal', text: (T ? 'Open the <b>Journal</b> in the hub' : 'Press <b>J</b> for your journal') + ': what you heard and read.', done: () => !!document.querySelector('.ab-journal') },
];
/*
  THE FIRST DAY (Ashford): six small goals that teach the game by doing it, with the marker on the map.
  Fewer zombies roam, and no runners or specials, until you've won your first fight (zombies.js).
*/
const home = k => G.homeSpot?.(k) || null;
const GUIDE = [
  { title: 'The first day 1/6', text: 'Turn on the TV in the living room and watch the news', ev: 'broadcast', target: () => nearest(tvs) },
  { title: 'The first day 2/6', text: 'Find your school bag in the wardrobe', done: () => (G.save.inv.bag || 'none') !== 'none', target: () => home('bag') },
  { title: 'The first day 3/6', text: 'Find something to fight with. Your old bat is in the house', done: () => (G.save.inv.melee || 'fists') !== 'fists', target: () => home('bat') },
  { title: 'The first day 4/6', text: 'There\'s one in the street. Sneak up behind it (N) and put it down', ev: 'zombieKilled', start: () => {
      const P = G.player.pos, a = Math.random() * 6.28; const z = spawnZombie(P.x + Math.sin(a) * 20, P.z + Math.cos(a) * 20, 'walker', { state: 'wander' }); z.rot = a; guideZ = z; },
    target: () => guideZ?.alive ? guideZ.pos : null },
  { title: 'The first day 5/6', text: 'Board up a window before dark. Press B, pick Board up and face a window (the planks are in the house)', ev: 'built', target: () => home('wood') },
  { title: 'The first day 6/6', text: 'Get some sleep in your bed tonight', ev: 'slept', target: () => home('bed') },
];
let guideZ = null;
function nearest(list) { const P = G.player.pos; let b = null, bd = 1e9; for (const p of list) { const d = Math.hypot(p.x - P.x, p.z - P.z); if (d < bd) { bd = d; b = p; } } return b; }
function guideStep() { const g = G.save.guide; return g && g.i < GUIDE.length ? GUIDE[g.i] : null; }
function guideNext() {
  const g = G.save.guide; g.i++; const s = guideStep();
  if (s) { s.start?.(); G.guide = { title: s.title, text: s.text, target: s.target }; G.toast?.(s.text, 2.5); }
  else { G.guide = null; G.toast?.('You made it through the first day. From here on, nobody tells you what to do.', 4); G.addXP?.(50, 'the first day'); }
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
      const go = () => document.getElementById('modal')?.classList.contains('hidden') === false || document.getElementById('ab-open') ? setTimeout(go, 1500) : guideNext();   // after the opening card
      if (fresh) setTimeout(go, 5000);
    }
    G.calmStart = () => (G.save.guide?.i ?? 9) < 4;   // fewer, slower zombies until the first fight
  },
  update(dt) {
    const gs = guideStep();
    if (gs && !G.guide) G.guide = { title: gs.title, text: gs.text, target: gs.target };   // reloaded save
    if (gs?.done?.()) guideNext();
    if (gs?.start && !guideZ?.alive && G.guide) { guideZ = null; gs.start(); }   // the guide zombie despawned
    if (!settings.tips) { if (cur) { el.classList.add('hidden'); cur = null; } return; }
    if (!cur) return;
    shownT += dt;
    if (cur.done && shownT > 1.2 && cur.done()) finish(cur.id);
  }
};
