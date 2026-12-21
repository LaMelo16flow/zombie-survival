import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { toast, showModal, closeModal, banner } from './ui.js';
import { addInteractable } from './interact.js';
import { heightAt } from './world.js';
import { COURT } from './town.js';
import { spawnZombie, zombies } from './zombies.js';

/* ---------- Chapter 5: A Home of Your Own (the county courthouse) ----------
  Starts when the water goes off (day 7 to 14, decay.js). Somebody pushes a note into your house: the courthouse on
  Main Street has a hand pump and steel doors. Then, with the marker on the map:
    get there → clear it → board it up (4 windows or doors) → try the pump → sleep in a cell (it becomes home)
    → one choice: what kind of place it becomes (open, closed, trading, alone), remembered by what comes after.
  The pump works without the county water. The generator runs a day on a can of fuel: the lights work, and it's loud.
  Your old house stays: what you left in it is still there, it just isn't home.
  Save data: G.save.ab.ch5 = { stage, place, gen (game hours of fuel left), lastGift, lastTip }. */

const S = () => G.save.ab.ch5 ||= { stage: 0, place: null, gen: 0 };
const W = () => G.save.world;
const near = (p, r) => Math.hypot(G.player.pos.x - p.x, G.player.pos.z - p.z) < r;
const atCourt = () => near(COURT, COURT.r + 4);
let crew = [];   // the dead inside the courthouse when you get there

export const PLACES = {
  open:    { name: 'Open', text: 'Leave the door unlocked and the lamp over it lit. Strangers will come, and they leave things. So will the dead: horde nights are bigger.' },
  closed:  { name: 'Closed', text: 'Boards, silence, no light after dark. Horde nights are smaller and every board counts double. Nobody else comes.' },
  trading: { name: 'Trading', text: 'Keep the radio on and answer it. Every day somebody tells you where something useful is left in town.' },
  alone:   { name: 'Alone', text: 'No rules but yours. The quietest nights, the fewest dead around you, and the least you\'ll find in the cupboards.' },
};
const STEPS = [
  null,
  { text: 'Somebody pushed a note into your house. Go and read it', target: () => G.home?.() },
  { text: 'Go to the county courthouse on Main Street', target: () => COURT.door },
  { text: 'Clear the courthouse', target: () => crew.find(z => z.alive)?.pos || COURT },
  { text: 'Board up the courthouse: 4 windows or doors (B, then Board up)', target: () => COURT },
  { text: 'Try the hand pump out back', target: () => COURT.pump },
  { text: 'Sleep in one of the jail cells. That makes the courthouse home', target: () => COURT.cells },
  { text: 'Decide what kind of place the courthouse becomes', target: () => COURT },
];
function guide() {
  const st = S().stage, s = STEPS[st];
  if (!s || st >= 8) { if (G.guide?.ch5) G.guide = null; return; }
  if (G.guide && !G.guide.ch5) return;   // the first-day guide or the trail goes first
  G.guide = { ch5: true, title: 'A home of your own ' + Math.min(st, 7) + '/7', text: st === 3 ? `Clear the courthouse (${crew.filter(z => z.alive).length} left)` : s.text, target: s.target };
}
function go(stage) { S().stage = stage; G.guide = G.guide?.ch5 ? null : G.guide; guide(); if (stage >= 2 && stage <= 7) G.sfx?.ui?.(); }

// ---------- the note pushed into your house ----------
const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.54).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.9, emissive: 0x2a2620 }));
function placeNote() {
  const h = G.home?.(); if (!h) return;
  const x = h.x + 0.5, z = h.z + 0.3, y = heightAt(x, z) + 0.03; paper.position.set(x, y, z); G.scene.add(paper);
  addInteractable({ x, z, y, r: 1.3, label: () => S().stage === 1 ? 'Read the note pushed under the door' : 'Read Bill\'s note again', enabled: () => S().stage >= 1, action: () => {
    showModal(`<div class="panel center ab-note note"><small>Note</small><h2>From Bill, next door</h2>
      <p>The taps are dry here too. I'm going to the courthouse on Main Street. It has an old hand pump out back from before the town water, and steel doors.</p>
      <p>Mrs. Kerr says the sheriff kept cots in the cells. If you're still in there, come. Bring planks.</p>
      <p>If I'm not there, I didn't make it. The pump still works.</p><button class="primary" id="c5-close">Put it down</button></div>`);
    document.getElementById('c5-close').onclick = () => { closeModal(); if (S().stage === 1) go(2); };
    if (!G.save.ab.notes.ch5_bill) G.save.ab.notes.ch5_bill = W().day;
  } });
}

// ---------- the courthouse: pump, generator, records, the gift box ----------
let lamp = null, genT = 0;
function setupCourt() {
  if (!COURT.door) return;
  const y = heightAt(COURT.pump.x, COURT.pump.z);
  addInteractable({ x: COURT.pump.x, z: COURT.pump.z, y, r: 1.4, label: () => 'Work the hand pump', action: () => {
    const st = G.save.stats;
    if (S().place === 'alone' && Math.random() < 0.5) toast('The pump coughs up a trickle and nothing else. Try again later.', 1.8);   // the shortest supplies
    else if (st.thirst > 95) { G.save.inv.water = (G.save.inv.water || 0) + 1; toast('You fill a bottle at the pump.', 1.6); }
    else { st.thirst = 100; toast('Cold water. It tastes of iron.', 1.6); }
    G.emit('pumped'); G.emit('noise', { x: COURT.pump.x, z: COURT.pump.z, r: 12, soft: true }); G.sfx?.pickup?.();
  } });
  addInteractable({ x: COURT.gen.x, z: COURT.gen.z, y: heightAt(COURT.gen.x, COURT.gen.z), r: 1.6,
    label: () => S().gen > 0 ? `Generator running (${Math.ceil(S().gen)} h of fuel). Add fuel` : 'Fuel the generator (1 fuel)', action: () => {
      if (!(G.save.inv.fuel > 0)) return toast('You need a can of fuel. Gas stations and garages have them.');
      G.save.inv.fuel--; S().gen = Math.min(72, S().gen + 24); toast('The generator coughs and starts. The courthouse lights come on. It\'s loud.', 2.5); G.sfx?.pickup?.();
    } });
  // what the neighbours left: three notes in the records room
  const notes = [
    ['The clerk\'s list', ['Sheltering here: Bill Danner, June and Ed Kerr, Pastor Okonkwo, two Lund kids.', 'Water: pump OK. Food: 9 days if careful.', 'Under that, in pencil: Ed bitten Thursday. We put him in cell 2.']],
    ['A page from the docket', ['July 3: all hearings postponed until further notice.', 'Someone has written in the margin: they came in through the records room window. Board it first.']],
    ['Bill\'s last note', ['Went out for fuel for the generator. The Sunoco on Route 4 still has cans in the back.', 'If you\'re reading this I\'m late. Keep the pump quiet at night. They hear it.']],
  ];
  COURT.records.forEach((p, i) => {
    const n = notes[i]; const y = heightAt(p.x, p.z) + 0.8, m = paper.clone(); m.position.set(p.x, y, p.z); G.scene.add(m);
    addInteractable({ x: p.x, z: p.z, y, r: 1.3, label: () => 'Read: ' + n[0], action: () => {
      showModal(`<div class="panel center ab-note note"><small>Note</small><h2>${n[0]}</h2>${n[1].map(t => `<p>${t}</p>`).join('')}<button class="primary" id="c5-close">Put it down</button></div>`);
      document.getElementById('c5-close').onclick = closeModal; G.save.ab.notes['ch5_' + i] ??= W().day; G.entertain?.(6);
    } });
  });
  lamp = new THREE.PointLight(0xffd9a0, 0, 16, 1.6); lamp.position.set(COURT.lamp.x, heightAt(COURT.lamp.x, COURT.lamp.z) + 3.6, COURT.lamp.z); G.scene.add(lamp);
}

// ---------- the choice ----------
function choose() {
  showModal(`<div class="panel center ab-note c5-choice"><small>A home of your own</small><h2>What kind of place is the courthouse?</h2>
    <p>You can't change this later. Everything after remembers it.</p>
    ${Object.entries(PLACES).map(([k, p]) => `<button class="c5-opt" data-p="${k}"><b>${p.name}</b><span>${p.text}</span></button>`).join('')}</div>`);
  document.querySelectorAll('.c5-opt').forEach(b => b.onclick = () => {
    S().place = b.dataset.p; closeModal(); go(8); (W().cont ||= {})['ch5:door'] ||= {};
    banner('A HOME OF YOUR OWN', PLACES[S().place].name.toUpperCase(), 3.5);
    toast('The courthouse is yours now. The old house is still there, and so is what you left in it.', 4);
    G.addXP?.(80, 'a home of your own');
  });
}
// what the choice changes (horde.js, containers.js and zombies.js ask)
export const placeMods = {
  horde: () => ({ open: 1.25, closed: 0.75, alone: 0.6 })[S().place] ?? 1,
  boards: () => S().place === 'closed' ? 2 : 1,
  loot: () => S().place === 'alone' ? 0.7 : 1,
};

// ---------- gifts at the door (open) and the daily radio tip (trading) ----------
function daily() {
  const s = S(), d = W().day, h = W().hour;
  if (s.place === 'open' && d >= (s.lastGift ?? 0) + 2 && h > 7) {
    s.lastGift = d; const c = (W().cont ||= {})['ch5:door'] ||= {}, k = ['food', 'water', 'bandage', 'meds', 'ammo', 'cloth'][Math.floor(Math.random() * 6)];
    c[k] = (c[k] || 0) + (k === 'ammo' ? 8 : 2); toast('Somebody left something in the box by the courthouse door.', 3);
  }
  if (s.place === 'trading' && d > (s.lastTip ?? 0) && h > 12) {
    s.lastTip = d;
    const spots = (G.townSpots?.() || []).filter(p => /pharmacy|medicine|police|military|hardware|grocery/.test(p.loot) && !W().cont?.[p.id] && Math.hypot(p.x - COURT.x, p.z - COURT.z) < 260);   // in town, not across the county
    const p = spots[Math.floor(Math.random() * spots.length)]; if (!p) return;
    const c = G.containerContents?.(p.id, p.loot); if (c) { c.meds = (c.meds || 0) + 1; c.ammo = (c.ammo || 0) + 6; }
    const dx = p.x - COURT.x, dz = p.z - COURT.z, dir = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
    toast(`A voice on the radio: "${p.label.replace(/^(Search|Open|Check|Look in) (the )?/i, 'The ')}, ${dir} of the courthouse. Nobody's touched it." It's marked on your map.`, 5);
    const t = { x: p.x, z: p.z };
    if (!G.guide || G.guide.tip) G.guide = { tip: true, title: 'On the radio', text: 'Something useful is left ' + dir + ' of the courthouse', target: () => near(t, 4) ? (G.guide = null) : t };
  }
}

export const chapter5System = {
  init() {
    if (!G.save.ab) return;
    setupCourt(); placeNote();
    G.placeMods = placeMods; G.courthouse = COURT;
    if (COURT.door) addInteractable({ x: COURT.door.x + 1.6, z: COURT.door.z, y: heightAt(COURT.door.x, COURT.door.z), r: 1.2, label: () => G.containerLabel('ch5:door', 'Open the box by the door'), enabled: () => S().place === 'open', action: () => G.openContainer('ch5:door', 'none', 'Open the box by the door') });
    G.on('utility', u => { if (u === 'water' && S().stage === 0) { go(1); toast('You hear the front door. Somebody pushed a note into the house.', 4); } });
    if (S().stage === 0 && G.hasWater?.() === false) go(1);   // an older save where the water is already off
    G.on('pumped', () => { if (S().stage === 5) go(6); });
    G.on('slept', () => { if (S().stage === 6 && atCourt()) { go(7); setTimeout(choose, 400); } });
    guide();
  },
  update(dt) {
    const s = S(); if (G.dead) return;
    if (s.stage === 2 && near(COURT.door || COURT, 16)) {   // you got there: the dead that wandered in
      crew = [];
      COURT.inside.slice(0, 6).forEach((p, i) => crew.push(spawnZombie(p.x + (Math.random() - 0.5), p.z + (Math.random() - 0.5), i === 5 ? 'crawler' : 'walker', { state: 'wander' })));   // in the back rooms and the corners, not all at the door
      go(3); toast('The front doors are open. Something moves inside.', 3);
    }
    if (s.stage === 3) {
      if (!crew.length) crew = zombies.filter(z => z.alive && Math.hypot(z.pos.x - COURT.cx, z.pos.z - COURT.cz) < COURT.r);   // reloaded: whatever is inside now
      const left = crew.filter(z => z.alive).length;
      if (!left) { go(4); toast('The courthouse is clear. For now.', 2.5); } else if (G.guide?.ch5) G.guide.text = `Clear the courthouse (${left} left)`;
    }
    if (s.stage === 4 && (G.boardsNear?.(COURT.cx, COURT.cz, COURT.r) || 0) >= 4) go(5);
    if (s.stage === 6 && G.guide?.ch5 && W().hour > 6 && W().hour < 19) G.guide.text = 'Tonight, sleep in one of the jail cells. That makes the courthouse home';
    if (s.stage === 7 && !document.querySelector('.c5-choice') && document.getElementById('modal').classList.contains('hidden')) choose();
    if (!G.guide) guide();
    // the generator: an hour of fuel per game hour, lights, and noise
    if (s.gen > 0) {
      s.gen = Math.max(0, s.gen - dt / 30);   // a game hour is 30 seconds
      if ((genT -= dt) <= 0) { genT = 8; G.emit('noise', { x: COURT.gen.x, z: COURT.gen.z, r: 30 }); }
    }
    if (lamp) {   // the lamp over the door: on at night with the generator, or always when the place is open (it draws them)
      const night = W().hour < 6 || W().hour > 20, on = night && (s.gen > 0 || s.place === 'open'); lamp.intensity = on ? 18 : 0;
      if (on && s.place === 'open' && Math.random() < dt * 0.05) G.emit('noise', { x: COURT.lamp.x, z: COURT.lamp.z, r: 40, soft: true });
    }
    if (s.place) daily();
  }
};
