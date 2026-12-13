import { G } from './state.js';
import { heightAt } from './world.js';
import { animateHuman, setMood, setTalk } from './characters.js';
import { settleY } from './interiors.js';

/*
  THE LAST BREATH: acting in the cut-scenes.
  direct(n, cue) takes an NPC out of its own head for a while: it walks or runs where it's told, faces where
  it's told, holds a pose (sit, sharpen, mask, cough, cross, talk, in bed) and swings its weapon on cue.
  release(n) gives it back to the NPC system. The player is directed through G.playerAct (see player.js).
  Cue fields: to [x,z], speed (m/s), face (angle, or [x,z] to look at), y (fixed height), vy (falling),
  swing (seconds between swings), mood, talk, sit, sharpen, mask, cough, cross, headY, bed/lie.
*/
const POSES = ['sit', 'sharpen', 'mask', 'cough', 'cross', 'headY', 'bed', 'talk'];
export function direct(n, cue) {
  if (!n) return n;
  n.cine = Object.assign(n.cine || {}, cue);
  if (cue.to) n.cine.arrived = false;
  return n;
}
export function release(n) { if (n?.cine) { n.cine = null; if (n.mesh) setMood(n.mesh, null); } }

const turnTo = (n, a, dt, rate) => { const r = Math.atan2(Math.sin(a - n.rot), Math.cos(a - n.rot)); n.rot += r * Math.min(1, dt * rate); };
// one frame of acting (called by the NPC system for every NPC with a cue)
export function act(n, dt) {
  const c = n.cine; let v = 0;
  n.mesh.visible = !n.mesh.userData.loading;   // (a realistic body still downloading stays hidden)
  if (c.to) {
    const dx = c.to[0] - n.pos.x, dz = c.to[1] - n.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.12) {
      turnTo(n, Math.atan2(dx, dz), dt, c.speed > 4 ? 12 : 7);
      v = Math.min(c.speed || 1.6, d * 4);
      n.pos.x += Math.sin(n.rot) * v * dt; n.pos.z += Math.cos(n.rot) * v * dt;
    } else { c.to = null; c.arrived = true; }
  }
  if (!c.to && c.face != null) turnTo(n, Array.isArray(c.face) ? Math.atan2(c.face[0] - n.pos.x, c.face[1] - n.pos.z) : c.face, dt, 5);
  // height: falling (a drop from above), held at a height, or on the ground / a floor
  let air = 0;
  if (c.vy != null) {
    c.vy -= 22 * dt; n.pos.y += c.vy * dt; air = Math.max(-1.5, c.vy / 7);
    const g = heightAt(n.pos.x, n.pos.z); if (n.pos.y <= g) { n.pos.y = g; c.vy = null; c.landT = 0.4; }
  } else if (c.y != null) n.pos.y = c.y;
  else settleY(n.pos, dt);
  c.landT = Math.max(0, (c.landT || 0) - dt);
  // swinging: one blow every `swing` seconds
  n.attackT = Math.max(0, (n.attackT || 0) - dt * 3);
  if (c.swing) { c.swingT = (c.swingT ?? 0) - dt; if (c.swingT <= 0) { c.swingT = c.swing; n.attackT = 1; } }
  n.mesh.rotation.y = n.rot;
  setMood(n.mesh, c.mood || null);
  if (c.talk) setTalk(n.mesh, 0.3);
  const pose = POSES.some(k => c[k]) || c.bed != null;
  animateHuman(n.mesh, dt, v / 8, { attack: n.attackT, weapon: c.talk ? '' : n.weapon, npc: true, air: air || 0, land: c.landT,
    sit: c.sit, sharpen: c.sharpen, mask: c.mask, cough: c.cough, cross: c.cross, headY: c.headY, bed: c.bed, lie: c.lie, cinePose: pose });
  n.speed = v / 8;
}
