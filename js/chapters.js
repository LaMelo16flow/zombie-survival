import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { FACTIONS, changeRep, relation, spawnRaiders } from './factions.js';
import { spawnZombie, zombies } from './zombies.js';
import { addInteractable } from './interact.js';
import { heightAt } from './world.js';
import { toast, showChoice } from './ui.js';

/*
  THE LAST BREATH — Chapter 3 "The Price of Trust", the missing convoy (bible: Mission B) and
  Chapter 4 "The Four Powers". They plug into the step engine in breath.js (installChapters).

  Chapter 3: the run to St. Agnes Hospital with Elias. Clear the courtyard, search for Anna, then two survivors
    tell opposite stories: Nell (the Iron Order took people at gunpoint) and Dane (they were exposed, turning).
    Believe one, dig for the truth (needs 2 of the 3 clues), or leave them both. Then: the oxygen regulator.
  The convoy: Greyhaven's medicine-and-oxygen truck goes missing on the farm road. Find the wreck, follow the
    tracks to Rook's camp. Fight, bargain, take it all, or ignore it — ignored, it resolves without you in two days.
  Chapter 4: Mara sends you as Greyhaven's envoy to the other three powers: Commander Hale (Station Kilo),
    Rook (the Overpass) and Dr. Silas Venn of the Ascension (the Glasshouse). Each offers a future; how you
    answer is remembered. Then Greyhaven chooses its path, and the world moves.
  Cut-scenes: scene() plays camera shots with captions (letterbox, skippable).
*/
let A;   // the engine (breath.js)
const S = () => A.S();
const day = () => G.save.world.day + (G.save.world.hour || 0) / 24;

/* ---------- cut-scenes ---------- */
let sc = null;
export const sceneActive = () => !!sc;
// shots: [{ from:[x,y,z], to:[x,y,z], look:[x,y,z], dur, cap, small }]; coordinates relative to `at` ({x,z}), y above the ground there
export function scene(at, shots, done) {
  if (G.settings?.cinematic === false) { for (const s of shots) if (s.cap && s.log) A.log(s.cap); done?.(); return; }
  const y0 = heightAt(at.x, at.z);
  document.body.classList.add('cine', 'lb-pro');
  let el = document.getElementById('lb-cap'); if (!el) { el = document.createElement('div'); el.id = 'lb-cap'; document.body.appendChild(el); }
  let sk = document.getElementById('lb-skip'); if (!sk) { sk = document.createElement('button'); sk.id = 'lb-skip'; sk.className = 'small'; sk.textContent = 'Skip'; document.body.appendChild(sk); }
  sk.hidden = false; sk.onclick = () => { if (sc) { sc.skip = true; G.voice?.stopSeq(); } };
  sc = { at, y0, shots, i: -1, t: 0, done, el, hold: G.player.pos.clone(), fov0: G.camera.fov };
  G.camera.fov = 44; G.camera.updateProjectionMatrix();   // a longer lens for the film shots
}
function sceneTick(dt) {
  const s = sc; s.t += dt;
  if (s.i < 0 || s.t >= s.shots[s.i].dur || s.skip) {
    if (s.skip || s.i + 1 >= s.shots.length) { s.el.className = ''; document.getElementById('lb-skip').hidden = true; document.body.classList.remove('cine', 'lb-pro'); G.camera.fov = s.fov0; G.camera.updateProjectionMatrix(); sc = null; s.done?.(); return; }
    s.i++; s.t = 0; const sh = s.shots[s.i];
    s.el.innerHTML = sh.cap ? `${sh.small ? `<small>${sh.small}</small>` : ''}<span>${sh.cap}</span>` : ''; s.el.className = sh.cap ? 'on' : '';
    if (sh.small) G.music?.cue(/END OF|TO BE CONTINUED/i.test(sh.small) ? 'grief' : /CHAPTER/i.test(sh.small) ? 'theme' : null);   // the score only comes in at the turning points
    if (sh.cap && G.voice) { const want = sh; G.voice.say('lb_narrator', sh.cap); G.voice.lineLength('lb_narrator', sh.cap).then(d => { if (d) want.dur = Math.max(want.dur, d + 0.8); }); }   // the shot lasts as long as the narration
  }
  const sh = s.shots[s.i], k = Math.min(1, s.t / sh.dur), e = k * k * (3 - 2 * k), to = sh.to || sh.from;
  const v = i => sh.from[i] + (to[i] - sh.from[i]) * e;
  // a hand-held camera: slow, small drift (a few centimetres, a fraction of a degree), like someone filming on their shoulder
  const T = (s.tt = (s.tt || 0) + dt), hx = Math.sin(T * 0.9) * 0.025 + Math.sin(T * 2.3 + 1) * 0.012, hy = Math.sin(T * 1.3 + 2) * 0.02 + Math.sin(T * 3.1) * 0.008;
  G.camera.position.set(s.at.x + v(0) + hx, s.y0 + v(1) + hy, s.at.z + v(2));
  G.camera.lookAt(s.at.x + sh.look[0] + hx * 0.4, s.y0 + sh.look[1] + Math.sin(T * 0.7) * 0.03, s.at.z + sh.look[2]);
  G.player.pos.copy(s.hold);   // nobody moves while the camera tells the story
}

/* ---------- small set dressing ---------- */
const mats = {};
const M = c => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
function box(w, h, d, x, y, z, c, ry = 0, rz = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, heightAt(x, z) + y, z); m.rotation.set(0, ry, rz); m.castShadow = m.receiveShadow = true; G.scene.add(m); return m; }
function tanks(x, z, n = 3) { for (let i = 0; i < n; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.6, 10), M(i % 2 ? 0x3a6a4a : 0x2e5a40)); t.position.set(x + i * 0.7, heightAt(x, z) + 0.8, z); t.castShadow = true; G.scene.add(t); } }
let wreckBuilt = false;
function truckWreck(x, z) {   // Greyhaven's convoy truck, on its side
  if (wreckBuilt) return; wreckBuilt = true;
  box(2.4, 2.2, 6.5, x, 1.1, z, 0x5a5a4e, 0.4, 1.25); box(2.3, 1.8, 2.2, x + Math.cos(0.4) * 0.2 + Math.sin(0.4) * 4.2, 0.9, z + Math.cos(0.4) * 4.2, 0x6a3a2a, 0.4, 1.3);
  for (let i = 0; i < 4; i++) box(0.9, 0.6, 0.9, x - 3 + i * 1.3, 0.3, z - 3 + (i % 2), 0x6e5a3e, i);   // emptied crates
}

/* ---------- where things happen ---------- */
const HOS = () => A.L('hospital'), KILO = () => A.L('tower'), OVER = () => A.L('steel'), GLASS = () => A.L('lab');
const WRECK = { x: -470, z: 280 }, PEN = { x: -540, z: 190 };
const SHED = () => ({ x: HOS().x + 17, z: HOS().z - 4 });
const CLUES = {
  scarf:  { dx: -6, dz: 8, label: 'A red scarf, caught on the fence', text: 'A red wool scarf, snagged on the fence wire. Elias goes very still. <i>"That\'s hers. Anna\'s."</i> He folds it into his coat and doesn\'t say another word.' },
  crates: { dx: 7, dz: 9, label: 'Crates stamped IRON ORDER', text: 'Oxygen crates, stamped <b>IRON ORDER — PROPERTY OF STATION KILO</b>. A transfer sheet is pinned to the lid: <i>"12 civilians. Exposure screening. Escort to Kilo."</i> Half the names have <b>NEGATIVE</b> written next to them.' },
  tape:   { dx: -1, dz: 13, label: 'Quarantine tape across the doors', text: 'Fresh quarantine tape across the doors, and a hand-painted sign: <i>"EXPOSED — DO NOT APPROACH."</i> Behind the glass, ash-grey handprints. Someone was locked in here. Someone was afraid of them.' }
};
const found = () => Object.keys(S().clues || {}).length;

/* ---------- the new people ---------- */
const CAST = {
  nell:  { name: 'Nell Hargrove', real: 'rb-female-adult-11', build: 'f', style: { colors: { top: '#a9b8bc', bottom: '#3a4048' }, marks: { dirt: 0.6 } }, faction: null },
  dane:  { name: 'Dane Mercer', real: 'rb-military-male-01', build: 'm', style: { marks: { dirt: 0.7 } }, faction: null, weapon: 'pistol' },
  sol:   { name: 'Sol Brennan', real: 'rb-male-adult-17', build: 'm', style: { colors: { top: '#4a5a6a' }, marks: { dirt: 0.8 } }, faction: null },
  hale:  { name: 'Commander Viktor Hale', leads: 'order' },
  rook:  { name: 'Rook', leads: 'wolves' },
  silas: { name: 'Dr. Silas Venn', real: 'rb-male-adult-20', build: 'm', style: { colors: { top: '#e8e6e0', bottom: '#2a2c30' } }, faction: null, hp: 200 }
};

/* ---------- the convoy (runs beside the main story) ---------- */
const CV = () => S().convoy;
export function sideGoal() {
  const c = G.save?.lb && CV(); if (!c || !c.focus || c.stage >= 3) return null;
  return c.stage === 1 ? { title: 'The Missing Convoy', text: `Greyhaven's supply truck never came back from Kerr Farm. Find it on the farm road (${Math.max(0, Math.ceil(c.until - day()))} day(s) before the trail goes cold).`, target: () => WRECK }
    : { title: 'The Missing Convoy', text: 'Drag marks lead west from the wreck. Follow them to the Ash Walkers\' camp.', target: () => PEN };
}
function convoyTick() {
  const c = CV(); if (!c || c.stage >= 3) return;
  const p = A.P();
  if (c.stage === 1 && A.dist(p, WRECK) < 22) {
    c.stage = 2; c.focus = true; A.setGoal();
    scene(WRECK, [
      { from: [14, 9, -14], to: [6, 4, -8], look: [0, 1, 0], dur: 5, cap: 'The truck lies on its side in the ditch. The crates are open and empty.', small: 'THE FARM ROAD' },
      { from: [-3, 1.6, 4], to: [-6, 1.4, 1], look: [-20, 0.5, -12], dur: 5, cap: 'Drag marks in the ash, heading west. And a sign sprayed on the cab: an open hand inside a circle. The Ash Walkers.' }
    ], () => { A.log('Found the convoy truck wrecked on the farm road. The Ash Walkers took the cargo.'); toast('Follow the drag marks west.', 3); });
  }
  if (c.stage === 2 && !c.camp && A.dist(p, PEN) < 45) {
    c.camp = true; setupCamp();
    scene(PEN, [{ from: [26, 7, 22], to: [14, 4, 12], look: [0, 1.2, 0], dur: 6, cap: 'A camp of tarps and scrap. Children cough by the fire. The convoy\'s crates sit under guard. Rook is waiting for you.' }]);
  }
  // nobody came: the world decides
  if (day() > c.until && c.stage < 3) {
    c.stage = 3; c.focus = false; c.outcome = 'ignored'; A.flag('convoyIgnored');
    const burned = relation('wolves') === 'hostile';
    const msg = burned ? 'Jun, over the radio: "The convoy… the Walkers burned it. Sol didn\'t make it."' : 'Jun, over the radio: "Sol and the drivers turned up at the Overpass. They\'re riding with the Ash Walkers now. The medicine\'s gone."';
    A.flag(burned ? 'solDead' : 'solJoinedWalkers');
    A.log(burned ? 'Nobody went after the convoy. The Ash Walkers burned it and Sol died.' : 'Nobody went after the convoy. Sol and the drivers joined the Ash Walkers.');
    A.remember('mara', 'let the convoy go', -5); toast(msg, 6); A.setGoal();
  }
}
let camp = [];
function setupCamp() {
  const p = PEN; tanks(p.x + 3, p.z - 2, 4); for (let i = 0; i < 5; i++) box(0.9, 0.7, 0.9, p.x - 2 + (i % 3) * 1.1, 0.35 + Math.floor(i / 3) * 0.7, p.z - 3, 0x6e5a3e, 0.1);
  box(6, 0.1, 4, p.x - 6, 2.4, p.z + 2, 0x3a3a34, 0, 0.12);   // a tarp roof
  if (FACTIONS.wolves.npc?.alive) A.person('rook', p.x, p.z + 1);
  A.person('sol', p.x + 4, p.z + 3);
  camp = relation('wolves') === 'gone' ? [] : spawnRaiders('wolves', p.x - 3, p.z - 6, 4);
  for (const n of camp) { n.home = { x: n.pos.x, z: n.pos.z }; n.mode = 'stay'; }
}
function convoyEnd(outcome, text) {
  const c = CV(); c.stage = 3; c.focus = false; c.outcome = outcome; A.flag('convoy_' + outcome); A.log(text); A.setGoal();
  if (FACTIONS.wolves.npc) A.live.rook && (A.live.rook.home = { x: OVER().x, z: OVER().z - 4 });
}
function rookAtCamp() {
  const fed = (G.save.inv.food || 0) >= 5 && (G.save.inv.water || 0) >= 5, inv = G.save.inv;
  A.say('rook', 'Rook', `Lean, scarred, smiling like he already knows how this ends.<br><br>
    <i>"Greyhaven's errand runner. Before you start shooting: look at the fire. Eleven kids, two with ash lung. Mara's truck had what they need. So what are you going to do about it?"</i><br><br>
    Sol, the driver, tied to a post behind him: <i>"They didn't hurt us. Just… took it."</i>`, [
    { label: 'Fight for the convoy', note: 'His guards will open fire. Rook will remember', fn: () => {
      for (const n of camp) { n.forceHostile = true; n.mode = 'chase'; }
      changeRep('wolves', -25); A.remember('rook', 'attacked my camp over Mara\'s truck', -25);
      A.say('rook', 'Rook', '<i>"Wrong answer."</i> He steps back behind his people.', [{ label: 'Fight', fn: () => { CV().fight = true; toast('Take down the guards to free Sol and the cargo.', 3); } }]); } },
    { label: 'Split the cargo: half for the kids', note: 'Greyhaven gets less, but nobody bleeds', fn: () => {
      changeRep('wolves', 15); A.remember('rook', 'split the convoy with us', 15); A.remember('mara', 'gave half the medicine to the Ash Walkers', 0);
      inv.meds = (inv.meds || 0) + 1; inv.filter = (inv.filter || 0) + 1;
      convoyEnd('split', 'Split the convoy\'s cargo with Rook\'s camp. Sol came home.');
      A.say('rook', 'Rook', '<i>"Huh. A Greyhaven type who can count."</i> He cuts Sol loose himself. <i>"I won\'t forget it."</i>', [{ label: 'Take Sol home', fn: () => { if (A.live.sol) A.live.sol.home = { x: A.haven().x - 20, z: A.haven().z + 8 }; } }]); } },
    { label: fed ? 'Pay for it: 5 food and 5 water' : 'Pay for it (needs 5 food and 5 water)', disabled: !fed, fn: () => {
      inv.food -= 5; inv.water -= 5; changeRep('wolves', 20); A.remember('rook', 'paid fair for what we took', 20);
      inv.meds = (inv.meds || 0) + 2; inv.filter = (inv.filter || 0) + 2;
      convoyEnd('paid', 'Paid Rook in food and water. The whole convoy came back to Greyhaven.');
      A.say('rook', 'Rook', '<i>"A trade. Look at that. Civilisation."</i> The crates are yours.', [{ label: 'Load up', fn: () => { if (A.live.sol) A.live.sol.home = { x: A.haven().x - 20, z: A.haven().z + 8 }; } }]); } },
    { label: 'Let them keep it', note: 'Rook will owe you. Mara won\'t like it', fn: () => {
      changeRep('wolves', 25); A.remember('rook', 'let my people keep the medicine', 25); A.remember('mara', 'gave the convoy away', -10); A.flag('solJoinedWalkers');
      convoyEnd('gave', 'Let the Ash Walkers keep the convoy for their sick children. Sol stayed with them.');
      A.say('rook', 'Rook', '<i>"…You mean it."</i> For a second he doesn\'t smile. <i>"Then I owe you. The Walkers pay their debts."</i><br><br>Sol shrugs: <i>"They\'ve got a doctor\'s job going. I\'m staying."</i>', [{ label: 'Leave', fn: () => {} }]); } },
    { label: 'Take it all for yourself', note: 'Medicine and filters. Nobody will thank you', fn: () => {
      for (const n of camp) { n.forceHostile = true; n.mode = 'chase'; }
      changeRep('wolves', -15); A.remember('rook', 'stole the convoy back for themselves', -20); A.remember('mara', 'kept the convoy\'s cargo', -15);
      inv.meds = (inv.meds || 0) + 4; inv.filter = (inv.filter || 0) + 3; inv.tank = (inv.tank || 0) + 1;
      convoyEnd('stolen', 'Took the convoy\'s whole cargo for yourself. Rook\'s guards opened fire. Sol saw everything.');
      toast('+4 medkits, +3 filters, +1 air tank. Rook\'s guards draw their weapons!', 4); } }
  ]);
}

/* ---------- Chapter 3: the hospital ---------- */
let clueSpots = false;
function hospitalSetup() {
  const H = HOS(), sh = SHED();
  tanks(sh.x - 1, sh.z + 2.2, 3); box(4.5, 2.6, 3.5, sh.x + 1, 1.3, sh.z - 1, 0x8a8e88);   // the oxygen plant's shed
  CLUES.crates.mesh = box(1.2, 0.8, 0.9, H.x + CLUES.crates.dx, 0.4, H.z + CLUES.crates.dz, 0x5d6b47);
  box(4, 0.08, 0.08, H.x + CLUES.tape.dx, 1.2, H.z + CLUES.tape.dz - 1.2, 0xe0c020);
  box(0.06, 0.4, 0.5, H.x + CLUES.scarf.dx, 1, H.z + CLUES.scarf.dz, 0xb02020);
  if (clueSpots) return; clueSpots = true;
  for (const [id, c] of Object.entries(CLUES)) addInteractable({ x: H.x + c.dx, z: H.z + c.dz, r: 2.4,
    enabled: () => !!G.save.lb && ['search', 'witnesses'].includes(S().step) && !(S().clues || {})[id], label: () => c.label,
    action: () => { (S().clues ||= {})[id] = true; A.log(`St. Agnes: ${c.label.toLowerCase()}.`); if (id === 'scarf') { A.flag('foundScarf'); A.remember('elias', 'found Anna\'s scarf with me', 5); }
      A.say(id === 'scarf' ? 'elias' : null, c.label, c.text, [{ label: 'Keep looking', fn: () => A.setGoal() }]); } });
  addInteractable({ x: sh.x, z: sh.z + 3.5, r: 3, enabled: () => !!G.save.lb && S().step === 'search', label: () => 'Someone is hiding by the oxygen plant', action: () => A.next('witnesses') });
}
function witnessScene() {
  const sh = SHED(); A.person('nell', sh.x - 2, sh.z + 4.5); A.person('dane', sh.x + 2.5, sh.z + 4.5);
  A.say('nell', 'Nell Hargrove', `A nurse's tunic under a filthy coat. She has a scalpel and isn't afraid to show it.<br><br>
    <i>"I was a nurse here. Six weeks ago Iron Order trucks came. Soldiers in masks dragged people out. Healthy people. I checked them myself. A girl with a red scarf fought them. They put a bag over her head."</i>`,
    [{ label: 'Hear the other one', fn: () => A.say('dane', 'Dane Mercer', `Order fatigues with the patches cut off. He keeps his hands where you can see them.<br><br>
      <i>"Corporal. Was. Those people were exposed. Coughing ash, skin cracking. The Order took them to quarantine so the rest of this place could live. Nell won't say it, but she locked half of them in the east wing herself."</i>`,
      [{ label: 'Look at Elias', fn: eliasReacts }]) }]);
}
function eliasReacts() {
  const scarf = A.has('foundScarf');
  A.say('elias', 'Elias', scarf ? '<i>"A red scarf."</i> His knuckles are white on the machete. <i>"She says healthy. He says sick. One of them is lying about my sister."</i>'
    : '<i>"Anna wore a red scarf. Always."</i> He looks from one to the other. <i>"So who\'s lying?"</i>', [
    { label: 'Believe Nell: the Order takes people', note: 'Elias will want to go after them', fn: () => { A.flag('believedNell'); A.remember('elias', 'believed the Order took Anna', 10); A.remember('nell', 'believed me', 15); A.remember('dane', 'called me a liar', -15);
      changeRep('order', -10); A.log('At St. Agnes, believed Nell: the Iron Order takes healthy people.'); A.say('dane', 'Dane Mercer', '<i>"Then you\'re fools, and you\'ll find out at Kilo."</i> He walks off into the ash alone.', [{ label: 'Let him go', fn: () => { A.flag('daneLeft'); goneSoon('dane'); nellJoins(); } }]); } },
    { label: 'Believe Dane: they were turning', note: 'Elias won\'t like it', fn: () => { A.flag('believedDane'); A.remember('elias', 'took the soldier\'s side over Anna', -15); A.remember('dane', 'believed me', 15); A.remember('nell', 'called me a liar', -15);
      changeRep('order', 10); A.log('At St. Agnes, believed Dane: the people taken were exposed.'); A.say('nell', 'Nell Hargrove', '<i>"I hope you never cough ash near those people."</i> She disappears into the hospital.', [{ label: 'Let her go', fn: () => { A.flag('nellLeft'); goneSoon('nell'); daneJoins(); } }]); } },
    { label: found() >= 2 ? 'Lay out what you found' : 'Lay out what you found (search more: 2 clues needed)', note: 'The truth, or what\'s left of it', disabled: found() < 2, fn: truth },
    { label: 'Leave them both and check the oxygen plant', note: 'Not your fight', fn: () => { A.flag('leftWitnesses'); A.remember('elias', 'walked away from the only people who saw Anna', -10); A.log('At St. Agnes, walked away from both survivors.'); goneSoon('nell'); goneSoon('dane'); regulator(); } }
  ]);
}
function truth() {
  A.flag('truthHospital'); A.remember('elias', 'dug out the truth about Anna', 15); A.remember('nell', 'didn\'t let me lie', 5); A.remember('dane', 'didn\'t let me lie', 5);
  A.log('At St. Agnes, found the truth: some were exposed, some weren\'t. Anna was sent on to the Ascension.');
  A.say(null, 'The truth, or most of it', `You put the transfer sheet in front of them. Nell reads the <b>NEGATIVE</b> marks; Dane reads the quarantine tape she painted.<br><br>
    They were both telling the truth, half of it each. The Order screened everyone and took all twelve. The sick ones went to quarantine at Kilo.<br><br>
    The healthy ones were sent somewhere else. The last line, in different ink: <b>"Transfer 3 to the Glasshouse, attn. Dr. S. Venn."</b> The third name is <b>Anna</b>.`,
    [{ label: '"The Glasshouse. The Ascension."', fn: () => A.say('elias', 'Elias', '<i>"Then she\'s alive. Or she was."</i> He looks at you like he hasn\'t before. <i>"Thank you."</i><br><br>Nell and Dane exchange a look. Neither apologises. Both ask to come to Greyhaven.',
      [{ label: 'Bring them both', fn: () => { nellJoins(); daneJoins(); } }]) }]);
}
const goneSoon = id => setTimeout(() => { const n = A.live[id]; if (n) { n.home = { x: n.pos.x + 40, z: n.pos.z + 40 }; setTimeout(() => { if (n.mesh) n.mesh.visible = false; n.alive = false; }, 9000); } }, 1500);
function nellJoins() { A.flag('nellGreyhaven'); if (!A.has('daneGreyhaven') || A.has('truthHospital')) regulatorLater(); }
function daneJoins() { A.flag('daneGreyhaven'); if (!A.has('truthHospital') || A.has('nellGreyhaven')) regulatorLater(); }
let regAsked = false;
function regulatorLater() { if (regAsked) return; regAsked = true; setTimeout(regulator, 400); }
function regulator() {
  A.say(null, 'The oxygen plant', 'Behind the shed, St. Agnes\'s oxygen plant still turns over. Its <b>regulator</b> would keep Greyhaven\'s scrubber running for months. Without it, this place goes dark for good.', [
    { label: 'Take the regulator for Greyhaven', note: 'Greyhaven can breathe for a few months', fn: () => { A.flag('tookRegulator'); A.remember('mara', 'brought St. Agnes\'s regulator home', 15); A.log('Took St. Agnes\'s oxygen regulator for Greyhaven.'); A.next('home3'); } },
    { label: 'Leave it running', note: 'A safe room for whoever comes next', fn: () => { A.flag('leftRegulator'); A.remember('elias', 'left the hospital\'s air on for strangers', 5); A.log('Left St. Agnes\'s oxygen plant running for other survivors.'); A.next('home3'); } }
  ]);
}

/* ---------- Chapter 4: the four powers ---------- */
const met = () => S().powers || (S().powers = {});
const metCount = () => ['hale', 'rook', 'silas'].filter(k => met()[k]).length;
function arrive(id, at, cap, small) { const k = 'seen_' + id; if (S().flags[k]) return; A.flag(k);
  scene(at, [{ from: [40, 18, 40], to: [18, 6, 18], look: [0, 2, 0], dur: 6, cap, small }]); }
function meetHale() {
  const n = A.person('hale'); const nell = A.has('nellGreyhaven'), dane = A.has('daneGreyhaven');
  A.say('hale', 'Commander Viktor Hale', `Grey hair cut to the scalp, a pressed uniform in a world of rags. He doesn't offer a hand.<br><br>
    <i>"Greyhaven sends a stranger. Interesting. You were at St. Agnes."</i> ${A.has('believedNell') ? 'His eyes go cold. <i>"I hear you call my people kidnappers."</i>' : A.has('believedDane') ? '<i>"Corporal Mercer says you listened. Rare."</i>' : ''}<br><br>
    <i>"Here is the offer. The Iron Order runs Station Kilo and the Great Air Plant. Every settlement that accepts our law gets air, guns and order. Freedom killed the old world. Order is the last form of civilisation."</i>`, [
    { label: '"Greyhaven could work with you."', note: 'The Order grows closer', fn: () => { met().hale = 'ally'; changeRep('order', 20); A.remember('hale', 'offered to work with the Order', 15); A.log('Told Commander Hale that Greyhaven could work with the Iron Order.'); afterMeet('hale', '<i>"Good. Then we will speak again, on my terms."</i>'); } },
    { label: '"Greyhaven stays free."', note: 'Neutral, for now', fn: () => { met().hale = 'neutral'; A.remember('hale', 'refused the Order\'s law, politely', 0); A.log('Told Commander Hale that Greyhaven stays independent.'); afterMeet('hale', '<i>"Free. Until your air runs out."</i>'); } },
    { label: '"You took people from St. Agnes."', note: 'He will not like this', fn: () => { met().hale = 'enemy'; changeRep('order', -20); A.remember('hale', 'accused me to my face', -20); A.log('Accused Commander Hale of taking people from St. Agnes.');
      afterMeet('hale', `<i>"I took people who were dying and kept them from killing the rest."</i> A pause. <i>"And those who weren't went where they could be of use. Get off my station."</i>${dane ? '<br><br>Behind you, Dane flinches.' : ''}`); } },
    ...(nell || dane ? [{ label: `Offer to hand over ${dane ? 'Dane, the deserter' : 'Nell, his accuser'}`, note: 'Buys his favour. Someone pays for it', fn: () => { met().hale = 'ally'; changeRep('order', 30); A.flag(dane ? 'gaveDane' : 'gaveNell'); A.remember(dane ? 'dane' : 'nell', 'sold me to the Iron Order', -50); A.remember('elias', 'sold out a survivor to Hale', -15);
      A.log(`Handed ${dane ? 'Dane Mercer' : 'Nell Hargrove'} over to Commander Hale.`); afterMeet('hale', '<i>"A practical person. The Order will remember that."</i>'); } }] : [])
  ]);
}
function meetRook() {
  const cv = CV()?.outcome;
  const memo = { split: '<i>"You split it fair. I said I wouldn\'t forget."</i>', paid: '<i>"The trader! Come in."</i>', gave: '<i>"My creditor. Sit, sit."</i>', stolen: '<i>"The thief. You\'ve got a nerve walking in here."</i>', ignored: '<i>"Greyhaven didn\'t even come looking for its own truck. Tells me a lot."</i>' }[cv] || '';
  A.person('rook');
  A.say('rook', 'Rook', `${memo}<br><br><i>"Mara wants to rebuild the old world. Hale wants to own it. I just want to live in it. No walls, no ration cards, no commanders. The world belongs to those who can take it, and the Walkers take care of their own."</i>`, [
    { label: '"Greyhaven would trade with you."', fn: () => { met().rook = 'ally'; changeRep('wolves', 15); A.remember('rook', 'offered Greyhaven\'s trade', 10); A.log('Offered Rook trade between Greyhaven and the Ash Walkers.'); afterMeet('rook', '<i>"Trade. The only honest thing left."</i>'); } },
    { label: '"Stay away from Greyhaven."', fn: () => { met().rook = 'enemy'; changeRep('wolves', -15); A.remember('rook', 'warned me off', -10); A.log('Warned Rook to stay away from Greyhaven.'); afterMeet('rook', '<i>"Careful. Walls burn."</i>'); } },
    { label: '"What do you know about the Glasshouse?"', fn: () => { met().rook = 'neutral'; A.flag('rookOnGlass'); A.log('Rook says the Ascension pays scavengers for Burned bodies.'); afterMeet('rook', '<i>"The Ascension? They pay in clean air for Burned bodies. Alive if possible. I stopped selling to them. Even I have a line."</i>'); } }
  ]);
}
function meetSilas() {
  A.person('silas', GLASS().x + 2, GLASS().z + 10);
  const anna = A.has('truthHospital');
  A.say('silas', 'Dr. Silas Venn', `A white coat, kept impossibly clean. He talks the way a surgeon cuts.<br><br>
    <i>"Greyhaven's envoy. Welcome to the Glasshouse. Let me save us time: the ash in that sky has a manufacturing signature. This was not weather. Something was built, and it broke."</i><br><br>
    <i>"The others want to go back. We study what comes next. The Burned aren\'t all mindless. Some of them remember. We call them Remnants. Evolution does not ask permission."</i>`, [
    ...(anna ? [{ label: '"Anna. From St. Agnes. Where is she?"', note: 'He knows the name', fn: () => { met().silas = 'neutral'; A.flag('annaAtGlasshouse'); A.log('Silas Venn admitted Anna is at the Glasshouse, in an "exposure study".');
      afterMeet('silas', '<i>"Anna volunteered. She\'s in an exposure study, and she is doing… remarkably well. You may see her when you understand what you\'re looking at. Not before."</i>'); } }] : []),
    { label: '"Show me your research."', note: 'The Ascension starts to trust you', fn: () => { met().silas = 'ally'; A.remember('silas', 'wanted to see the work', 15); A.flag('sawRemnants'); A.log('Saw the Ascension\'s research: a Burned woman who recognised her own name.');
      afterMeet('silas', 'He shows you a sealed room. A Burned woman sits at a table. When Silas says <i>"Marion"</i>, she turns her head. <i>"She remembers her name,"</i> he says softly. <i>"Imagine what else."</i>'); } },
    { label: '"You experiment on people."', fn: () => { met().silas = 'enemy'; A.remember('silas', 'called my work butchery', -15); A.log('Accused Silas Venn of experimenting on people.'); afterMeet('silas', '<i>"Everyone experiments on people now. I take notes."</i>'); } }
  ]);
  if (!anna && A.has('believedNell')) setTimeout(() => toast('On your way out you see it on a hook by the airlock: a red wool scarf.', 5), 1500);
}
function afterMeet(id, text) {
  const who = CAST[id].name;
  A.say(id, who, text, [{ label: 'Leave', fn: () => { A.setGoal(); if (metCount() === 3) toast('You\'ve met all three. Report to Mara.', 4); } }]);
}
function council() {
  A.say('mara', 'The council', `The laundry again. Every seat taken. ${A.has('tookRegulator') ? 'The new regulator hums in the corner — for the first time in months nobody is counting breaths.' : 'The scrubber rattles. Everyone is counting breaths.'}<br><br>
    Mara: <i>"Four powers are left in this valley. The Iron Order, the Ash Walkers, the Ascension, and us. They're all moving. I need someone they haven't made up their minds about. That's you. Go and hear them out."</i><br><br>
    Jun bursts in: <i>"The convoy's late. Sol's truck. Medicine and air tanks from Kerr Farm. Nothing on the radio since dawn."</i>`, [
    { label: 'Go after the convoy first', note: 'The Missing Convoy', fn: () => { startConvoy(true); A.next('powers'); } },
    { label: 'The convoy can wait. The powers first.', note: 'It may not wait for you', fn: () => { startConvoy(false); A.next('powers'); } }
  ]);
}
function startConvoy(focus) { if (CV()) return; S().convoy = { stage: 1, until: day() + 2, focus }; truckWreck(WRECK.x, WRECK.z); A.log('Sol\'s convoy went missing on the farm road.'); if (!focus) toast('Talk to Jun any time to chase the convoy. It won\'t wait forever.', 4); }
function finale() {
  const p = met(), ally = Object.entries(p).filter(([, v]) => v === 'ally').map(([k]) => k);
  A.say('mara', 'Mara Voss', `She listens to everything without interrupting.<br><br>
    <i>"So. Hale offers air if we kneel. Rook offers freedom if we can fight. Venn offers… whatever comes after people. And we have forty souls and a scrubber."</i><br><br>
    <i>"You've seen them. Where should Greyhaven stand?"</i>`, [
    { label: 'With the Iron Order: air and guns', note: ally.includes('hale') ? 'Hale is open to it' : 'Hale may not want you', fn: () => end4('order') },
    { label: 'With the Ash Walkers: trade and freedom', note: ally.includes('rook') ? 'Rook is open to it' : 'Rook may not want you', fn: () => end4('wolves') },
    { label: 'With the Ascension: knowledge', note: 'Mara hesitates', fn: () => end4('ascension') },
    { label: 'Alone. Greyhaven owes nobody.', fn: () => end4('alone') }
  ]);
}
function end4(path) {
  S().path4 = path; A.flag('path_' + path);
  A.remember('mara', { order: 'sided with Hale', wolves: 'sided with Rook', ascension: 'sided with the Ascension', alone: 'kept Greyhaven independent' }[path], path === 'alone' ? 10 : path === 'ascension' ? -10 : 0);
  if (path === 'order') changeRep('order', 15); if (path === 'wolves') changeRep('wolves', 15);
  A.log({ order: 'Greyhaven stood with the Iron Order.', wolves: 'Greyhaven stood with the Ash Walkers.', ascension: 'Greyhaven opened its doors to the Ascension.', alone: 'Greyhaven chose to stand alone.' }[path]);
  const H = A.haven(), p = met(), shots = [];
  // the world moves, with or without you
  shots.push({ from: [-60, 30, 40], to: [-40, 18, 20], look: [0, 3, 0], dur: 5.5, cap: { order: 'Within a week, Iron Order trucks bring filters to Greyhaven. Soldiers stand at the gate. Not everyone likes it.', wolves: 'Ash Walker bikes start stopping at Greyhaven. Trade picks up, and so do the arguments.', ascension: 'A white van from the Glasshouse parks outside the walls. Its people ask polite questions and take careful notes.', alone: 'Greyhaven closes its gate and keeps counting its breaths. Nobody comes to help, and nobody gives orders.' }[path], small: 'THE WORLD MOVES' });
  if (p.hale === 'enemy' || path === 'wolves') shots.push({ from: [30, 40, -60], to: [10, 30, -40], look: [0, 0, 0], dur: 5, cap: 'At Station Kilo, Commander Hale moves soldiers toward the Great Air Plant. He means to own every breath in the valley.' });
  else shots.push({ from: [30, 40, -60], to: [10, 30, -40], look: [0, 0, 0], dur: 5, cap: 'Commander Hale\'s soldiers take the Great Air Plant without a shot. Every settlement will need his permission to breathe.' });
  if (A.has('annaAtGlasshouse')) shots.push({ from: [-20, 8, 30], to: [-10, 5, 16], look: [0, 1.5, 0], dur: 5, cap: S().toldElias ? 'Elias doesn\'t sleep. He sits at the gate facing north-west, toward the Glasshouse.' : 'Elias doesn\'t know yet where Anna is. You do.' });
  scene(H, shots, () => { G.banner?.('To be continued', 'END OF CHAPTER 4', 5); A.log('Chapter 4 ends. The four powers are moving.'); A.next('end4'); });
}

/* ---------- install into the engine ---------- */
export function installChapters(api) {
  A = api;
  Object.assign(A.CAST, CAST);
  const T = A.TALK, old = { elias: T.elias, mara: T.mara, jun: T.jun };
  const undecided = () => S().step === 'witnesses' && !['believedNell', 'believedDane', 'truthHospital', 'leftWitnesses'].some(k => S().flags[k]);
  T.elias = () => {
    const st = S().step;
    if (st === 'run') return () => A.say('elias', 'Elias', '<i>"Hospital\'s south-east, past the towers. Stay close, keep your filter fresh."</i>', [{ label: 'Move', fn: () => {} }]);
    if (undecided() && A.live.nell && A.live.dane) return () => eliasReacts();
    if (st === 'powers' && A.has('annaAtGlasshouse') && !S().toldElias && !S().keptFromElias) return () => A.say('elias', 'Elias', '<i>"You\'ve been to the Glasshouse. You\'ve got a look on your face."</i>', [
      { label: 'Tell him Anna is there', note: 'He may do something reckless', fn: () => { S().toldElias = true; A.remember('elias', 'told me where Anna is', 20); A.log('Told Elias that Anna is at the Glasshouse.'); A.say('elias', 'Elias', '<i>"Alive."</i> He sits down very slowly. <i>"Then nobody stops me from getting her back. Not Venn. Not Mara. Not you."</i>', [{ label: '…', fn: () => {} }]); } },
      { label: 'Keep it from him for now', note: 'Secrets have a way of coming out', fn: () => { S().keptFromElias = true; A.flag('keptAnnaSecret'); A.log('Kept from Elias that Anna is at the Glasshouse.'); A.say('elias', 'Elias', '<i>"Fine. Keep your secrets."</i> He doesn\'t believe you.', [{ label: 'Leave', fn: () => {} }]); } }]);
    return old.elias();
  };
  T.mara = () => {
    const st = S().step;
    if (st === 'council') return () => council();
    if (st === 'powers' && metCount() === 3) return () => finale();
    return old.mara();
  };
  T.jun = () => {
    const c = CV();
    if (c && c.stage < 3 && !c.focus) return () => A.say('jun', 'Jun', `<i>"Still nothing from Sol. The truck was on the farm road."</i>`, [{ label: 'Go after the convoy now', fn: () => { c.focus = true; A.setGoal(); } }, { label: 'Not yet', fn: () => {} }]);
    return old.jun();
  };
  T.nell = () => undecided() ? () => witnessScene() : null;
  T.dane = () => undecided() ? () => witnessScene() : null;
  T.rook = () => {
    const c = CV();
    if (c && c.stage === 2 && c.camp && !c.fight) return () => rookAtCamp();
    if (S().step === 'powers' && !met().rook) return () => meetRook();
    return null;
  };
  T.hale = () => S().step === 'powers' && !met().hale ? () => meetHale() : null;
  T.silas = () => S().step === 'powers' && !met().silas ? () => meetSilas() : null;
  T.sol = () => CV()?.stage === 2 && !CV().fight ? () => A.say('sol', 'Sol Brennan', '<i>"Talk to Rook. He\'s… not the worst of them."</i>', [{ label: 'OK', fn: () => {} }]) : null;

  Object.assign(A.STEPS, {
    // CHAPTER 3 — THE PRICE OF TRUST
    run: { goal: 'Go to St. Agnes Hospital with Elias.', target: () => HOS(),
      start() { S().ch = 3; G.banner?.('The Price of Trust', 'CHAPTER 3', 4); A.log('Left Greyhaven with Elias for St. Agnes Hospital.');
        const H = A.haven(); scene(H, [{ from: [-40, 4, -8], to: [-55, 6, -14], look: [-28, 1.6, 0], dur: 5, cap: 'Before dawn. Elias checks his filter twice and walks out without looking back.', small: 'GREYHAVEN' },
          { from: [-90, 22, -40], to: [-110, 26, -70], look: [-160, 6, -200], dur: 4.5, cap: 'St. Agnes is three hours away through the ruins. Anna took this road three months ago.' }]); },
      tick() { follow(); if (A.dist(A.P(), HOS()) < 60) return 'courtyard'; } },
    courtyard: { goal: 'The Burned have nested in the courtyard. Clear them out.', target: () => HOS(),
      start() { hospitalSetup(); const H = HOS();
        scene(H, [{ from: [-30, 20, 50], to: [-12, 8, 32], look: [0, 4, 0], dur: 6, cap: 'St. Agnes Hospital. The red cross is still on the wall. There is movement behind the windows.', small: 'ST. AGNES HOSPITAL' }],
          () => { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; spawnZombie(H.x + Math.sin(a) * 14, H.z + 12 + Math.cos(a) * 10, i % 3 ? 'walker' : 'runner', { state: 'chase' }); }
            spawnZombie(H.x + 22, H.z + 18, 'watcher'); S().ct = 0; }); },
      tick(dt) { follow(); S().ct = (S().ct || 0) + dt; const H = HOS(); const left = zombies.filter(z => z.alive && A.dist(z.pos, H) < 50).length; if (S().ct > 1 && (left <= 1 || S().ct > 150)) return 'search'; } },
    search: { goal: () => `Search the grounds for signs of Anna (${found()}/3 clues), then find who is hiding by the oxygen plant.`, target: () => { const H = HOS(), id = Object.keys(CLUES).find(k => !(S().clues || {})[k]); return id ? { x: H.x + CLUES[id].dx, z: H.z + CLUES[id].dz } : SHED(); },
      start() { hospitalSetup(); toast('Look around the courtyard. Someone is hiding by the oxygen plant.', 3.5); } },
    witnesses: { goal: 'Two survivors, two stories. Decide who to believe.', target: () => A.live.nell?.pos || SHED(),
      start() { witnessScene(); } },
    home3: { goal: 'Return to Greyhaven.', target: () => A.haven(),
      start() { const H = A.haven();
        if (A.has('nellGreyhaven') && A.live.nell) A.live.nell.home = { x: H.x - 18, z: H.z + 9 };
        if (A.has('daneGreyhaven') && A.live.dane) A.live.dane.home = { x: H.x - 14, z: H.z - 9 }; },
      tick() { follow(); if (A.dist(A.P(), A.haven()) < 45) return 'council'; } },
    // CHAPTER 4 — THE FOUR POWERS
    council: { goal: 'Mara has called a council. Find her.', target: () => A.live.mara?.pos,
      start() { S().ch = 4; const H = A.haven(); if (A.live.elias) A.live.elias.home = { x: H.x - 24, z: H.z - 1 };
        A.log('Chapter 3 ends. Back at Greyhaven.'); A.person('silas', GLASS().x + 2, GLASS().z + 10);
        const brought = [A.has('nellGreyhaven') && 'Nell', A.has('daneGreyhaven') && 'Dane'].filter(Boolean);
        scene(H, [   // the end of Chapter 3 and the start of Chapter 4
          { from: [-70, 6, 10], to: [-48, 4, 4], look: [-28, 1.5, 0], dur: 5.5, small: 'END OF CHAPTER 3',
            cap: A.has('tookRegulator') ? `You come back through the gate carrying St. Agnes's regulator${brought.length ? `, with ${brought.join(' and ')} behind you` : ''}. People stop what they're doing to watch.` : `You come back with nothing but what you saw${brought.length ? `, and with ${brought.join(' and ')}` : ''}. St. Agnes's lights are still on, for strangers.` },
          { from: [-10, 26, 40], to: [10, 20, 25], look: [0, 2, 0], dur: 5.5, small: 'CHAPTER 4: THE FOUR POWERS',
            cap: A.has('truthHospital') ? 'By morning everyone knows the name on that list. The Glasshouse. The Ascension. Elias hasn\'t slept.' : 'By morning the story of St. Agnes has changed three times in the telling. Mara calls a council.' }
        ], () => G.banner?.('The Four Powers', 'CHAPTER 4', 4)); } },
    powers: { goal: () => metCount() < 3 ? `Hear out the other powers (${metCount()}/3): Commander Hale at Station Kilo, Rook at the Overpass, Dr. Silas Venn at the Glasshouse.` : 'You\'ve heard them all. Report to Mara at Greyhaven.',
      target: () => { if (metCount() === 3) return A.live.mara?.pos; const p = A.P(), opts = [['hale', KILO()], ['rook', OVER()], ['silas', GLASS()]].filter(([k]) => !met()[k]); opts.sort((a, b) => A.dist(p, a[1]) - A.dist(p, b[1])); const id = opts[0][0]; return (id === 'silas' ? A.live.silas?.pos : FACTIONS[id === 'hale' ? 'order' : 'wolves'].npc?.pos) || opts[0][1]; },
      start() { A.person('silas', GLASS().x + 2, GLASS().z + 10); if (FACTIONS.order.npc?.alive) A.person('hale'); if (FACTIONS.wolves.npc?.alive) A.person('rook'); },
      tick() { const p = A.P();
        if (A.dist(p, KILO()) < 70) arrive('kilo', KILO(), 'Station Kilo. Searchlights and clean uniforms. They still raise a flag here every morning.', 'THE IRON ORDER');
        if (A.dist(p, OVER()) < 70) arrive('over', OVER(), 'The Overpass. The Ash Walkers live up on the broken road, with their bikes and their fires.', 'THE ASH WALKERS');
        if (A.dist(p, GLASS()) < 70) arrive('glass', GLASS(), 'The Glasshouse. White light behind sealed glass, and gardens growing in filtered air.', 'THE ASCENSION');
        // a power whose leader is dead or gone can't be met: count it as heard
        if (!FACTIONS.order.npc?.alive && !met().hale) met().hale = 'gone';
        if (!FACTIONS.wolves.npc?.alive && !met().rook) met().rook = 'gone'; } },
    end4: { goal: 'To be continued in Chapter 5: A Home of Your Own.', target: () => null }
  });
}
function follow() { const n = A.live.elias, p = A.P(); if (n && A.dist(n.pos, p) > 6) n.home = { x: p.x + 2.5, z: p.z + 2.5 }; }   // Elias sticks with you on the road

export function chaptersInit() {
  const s = S(); if (!s.step) return;
  const H = A.haven();
  if (['run', 'courtyard', 'search', 'witnesses', 'home3'].includes(s.step)) { A.person('elias', A.P().x + 2, A.P().z + 2); }
  if (['courtyard', 'search', 'witnesses'].includes(s.step)) hospitalSetup();
  if (s.step === 'witnesses') { const sh = SHED(); A.person('nell', sh.x - 2, sh.z + 4.5); A.person('dane', sh.x + 2.5, sh.z + 4.5); }
  if (s.ch >= 3 && !['run', 'courtyard', 'search', 'witnesses'].includes(s.step)) {
    if (A.has('nellGreyhaven')) A.person('nell', H.x - 18, H.z + 9);
    if (A.has('daneGreyhaven') && !A.has('gaveDane')) A.person('dane', H.x - 14, H.z - 9);
  }
  if (s.ch >= 4) A.person('silas', GLASS().x + 2, GLASS().z + 10);
  if (CV()?.stage === 2 && CV().camp) { CV().camp = false; }
  if (CV()) truckWreck(WRECK.x, WRECK.z);   // the wreck stays where it fell   // the camp is rebuilt when you come back
}
export function chaptersUpdate(dt) {
  if (sc) { sceneTick(dt); return true; }
  if (!S().step) return false;
  convoyTick();
  const c = CV();
  if (c?.fight && c.stage === 2 && camp.length && camp.every(n => !n.alive)) {
    c.fight = false; const inv = G.save.inv; inv.meds = (inv.meds || 0) + 3; inv.filter = (inv.filter || 0) + 2;
    A.remember('mara', 'fought to bring the convoy home', 15); A.remember('sol', 'cut me loose', 15);
    convoyEnd('fought', 'Fought Rook\'s guards and brought the convoy home. Rook will remember.');
    toast('The guards are down. Sol and the cargo are free: +3 medkits, +2 filters.', 4);
    if (A.live.sol) A.live.sol.home = { x: A.haven().x - 20, z: A.haven().z + 8 };
  }
  return false;
}
