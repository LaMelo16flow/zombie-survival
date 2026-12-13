import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { FACTIONS, changeRep, relation, spawnRaiders } from './factions.js';
import { spawnZombie, zombies } from './zombies.js';
import { addInteractable } from './interact.js';
import { heightAt, solidAt, topAt } from './world.js';
import { toast, showChoice } from './ui.js';
import { direct, release } from './acting.js';
import { addFire, addSmoke, addSpinner } from './props.js';
import { spawnNPC, removeNPC } from './npc.js';
import { vehicleModel } from './vehicles.js';
import { freeSpot } from './nav.js';
import { buildingAt } from './town.js';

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
// shots: [{ from:[x,y,z], to:[x,y,z], look:[x,y,z], dur, cap, small, at, enter(s), act(t, s, dt) }]; coordinates relative to
// `at` ({x,z}, or the shot's own `at`), y above the ground there. enter() runs when the shot starts, act() every frame of it:
// that's where people move (js/acting.js). opts.start(s) / opts.end(s) set up and clear the scene's extras; end() also runs
// on Skip, so it must leave the world as the scene would have.
export function scene(at, shots, done, opts = {}) {
  if (G.settings?.cinematic === false) { for (const s of shots) if (s.cap && s.log) A.log(s.cap); done?.(); return; }
  const y0 = heightAt(at.x, at.z);
  document.body.classList.add('cine', 'lb-pro');
  let el = document.getElementById('lb-cap'); if (!el) { el = document.createElement('div'); el.id = 'lb-cap'; document.body.appendChild(el); }
  let sk = document.getElementById('lb-skip'); if (!sk) { sk = document.createElement('button'); sk.id = 'lb-skip'; sk.className = 'small'; sk.textContent = 'Skip'; document.body.appendChild(sk); }
  sk.hidden = false; sk.onclick = () => { if (sc) { sc.skip = true; G.voice?.stopSeq(); } };
  sc = { at, y0, shots, i: -1, t: 0, done, el, hold: G.player.pos.clone(), fov0: G.camera.fov, opts, cast: new Set(), hp0: G.save.stats.hp, rot0: G.player.rot };
  G.camera.fov = 44; G.camera.updateProjectionMatrix();   // a longer lens for the film shots
  try { opts.start?.(sc); } catch (e) { console.error('scene start', e); }
}
// a directed actor in this scene: released (back to its own AI) when the scene ends
export const cue = (n, c) => { if (n && sc) { sc.cast.add(n); direct(n, c); } return n; };
function sceneTick(dt) {
  const s = sc; s.t += dt;
  if (s.i < 0 || s.t >= s.shots[s.i].dur || s.skip) {
    if (s.skip || s.i + 1 >= s.shots.length) {
      s.el.className = ''; document.getElementById('lb-skip').hidden = true; document.body.classList.remove('cine', 'lb-pro'); G.camera.fov = s.fov0; G.camera.updateProjectionMatrix(); sc = null;
      try { s.opts.end?.(s); } catch (e) { console.error('scene end', e); }
      for (const n of s.cast) release(n);
      G.playerAct = null; G.player.pos.copy(s.hold); G.player.rot = s.rot0;
      s.done?.(); return;
    }
    s.i++; s.t = 0; const sh = s.shots[s.i];
    s.el.innerHTML = sh.cap ? `${sh.small ? `<small>${sh.small}</small>` : ''}<span>${sh.cap}</span>` : ''; s.el.className = sh.cap ? 'on' : '';
    if (sh.small) G.music?.cue(/END OF|TO BE CONTINUED/i.test(sh.small) ? 'grief' : /CHAPTER/i.test(sh.small) ? 'theme' : null);   // the score only comes in at the turning points
    if (sh.cap && G.voice) { const want = sh; G.voice.say('lb_narrator', sh.cap); G.voice.lineLength('lb_narrator', sh.cap).then(d => { if (d) want.dur = Math.max(want.dur, d + 0.8); }); }   // the shot lasts as long as the narration
    s.sat = sh.at || s.at; s.sy0 = sh.at ? heightAt(sh.at.x, sh.at.z) : s.y0;
    try { sh.enter?.(s); } catch (e) { console.error('shot enter', e); }
  }
  const sh = s.shots[s.i], k = Math.min(1, s.t / sh.dur), e = k * k * (3 - 2 * k), to = sh.to || sh.from;
  try { sh.act?.(s.t, s, dt); } catch (e) { console.error('shot act', e); sh.act = null; }
  const v = i => sh.from[i] + (to[i] - sh.from[i]) * e;
  // a hand-held camera: slow, small drift (a few centimetres, a fraction of a degree), like someone filming on their shoulder
  const T = (s.tt = (s.tt || 0) + dt), hx = Math.sin(T * 0.9) * 0.025 + Math.sin(T * 2.3 + 1) * 0.012, hy = Math.sin(T * 1.3 + 2) * 0.02 + Math.sin(T * 3.1) * 0.008;
  G.camera.position.set(s.sat.x + v(0) + hx, s.sy0 + v(1) + hy, s.sat.z + v(2));
  const kp = sh.panAt ? Math.max(0, (k - sh.panAt) / (1 - sh.panAt)) : k, ep = kp * kp * (3 - 2 * kp);   // panAt: hold the first look that long
  const lk = sh.lookTo || sh.look, l = i => sh.look[i] + (lk[i] - sh.look[i]) * ep;   // lookTo: the camera pans while it moves
  G.camera.lookAt(s.sat.x + l(0) + hx * 0.4, s.sy0 + l(1) + Math.sin(T * 0.7) * 0.03, s.sat.z + l(2));
  G.player.pos.copy(s.hold);   // you only move when the scene moves you (s.hold)
  G.save.stats.hp = Math.max(G.save.stats.hp, s.hp0);   // and nothing hurts you while the camera tells the story
}

/* ---------- small set dressing ---------- */
const mats = {};
const M = c => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
function box(w, h, d, x, y, z, c, ry = 0, rz = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, heightAt(x, z) + y, z); m.rotation.set(0, ry, rz); m.castShadow = m.receiveShadow = true; G.scene.add(m); return m; }
function tanks(x, z, n = 3) { for (let i = 0; i < n; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.6, 10), M(i % 2 ? 0x3a6a4a : 0x2e5a40)); t.position.set(x + i * 0.7, heightAt(x, z) + 0.8, z); t.castShadow = true; G.scene.add(t); } }
// where to put a camera round a point you don't know in advance (the player's, out in the town): tries angles around a0
// at distance d and height h, and keeps the one with the clearest view of p from both ends of its move (a and a + span):
// nothing solid on the line, no house (walls or roof) in the way, and the camera not inside or over a building
export function clearAngle(p, d, h, a0 = 0, ty = 1.2, span = 0) {
  const py = heightAt(p.x, p.z) + ty;
  const score = a => { const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d, gy = heightAt(x, z), y = gy + h; let ok = 0;
    for (let k = 0; k <= 30; k++) { const t = k / 30, sx = x + (p.x - x) * t, sy = y + (py - y) * t, sz = z + (p.z - z) * t;
      if (!solidAt(sx, sy + 0.3, sz) && !(sy < heightAt(sx, sz) + 7 && buildingAt(sx, sz, 0.6))) ok++; }
    if (buildingAt(x, z, 1.2)) ok -= 25;
    for (let j = 0; j < 4; j++) if (topAt(x + Math.sin(j * 1.57) * 1.2, z + Math.cos(j * 1.57) * 1.2, y + 30) > gy + 0.4) ok -= 4;   // over a car or a wall
    return ok; };
  let best = a0, bs = -1e9;
  for (let i = 0; i < 20; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.31, sc = Math.min(score(a), score(a + span)) - i * 0.1; if (sc > bs) { bs = sc; best = a; } }
  return best;
}
// cut-scene extras: a crate to sit on, people who are only there for the shot, vehicles that drive in
export function seat(n) { const x = n.pos.x - Math.sin(n.rot) * 0.14, z = n.pos.z - Math.cos(n.rot) * 0.14; return box(0.5, 0.4, 0.5, x, 0.2, z, 0x6e5a3e, n.rot); }
function extra(x, z, o = {}) {
  const n = spawnNPC({ name: '', role: 'extra', hp: 60, x, z, ...o }); n.mode = 'stay';
  if (o.scale) n.mesh.scale.setScalar(o.scale);
  return direct(n, o.cue || {});
}
const ease = k => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 2.2);   // arrives and slows to a stop
function rig(type, color, back) { const g = vehicleModel(type, color, back); G.scene.add(g); return g; }
function roll(g, a, b, k, dt) {   // put a vehicle k (0..1, eased) of the way from a to b, wheels turning
  const e = ease(k), x = a[0] + (b[0] - a[0]) * e, z = a[1] + (b[1] - a[1]) * e, d = Math.hypot(x - g.position.x, z - g.position.z);
  g.position.set(x, heightAt(x, z), z); g.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (const w of g.userData.wheels || []) w.rotation.x += d / 0.42;
  return d / Math.max(dt, 1e-3);
}
function bike(color) {   // a dirt bike: two wheels, a frame, a tank and bars
  const g = new THREE.Group(), m = M(color), dark = M(0x1c1c1e), w = [];
  for (const z of [0.62, -0.62]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.08, 6, 14), dark); t.rotation.y = Math.PI / 2; t.position.set(0, 0.38, z); g.add(t); w.push(t); }
  const fr = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 1.0), m); fr.position.set(0, 0.62, 0); g.add(fr);
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.45), m); tank.position.set(0, 0.82, 0.22); g.add(tank);
  const st = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.5), dark); st.position.set(0, 0.8, -0.25); g.add(st);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.05), dark); bar.position.set(0, 1.02, 0.5); g.add(bar);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.wheels = w; G.scene.add(g); return g;
}
// the open hand in a circle: the Ash Walkers' mark, sprayed red
function walkerMark() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.strokeStyle = x.fillStyle = 'rgba(178,30,26,0.92)'; x.lineWidth = 9; x.lineCap = 'round';
  x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.ellipse(64, 78, 19, 22, 0, 0, Math.PI * 2); x.fill();
  for (const [dx, h, a] of [[-15, 30, -0.25], [-5, 38, -0.08], [6, 38, 0.06], [16, 31, 0.22]]) { x.save(); x.translate(64 + dx, 66); x.rotate(a); x.fillRect(-4, -h, 8, h); x.restore(); }
  x.save(); x.translate(44, 82); x.rotate(-0.9); x.fillRect(-4, -26, 8, 26); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}
let wreckBuilt = false;
function truckWreck(x, z) {   // Greyhaven's convoy truck, on its side
  if (wreckBuilt) return; wreckBuilt = true;
  // the truck itself (the same model as the trucks you can drive), on its side in the ditch; an upturned wheel still turning
  const g = vehicleModel('truck', 0x5d6b47, { h: 1.15, len: 3.0, color: 0x7a7868 });
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), walkerMark()); mark.rotation.set(-Math.PI / 2, -Math.PI / 2, 0, 'YXZ'); mark.position.set(0, 1.94, 0.8); g.add(mark);   // sprayed on the cab roof (upright once the truck lies on its side)
  g.position.set(x, heightAt(x, z) + 1.05, z); g.rotation.set(0, 0.4, Math.PI / 2 - 0.05); G.scene.add(g);
  addSpinner(g.userData.wheels[3], 'x', 0.7);
  for (let i = 0; i < 4; i++) box(0.9, 0.6, 0.9, x - 3 + i * 1.3, 0.3, z - 3 + (i % 2), 0x6e5a3e, i);   // emptied crates
  addSmoke(x, heightAt(x, z) + 2.2, z + 2.2, 0.3);   // the engine still smoulders
  // drag marks in the ash, going west to the Walkers' camp: two dark furrows that follow the ground
  const dx = PEN.x - x, dz = PEN.z - z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
  for (let i = 0; i < 34; i++) for (const side of [-0.45, 0.45]) {
    const d = 2.5 + i * 1.2, w = Math.sin(i * 0.5) * 0.45 + Math.sin(i * 1.7) * 0.08, px = x + ux * d - uz * (side + w), pz = z + uz * d + ux * (side + w);
    const h1 = heightAt(px - ux * 0.95, pz - uz * 0.95), h2 = heightAt(px + ux * 0.95, pz + uz * 0.95);
    const m = box(0.2, 0.03, 1.95, px, 0.04, pz, 0x3b3129); m.rotation.set(-Math.atan2(h2 - h1, 1.9), Math.atan2(ux, uz), 0, 'YXZ'); m.position.y = (h1 + h2) / 2 + 0.04; m.castShadow = false;
  }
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
      { from: [14, 9, -14], to: [6, 4, -8], look: [0, 1, 0], dur: 5, cap: 'The truck\'s on its side in the ditch. The crates are empty.', small: 'THE FARM ROAD' },
      { from: [-6.0, 1.5, 5.0], to: [-7.3, 1.9, 5.5], look: [-1.5, 1.15, 1.5], lookTo: [-20, 0.3, -24], panAt: 0.4, dur: 5, cap: 'Drag marks in the ash, going west. An open hand in a circle, sprayed on the cab. Ash Walkers.' }
    ], () => { A.log('Found the convoy truck wrecked on the farm road. The Ash Walkers took the cargo.'); toast('Follow the drag marks west.', 3); });
  }
  if (c.stage === 2 && !c.camp && A.dist(p, PEN) < 45) {
    c.camp = true; setupCamp();
    const p = PEN, at = (dx, dz) => [p.x + dx, p.z + dz], g = camp.find(n => n.alive);
    scene(PEN, [{ from: [17, 4.5, 15], to: [9.5, 2.0, 10.5], look: [2.5, 0.9, 3.2], dur: 6, cap: 'Tarps and scrap. Kids coughing by a fire. The crates are here, under guard. So is Rook.',
      enter: () => { if (g) { g.pos.set(p.x - 3, heightAt(p.x - 3, p.z - 1.6), p.z - 1.6); cue(g, { to: at(1.5, -1.6), speed: 1.3 }); }
        for (const n of camp) if (n !== g) cue(n, { face: at(10, 9) });
        const r = A.live.rook; if (r) { r.pos.set(p.x - 1, heightAt(p.x - 1, p.z), p.z); cue(r, { to: at(2.5, 2.5), speed: 1.2, face: at(10, 9), cross: true }); } },
      act: t => { if (g?.cine?.arrived) cue(g, { to: g.pos.x > p.x ? at(-3, -1.6) : at(1.5, -1.6) }); } }]);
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
  box(6, 0.06, 4, p.x - 6, 2.4, p.z + 2, 0x7a7462, 0, 0.12); for (const [ox, oz] of [[-2.8, -1.8], [2.8, -1.8], [-2.8, 1.8], [2.8, 1.8]]) box(0.1, 2.4 + ox * 0.04, 0.1, p.x - 6 + ox, 1.2, p.z + 2 + oz, 0x4a3a2a);   // a tarp roof on poles
  if (FACTIONS.wolves.npc?.alive) A.person('rook', p.x, p.z + 1);
  A.person('sol', p.x + 4, p.z + 3);
  camp = relation('wolves') === 'gone' ? [] : spawnRaiders('wolves', p.x - 3, p.z - 6, 4);
  for (const n of camp) { n.home = { x: n.pos.x, z: n.pos.z }; n.mode = 'stay'; }
  if (!campFire) { campFire = true; const fx = p.x + 5, fz = p.z + 6; addFire(fx, heightAt(fx, fz), fz, 0.8); addSmoke(fx, heightAt(fx, fz) + 0.8, fz, 0.45);
    // kids by the fire, wrapped up, two of them coughing (they never stop: there's no clean air here)
    for (const [a, c] of [[0.4, true], [1.9, false], [3.6, true]]) { const kx = fx + Math.sin(a) * 1.5, kz = fz + Math.cos(a) * 1.5;
      extra(kx, kz, { faction: null, age: 'young', scale: 0.64, cue: { sit: true, cough: c, face: [fx, fz] } }).rot = Math.atan2(fx - kx, fz - kz); } }
}
let campFire = false;
function convoyEnd(outcome, text) {
  const c = CV(); c.stage = 3; c.focus = false; c.outcome = outcome; A.flag('convoy_' + outcome); A.log(text); A.setGoal();
  if (FACTIONS.wolves.npc) A.live.rook && (A.live.rook.home = { x: OVER().x, z: OVER().z - 4 });
}
function rookAtCamp() {
  const fed = (G.save.inv.food || 0) >= 5 && (G.save.inv.water || 0) >= 5, inv = G.save.inv;
  A.say('rook', 'Rook', `Lean, scarred, smiling like he already knows how this ends.<br><br>
    <i>"Greyhaven\'s errand runner. Before you start shooting, look at the fire. Eleven kids. Two with ash lung. Mara\'s truck had their medicine. So?"</i><br><br>
    Sol, the driver, tied to a post behind him: <i>"They didn\'t hurt us. Just took it."</i>`, [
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
      A.say('rook', 'Rook', '<i>"A trade. Look at us. Civilised."</i> The crates are yours.', [{ label: 'Load up', fn: () => { if (A.live.sol) A.live.sol.home = { x: A.haven().x - 20, z: A.haven().z + 8 }; } }]); } },
    { label: 'Let them keep it', note: 'Rook will owe you. Mara won\'t like it', fn: () => {
      changeRep('wolves', 25); A.remember('rook', 'let my people keep the medicine', 25); A.remember('mara', 'gave the convoy away', -10); A.flag('solJoinedWalkers');
      convoyEnd('gave', 'Let the Ash Walkers keep the convoy for their sick children. Sol stayed with them.');
      A.say('rook', 'Rook', '<i>"You actually mean it."</i> For a second he doesn\'t smile. <i>"Then I owe you. We pay our debts."</i><br><br>Sol shrugs: <i>"They need a medic. I\'m staying."</i>', [{ label: 'Leave', fn: () => {} }]); } },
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
    <i>"I nursed here. Six weeks ago the Iron Order came and took people. Healthy people, I checked them myself. A girl in a red scarf fought back. They bagged her."</i>`,
    [{ label: 'Hear the other one', fn: () => A.say('dane', 'Dane Mercer', `Order fatigues with the patches cut off. He keeps his hands where you can see them.<br><br>
      <i>"Corporal. Was. Those people were coughing ash. We quarantined them so the rest could live. Ask Nell who locked the east wing."</i>`,
      [{ label: 'Look at Elias', fn: eliasReacts }]) }]);
}
function eliasReacts() {
  const scarf = A.has('foundScarf');
  A.say('elias', 'Elias', scarf ? '<i>"A red scarf."</i> His knuckles are white on the machete. <i>"Healthy. Sick. One of them\'s lying about my sister."</i>'
    : '<i>"Anna wore a red scarf. Always."</i> He looks from one to the other. <i>"So who\'s lying?"</i>', [
    { label: 'Believe Nell: the Order takes people', note: 'Elias will want to go after them', fn: () => { A.flag('believedNell'); A.remember('elias', 'believed the Order took Anna', 10); A.remember('nell', 'believed me', 15); A.remember('dane', 'called me a liar', -15);
      changeRep('order', -10); A.log('At St. Agnes, believed Nell: the Iron Order takes healthy people.'); A.say('dane', 'Dane Mercer', '<i>"Then you\'ll find out at Kilo."</i> He walks off into the ash alone.', [{ label: 'Let him go', fn: () => { A.flag('daneLeft'); goneSoon('dane'); nellJoins(); } }]); } },
    { label: 'Believe Dane: they were turning', note: 'Elias won\'t like it', fn: () => { A.flag('believedDane'); A.remember('elias', 'took the soldier\'s side over Anna', -15); A.remember('dane', 'believed me', 15); A.remember('nell', 'called me a liar', -15);
      changeRep('order', 10); A.log('At St. Agnes, believed Dane: the people taken were exposed.'); A.say('nell', 'Nell Hargrove', '<i>"Hope you never cough near those people."</i> She disappears into the hospital.', [{ label: 'Let her go', fn: () => { A.flag('nellLeft'); goneSoon('nell'); daneJoins(); } }]); } },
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
  const sh = { from: [40, 18, 40], to: [18, 6, 18], look: [0, 2, 0], dur: 6, cap, small }, xs = [];
  const P = (dx, dz) => [at.x + dx, at.z + dz];
  if (id === 'kilo') {   // the morning flag goes up while a squad marches across the yard
    const flag = G.campFlags?.order, fy = flag?.position.y;
    sh.enter = () => { for (let i = 0; i < 6; i++) xs.push(extra(at.x - 14 + (i % 2) * 1.3, at.z + 6 - Math.floor(i / 2) * 1.6, { faction: 'order', weapon: 'rifle', cue: { to: P(12 + (i % 2) * 1.3, 6 - Math.floor(i / 2) * 1.6), speed: 1.6 } })); };
    sh.act = t => { if (flag) flag.position.y = fy - 6.5 * (1 - Math.min(1, t / 5)); };
    sh.end = () => { if (flag) flag.position.y = fy; };
  } else if (id === 'over') {   // Walkers up on the broken road: a lookout pacing, two sitting at the edge
    sh.enter = () => { for (const [dx, dz, c] of [[-4, 2, { sit: true, face: P(30, 30) }], [-2.6, 2.6, { sit: true, talk: true, face: P(30, 30) }], [3, -2, { to: P(9, 4), speed: 1.3 }]]) xs.push(extra(at.x + dx, at.z + dz, { faction: 'wolves', cue: c })); };
    sh.act = () => { const w = xs[2]; if (w?.cine?.arrived) cue(w, { to: w.pos.x > at.x + 6 ? P(3, -2) : P(9, 4) }); };
  } else if (id === 'glass') {   // people in white walking between the greenhouses, slowly
    sh.enter = () => { for (const [a, b] of [[[-8, 4], [6, 6]], [[5, -6], [-6, -3]], [[-2, 9], [-2, -4]]]) xs.push(extra(at.x + a[0], at.z + a[1], { faction: null, shirt: 0xe8e6e0, outfit: 'coat', cue: { to: P(b[0], b[1]), speed: 1.0 } })); };
  }
  scene(at, [sh], null, { end: () => { sh.end?.(); for (const n of xs) removeNPC(n); } }); }
function meetHale() {
  const n = A.person('hale'); const nell = A.has('nellGreyhaven'), dane = A.has('daneGreyhaven');
  A.say('hale', 'Commander Viktor Hale', `Grey hair cut to the scalp, a pressed uniform in a world of rags. He doesn't offer a hand.<br><br>
    <i>"Greyhaven sends a stranger. You were at St. Agnes."</i> ${A.has('believedNell') ? 'His eyes go cold. <i>"I hear you call my people kidnappers."</i>' : A.has('believedDane') ? '<i>"Corporal Mercer says you listened. Rare."</i>' : ''}<br><br>
    <i>"My offer. We run Kilo and the Great Air Plant. Accept our law and you get air and protection. Refuse, and you're on your own."</i>`, [
    { label: '"Greyhaven could work with you."', note: 'The Order grows closer', fn: () => { met().hale = 'ally'; changeRep('order', 20); A.remember('hale', 'offered to work with the Order', 15); A.log('Told Commander Hale that Greyhaven could work with the Iron Order.'); afterMeet('hale', '<i>"Good. We\'ll talk again. On my terms."</i>'); } },
    { label: '"Greyhaven stays free."', note: 'Neutral, for now', fn: () => { met().hale = 'neutral'; A.remember('hale', 'refused the Order\'s law, politely', 0); A.log('Told Commander Hale that Greyhaven stays independent.'); afterMeet('hale', '<i>"Free. Until your air runs out."</i>'); } },
    { label: '"You took people from St. Agnes."', note: 'He will not like this', fn: () => { met().hale = 'enemy'; changeRep('order', -20); A.remember('hale', 'accused me to my face', -20); A.log('Accused Commander Hale of taking people from St. Agnes.');
      afterMeet('hale', `<i>"I took the dying away before they killed the rest."</i> A pause. <i>"The rest went where they were useful. Get off my station."</i>${dane ? '<br><br>Behind you, Dane flinches.' : ''}`); } },
    ...(nell || dane ? [{ label: `Offer to hand over ${dane ? 'Dane, the deserter' : 'Nell, his accuser'}`, note: 'Buys his favour. Someone pays for it', fn: () => { met().hale = 'ally'; changeRep('order', 30); A.flag(dane ? 'gaveDane' : 'gaveNell'); A.remember(dane ? 'dane' : 'nell', 'sold me to the Iron Order', -50); A.remember('elias', 'sold out a survivor to Hale', -15);
      A.log(`Handed ${dane ? 'Dane Mercer' : 'Nell Hargrove'} over to Commander Hale.`); afterMeet('hale', '<i>"Practical. We\'ll remember."</i>'); } }] : [])
  ]);
}
function meetRook() {
  const cv = CV()?.outcome;
  const memo = { split: '<i>"You split it fair. Told you I\'d remember."</i>', paid: '<i>"The trader! Come in."</i>', gave: '<i>"My creditor. Sit, sit."</i>', stolen: '<i>"The thief. You\'ve got nerve."</i>', ignored: '<i>"Greyhaven didn\'t even come for its own truck. Says a lot."</i>' }[cv] || '';
  A.person('rook');
  A.say('rook', 'Rook', `${memo}<br><br><i>"Mara wants the old world back. Hale wants to own what's left. Me? No walls, no ration cards. We take what we need and look after our own."</i>`, [
    { label: '"Greyhaven would trade with you."', fn: () => { met().rook = 'ally'; changeRep('wolves', 15); A.remember('rook', 'offered Greyhaven\'s trade', 10); A.log('Offered Rook trade between Greyhaven and the Ash Walkers.'); afterMeet('rook', '<i>"Trade. The only honest thing left."</i>'); } },
    { label: '"Stay away from Greyhaven."', fn: () => { met().rook = 'enemy'; changeRep('wolves', -15); A.remember('rook', 'warned me off', -10); A.log('Warned Rook to stay away from Greyhaven.'); afterMeet('rook', '<i>"Careful. Walls burn."</i>'); } },
    { label: '"What do you know about the Glasshouse?"', fn: () => { met().rook = 'neutral'; A.flag('rookOnGlass'); A.log('Rook says the Ascension pays scavengers for Burned bodies.'); afterMeet('rook', '<i>"The Ascension pay clean air for Burned. Alive, if you can. I stopped selling. Even I\'ve got a line."</i>'); } }
  ]);
}
function meetSilas() {
  A.person('silas', GLASS().x + 2, GLASS().z + 10);
  const anna = A.has('truthHospital');
  A.say('silas', 'Dr. Silas Venn', `A white coat, kept impossibly clean. He talks the way a surgeon cuts.<br><br>
    <i>"Greyhaven's envoy. Welcome. I'll save us time. That ash was made in a factory. Somebody built this, and it broke."</i><br><br>
    <i>"The others want to go back. We\'d rather see what\'s next. Some of the Burned still remember things. We call them Remnants."</i>`, [
    ...(anna ? [{ label: '"Anna. From St. Agnes. Where is she?"', note: 'He knows the name', fn: () => { met().silas = 'neutral'; A.flag('annaAtGlasshouse'); A.log('Silas Venn admitted Anna is at the Glasshouse, in an "exposure study".');
      afterMeet('silas', '<i>"Anna volunteered. She\'s doing remarkably well. You\'ll see her when you\'re ready. Not before."</i>'); } }] : []),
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
    Mara: <i>"There's four of us left in this valley. The Order, the Walkers, the Ascension, and us. They're all moving, and they don't know what to make of you yet. Go and hear them out."</i><br><br>
    Jun bursts in: <i>"Sol's truck is late. Medicine and tanks from Kerr Farm. Nothing on the radio since dawn."</i>`, [
    { label: 'Go after the convoy first', note: 'The Missing Convoy', fn: () => { startConvoy(true); A.next('powers'); } },
    { label: 'The convoy can wait. The powers first.', note: 'It may not wait for you', fn: () => { startConvoy(false); A.next('powers'); } }
  ]);
}
function startConvoy(focus) { if (CV()) return; S().convoy = { stage: 1, until: day() + 2, focus }; truckWreck(WRECK.x, WRECK.z); A.log('Sol\'s convoy went missing on the farm road.'); if (!focus) toast('Talk to Jun any time to chase the convoy. It won\'t wait forever.', 4); }
function finale() {
  const p = met(), ally = Object.entries(p).filter(([, v]) => v === 'ally').map(([k]) => k);
  A.say('mara', 'Mara Voss', `She listens to everything without interrupting.<br><br>
    <i>"So. Hale gives us air if we kneel. Rook gives us nothing and calls it freedom. And Venn, I don't even know what Venn wants. We've got forty people and a scrubber."</i><br><br>
    <i>"You've met them. Where do we stand?"</i>`, [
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
  const xs = [], gs = [], at = (dx, dz) => [H.x + dx, H.z + dz], gz = H.r * 0.9, gate = at(0, gz);   // Greyhaven's gate is on its south side (+z)
  const arrivals = {   // shot 1: who comes to the gate now
    order: () => { const t = rig('truck', 0x4a5040, { h: 1.2, len: 2.9, color: 0x5a5e48 }); gs.push({ g: t, a: at(16, gz + 75), b: at(-3, gz + 11), dur: 4.8 });
      for (const dx of [-5.5, 5.5]) xs.push(extra(H.x + dx, H.z + gz + 3, { faction: 'order', weapon: 'rifle', cue: { face: at(dx, gz + 40) } }));
      const t2 = A.live.ted; if (t2) { t2.pos.set(H.x + 3.2, heightAt(H.x + 3.2, H.z + gz - 2), H.z + gz - 2); cue(t2, { face: [H.x + 5.5, H.z + gz + 3], talk: true, mood: 'angry' }); } },
    wolves: () => { for (let i = 0; i < 3; i++) { const b = bike([0x2a2622, 0x5a2a20, 0x3a3a34][i]); b.position.set(H.x + 20, -50, H.z + gz + 80); gs.push({ g: b, a: at(14 + i * 5, gz + 70 + i * 6), b: at(-5 + i * 3, gz + 9 + i * 2.2), dur: 4 + i * 0.4,
        rider: extra(H.x + 14, H.z + gz + 70, { faction: 'wolves', cue: { sit: true, y: -50 } }) }); } },
    ascension: () => { const v = rig('truck', 0xe8e6e0, { h: 1.5, len: 3.2, color: 0xf2f0ea }); gs.push({ g: v, a: at(16, gz + 75), b: at(-4, gz + 12), dur: 4.6,
        then: () => xs.push(extra(H.x - 2, H.z + gz + 9, { faction: null, shirt: 0xe8e6e0, outfit: 'coat', cue: { to: at(-0.5, gz + 2.5), speed: 1.1 } })) });
      const m = A.live.mara; if (m) { m.pos.set(H.x + 1, heightAt(H.x + 1, H.z + gz - 3), H.z + gz - 3); cue(m, { face: at(-3, gz + 10), cross: true }); } },
    alone: () => { G.shutGate?.('haven', 9); const m = A.live.mara; if (m) { m.pos.set(H.x, heightAt(H.x, H.z + gz - 5), H.z + gz - 5); cue(m, { face: gate, cross: true }); } }
  };
  const drive = (t, s, dt) => { for (const v of gs) { if (v.done) continue; const k = t / v.dur; roll(v.g, v.a, v.b, k, dt);
    if (v.rider) { v.rider.pos.set(v.g.position.x, v.g.position.y, v.g.position.z); v.rider.rot = v.g.rotation.y; v.rider.cine.y = v.g.position.y + 0.38; }
    if (k >= 1) { v.done = true; v.then?.(); } } };
  shots.push({ act: drive, from: [-34, 14, gz + 30], to: [-24, 9, gz + 22], look: [0, 2, gz + 4], dur: 5.5, cap: { order: 'A week later, Order trucks bring filters. Soldiers stand at the gate. Not everyone\'s happy.', wolves: 'Walker bikes start stopping by. More trade. More arguments.', ascension: 'A white van from the Glasshouse parks outside. Polite questions. Careful notes.', alone: 'Greyhaven shuts its gate and counts its breaths. Nobody helps. Nobody gives orders.' }[path], small: 'THE WORLD MOVES' });
  const K = KILO(), sq = [], squad = () => { for (let i = 0; i < 8; i++) sq.push(extra(K.x - 2 + (i % 2) * 1.4, K.z + 4 - Math.floor(i / 2) * 1.7, { faction: 'order', weapon: 'rifle', cue: { face: Math.PI / 4 } })); xs.push(...sq); };
  const kilo = { at: K, enter: () => sq.forEach((n, i) => cue(n, { to: [K.x + 24 + (i % 2) * 1.4, K.z + 22 - Math.floor(i / 2) * 1.7], speed: 2.2 })), from: [34, 22, -4], to: [26, 14, 10], look: [8, 1.5, 12], dur: 5 };   // a column marching out
  if (p.hale === 'enemy' || path === 'wolves') shots.push({ ...kilo, cap: 'At Station Kilo, Hale\'s soldiers are moving on the Great Air Plant.' });
  else shots.push({ ...kilo, cap: 'Hale takes the Great Air Plant without firing a shot. Now everyone breathes on his say.' });
  if (A.has('annaAtGlasshouse')) { const Gl = GLASS(), look = Math.atan2(Gl.x - H.x, Gl.z - H.z), e = A.live.elias;   // Elias on a crate just inside the gate, facing the Glasshouse
    const cx = 1.5 + Math.sin(look + 1.05) * 3.6, cz = gz - 4 + Math.cos(look + 1.05) * 3.6;   // three-quarters on: he looks past the camera, out of the gate
    shots.push({ from: [cx, 1.5, cz], to: [cx - 0.3, 1.4, cz - 0.7], look: [1.5, 1.05, gz - 4], dur: 5,
      cap: S().toldElias ? 'Elias doesn\'t sleep. He sits at the gate, looking toward the Glasshouse.' : 'Elias doesn\'t know yet where Anna is. You do.',
      enter: s => { G.shutGate?.('haven', 0); if (!e) return; e.pos.set(H.x + 1.5, heightAt(H.x + 1.5, H.z + gz - 4), H.z + gz - 4); e.rot = look; cue(e, { to: null, face: look, sit: true }); s.seat = seat(e); } }); }
  scene(H, shots, () => { G.banner?.('To be continued', 'END OF CHAPTER 4', 5); A.log('Chapter 4 ends. The four powers are moving.'); A.next('end4'); },
    { start: () => { arrivals[path]?.(); squad(); }, end: s => { s.seat?.removeFromParent(); for (const n of xs) removeNPC(n); for (const v of gs) { v.g.removeFromParent(); if (v.rider) removeNPC(v.rider); } } });
}

/* ---------- install into the engine ---------- */
export function installChapters(api) {
  G.lbScenes = { end4, startConvoy, chaptersInit };   // for tools/cinefilm.mjs (films the cut-scenes)
  A = api;
  Object.assign(A.CAST, CAST);
  const T = A.TALK, old = { elias: T.elias, mara: T.mara, jun: T.jun };
  const undecided = () => S().step === 'witnesses' && !['believedNell', 'believedDane', 'truthHospital', 'leftWitnesses'].some(k => S().flags[k]);
  T.elias = () => {
    const st = S().step;
    if (st === 'run') return () => A.say('elias', 'Elias', '<i>"Hospital\'s south-east. Stay close."</i>', [{ label: 'Move', fn: () => {} }]);
    if (undecided() && A.live.nell && A.live.dane) return () => eliasReacts();
    if (st === 'powers' && A.has('annaAtGlasshouse') && !S().toldElias && !S().keptFromElias) return () => A.say('elias', 'Elias', '<i>"You went to the Glasshouse. I can see it on you."</i>', [
      { label: 'Tell him Anna is there', note: 'He may do something reckless', fn: () => { S().toldElias = true; A.remember('elias', 'told me where Anna is', 20); A.log('Told Elias that Anna is at the Glasshouse.'); A.say('elias', 'Elias', '<i>"Alive."</i> He sits down very slowly. <i>"Then I\'m getting her back. Nobody\'s stopping me. Not even you."</i>', [{ label: '…', fn: () => {} }]); } },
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
    if (c && c.stage < 3 && !c.focus) return () => A.say('jun', 'Jun', `<i>"Still nothing from Sol. He was on the farm road."</i>`, [{ label: 'Go after the convoy now', fn: () => { c.focus = true; A.setGoal(); } }, { label: 'Not yet', fn: () => {} }]);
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
  T.sol = () => CV()?.stage === 2 && !CV().fight ? () => A.say('sol', 'Sol Brennan', '<i>"Talk to Rook. He\'s not the worst."</i>', [{ label: 'OK', fn: () => {} }]) : null;

  Object.assign(A.STEPS, {
    // CHAPTER 3 — THE PRICE OF TRUST
    run: { goal: 'Go to St. Agnes Hospital with Elias.', target: () => HOS(),
      start() { S().ch = 3; G.banner?.('The Price of Trust', 'CHAPTER 3', 4); A.log('Left Greyhaven with Elias for St. Agnes Hospital.');
        const H = A.haven(), gz = H.r * 0.9, e = A.live.elias, at = (dx, dz) => [H.x + dx, H.z + dz], pulse = (t, a) => Math.max(0, Math.sin(Math.min(1, Math.max(0, (t - a) / 1.1)) * Math.PI));
        // the gate is on the south side (+z): he checks his mask just inside it and walks out; then the two of you on the road
        scene(H, [{ from: [4.5, 2.0, gz + 13], to: [3.5, 1.8, gz + 10], look: [0.5, 1.5, gz - 4], dur: 5, cap: 'Before dawn. Elias checks his filter twice and walks out.', small: 'GREYHAVEN',
            enter: () => { if (!e) return; e.pos.set(H.x + 0.5, heightAt(H.x + 0.5, H.z + gz - 3.5), H.z + gz - 3.5); e.rot = 0; cue(e, { to: null, face: 0 }); },
            act: t => { if (!e?.cine) return; e.cine.mask = pulse(t, 0.2) + pulse(t, 1.4) * 0.9; if (t > 2.6 && !e.cine.walking) cue(e, { walking: true, to: at(1, gz + 14), speed: 2.0 }); } },
          { from: [1.5, 2.3, gz + 1], to: [1.2, 2.6, gz + 3], look: [0.5, 1.4, gz + 22], dur: 4.5, cap: 'St. Agnes is three hours through the ruins. Anna took this road.',
            enter: s => { if (e) { e.pos.set(H.x + 1.2, heightAt(H.x + 1.2, H.z + gz + 8), H.z + gz + 8); cue(e, { mask: 0, to: at(2.5, gz + 34), speed: 1.7 }); }
              G.player.rot = 0; G.playerAct = { speed: 0.21 }; s.walk0 = gz + 6; },
            act: (t, s) => { const z = H.z + s.walk0 + t * 1.7, x = H.x - 1.2; s.hold.set(x, heightAt(x, z), z); } }],
          null, { end: () => { if (e) { const f = freeSpot(A.P().x + 2.5, A.P().z + 1.5, 6, 0.6); e.pos.set(f.x, heightAt(f.x, f.z), f.z); } } }); },
      tick() { follow(); if (A.dist(A.P(), HOS()) < 60) return 'courtyard'; } },
    courtyard: { goal: 'The Burned have nested in the courtyard. Clear them out.', target: () => HOS(),
      start() { hospitalSetup(); const H = HOS(); let nest = null;
        // the Burned are already there when the camera finds them: shambling round the courtyard, one up by the doors
        const spawn = () => { nest = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; nest.push(spawnZombie(H.x + Math.sin(a) * 14, H.z + 12 + Math.cos(a) * 10, i % 3 ? 'walker' : 'runner')); }
          spawnZombie(H.x + 22, H.z + 18, 'watcher'); };
        scene(H, [{ from: [-30, 20, 50], to: [-12, 8, 32], look: [0, 4, 0], dur: 6, cap: 'St. Agnes. The red cross is still on the wall. Something moves behind the windows.', small: 'ST. AGNES HOSPITAL' }],
          () => { if (!nest) spawn(); for (const z of nest) if (z?.alive) z.state = 'chase'; S().ct = 0; }, { start: spawn }); },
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
        const at = (dx, dz) => [H.x + dx, H.z + dz], put = (n, dx, dz) => { if (n) n.pos.set(H.x + dx, heightAt(H.x + dx, H.z + dz), H.z + dz); return n; }, L = A.live;
        const walkers = [[L.elias, -1.8, 1.4], [brought.includes('Nell') && L.nell, 1.6, 2.6], [brought.includes('Dane') && L.dane, -0.4, 4.2]].filter(w => w[0]);
        const gz = H.r * 0.9, watchers = [[L.mara, -4.5, gz - 11], [L.ted, 5, gz - 12], [L.imani, -1.5, gz - 16], [L.jun, 7, gz - 8]].filter(w => w[0]);
        scene(H, [   // the end of Chapter 3 and the start of Chapter 4
          { from: [3.5, 3.2, gz - 19], to: [2.5, 2.6, gz - 15], look: [0.3, 1.5, gz + 2], dur: 5.5, small: 'END OF CHAPTER 3',
            enter: s => { s.hold.set(H.x + 0.3, heightAt(H.x + 0.3, H.z + gz + 10), H.z + gz + 10); G.player.rot = Math.PI; G.playerAct = { speed: 0.31 };
              for (const [n, dx, dz] of walkers) { put(n, 0.3 + dx, gz + 11.5 + dz); cue(n, { to: at(0.3 + dx, gz - 3 + dz), speed: 2.5 }); }
              for (const [n, dx, dz] of watchers) { put(n, dx, dz); cue(n, { face: [n.pos.x + 3, n.pos.z - 3] }); } },
            act: (t, s, dt) => { const k = Math.min(1, t / 5.5), z = H.z + gz + 10 - 14 * k; s.hold.set(H.x + 0.3, heightAt(H.x + 0.3, z), z); if (k >= 1) G.playerAct = { speed: 0 };
              watchers.forEach(([n, dx, dz], i) => { if (t > 0.6 + i * 0.45 && !n.cine.turned) cue(n, { turned: true, to: [n.pos.x + (s.hold.x - n.pos.x) * 0.2, n.pos.z + (s.hold.z - n.pos.z) * 0.2], speed: 1.1, face: [s.hold.x, s.hold.z], cross: i % 2 === 0 }); if (n.cine.arrived) n.cine.face = [s.hold.x, s.hold.z]; }); },
            cap: A.has('tookRegulator') ? `You walk back in with St. Agnes's regulator${brought.length ? `, ${brought.join(' and ')} behind you` : ''}. People stop to watch.` : `You come back empty-handed${brought.length ? `, with ${brought.join(' and ')}` : ''}. St. Agnes keeps its lights on.` },
          { from: [-10, 26, 40], to: [10, 20, 25], look: [0, 2, 0], dur: 5.5, small: 'CHAPTER 4: THE FOUR POWERS',
            cap: A.has('truthHospital') ? 'By morning everyone knows. The Glasshouse has her. Elias hasn\'t slept.' : 'By morning the St. Agnes story has changed three times. Mara calls a council.',
            enter: () => { G.playerAct = null;   // small knots of people, all talking about it; Elias pacing by the gate
              cue(put(L.ted, 2, 3), { face: at(3.4, 1.8), talk: true }); cue(put(L.imani, 3.4, 1.8), { face: at(2, 3), cross: true });
              cue(put(L.mara, -3, -2), { face: at(-1.4, -2.8), talk: true }); cue(put(L.nell || L.jun, -1.4, -2.8), { face: at(-3, -2), talk: !!L.nell });
              if (L.dane && L.jun) { cue(put(L.jun, 5, -5), { face: at(6.2, -6.3), talk: true }); cue(put(L.dane, 6.2, -6.3), { face: at(5, -5), cross: true }); }
              cue(put(L.elias, -12, 4), { to: at(-12, -4), speed: 1.4 }); },
            act: () => { const e = L.elias; if (e?.cine?.arrived) cue(e, { to: e.pos.z > H.z ? at(-12, -4) : at(-12, 4) }); } }
        ], () => G.banner?.('The Four Powers', 'CHAPTER 4', 4)); } },
    powers: { goal: () => metCount() < 3 ? `Hear out the other powers (${metCount()}/3): Commander Hale at Station Kilo, Rook at the Overpass, Dr. Silas Venn at the Glasshouse.` : 'You\'ve heard them all. Report to Mara at Greyhaven.',
      target: () => { if (metCount() === 3) return A.live.mara?.pos; const p = A.P(), opts = [['hale', KILO()], ['rook', OVER()], ['silas', GLASS()]].filter(([k]) => !met()[k]); opts.sort((a, b) => A.dist(p, a[1]) - A.dist(p, b[1])); const id = opts[0][0]; return (id === 'silas' ? A.live.silas?.pos : FACTIONS[id === 'hale' ? 'order' : 'wolves'].npc?.pos) || opts[0][1]; },
      start() { A.person('silas', GLASS().x + 2, GLASS().z + 10); if (FACTIONS.order.npc?.alive) A.person('hale'); if (FACTIONS.wolves.npc?.alive) A.person('rook'); },
      tick() { const p = A.P();
        if (A.dist(p, KILO()) < 70) arrive('kilo', KILO(), 'Station Kilo. Searchlights, clean uniforms. They still raise a flag every morning.', 'THE IRON ORDER');
        if (A.dist(p, OVER()) < 70) arrive('over', OVER(), 'The Overpass. The Walkers live up on the broken road.', 'THE ASH WALKERS');
        if (A.dist(p, GLASS()) < 70) arrive('glass', GLASS(), 'The Glasshouse. White light behind sealed glass. Things growing inside.', 'THE ASCENSION');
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
