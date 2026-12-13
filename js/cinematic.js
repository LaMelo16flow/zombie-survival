/*
  CINEMATIC — when you talk to someone the game cuts to a film shot: letterbox bars, the HUD
  fades away, the camera moves over your shoulder onto the speaker's face and slowly pushes in;
  the speaker's head moves while their voice plays. Story moments get a slow orbit around you
  while the narrator reads. When the dialogue closes, it cuts back to gameplay.
*/
import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { setGhost } from './player.js';
import { wallBetween, blockedAt } from './world.js';

let act = null, hiddenT = 0;
const tgt = new THREE.Vector3();
const modalOpen = () => !document.getElementById('modal')?.classList.contains('hidden');

function start(mode, n) {
  const fresh = !act;
  act = { mode, n, t: fresh ? 0 : act.t, side: act?.n === n ? act.side : (Math.random() < 0.5 ? 1 : -1) };
  hiddenT = 0;
  document.body.classList.add('cine');
  if (fresh) G.sfx?.whoosh?.();
}
export function end() {
  if (!act) return;
  if (act?.n?.mesh?.userData.anim) act.n.mesh.userData.anim.speaking = false;
  act = null; document.body.classList.remove('cine'); setGhost(G.player.mesh, false);
  G.camera.clearViewOffset(); G.camera.updateProjectionMatrix();
  G.voice?.stop();
}
export const cinematic = {
  focus(n) { if (n?.pos && G.settings?.cinematic !== false) { if (n.mesh) n.mesh.visible = true; start('speaker', n); } },
  narrate() { if (G.settings?.cinematic !== false) start('narrate', null); },
  end,
  get active() { return !!act; },
  update(dt) {
    if (!act) return;
    if (!modalOpen()) { hiddenT += dt; if (hiddenT > 0.12) return end(); } else hiddenT = 0;
    act.t += dt;
    const P = G.player.pos, cam = G.camera, t = act.t;
    // the dialogue sits on the right: frame the subject in the left part of the screen
    const w = innerWidth, h = innerHeight; cam.setViewOffset(w, h, w * 0.2, 0, w, h);
    if (act.mode === 'speaker' && act.n?.alive !== false) {
      const N = act.n.pos;
      let dx = N.x - P.x, dz = N.z - P.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const rx = dz * act.side, rz = -dx * act.side;                 // over the player's shoulder
      // over the shoulder: a fixed distance from the speaker, to the side of the player's head
      const back = 3.0 - Math.min(t, 8) * 0.07;
      cam.position.set(N.x - dx * back + rx * 1.45, N.y + 1.85, N.z - dz * back + rz * 1.45);
      // a wall, car or building in the way: try the other shoulder, then closer in, so the camera never ends up inside something
      if (act.t < 0.05 || (act.chk = (act.chk || 0) + dt) > 0.5) { act.chk = 0;
        const ok = (px, pz) => !blockedAt(px, pz, 0.25) && !wallBetween(N.x, N.z, px, pz, N.y + 1.6);
        if (!ok(cam.position.x, cam.position.z)) {
          const tries = [[-1, back], [1, back * 0.6], [-1, back * 0.6], [1, 1.4], [-1, 1.4]];
          for (const [sd, bk] of tries) { const s2 = act.side * sd, x = N.x - dx * bk + dz * s2 * 1.2, z = N.z - dz * bk - dx * s2 * 1.2; if (ok(x, z)) { act.side = s2; act.close = bk; break; } }
        } }
      if (act.close) cam.position.set(N.x - dx * act.close + dz * act.side * 1.2, N.y + 1.85, N.z - dz * act.close - dx * act.side * 1.2);
      tgt.set(N.x + rx * 0.35, N.y + 1.45, N.z + rz * 0.35);
      cam.lookAt(tgt);
      // if you stand right in front of the lens, you turn see-through for the shot
      setGhost(G.player.mesh, Math.hypot(cam.position.x - P.x, cam.position.z - P.z) < 1.5);
      // the two face each other
      G.player.mesh.rotation.y = Math.atan2(dx, dz);
      act.n.rot = Math.atan2(-dx, -dz); act.n.mesh.rotation.y = act.n.rot;
      const parts = act.n.mesh.userData.parts;
      if (act.n.mesh.userData.anim) act.n.mesh.userData.anim.speaking = !!G.voice?.speaking();
      if (parts) parts.head.rotation.x = G.voice?.speaking() ? Math.sin(t * 13) * 0.05 + Math.sin(t * 3.1) * 0.04 : parts.head.rotation.x * 0.9;
    } else {
      const a = G.player.camYaw + Math.PI * 0.25 + t * 0.06;
      cam.position.set(P.x + Math.sin(a) * 6.5, P.y + 2.4 + Math.sin(t * 0.3) * 0.2, P.z + Math.cos(a) * 6.5);
      tgt.set(P.x, P.y + 1.3, P.z); cam.lookAt(tgt);
    }
    cam.updateProjectionMatrix();
  }
};
