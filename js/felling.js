import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { spots, treeParts, heightAt, addCircle, removeCollider } from './world.js';
import { burst, shake } from './effects.js';
import { sfx } from './audio.js';
import { toast } from './ui.js';

/*
  TREE FELLING: each chop shakes the tree and cuts a wedge of pale fresh wood into the trunk.
  The last chop drops it: it creaks, tips away from you, speeds up, hits the ground with a thud and a cloud
  of ash, the crown breaks up, and the trunk is cut into logs (bonus wood). A stump stays behind until the
  tree grows back. Which trees are down comes from G.save.world.gathered, so it survives saving.
*/
export const TREE_CHOPS = 4;
const WOOD = 0xd8b483, BARK = 0x5a3d28;
let scene = null;
export const live = [];   // trees being shaken, falling or lying as logs
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const used = s => (G.save?.world?.gathered || {})['tree' + s.i] || 0;

// the tile mesh and slot a tree's trunk / crown ended up in after the world split its instances
const parts = s => [[treeParts.trunk, s.trunk], [s.pine ? treeParts.pine : treeParts.round, s.crown]].map(([im, id]) => ({ im, id, at: im.userData.where[id] }));
function setInst(s, mat) {   // mat(original matrix) → the matrix to show; null hides the tree
  for (const p of parts(s)) { if (!p.at) continue; const [t, j] = p.at; p.im.getMatrixAt(p.id, M4); t.setMatrixAt(j, mat ? mat(M4) : M4.makeScale(0, 0, 0)); t.instanceMatrix.needsUpdate = true; }
}
const restore = s => setInst(s, m => m);

function stump(s) {
  const y = heightAt(s.x, s.z), r = 0.3 * s.sc, g = new THREE.Group();
  const side = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.25, 0.5 * s.sc, 9), new THREE.MeshLambertMaterial({ color: BARK }));
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.04, 12), new THREE.MeshLambertMaterial({ color: WOOD }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.35, r * 0.45, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xa07850 }));
  side.position.y = 0.2 * s.sc; top.position.y = 0.46 * s.sc; ring.position.y = 0.485 * s.sc;
  g.add(side, top, ring); g.position.set(s.x, y - 0.05, s.z); side.castShadow = true; scene.add(g); return g;
}
function fell(s) {            // instantly: hide the tree, leave a stump, let people walk through
  setInst(s, null); s.stump = s.stump || stump(s);
  if (s.coll) { removeCollider(s.coll); s.coll = null; }
  s.down = true;
}
function regrow(s) {
  restore(s); if (s.stump) { scene.remove(s.stump); s.stump = null; }
  if (s.notch) { scene.remove(s.notch); s.notch = null; }
  if (!s.coll) s.coll = addCircle(s.x, s.z, 0.5 * s.sc);
  s.down = false;
}

// a wedge of fresh wood cut into the side that faces you; it grows with every chop
function notch(s, k, dir) {
  if (!s.notch) { s.notch = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: WOOD })); scene.add(s.notch); }
  const r = 0.3 * s.sc, f = k / TREE_CHOPS, n = s.notch;
  n.scale.set(0.42 * s.sc, 0.28 * s.sc * (0.5 + f), 0.08 + f * r);
  n.position.set(s.x - dir.x * (r - n.scale.z / 2 + 0.03), heightAt(s.x, s.z) + 0.75 * s.sc, s.z - dir.z * (r - n.scale.z / 2 + 0.03));
  n.rotation.y = Math.atan2(dir.x, dir.z);
}

export function chopTree(s) {
  if (!scene || s.down) return false;
  const pl = G.player.pos, dir = new THREE.Vector3(s.x - pl.x, 0, s.z - pl.z).normalize();   // away from you
  const k = used(s);
  notch(s, k, dir);
  if (k < TREE_CHOPS) { live.push({ s, kind: 'shake', t: 0, dir }); return false; }
  startFall(s, dir); return true;
}

function startFall(s, dir) {
  const [tp, cp] = parts(s);
  tp.im.getMatrixAt(tp.id, M4); M4.decompose(P, Q, S);
  const base = new THREE.Group(); base.position.copy(P); scene.add(base);
  const pivot = new THREE.Group(); base.add(pivot);
  const trunk = new THREE.Mesh(tp.im.geometry, tp.im.material); trunk.quaternion.copy(Q); trunk.scale.copy(S);
  const c = new THREE.Color(); cp.im.getColorAt(cp.id, c);
  const crown = new THREE.Mesh(cp.im.geometry, new THREE.MeshLambertMaterial({ vertexColors: true, color: c }));
  cp.im.getMatrixAt(cp.id, M4); M4.decompose(new THREE.Vector3(), crown.quaternion, crown.scale);
  trunk.castShadow = crown.castShadow = true; pivot.add(trunk, crown);
  setInst(s, null);
  if (s.coll) { removeCollider(s.coll); s.coll = null; }
  s.down = true; s.stump = stump(s);
  if (s.notch) { scene.remove(s.notch); s.notch = null; }
  sfx.creak?.();
  live.push({ s, kind: 'fall', t: 0, a: 0.03, v: 0, dir, axis: new THREE.Vector3().crossVectors(UP, dir).normalize(), base, pivot, trunk, crown, bounced: false });
}

function land(f) {
  const s = f.s, L = 6.5 * s.sc, d = Math.hypot(G.player.pos.x - s.x, G.player.pos.z - s.z);
  sfx.treefall?.(); shake(Math.max(0, 0.35 - d * 0.012));
  for (let i = 1; i <= 4; i++) burst(s.x + f.dir.x * L * i / 4, heightAt(s.x, s.z) + 0.4, s.z + f.dir.z * L * i / 4, 0x9a8a78, 8, 3, 0.16);   // ash and dust thrown up
}

function buck(f) {            // the crown breaks up and the trunk is cut into logs
  const s = f.s, y0 = heightAt(s.x, s.z);
  burst(s.x + f.dir.x * 5 * s.sc, y0 + 1, s.z + f.dir.z * 5 * s.sc, 0x6a5a3a, 16, 4, 0.14);
  f.base.remove(f.pivot);
  const logs = new THREE.Group(), bark = new THREE.MeshLambertMaterial({ color: BARK }), end = new THREE.MeshLambertMaterial({ color: WOOD });
  const geo = new THREE.CylinderGeometry(0.22 * s.sc, 0.24 * s.sc, 1.1 * s.sc, 9).rotateZ(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group(), side = new THREE.Mesh(geo, bark);
    for (const e of [-1, 1]) { const cap = new THREE.Mesh(new THREE.CircleGeometry(0.21 * s.sc, 10).rotateY(e * Math.PI / 2), end); cap.position.x = e * 0.56 * s.sc; g.add(cap); }
    side.castShadow = true; g.add(side);
    const dd = (0.9 + i * 1.25) * s.sc, x = s.x + f.dir.x * dd, z = s.z + f.dir.z * dd;
    g.position.set(x - s.x + (Math.random() - 0.5) * 0.3, heightAt(x, z) - y0 + 0.2 * s.sc, z - s.z + (Math.random() - 0.5) * 0.3);
    g.rotation.y = Math.atan2(f.dir.x, f.dir.z) + Math.PI / 2 + (Math.random() - 0.5) * 0.4;
    logs.add(g);
  }
  f.base.add(logs); f.logs = logs;
  const inv = G.save.inv, n = 3 + Math.round(Math.random() * 2);
  inv.wood = (inv.wood || 0) + n; toast(`The tree is down: +${n} wood from the logs`, 2); sfx.pickup?.();
}

export const fellingSystem = {
  init(ctx) { scene = ctx?.scene || G.scene; this.next = 0; },
  update(dt) {
    if (!scene) scene = G.scene;
    if (!scene || !treeParts.trunk) return;
    // keep the world in step with the save: used-up trees are stumps; trees that grew back stand again
    if ((this.next -= dt) <= 0 && G.save) { this.next = 1.5;
      for (const s of spots.tree) { if (s.busy) continue; const gone = used(s) >= TREE_CHOPS;
        if (gone && !s.down) fell(s); else if (!gone && s.down) regrow(s);
        else if (!gone && !used(s) && s.notch) { scene.remove(s.notch); s.notch = null; } } }
    for (let i = live.length - 1; i >= 0; i--) {
      const f = live[i], s = f.s; f.t += dt; s.busy = true;
      if (f.kind === 'shake') {     // a short shudder up the tree, leaning away from the blow
        const a = Math.sin(f.t * 38) * 0.05 * Math.max(0, 1 - f.t / 0.35);
        setInst(s, m => { m.decompose(P, Q, S); const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(UP, f.dir).normalize(), a); return M4.compose(P, tilt.multiply(Q), S); });
        if (f.t > 0.35) { restore(s); s.busy = false; live.splice(i, 1); }
        continue;
      }
      if (f.kind === 'fall') {      // a falling pole: slow to start, then fast, one small bounce, then still
        if (f.t < 0.5) { f.pivot.quaternion.setFromAxisAngle(f.axis, f.a + Math.sin(f.t * 30) * 0.01); continue; }   // it creaks first
        if (!f.landed) {
          f.v += 2.6 * Math.sin(f.a) * dt * 2.2; f.a += f.v * dt;
          if (f.a >= Math.PI / 2 - 0.06) { f.a = Math.PI / 2 - 0.06; if (!f.bounced) { f.bounced = true; f.v = -f.v * 0.18; land(f); } else { f.landed = true; f.lt = f.t; } }
          f.pivot.quaternion.setFromAxisAngle(f.axis, f.a);
          continue;
        }
        if (!f.logs && f.t - f.lt > 1.2) {
          const k = Math.max(0, 1 - (f.t - f.lt - 1.2) / 0.5); f.crown.scale.multiplyScalar(k > 0.02 ? 0.88 : 0);   // the crown crumbles away
          if (k <= 0) buck(f);
          continue;
        }
        if (f.logs && f.t - f.lt > 90) {   // logs sink away after a while
          f.base.position.y -= dt * 0.2;
          if (f.t - f.lt > 95) { scene.remove(f.base); s.busy = false; live.splice(i, 1); }
        }
      }
    }
  }
};
