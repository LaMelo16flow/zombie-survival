import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { heightAt, WATER, blockedAt, HALF } from './world.js';
import { addInteractable, removeInteractable } from './interact.js';
import { toast } from './ui.js';
import { sfx } from './audio.js';
import { toon, paint, merge } from './style.js';
import { quality } from './settings.js';
import { spawnZombie } from './zombies.js';
import { makeStranger, liveNpc } from './survivors.js';

/*
  v0.48 world events, so there is always something to go after:
  • SUPPLY DROPS — about every second day a plane drops a crate on a parachute somewhere 120–320 m away.
    Red smoke rises from it, a crate shows on the minimap, and the landing noise draws zombies. It holds
    military-grade supplies. It stays for a day and a half.
  • RESCUES (v0.49) — every few days a radio call: a survivor is trapped somewhere 150–330 m away with
    zombies around them. Clear the zombies near them and they're saved: a new friend who remembers it.
  • ROAMING HORDES (v0.49) — now and then a big horde walks slowly from one place to another. It shows on the
    minimap as a red patch with an arrow, so you can get out of its way, or ambush it.
  • CROWS — flocks sit in open ground. Get close or fire a gun and they burst into the air, cawing,
    and every zombie within 30 m comes to look.
*/

const DROP_EVERY = 1.6;   // in-game days between drops (plus a random part)

/* ---------- supply drops ---------- */
let drop = null;
const crateMat = toon(0xffffff, { vertexColors: true });
function crateMesh() {
  const g = [paint(new THREE.BoxGeometry(1.3, 1.0, 1.3).translate(0, 0.5, 0), 0x4a5a32)];
  for (const y of [0.15, 0.85]) g.push(paint(new THREE.BoxGeometry(1.34, 0.1, 1.34).translate(0, y, 0), 0x2f3a22));
  g.push(paint(new THREE.BoxGeometry(0.6, 0.35, 0.02).translate(0, 0.55, 0.66), 0xf4efe4), paint(new THREE.BoxGeometry(0.3, 0.12, 0.03).translate(0, 0.55, 0.665), 0xc0392b));
  return new THREE.Mesh(merge(g), crateMat);
}
function chuteMesh() {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.2), toon(0xe8e2d4, { side: THREE.DoubleSide }));
  canopy.scale.y = 0.6; canopy.position.y = 5; g.add(canopy);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, l = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 4.4, 3), toon(0x3a3a3a));
    l.position.set(Math.sin(a) * 1.0, 3.0, Math.cos(a) * 1.0); l.rotation.set(Math.cos(a) * 0.38, 0, -Math.sin(a) * 0.38); g.add(l); }
  return g;
}
const smokeMat = new THREE.MeshBasicMaterial({ color: 0xd8473a, transparent: true, opacity: 0.45, depthWrite: false });
function spot() {
  const P = G.player.pos;
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 200, x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d;
    if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) continue;
    if (heightAt(x, z) < WATER + 0.6 || blockedAt(x, z, 1.5)) continue;
    return { x, z };
  }
  return null;
}
export function startDrop(at) {
  endDrop();
  const s = at || spot(); if (!s) return null;
  const y0 = heightAt(s.x, s.z);
  const g = new THREE.Group(); g.position.set(s.x, y0 + 70, s.z); G.scene.add(g);
  const crate = crateMesh(); crate.castShadow = true; g.add(crate);
  const chute = chuteMesh(); g.add(chute);
  const puffs = [];
  for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 0), smokeMat); m.visible = false; G.scene.add(m); puffs.push({ m, t: i / 14 * 3 }); }
  drop = { x: s.x, z: s.z, y0, g, chute, puffs, landed: false, until: G.save.world.day + 1.5 };
  G.save.world.drop = { x: s.x, z: s.z, day: G.save.world.day };
  G.dropTarget = { x: s.x, z: s.z };
  toast('A plane passes over. A supply crate is coming down — red smoke marks the spot.', 4);
  sfx.plane();
  return drop;
}
function land() {
  drop.landed = true; drop.g.position.y = drop.y0; drop.chute.visible = false;
  G.emit?.('noise', { x: drop.x, z: drop.z, r: 70 });     // it lands hard: every zombie around comes to look
  drop.inter = addInteractable({ getPos: () => ({ x: drop.x, y: drop.y0, z: drop.z }), r: 2.4, label: () => 'Open the supply crate', action: () => {
    const got = [G.giveLoot('military'), G.giveLoot('hospital'), G.giveLoot('gunshop')].filter(Boolean).join(' · ');
    toast('Supply crate: ' + got, 4); sfx.pickup(); G.emit?.('looted', { id: 'drop', type: 'drop' });
    G.save.world.lastDrop = G.save.world.day; endDrop();
  } });
}
export function endDrop() {
  if (!drop) return;
  G.scene.remove(drop.g); for (const p of drop.puffs) G.scene.remove(p.m);
  if (drop.inter) removeInteractable(drop.inter);
  drop = null; G.dropTarget = null; G.save.world.drop = null;
}

/* ---------- rescues ---------- */
let rescue = null;
export function startRescue(at) {
  endRescue();
  const s = at || spot(); if (!s) return null;
  const p = at?.pid ? G.people?.person(at.pid) : makeStranger(s.x, s.z, 0); if (!p) return null;
  const zs = [];
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28, d = 5 + Math.random() * 3;
    const z = spawnZombie(s.x + Math.sin(a) * d, s.z + Math.cos(a) * d, i === 3 ? 'runner' : 'walker', { state: 'wander' }); if (z) { const ox = Math.sin(a) * d, oz = Math.cos(a) * d; z.rot = a + Math.PI; z.drift = () => ({ x: s.x + ox, z: s.z + oz }); zs.push(z); } }   // they circle the survivor
  const sn = liveNpc(p.id); if (sn) sn.cornered = true;   // they hold out (and the zombies wait) until you get close
  rescue = { x: s.x, z: s.z, pid: p.id, zs };
  G.save.world.rescue = { x: s.x, z: s.z, pid: p.id, day: G.save.world.day };
  G.rescueTarget = { x: s.x, z: s.z };
  if (!at) toast(`Radio: "This is ${p.name}… they've got me surrounded. Please, anyone." A blue marker shows where.`, 5);
  return rescue;
}
export function endRescue() { if (rescue) { for (const z of rescue.zs) z.drift = null; const sn = liveNpc(rescue.pid); if (sn) sn.cornered = false; } rescue = null; G.rescueTarget = null; if (G.save?.world) G.save.world.rescue = null; }
function updateRescue() {
  const P = G.player.pos, d = Math.hypot(rescue.x - P.x, rescue.z - P.z);
  // v0.50: the survivor may only appear in the world after the rescue starts (when you're far away),
  // so keep them holding out until you arrive; once you've been close, let them fight and flee normally
  if (d < 25) rescue.met = true;
  const sn = liveNpc(rescue.pid); if (sn) sn.cornered = !rescue.met;
  const left = rescue.zs.filter(z => z.alive && Math.hypot(z.pos.x - rescue.x, z.pos.z - rescue.z) < 18).length;
  if (left === 0 && d < 14) {
    const p = G.people?.person(rescue.pid);
    if (p) { G.people.bond(p, 30); toast(`You saved ${p.name}. They won't forget it — they'll set up camp right here.`, 4); }
    G.addXP?.(80, 'rescue'); G.emit?.('rescued', rescue); sfx.discover?.();
    G.save.world.rescues = (G.save.world.rescues || 0) + 1; endRescue();
  }
}

/* ---------- roaming hordes ---------- */
let horde = null;
export function startHorde(from, to) {
  endHorde();
  const P = G.player.pos;
  const a = Math.random() * 6.28, d = 260 + Math.random() * 120;
  const f = from || { x: P.x + Math.sin(a) * d, z: P.z + Math.cos(a) * d }, t = to || { x: P.x - Math.sin(a + (Math.random() - 0.5)) * d, z: P.z - Math.cos(a + (Math.random() - 0.5)) * d };
  horde = { x: f.x, z: f.z, tx: t.x, tz: t.z, n: 14 + Math.floor(Math.random() * 6), members: [], spawned: false };
  G.save.world.horde = { x: f.x, z: f.z, tx: t.x, tz: t.z, n: horde.n };
  G.hordeTarget = horde;
  toast('A big horde is on the move. Watch the minimap and keep out of its way.', 4);
  return horde;
}
export function endHorde() { if (horde) for (const z of horde.members) z.drift = null; horde = null; G.hordeTarget = null; if (G.save?.world) G.save.world.horde = null; }
function updateHorde(dt) {
  const h = horde, P = G.player.pos, dx = h.tx - h.x, dz = h.tz - h.z, l = Math.hypot(dx, dz);
  if (l < 4) { endHorde(); return; }
  const alive = h.members.filter(z => z.alive);
  if (h.spawned && alive.length) { let sx = 0, sz = 0; for (const z of alive) { sx += z.pos.x; sz += z.pos.z; } const cx = sx / alive.length, cz = sz / alive.length;
    if (Math.hypot(cx - h.x, cz - h.z) < 12) { h.x += dx / l * 1.1 * dt; h.z += dz / l * 1.1 * dt; } }   // wait for stragglers
  else { h.x += dx / l * 1.1 * dt; h.z += dz / l * 1.1 * dt; }
  const pd = Math.hypot(h.x - P.x, h.z - P.z);
  if (!h.spawned && pd < 110) {   // close enough to matter: the horde becomes real zombies
    h.spawned = true;
    for (let i = 0; i < h.n; i++) { const a = Math.random() * 6.28, r = Math.random() * 7;
      const z = spawnZombie(h.x + Math.sin(a) * r, h.z + Math.cos(a) * r, i % 7 === 0 ? 'runner' : 'walker', { state: 'wander' });
      if (z) { const ox = Math.sin(a) * r, oz = Math.cos(a) * r; z.drift = () => ({ x: h.x + ox, z: h.z + oz }); h.members.push(z); } }
  }
  if (h.spawned && !h.members.some(z => z.alive)) { G.addXP?.(150, 'horde'); toast('The horde is gone.', 3); endHorde(); return; }
  G.save.world.horde = { x: h.x, z: h.z, tx: h.tx, tz: h.tz, n: h.n };
}

/* ---------- crows ---------- */
const flocks = [];
const crowGeo = merge([paint(new THREE.ConeGeometry(0.12, 0.42, 4).rotateX(Math.PI / 2), 0x17151c), paint(new THREE.BoxGeometry(0.5, 0.03, 0.16), 0x22202a), paint(new THREE.ConeGeometry(0.04, 0.1, 3).rotateX(Math.PI / 2).translate(0, 0, 0.26), 0x8a7a3a)]);
const crowMat = toon(0xffffff, { vertexColors: true });
function makeFlock(x, z) {
  const n = 5 + Math.floor(Math.random() * 6), mesh = new THREE.InstancedMesh(crowGeo, crowMat, n); mesh.frustumCulled = false; G.scene.add(mesh);
  const birds = []; for (let i = 0; i < n; i++) birds.push({ x: x + (Math.random() - 0.5) * 6, z: z + (Math.random() - 0.5) * 6, y: 0, vy: 0, a: Math.random() * 6.28, hop: Math.random() * 3 });
  const f = { x, z, mesh, birds, up: 0 }; flocks.push(f); return f;
}
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
function scare(f) {
  if (f.up) return; f.up = 0.01; sfx.crows(f.x, f.z);
  G.emit?.('noise', { x: f.x, z: f.z, r: 30 });
  for (const b of f.birds) { b.vy = 3 + Math.random() * 2; b.a = Math.random() * 6.28; }
}

export const eventsSystem = {
  init() {
    G.on?.('noise', n => { for (const f of flocks) if (!f.up && n.r >= 20 && Math.hypot(f.x - n.x, f.z - n.z) < n.r * 0.8) scare(f); });   // gunshots
    G.startDrop = startDrop; G.startRescue = startRescue; G.startHorde = startHorde;
    G.flocks = flocks;
  },
  update(dt) {
    const w = G.save.world, P = G.player.pos;
    // ---- drops
    if (!drop && w.drop && w.drop.day + 1.5 > w.day) startDrop({ x: w.drop.x, z: w.drop.z });   // reloaded game: put it back
    w.nextDrop ??= w.day + 0.8 + Math.random();
    if (false && !drop && w.day + (w.hour || 0) / 24 >= w.nextDrop && w.hour > 8 && w.hour < 17 && !G.dead) {   // Ashford: nobody flies supplies in (the story's helicopter doesn't land)
      w.nextDrop = w.day + DROP_EVERY + Math.random(); startDrop(); }
    if (drop) {
      if (!drop.landed) { drop.g.position.y -= dt * 6; drop.g.rotation.y += dt * 0.4; if (drop.g.position.y <= drop.y0) land(); }
      for (const p of drop.puffs) {   // red smoke from the landed crate
        p.t += dt; if (p.t > 3) p.t -= 3; const k = p.t / 3;
        p.m.visible = drop.landed; p.m.position.set(drop.x + Math.sin(p.t * 3) * k * 1.2, drop.y0 + 1 + k * 16, drop.z + Math.cos(p.t * 2) * k * 1.2);
        p.m.scale.setScalar(0.6 + k * 3);
      }
      smokeMat.opacity = 0.45;
      if (w.day >= drop.until) endDrop();
    }
    // ---- rescues and roaming hordes
    if (!rescue && w.rescue && w.rescue.day + 2 > w.day) startRescue({ x: w.rescue.x, z: w.rescue.z, pid: w.rescue.pid });
    else if (w.rescue && w.rescue.day + 2 <= w.day) endRescue();   // too late: they moved on
    w.nextRescue ??= w.day + 1.3 + Math.random();
    if (!rescue && w.day + (w.hour || 0) / 24 >= w.nextRescue && w.hour > 7 && w.hour < 16 && !G.dead) { w.nextRescue = w.day + 2.2 + Math.random() * 1.5; startRescue(); }
    if (rescue) updateRescue();
    if (!horde && w.horde) { horde = { ...w.horde, members: [], spawned: false }; G.hordeTarget = horde; }
    w.nextHorde ??= w.day + 2 + Math.random() * 2;
    if (!horde && w.day + (w.hour || 0) / 24 >= w.nextHorde && !G.dead) { w.nextHorde = w.day + 3 + Math.random() * 2; startHorde(); }
    if (horde) updateHorde(dt);
    // ---- crows: keep two or three flocks around you in open ground
    for (let i = flocks.length - 1; i >= 0; i--) { const f = flocks[i]; if (Math.hypot(f.x - P.x, f.z - P.z) > 160 || f.up > 8) { G.scene.remove(f.mesh); flocks.splice(i, 1); } }
    if (flocks.length < { low: 1, medium: 2, high: 3 }[quality()] && Math.random() < dt * 0.2) {
      const a = Math.random() * 6.28, d = 45 + Math.random() * 70, x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d;
      if (heightAt(x, z) > WATER + 0.4 && !blockedAt(x, z, 2)) makeFlock(x, z);
    }
    for (const f of flocks) {
      const d = Math.hypot(f.x - P.x, f.z - P.z);
      if (!f.up && d < (G.player.sprinting ? 14 : 8)) scare(f);
      if (f.up) f.up += dt;
      f.birds.forEach((b, i) => {
        const gy = heightAt(b.x, b.z);
        if (f.up) { b.vy = Math.max(b.vy - dt * 0.6, 1.2); b.y += b.vy * dt; b.a += dt * 0.6; b.x += Math.sin(b.a) * 7 * dt; b.z += Math.cos(b.a) * 7 * dt; }
        else { b.hop -= dt; if (b.hop < 0) { b.hop = 1 + Math.random() * 3; b.a += (Math.random() - 0.5) * 2; b.y = 0.25; } b.y = Math.max(0, b.y - dt * 1.2); }
        const flap = f.up ? Math.sin(G.time * 20 + i) * 0.5 : 0;
        E.set(f.up ? -0.2 : 0.15, b.a, flap); Q.setFromEuler(E); V.set(b.x, gy + 0.12 + b.y, b.z);
        S.set(f.up ? 1 : 0.55, 1, 1);   // wings folded on the ground
        M4.compose(V, Q, S); f.mesh.setMatrixAt(i, M4);
      });
      f.mesh.instanceMatrix.needsUpdate = true;
    }
  }
};
