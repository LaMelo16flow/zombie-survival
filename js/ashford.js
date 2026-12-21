import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { toast, showHub, showModal, closeModal, banner } from './ui.js';
import { addInteractable } from './interact.js';
import { LOCATIONS } from './locations.js';
import { heightAt, addBox } from './world.js';
import { ISO } from './iso.js';
import { pressed } from './input.js';
import { spots, beds } from './town.js';
import { BROADCASTS, NOTES, ORIGIN } from './ashford-text.js';

/* ---------- THE LAST BREATH: the story of Ashford County (Project Zomboid style) ----------
  Ashford County, early July, the early 1990s. You make your own character and wake up at home.
  Nobody tells you what to do. The story comes to you through:
  - the TV and the radio: a broadcast schedule by day and hour (local news, the Emergency Broadcast System,
    KXAF 98.1 and its DJ Ray Dolan, the Army's frequency). Channels go to static one by one, and all of them
    when the power goes off (decay.js).
  - about 40 notes, diaries and answering-machine messages in houses around town.
  - a helicopter that passes one afternoon between days 4 and 7 and pulls every zombie in earshot after it.
  - an optional thread: broadcasts and notes point to where it started (St. Agnes Hospital, the Glasshouse
    research station, Camp Rourke). Following it ends with the Army's last transmission. There is no rescue.
  Save data: G.save.ab = { heard: {id: day}, notes: {id: day}, lead, ended, heli }. */

const S = () => G.save.ab;
const W = () => G.save.world;
const L = id => LOCATIONS.find(l => l.id === id);
const now = () => ({ d: W().day, h: W().hour ?? 0 });
const at = (d, h) => d * 24 + h;
const inWindow = (b, t) => at(t.d, t.h) >= at(...b.from) && at(t.d, t.h) < at(...b.to);

// ---------- a new game: your home ----------
export function newStory(save) {
  save.ab = { heard: {}, notes: {}, lead: null, ended: false, home: null, heli: 4 + Math.floor(Math.random() * 4), opened: false };
  save.world.hour = 8; save.world.regions = ['city'];
  const inv = save.inv; inv.melee = 'fists'; inv.ownedMelee = (inv.ownedMelee || []).filter(m => m !== 'bat'); inv.bag = 'none'; inv.radio = 1;
}
// the town is built when the game starts, so the home is chosen then: a bed in a house near the middle of town
function setupHome() {
  const home = beds.slice().sort((a, b) => Math.hypot(a.x - 40, a.z - 70) - Math.hypot(b.x - 40, b.z - 70))[0];
  if (!home) { S().home = { x: G.player.pos.x, z: G.player.pos.z }; return; }
  S().home = { x: home.x, z: home.z, bx: home.bx, bz: home.bz };
  const P = G.player.pos; P.x = home.x; P.z = home.z; P.y = heightAt(home.x, home.z) + 0.2; G.player.rot = Math.atan2(home.bx - home.x, home.bz - home.z) + Math.PI;
  // your house's cupboards: a bag, the bat from the closet, what was in the kitchen
  const mine = spots.filter(s => Math.hypot(s.x - home.x, s.z - home.z) < 9);
  const cont = W().cont ||= {};
  const at = S().spots = {};   // where the first day's things are (the first-day guide points at them)
  const put = (pred, things, tag) => { const s = mine.find(pred) || mine[0]; if (!s) return; const c = cont[s.id] ||= {}; for (const [k, n] of Object.entries(things)) c[k] = (c[k] || 0) + n; if (tag) at[tag] = { x: s.x, z: s.z }; };
  put(s => s.loot === 'wardrobe', { 'bag:school': 1, cloth: 2 }, 'bag');
  put(s => s.loot === 'cupboard', { food: 3, water: 2 });
  put(s => s.loot === 'fridge', { veg: 2, meat: 1, water: 1 });
  put(s => s.loot === 'medicine' || s.loot === 'nightstand', { bandage: 2, disinfect: 1 });
  put(s => s.loot === 'living' || s.loot === 'wardrobe', { 'melee:bat': 1 }, 'bat');
  put(s => s.loot === 'cupboard' || s.loot === 'living', { wood: 4 }, 'wood');   // old planks: enough to board two windows
  for (const s of mine) if (s.loot === 'fridge') G.markFridge?.(s.id);
}

// ---------- TV and radio ----------
const STATIC = '<i>Static.</i>';
function current(medium) {
  const t = now(), power = G.hasPower?.() ?? true;
  return BROADCASTS.filter(b => b.medium === medium && inWindow(b, t) && (power || b.battery));
}
function showBroadcast(list, medium, idx = 0) {
  if (!list.length) {
    showModal(`<div class="panel center ab-cast"><h2>${medium === 'tv' ? 'The TV' : 'Your radio'}</h2><p class="ab-static">${medium === 'tv' && !(G.hasPower?.() ?? true) ? 'Nothing. The power is out.' : STATIC + ' Every channel.'}</p><button class="primary" id="ab-off">Turn it off</button></div>`);
    document.getElementById('ab-off').onclick = closeModal; return;
  }
  const b = list[idx % list.length], first = !S().heard[b.id];
  G.emit('broadcast', b.id);
  if (first) { S().heard[b.id] = W().day; G.entertain?.(12); if (b.lead && !S().lead) setLead(b.lead); }
  else G.entertain?.(4);
  showModal(`<div class="panel center ab-cast"><small>${b.station}</small>
    ${b.lines.map(l => `<p>${l}</p>`).join('')}
    <div class="ab-row">${list.length > 1 ? `<button id="ab-next">${medium === 'tv' ? 'Change channel' : 'Turn the dial'}</button>` : ''}<button class="primary" id="ab-off">Turn it off</button></div></div>`);
  document.getElementById('ab-off').onclick = closeModal;
  document.getElementById('ab-next')?.addEventListener('click', () => showBroadcast(list, medium, idx + 1));
  G.voice?.say?.(b.voice || 'ab_' + b.id, b.lines.join(' '));
}
export const watchTV = () => showBroadcast(current('tv'), 'tv');
export const listenRadio = () => showBroadcast(current('radio'), 'radio');

// ---------- notes ----------
const paperGeo = new THREE.PlaneGeometry(0.42, 0.54).rotateX(-Math.PI / 2), paperMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.9, emissive: 0x2a2620 });
function placeNotes() {
  // seeded: the same notes in the same houses for this map
  let seed = 1234567; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const homes = spots.filter(s => /nightstand|desk|living|cupboard|wardrobe|dresser/.test(s.loot));
  const home = S().home;
  for (const n of NOTES) {
    let p = n.where ? (() => { const l = L(n.where); return l ? { x: l.x + (n.dx || 0), z: l.z + (n.dz || 0) } : null; })() : null;
    if (!p) { for (let k = 0; k < 20 && homes.length; k++) { const s = homes[Math.floor(rnd() * homes.length)]; if (n.home || Math.hypot(s.x - home.x, s.z - home.z) > 12) { p = s; break; } } }
    if (n.home) { const s = spots.filter(s => Math.hypot(s.x - home.x, s.z - home.z) < 9)[0]; if (s) p = s; }
    if (!p) continue;
    const x = p.x + (rnd() - 0.5) * 0.6, z = p.z + (rnd() - 0.5) * 0.6, y = n.y ?? heightAt(x, z) + 0.03;
    const m = new THREE.Mesh(paperGeo, paperMat); m.position.set(x, y, z); m.rotation.y = rnd() * 6.28; G.scene.add(m);
    (G.abNotes ||= []).push({ id: n.id, x, z });   // for tools and tests
    addInteractable({ x, z, y, r: 1.3, label: () => (S().notes[n.id] ? 'Read again: ' : n.kind === 'machine' ? 'Play the answering machine' : n.kind === 'diary' ? 'Read the diary' : 'Read the note') + (S().notes[n.id] ? n.title : ''), action: () => readNote(n) });
  }
}
function readNote(n) {
  const first = !S().notes[n.id];
  if (first) { S().notes[n.id] = W().day; G.entertain?.(6); if (n.lead) setLead(n.lead); }
  showModal(`<div class="panel center ab-note ${n.kind}"><small>${n.kind === 'machine' ? 'Answering machine' : n.kind === 'diary' ? 'Diary' : 'Note'}</small><h2>${n.title}</h2>
    ${n.text.map(t => `<p>${t}</p>`).join('')}<button class="primary" id="ab-close">Put it down</button></div>`);
  document.getElementById('ab-close').onclick = closeModal;
  if (n.kind === 'machine') G.sfx?.ui?.();
}

// ---------- the optional thread: where it started ----------
function setLead(id) {
  const o = ORIGIN[id]; if (!o || S().ended) return;
  const order = Object.keys(ORIGIN), cur = S().lead ? order.indexOf(S().lead) : -1;
  if (order.indexOf(id) <= cur) return;   // never step back
  S().lead = id; toast(`<b>A lead:</b> ${o.hint}`, 4); setGuide();
}
function setGuide() {
  const o = S().lead && !S().ended ? ORIGIN[S().lead] : null, l = o && L(o.place);
  G.guide = o ? { title: 'Where it started', text: o.hint, target: () => l ? { x: l.x, z: l.z } : null } : null;
}
function placeOrigin() {
  for (const [id, o] of Object.entries(ORIGIN)) {
    const l = L(o.place); if (!l) continue;
    const x = l.x + o.dx, z = l.z + o.dz, y = heightAt(x, z);
    // a desk with the document on it (and the radio set at Camp Rourke)
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.76, 0.75).translate(0, 0.38, 0), new THREE.MeshStandardMaterial({ color: 0x6a4e34, roughness: 0.8 }));
    desk.position.set(x, y, z); desk.castShadow = desk.receiveShadow = true; G.scene.add(desk); addBox(x, z, 1.5, 0.75, y + 0.76);
    if (id === 'rourke') { const r = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.32, 0.36).translate(0.3, 0.92, -0.1), new THREE.MeshStandardMaterial({ color: 0x3e4a36, roughness: 0.6 })); r.position.set(x, y, z); G.scene.add(r); }
    const m = new THREE.Mesh(paperGeo, paperMat); m.position.set(x - 0.3, y + 0.77, z + 0.05); G.scene.add(m);
    addInteractable({ x, z: z + 0.6, y, r: 1.8, label: () => o.label, action: () => {
      showModal(`<div class="panel center ab-note doc"><small>${o.kind}</small><h2>${o.title}</h2>${o.text.map(t => `<p>${t}</p>`).join('')}<button class="primary" id="ab-close">${o.next ? 'Put it down' : 'Turn the radio off'}</button></div>`);
      document.getElementById('ab-close').onclick = () => { closeModal(); if (o.next) setLead(o.next); else if (!S().ended) theEnd(); };
      if (!S().notes['origin_' + id]) { S().notes['origin_' + id] = W().day; G.entertain?.(10); }
    } });
  }
}
function theEnd() {
  S().ended = true; S().lead = null; setGuide();
  const h = hoursSurvived();
  showModal(`<div class="panel center ab-card"><p class="ab-big">Nobody came for Ashford.</p><p>You have lasted ${fmtSurvived(h)} so far.</p><p class="ab-dim">The fence is down and the Army is gone. You're still here.</p><button class="primary" id="ab-close">Keep going</button></div>`, 'ab-black');
  document.getElementById('ab-close').onclick = closeModal;
}
export const hoursSurvived = () => Math.max(0, (W().day - 1) * 24 + (W().hour ?? 8) - 8);
export const fmtSurvived = h => { const d = Math.floor(h / 24), r = Math.floor(h % 24); return `${d} day${d === 1 ? '' : 's'} and ${r} hour${r === 1 ? '' : 's'}`; };

// ---------- the helicopter ----------
let heli = null;
function heliMesh() {
  const g = new THREE.Group(), M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.2 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 3.2, 4, 10).rotateX(Math.PI / 2), M(0x3e4a36)); g.add(body);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 5).translate(0, 0.3, -4.2), M(0x3e4a36)); g.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.3, 0.8).translate(0, 0.9, -6.5), M(0x3e4a36)); g.add(fin);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0.15, 2.1), new THREE.MeshStandardMaterial({ color: 0x1c2428, roughness: 0.15, metalness: 0.5 })); g.add(glass);
  // the rotor turns too fast to see: a faint disc with a blur of two blades
  const rotor = new THREE.Mesh(new THREE.CircleGeometry(5.6, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
  rotor.position.y = 1.4; g.add(rotor);
  for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(11, 0.04, 0.25), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.35, depthWrite: false })); b.rotation.y = r; rotor.add(b); }
  for (const s of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 3.6).translate(s * 0.9, -1.35, 0), M(0x222222)); g.add(sk); }
  g.userData.rotor = rotor; g.traverse(o => { o.castShadow = o !== rotor && o.parent !== rotor; });
  return g;
}
function startHeli() {
  // it passes a little to the camera's side of you, so it crosses the isometric view instead of above it
  const a = Math.random() * 6.28, d = 260, cx = G.player.pos.x + Math.sin(ISO.yaw) * 10, cz = G.player.pos.z + Math.cos(ISO.yaw) * 10;
  heli = { mesh: heliMesh(), t: 0, dur: 75, x0: cx + Math.sin(a) * d, z0: cz + Math.cos(a) * d, x1: cx - Math.sin(a) * d, z1: cz - Math.cos(a) * d, noiseT: 0 };
  G.scene.add(heli.mesh); S().heliDone = true;
  toast('A helicopter. It\'s low, and it\'s coming this way.', 4); G.sfx?.heli?.(true);
}
function tickHeli(dt) {
  const h = heli; h.t += dt; const k = h.t / h.dur;
  const x = h.x0 + (h.x1 - h.x0) * k, z = h.z0 + (h.z1 - h.z0) * k, y = heightAt(x, z) + 10;   // low: the iso camera sits about 20 m up
  h.mesh.position.set(x, y, z); h.mesh.rotation.y = Math.atan2(h.x1 - h.x0, h.z1 - h.z0); h.mesh.rotation.x = 0.12;
  h.mesh.userData.rotor.rotation.y += dt * 40;
  if ((h.noiseT -= dt) <= 0) { h.noiseT = 1.5; G.emit('noise', { x, z, r: 90 }); }   // everything in earshot follows it
  const dp = Math.hypot(G.player.pos.x - x, G.player.pos.z - z); G.sfx?.heliLevel?.(Math.max(0, 1 - dp / 260));
  if (k >= 1) { G.scene.remove(h.mesh); heli = null; G.sfx?.heli?.(false); toast('The helicopter is gone. So are the zombies that were around you, mostly. They followed it.', 4); }
}

// ---------- the journal ----------
export function openJournal() {
  const s = S(), heard = BROADCASTS.filter(b => s.heard[b.id]).sort((a, b) => s.heard[a.id] - s.heard[b.id]);
  const notes = NOTES.filter(n => s.notes[n.id]);
  const o = s.lead && !s.ended ? ORIGIN[s.lead] : null;
  showHub('journal', `<div class="panel ab-journal"><h2>Journal</h2>
    <p>Day ${W().day}. You have lasted ${fmtSurvived(hoursSurvived())}.${G.hasWater?.() === false ? ' The water is off.' : ''}${G.hasPower?.() === false ? ' The power is out.' : ''}</p>
    ${o ? `<h3>Where it started</h3><p>${o.hint}</p>` : s.ended ? '<h3>Where it started</h3><p>You heard the Army\'s last transmission. Nobody is coming.</p>' : ''}
    <h3>What you heard</h3>${heard.length ? heard.map(b => `<div class="row"><span>Day ${s.heard[b.id]}</span><span>${b.station}: ${b.summary}</span></div>`).join('') : '<p>Nothing yet. Try the TV, or your radio (Backpack).</p>'}
    <h3>What you read</h3>${notes.length ? notes.map(n => `<div class="row"><span>Day ${s.notes[n.id]}</span><button class="small" data-note="${n.id}">${n.title}</button></div>`).join('') : '<p>Nothing yet. People left notes in their houses.</p>'}
    <button class="primary" id="j-close">Close</button></div>`);
  document.getElementById('j-close').onclick = closeModal;
  document.querySelectorAll('[data-note]').forEach(b => b.onclick = () => readNote(NOTES.find(n => n.id === b.dataset.note)));
}

// ---------- the opening ----------
function opening() {
  const el = document.createElement('div'); el.id = 'ab-open';
  el.innerHTML = '<p>Nobody came for Ashford.</p><p>This is how long you lasted.</p>';
  document.body.appendChild(el); G.paused = true;
  requestAnimationFrame(() => el.classList.add('on'));
  setTimeout(() => { el.classList.add('out'); G.paused = false; }, 5200);
  setTimeout(() => { el.remove(); banner('ASHFORD COUNTY', 'DAY 1 · 8:00 AM', 3.5); toast('You wake up at home. The TV is in the living room.', 5); }, 6400);
}

export const ashfordSystem = {
  init() {
    if (!G.save.ab) {   // an older save (Dead Ground or the old LAST BREATH story): join Ashford's story where the clock is
      G.save.ab = { heard: {}, notes: {}, lead: null, ended: false, home: { x: G.save.player.x, z: G.save.player.z }, heli: Math.max(4, W().day + 1), opened: true };
      delete G.save.lb;
    }
    G.watchTV = watchTV; G.listenRadio = listenRadio; G.openJournal = openJournal; G.hoursSurvived = hoursSurvived; G.fmtSurvived = fmtSurvived; G.abHeli = startHeli; G.abHeliState = () => heli;
    G.homeSpot = k => k === 'bed' ? (S().home && { x: S().home.bx ?? S().home.x, z: S().home.bz ?? S().home.z }) : S().spots?.[k] || null;
    // sleeping in a bed makes that house your home: it's where a horde night comes for you (horde.js)
    G.sleepIn = w => {
      if (!G.sleep?.()) return;
      const h = S().home;
      if (!h || Math.hypot(h.x - w.x, h.z - w.z) > 12) { S().home = { x: w.x, z: w.z, bx: w.bx, bz: w.bz }; toast('You slept here. This house is your home now.', 3); }
    };
    G.home = () => S().home;
    G.tvLabel = () => (G.hasPower?.() ?? true) ? 'Watch TV' : 'The TV (no power)';
    G.shelterDoor?.open();   // the old civil-defence shelter stands open
    if (!S().home) setupHome();
    placeNotes(); placeOrigin(); setGuide();
    if (!S().opened) { S().opened = true; setTimeout(opening, 300); }
  },
  update(dt) {
    if (pressed('journal')) openJournal();
    if (G.dead || G.paused) return;
    const t = now();
    if (!S().heliDone && !heli && t.d === S().heli && t.h >= 14 && t.h < 16) startHeli();
    if (heli) tickHeli(dt);
  }
};
