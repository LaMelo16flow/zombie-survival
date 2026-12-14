import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { isIso, ISO, aimYaw, usesMouse, isoCamera } from './iso.js';
import { input, down, pressed, updateMoveFromKeys, addTouchButton } from './input.js';
import { heightAt, collide, inWater, solidAt, topAt, blockedAt, biome } from './world.js';
import { WATER } from './world.js';
import { sfx } from './audio.js';
import { settleY, surfaceAt } from './interiors.js';
import { makeHuman, animateHuman } from './characters.js';
import { wear, isReal } from './vrm.js';
import { clamp } from './util.js';
import { LOW_GFX } from './style.js';
import { damage } from './survival.js';
import { zombies } from './zombies.js';
import { npcs } from './npc.js';

/* Characters between the camera and you turn see-through, so a brute in front of the lens never hides the fight. */
const ghostMats = new Map(), seg = new THREE.Vector3(), rel = new THREE.Vector3(), ghosted = new Set();
function ghostOf(m) {
  let g = ghostMats.get(m);
  if (!g) { g = m.clone(); g.transparent = true; g.opacity = 0.22; g.depthWrite = false; ghostMats.set(m, g); }
  return g;
}
export function setGhost(root, on) {
  if (!!root.userData.ghost === on) return;
  root.userData.ghost = on;
  root.traverse(o => {
    if (!o.isMesh) return;
    if (on) { o.userData.mat0 = o.material; o.material = ghostOf(o.material); o.castShadow = false; }
    else if (o.userData.mat0) { o.material = o.userData.mat0; o.castShadow = true; }
  });
}
function fadeOccluders(tx, ty, tz) {
  const c = G.camera.position; seg.set(tx - c.x, ty - c.y, tz - c.z); const L = seg.length(); if (L < 0.5) return; seg.divideScalar(L);
  const now = new Set();
  const test = (o, r) => {
    if (!o.mesh || !o.mesh.visible) return;
    rel.set(o.pos.x - c.x, o.pos.y + 1.1 * r - c.y, o.pos.z - c.z);
    const t = rel.dot(seg); if (t < 0 || t > L - 0.9) return;                     // only between the lens and you
    const d = rel.addScaledVector(seg, -t).length();
    if (d < 0.75 * r + 0.25) now.add(o.mesh);
  };
  for (const z of zombies) if (Math.abs(z.pos.x - tx) < 14 && Math.abs(z.pos.z - tz) < 14) test(z, z.k?.scale || 1);
  for (const n of npcs) if (Math.abs(n.pos.x - tx) < 14 && Math.abs(n.pos.z - tz) < 14) test(n, 1);
  for (const m of ghosted) if (!now.has(m)) { setGhost(m, false); ghosted.delete(m); }
  for (const m of now) { setGhost(m, true); ghosted.add(m); }
}

export function createPlayer() {
  const look = G.save.player.look || { shirt: 0xc0503a, pants: 0x2f3e55, skin: 0x8d5a3b, hair: 0x1c1a22, hairStyle: 'spiky' };
  const mesh = makeHuman({ outfit: 'jacket', headwear: 'none', build: 'm', shoes: 0xe8e4e0, ...look, scarf: 0xf2e6c9, pack: 0x6b5a3a });
  G.scene.add(mesh);
  if (isReal()) wear(mesh, look.real?.person || ((look.build || 'm') === 'f' ? 'rb-female-adult-01' : 'rb-male-01'), null, look.real).catch(e => console.warn('real model', e));
  const s = G.save.player;
  mesh.position.set(s.x, heightAt(s.x, s.z), s.z);
  mesh.rotation.y = s.rot;
  G.player = {
    mesh, pos: mesh.position, rot: s.rot, speed: 0, radius: 0.45,
    camYaw: s.rot + Math.PI, camPitch: 0.35, camDist: G.view?.dist || 7,
    attackT: 0, aiming: false
  };
  return G.player;
}

const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();

let touchAdded = false;
export function updatePlayer(dt) {
  if (!touchAdded) { touchAdded = true; addTouchButton('JUMP', 'jump'); addTouchButton('SNEAK', 'sneak', true); }
  const P = G.player;
  updateMoveFromKeys();

  // Camera orbit
  const sens = G.settings?.sens || 1, inv = G.settings?.invertY ? -1 : 1;
  if (isIso()) {   // isometric: a fixed camera; you face the mouse when you swing, shoot or hold the right button
    P.camYaw = ISO.yaw; P.camPitch = ISO.pitch;
    if (usesMouse() && !G.driving && (pressed('attack') || pressed('heavy') || pressed('shoot') || down('shoot'))) { P.rot = aimYaw(); P.aimT = Math.max(P.aimT || 0, 0.3); }
  } else {
    P.camYaw -= input.lookX * 0.0035 * sens;
    P.camPitch = clamp(P.camPitch + input.lookY * 0.0028 * sens * inv, -0.25, 1.1);
  }
  if (G.driving) { G.driveUpdate(dt); followCamera(dt, P.pos.x, P.pos.y + 1.6, P.pos.z, 10); syncSave(); return; }

  // Movement relative to camera, with acceleration (snappy on the ground, softer in the air)
  const swimming = inWater(P.pos.x, P.pos.z) && P.pos.y < WATER - 0.6;
  const sprint = down('sprint') && (P.canSprint ? P.canSprint() : true);
  if (pressed('sneak') && !G.driving) { P.sneak = !P.sneak; G.toast?.(P.sneak ? 'Sneaking: slow and quiet. They see you later.' : 'Walking.', 1.2); }
  if (sprint || swimming) P.sneak = false;
  const maxSpeed = (sprint && !P.blocking ? 8.5 : P.sneak ? 2.3 : 4.6) * (P.speedMul || 1) * (P.combatSpeed ?? 1) * (inWater(P.pos.x, P.pos.z) ? 0.55 : 1);
  const fx = -Math.sin(P.camYaw), fz = -Math.cos(P.camYaw);
  const rx = -fz, rz = fx;
  let vx = (fx * -input.mz + rx * input.mx), vz = (fz * -input.mz + rz * input.mx);
  const locked = P.grabbed || (P.attackT > 0.15 && G.meleeState?.());      // held by a zombie, or committed to a swing
  const mag = P.grabbed ? 0 : Math.min(1, Math.hypot(input.mx, input.mz)) * (locked ? 0.25 : 1);
  let tvx = 0, tvz = 0;
  if (mag > 0.05) {
    const l = Math.hypot(vx, vz); vx /= l; vz /= l; tvx = vx * maxSpeed * mag; tvz = vz * maxSpeed * mag;
    const target = Math.atan2(vx, vz);
    let d = target - P.rot; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (!locked && !(isIso() && usesMouse() && (down('shoot') || P.aimT > 0))) P.rot += d * Math.min(1, dt * (P.air ? 5 : 12));   // (aiming with the mouse: keep facing it)
  }
  const acc = P.air ? 4 : mag > 0.05 ? 14 : 18;
  P.vx = (P.vx || 0) + (tvx - (P.vx || 0)) * Math.min(1, acc * dt);
  P.vz = (P.vz || 0) + (tvz - (P.vz || 0)) * Math.min(1, acc * dt);
  if (!P.mantle) { P.pos.x += P.vx * dt; P.pos.z += P.vz * dt; }
  if (P.knock?.t > 0) { P.knock.t -= dt; P.pos.x += P.knock.x * dt; P.pos.z += P.knock.z * dt; }   // shoves, shield bounces, brute charges
  P.moving = mag > 0.05 && !P.air;
  if (P.rollT > 0) P.moving = false;
  if (P.moving) { P.stepT = (P.stepT || 0) - dt * (sprint ? 1.7 : 1) * mag; if (P.stepT <= 0) { P.stepT = 0.42; sfx.step(surfaceUnder(P)); } }
  P.sprinting = sprint && P.moving;
  // noise: running is loud, walking a little, sneaking makes none (zombies.js turns them toward it)
  if (P.moving && !P.sneak && !P.air) { P.noiseT = (P.noiseT || 0) - dt; if (P.noiseT <= 0) { P.noiseT = P.sprinting ? 0.5 : 1; G.emit?.('noise', { x: P.pos.x, z: P.pos.z, r: P.sprinting ? 14 : 5, soft: true }); } }
  if (P.sprinting && !P.air && !inWater(P.pos.x, P.pos.z)) { P.dustT = (P.dustT || 0) - dt; if (P.dustT <= 0) { P.dustT = 0.21; G.fx?.puff(P.pos.x - Math.sin(P.rot) * 0.3, P.pos.y + 0.05, P.pos.z - Math.cos(P.rot) * 0.3, 0xd6c8a8, 2, 0.24, 0.7); } }
  P.speed = P.air ? 0 : Math.hypot(P.vx, P.vz) / 8.5;

  // Jump / vault / climb (Space). Against something low and thin you vault over it,
  // against something up to ~2.3 m high you pull yourself up onto it, otherwise you jump.
  if (pressed('jump') && !P.air && !P.mantle && !P.elevated && !swimming && !(P.rollT > 0)) {
    if (!tryMantle(P)) { P.vy = 8.2; P.air = true; P.jumpT = 0; sfx.step?.(false); }
  }
  if (P.elevated) {   // standing on a hunting stand: stay on the platform
    const e = P.elevated, dx = P.pos.x - e.x, dz = P.pos.z - e.z, l = Math.hypot(dx, dz);
    if (l > 0.75) { P.pos.x = e.x + dx / l * 0.75; P.pos.z = e.z + dz / l * 0.75; }
    P.pos.y = e.y; P.air = false; P.vy = 0;
  } else if (P.mantle) {
    const m = P.mantle; m.t += dt / m.dur; const k = Math.min(1, m.t), e = k * k * (3 - 2 * k);
    P.pos.x = m.x0 + (m.x1 - m.x0) * e; P.pos.z = m.z0 + (m.z1 - m.z0) * e;
    P.pos.y = m.y0 + (m.y1 - m.y0) * e + Math.sin(k * Math.PI) * m.arc;
    if (k >= 1) { P.mantle = null; P.air = m.drop; P.vy = 0; P.vx *= 0.6; P.vz *= 0.6; }
  } else {
    collide(P.pos, P.radius, P.pos.y);
    const ground = Math.max(surfaceAt(P.pos.x, P.pos.z, P.pos.y), WATER - 1.1);
    if (P.air) {
      P.vy -= 24 * dt; P.pos.y += P.vy * dt; P.jumpT = (P.jumpT || 0) + dt;
      if (P.pos.y <= ground) {                                 // landing
        const hard = P.vy < -12; P.pos.y = ground; P.air = false;
        P.landT = hard ? 0.35 : 0.18; G.fx?.puff(P.pos.x, P.pos.y + 0.05, P.pos.z, 0xd6c8a8, hard ? 10 : 5, hard ? 0.5 : 0.32, hard ? 2.4 : 1.4); if (hard) { shake(0.15); if (P.vy < -17) damage(Math.round((-P.vy - 17) * 6), 'fall'); }
        P.vy = 0; sfx.step(false);
      }
    } else if (ground >= P.pos.y - 0.45) {
      P.pos.y += Math.min(ground - P.pos.y, 9 * dt) + Math.max(0, ground - P.pos.y - 9 * dt);   // walk up steps and slopes smoothly
      if (P.pos.y < ground) P.pos.y = ground;
    } else { P.air = true; P.vy = 0; P.jumpT = 0; }          // walked off an edge: fall
  }
  P.landT = Math.max(0, (P.landT || 0) - dt);
  P.mesh.rotation.y = P.rot;

  if (P.attackT > 0) P.attackT = Math.max(0, P.attackT - dt * 3);
  P.hurtT = Math.max(0, (P.hurtT || 0) - dt);
  const MS = G.meleeState?.();
  if (G.playerAct) animateHuman(P.mesh, dt, G.playerAct.speed || 0, G.playerAct);   // a cut-scene is directing you (js/acting.js)
  else animateHuman(P.mesh, dt, P.speed, { move: MS ? { pose: MS.m.pose, t: Math.min(1, MS.t / MS.dur), hit: MS.m.hit, two: MS.m.two } : P.grabbed ? { pose: 'grabbed', t: (G.time * 3) % 1 } : null, attack: MS ? 0 : P.attackT, aim: P.aiming, roll: P.rollT > 0 ? 1 - P.rollT / 0.42 : 0, block: P.blocking,
    swim: swimming, hurt: P.hurtT, combo: P.combo ? P.combo.n : 1,
    air: P.air ? Math.max(-1.5, Math.min(1, P.vy / 7)) || 0.01 : 0, climb: P.mantle ? Math.min(1, P.mantle.t) : 0, land: P.landT, crouch: P.sneak ? 1 : 0 });

  followCamera(dt, P.pos.x, P.pos.y + (G.view?.height || 1.7), P.pos.z, P.camDist, G.view?.shoulder || 0);
  syncSave();
}
// Look just ahead: low & thin → vault over it; up to 2.3 m → climb onto it.
function tryMantle(P) {
  // aim where you're moving (or facing if standing still)
  const sp = Math.hypot(P.vx || 0, P.vz || 0);
  const dirx = sp > 0.5 ? P.vx / sp : Math.sin(P.rot), dirz = sp > 0.5 ? P.vz / sp : Math.cos(P.rot), y = P.pos.y;
  for (let reach = 0.5; reach <= 1.3; reach += 0.1) {
    const px = P.pos.x + dirx * reach, pz = P.pos.z + dirz * reach;
    const top = topAt(px, pz, y + 2.35, 0.05); const h = top - y;
    if (!(h > 0.45 && h <= 2.35)) continue;
    // something above the ledge would hit your head
    if (topAt(px, pz, y + 6, 0.05) > top + 0.1) continue;
    const bx = P.pos.x + dirx * (reach + 1.1), bz = P.pos.z + dirz * (reach + 1.1);
    const beyond = topAt(bx, bz, y + 2.35, 0.2);
    if (h <= 1.35 && beyond < top - 0.3 && !blockedAt(bx, bz, P.radius)) {         // vault over
      P.mantle = { t: 0, dur: 0.42, x0: P.pos.x, z0: P.pos.z, y0: y, x1: bx, z1: bz, y1: Math.max(heightAt(bx, bz), beyond > -Infinity ? beyond : -99, y - 0.2), arc: h + 0.25, drop: true, vault: true };
      if (G.glassAt?.(px, pz) && Math.random() < 0.4) damage(4, 'glass');   // through a broken window: the glass left in the frame
    } else {                                                                     // climb up
      const ox = P.pos.x + dirx * (reach + 0.35), oz = P.pos.z + dirz * (reach + 0.35);
      P.mantle = { t: 0, dur: h > 1.3 ? 0.7 : 0.45, x0: P.pos.x, z0: P.pos.z, y0: y, x1: ox, z1: oz, y1: top, arc: 0.25, drop: false, vault: false };
    }
    P.vy = 0; sfx.step?.(false); return true;
  }
  return false;
}
const shake = v => { G.shake = Math.max(G.shake || 0, v); };
function syncSave() { const P = G.player, s = G.save.player; s.x = P.pos.x; s.z = P.pos.z; s.rot = P.rot; }

// Orbit camera around a point (used on foot and in vehicles)
// v0.49: what you're walking on, for the footstep sound
function surfaceUnder(P) {
  if (inWater(P.pos.x, P.pos.z)) return 'water';
  if (G.indoors || P.pos.y > heightAt(P.pos.x, P.pos.z) + 0.25) return 'wood';
  const b = biome(P.pos.x, P.pos.z); return b.city > 0.5 ? 'hard' : b.snow > 0.5 ? 'snow' : 'grass';
}
let indoorK = 0;
export function followCamera(dt, x, y, z, dist, shoulder = 0) {
  const P = G.player;
  if (isIso()) { isoCamera(dt, x, P.pos.y + 1.0, z); fadeOccluders(x, P.pos.y + 1.0, z); return; }
  // over-the-shoulder: shift the view to the right of the character (camera right = (cos yaw, 0, -sin yaw))
  // v0.49 indoors: closer and from higher up, looking down into the room (the roof is hidden), so walls don't block the view
  const inR = G.indoors && !G.driving; indoorK += ((inR ? 1 : 0) - indoorK) * Math.min(1, dt * 4);
  const under = !!G.camBox && !LOW_GFX;   // PC, in a room with its ceiling: a close shoulder camera at eye level instead of looking down from above
  dist = dist + (Math.min(dist, under ? 3 : 4.4) - dist) * indoorK; const pitch = under ? Math.min(P.camPitch, 0.45) : P.camPitch + (Math.max(P.camPitch, 0.9) - P.camPitch) * indoorK;
  const sh = shoulder * Math.min(1, dist / 5);
  camTarget.set(x + Math.cos(P.camYaw) * sh, y, z - Math.sin(P.camYaw) * sh);
  const cp = Math.cos(pitch);
  camPos.set(
    camTarget.x + Math.sin(P.camYaw) * cp * dist,
    camTarget.y + Math.sin(pitch) * dist,
    camTarget.z + Math.cos(P.camYaw) * cp * dist
  );
  // pull the camera in front of tall buildings instead of looking through them
  for (let t = 0.15; t <= 1.001; t += 0.085) {
    const px = camTarget.x + (camPos.x - camTarget.x) * t, py = camTarget.y + (camPos.y - camTarget.y) * t, pz = camTarget.z + (camPos.z - camTarget.z) * t;
    if (solidAt(px, py, pz)) { const k = Math.max(0.1, t - 0.1); camPos.set(camTarget.x + (camPos.x - camTarget.x) * k, camTarget.y + (camPos.y - camTarget.y) * k, camTarget.z + (camPos.z - camTarget.z) * k); break; }
  }
  const ground = heightAt(camPos.x, camPos.z) + 0.6;
  if (camPos.y < ground) camPos.y = ground;
  const B = G.camBox;   // THE LAST BREATH: inside Shelter 9 the camera stays in the room, under the ceiling
  if (B) { camPos.x = Math.max(B.x - B.hw + 0.5, Math.min(B.x + B.hw - 0.5, camPos.x)); camPos.z = Math.max(B.z - B.hd + 0.5, Math.min(B.z + B.hd - 0.5, camPos.z)); camPos.y = Math.min(camPos.y, B.ceil - 0.3); }
  G.camera.position.lerp(camPos, Math.min(1, dt * 14));
  G.camera.lookAt(camTarget);
  if (G.shake) { const k = G.shake * 0.6; G.camera.position.x += (Math.random() - 0.5) * k; G.camera.position.y += (Math.random() - 0.5) * k; }
  fadeOccluders(camTarget.x, camTarget.y, camTarget.z);
}
