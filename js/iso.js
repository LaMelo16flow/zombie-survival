import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { SEE } from './style.js';
import { input, isTouch, pad } from './input.js';

/*
  ISOMETRIC VIEW (Zomboid-style, the default; Settings › Camera › Behind brings back the over-the-shoulder camera).
  • The camera hangs at a fixed angle south-east of you, looking down; the mouse wheel zooms.
  • WASD moves up/down/left/right on the screen; you face the mouse when you swing, shoot or hold the right button.
  • Walls, roofs and trees between the camera and you are cut down (style.js SEE); indoors the ceiling goes.
*/
export const ISO = { yaw: Math.PI / 4, pitch: 0.64, fov: 26, dist: 34 };
export const isIso = () => G.settings?.camera !== 'third';

const mouse = { x: innerWidth / 2, y: innerHeight / 2, seen: false };
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; });
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), ndc = new THREE.Vector2();

// the point under the mouse, at your waist height
export function aimPoint() {
  if (!mouse.seen || !G.camera || !G.player) return null;
  ndc.set(mouse.x / innerWidth * 2 - 1, -(mouse.y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, G.camera);
  plane.constant = -(G.player.pos.y + 1.0);
  return ray.ray.intersectPlane(plane, hit) ? hit : null;
}
export function aimYaw() { const p = aimPoint(), P = G.player; return p ? Math.atan2(p.x - P.pos.x, p.z - P.pos.z) : P.rot; }
export const usesMouse = () => mouse.seen && !pad.on;

const target = new THREE.Vector3(), want = new THREE.Vector3();
export function isoCamera(dt, x, y, z, snap = false) {
  const P = G.player, d = ISO.dist * (G.view?.zoom || 1), cp = Math.cos(ISO.pitch);
  target.set(x, y, z);
  want.set(x + Math.sin(ISO.yaw) * cp * d, y + Math.sin(ISO.pitch) * d, z + Math.cos(ISO.yaw) * cp * d);
  if (snap || G.camera.position.distanceToSquared(want) > 400) G.camera.position.copy(want);
  else G.camera.position.lerp(want, Math.min(1, dt * 10));
  G.camera.lookAt(target.x + (G.camera.position.x - want.x), target.y + (G.camera.position.y - want.y), target.z + (G.camera.position.z - want.z));
  if (G.shake) { const k = G.shake * 0.6; G.camera.position.x += (Math.random() - 0.5) * k; G.camera.position.y += (Math.random() - 0.5) * k; }
  // the see-through hole follows you
  SEE.uSee.value.set(P.pos.x, P.pos.y, P.pos.z, 3.0);
  SEE.uSeeD.value.set(Math.sin(ISO.yaw), Math.cos(ISO.yaw), Math.tan(ISO.pitch), G.indoors || G.camBox ? 2.3 : 0);
}
export function seeOff() { SEE.uSee.value.w = 0; SEE.uSeeD.value.w = 0; }

// called every frame (main.js): body class for the cursor/crosshair, the hole off while a cut-scene films
export function isoFrame() {
  const on = isIso() && !isTouch;
  document.body.classList.toggle('iso', isIso());
  input.iso = isIso();
  if (document.body.classList.contains('cine') || !isIso()) seeOff();
  if (on && document.pointerLockElement) document.exitPointerLock?.();
}
