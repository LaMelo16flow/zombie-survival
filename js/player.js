import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { input, down, updateMoveFromKeys } from './input.js';
import { heightAt, collide, inWater, solidAt } from './world.js';
import { WATER } from './world.js';
import { sfx } from './audio.js';
import { settleY } from './interiors.js';
import { makeHuman, animateHuman } from './characters.js';
import { clamp } from './util.js';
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
  const mesh = makeHuman({ ...look, scarf: 0xf2e6c9, pack: 0x6b5a3a, shoes: 0xe8e4e0 });
  G.scene.add(mesh);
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

export function updatePlayer(dt) {
  const P = G.player;
  updateMoveFromKeys();

  // Camera orbit
  const sens = G.settings?.sens || 1, inv = G.settings?.invertY ? -1 : 1;
  P.camYaw -= input.lookX * 0.0035 * sens;
  P.camPitch = clamp(P.camPitch + input.lookY * 0.0028 * sens * inv, -0.25, 1.1);
  if (G.driving) { G.driveUpdate(dt); followCamera(dt, P.pos.x, P.pos.y + 1.6, P.pos.z, 10); syncSave(); return; }

  // Movement relative to camera
  const sprint = down('sprint') && (P.canSprint ? P.canSprint() : true);
  const maxSpeed = (sprint && !P.blocking ? 8.5 : 4.6) * (P.speedMul || 1) * (P.combatSpeed ?? 1) * (inWater(P.pos.x, P.pos.z) ? 0.55 : 1);
  const fx = -Math.sin(P.camYaw), fz = -Math.cos(P.camYaw);
  const rx = -fz, rz = fx;
  let vx = (fx * -input.mz + rx * input.mx), vz = (fz * -input.mz + rz * input.mx);
  const mag = Math.min(1, Math.hypot(input.mx, input.mz));
  if (mag > 0.05) {
    const l = Math.hypot(vx, vz); vx /= l; vz /= l;
    P.pos.x += vx * maxSpeed * mag * dt;
    P.pos.z += vz * maxSpeed * mag * dt;
    const target = Math.atan2(vx, vz);
    let d = target - P.rot; d = Math.atan2(Math.sin(d), Math.cos(d));
    P.rot += d * Math.min(1, dt * 12);
  }
  P.moving = mag > 0.05;
  if (P.rollT > 0) P.moving = false;
  if (P.moving) { P.stepT = (P.stepT || 0) - dt * (sprint ? 1.7 : 1) * mag; if (P.stepT <= 0) { P.stepT = 0.42; sfx.step(inWater(P.pos.x, P.pos.z)); } }
  P.sprinting = sprint && P.moving;
  P.speed = mag * (sprint ? 1 : 0.55);
  if (P.elevated) {   // standing on a hunting stand: stay on the platform
    const e = P.elevated, dx = P.pos.x - e.x, dz = P.pos.z - e.z, l = Math.hypot(dx, dz);
    if (l > 0.75) { P.pos.x = e.x + dx / l * 0.75; P.pos.z = e.z + dz / l * 0.75; }
    P.pos.y = e.y;
  } else {
    collide(P.pos, P.radius);
    settleY(P.pos, dt, WATER - 1.1);   // floors, stairs; swim instead of sinking
  }
  P.mesh.rotation.y = P.rot;

  if (P.attackT > 0) P.attackT = Math.max(0, P.attackT - dt * 3);
  P.hurtT = Math.max(0, (P.hurtT || 0) - dt);
  animateHuman(P.mesh, dt, P.speed, { attack: P.attackT, aim: P.aiming, roll: P.rollT > 0 ? 1 - P.rollT / 0.42 : 0, block: P.blocking,
    swim: inWater(P.pos.x, P.pos.z) && P.pos.y < WATER - 0.6, hurt: P.hurtT, combo: P.combo ? P.combo.n : 1 });

  followCamera(dt, P.pos.x, P.pos.y + (G.view?.height || 1.7), P.pos.z, P.camDist, G.view?.shoulder || 0);
  syncSave();
}
function syncSave() { const P = G.player, s = G.save.player; s.x = P.pos.x; s.z = P.pos.z; s.rot = P.rot; }

// Orbit camera around a point (used on foot and in vehicles)
export function followCamera(dt, x, y, z, dist, shoulder = 0) {
  const P = G.player;
  // over-the-shoulder: shift the view to the right of the character (camera right = (cos yaw, 0, -sin yaw))
  const sh = shoulder * Math.min(1, dist / 5);
  camTarget.set(x + Math.cos(P.camYaw) * sh, y, z - Math.sin(P.camYaw) * sh);
  const cp = Math.cos(P.camPitch);
  camPos.set(
    camTarget.x + Math.sin(P.camYaw) * cp * dist,
    camTarget.y + Math.sin(P.camPitch) * dist,
    camTarget.z + Math.cos(P.camYaw) * cp * dist
  );
  // pull the camera in front of tall buildings instead of looking through them
  for (let t = 0.15; t <= 1.001; t += 0.085) {
    const px = camTarget.x + (camPos.x - camTarget.x) * t, py = camTarget.y + (camPos.y - camTarget.y) * t, pz = camTarget.z + (camPos.z - camTarget.z) * t;
    if (solidAt(px, py, pz)) { const k = Math.max(0.1, t - 0.1); camPos.set(camTarget.x + (camPos.x - camTarget.x) * k, camTarget.y + (camPos.y - camTarget.y) * k, camTarget.z + (camPos.z - camTarget.z) * k); break; }
  }
  const ground = heightAt(camPos.x, camPos.z) + 0.6;
  if (camPos.y < ground) camPos.y = ground;
  G.camera.position.lerp(camPos, Math.min(1, dt * 14));
  G.camera.lookAt(camTarget);
  if (G.shake) { const k = G.shake * 0.6; G.camera.position.x += (Math.random() - 0.5) * k; G.camera.position.y += (Math.random() - 0.5) * k; }
  fadeOccluders(camTarget.x, camTarget.y, camTarget.z);
}
