import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { LOCATIONS } from './locations.js';
import { heightAt } from './world.js';
import { toon, paint, merge } from './style.js';

/*
  LIVING WORLD — moving props:
  • Wind: tree tops and grass sway (done on the graphics card, costs almost nothing), stronger in storms.
  • Flags wave over every camp and over your base.
  • The mill wheel turns, the radar dish sweeps, signs swing.
  • Chimney / campfire smoke rises from faction camps and the ski lodge.
*/
import { wind } from './style.js';
export { windMaterial } from './style.js';

/* ---------- Flags ---------- */
const flags = [];
export function addFlag(x, z, color, h = 7) {
  const y = heightAt(x, z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 6), toon(0x9a9a9a)); pole.position.set(x, y + h / 2, z); pole.castShadow = true; G.scene.add(pole);
  const geo = new THREE.PlaneGeometry(2.2, 1.3, 10, 4); geo.translate(1.1, 0, 0);
  const cloth = new THREE.Mesh(geo, toon(color, { side: THREE.DoubleSide, unique: true })); cloth.position.set(x, y + h - 0.7, z); cloth.castShadow = true; G.scene.add(cloth);
  flags.push({ cloth, base: Float32Array.from(geo.attributes.position.array), ph: Math.random() * 6 });
  return cloth;
}
function waveFlags(t) {
  const s = wind.strength.value;
  for (const f of flags) {
    if (!f.cloth.visible) continue;
    const pos = f.cloth.geometry.attributes.position, b = f.base;
    for (let i = 0; i < pos.count; i++) {
      const x = b[i * 3], k = x / 2.2;                                  // the free end moves most
      pos.array[i * 3 + 2] = Math.sin(t * 4 * (0.6 + s * 0.4) + x * 2.2 + f.ph) * 0.28 * k * (0.5 + s * 0.6);
      pos.array[i * 3 + 1] = b[i * 3 + 1] - k * k * 0.25 * (1.2 - s * 0.5);
    }
    pos.needsUpdate = true; f.cloth.geometry.computeVertexNormals();
    f.cloth.rotation.y = Math.sin(t * 0.3 + f.ph) * 0.4;
  }
}

/* ---------- Spinning / swinging things ---------- */
const spinners = [];   // { obj, axis: 'x'|'y'|'z', speed, swing? }
export function addSpinner(obj, axis, speed, swing = 0) { obj.userData.keep = true; spinners.push({ obj, axis, speed, swing, base: obj.rotation[axis] }); }

/* ---------- Smoke ---------- */
const smokes = [];
let puffTex = null;   // a soft round puff, drawn once
const softPuff = () => { if (puffTex) return puffTex; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (puffTex = new THREE.CanvasTexture(c)); };
export function addSmoke(x, y, z, rate = 0.5) {
  const puffs = Array.from({ length: 12 }, (_, i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softPuff(), color: 0xd8dde3, transparent: true, opacity: 0.5, depthWrite: false })); m.userData.t = i / 12 * 4; m.userData.r = (Math.random() - 0.5) * 0.8; G.scene.add(m); return m; });
  smokes.push({ x, y, z, puffs, rate });
}

/* ---------- Fire (v0.42) ----------  flickering flame tongues over a ring of stones and logs */
const fires = [];
const FLAME = [0xff7a1a, 0xffb02e, 0xffe27a].map(c => new THREE.MeshBasicMaterial({ color: c }));
export function addFire(x, y, z, sc = 1, ring = true) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(sc); G.scene.add(g);
  if (ring) { for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), new THREE.MeshToonMaterial({ color: 0x8a8580 })); st.position.set(Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75); g.add(st); }
    for (let i = 0; i < 3; i++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.1, 6), new THREE.MeshToonMaterial({ color: 0x4a3020 })); lg.rotation.z = Math.PI / 2 - 0.25; lg.rotation.y = i * 2.1; lg.position.y = 0.18; g.add(lg); } }
  if (!ring) { const hb = 0.95 / sc, b = new THREE.Mesh(new THREE.CylinderGeometry(0.42 / sc, 0.4 / sc, hb, 12), new THREE.MeshToonMaterial({ color: 0x7a3a22 })); b.position.y = -hb / 2; g.add(b);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42 / sc, 0.03 / sc, 4, 14), new THREE.MeshToonMaterial({ color: 0x4a2a1a })); rim.rotation.x = Math.PI / 2; g.add(rim); }
  const tongues = [];
  for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.22 - (i % 3) * 0.04, 0.9, 6).translate(0, 0.45, 0), FLAME[i % 3]); const a = i / 7 * 6.283;
    f.position.set(Math.cos(a) * 0.22 * (i % 2), 0.15, Math.sin(a) * 0.22 * (i % 2)); g.add(f); tongues.push({ f, ph: Math.random() * 6, base: 0.7 + (i % 3) * 0.25 }); }
  fires.push({ g, tongues, x, z });
  return g;
}
export function removeFire(g) { const i = fires.findIndex(f => f.g === g); if (i >= 0) fires.splice(i, 1); g.removeFromParent(); }
export const propSystem = {
  init() {
    // a flag over every faction camp, smoke from their fires, smoke from the lodge chimney
    const FLAG = { haven: 0x7fb069, wolves: 0xd1495b, order: 0xe9d8a6 };
    for (const L of LOCATIONS) {
      if (L.faction) { (G.campFlags ||= {})[L.faction] = addFlag(L.x + 4, L.z + 4, FLAG[L.faction], 9);   // cut-scenes raise it (chapters.js)
        addSmoke(L.x - 3, heightAt(L.x - 3, L.z + 2) + 1.2, L.z + 2); addFire(L.x - 3, heightAt(L.x - 3, L.z + 2), L.z + 2); }
      if (L.type === 'raider' || L.type === 'military') { const bx = L.x + 9, bz = L.z - 7; addFire(bx, heightAt(bx, bz) + 0.95, bz, 0.7, false); addSmoke(bx, heightAt(bx, bz) + 1.6, bz, 0.4); }
      if (L.type === 'lodge') addSmoke(L.x + 5, heightAt(L.x, L.z) + 7.5, L.z - 6, 0.7);
    }
    G.addFlag = addFlag;
  },
  update(dt) {
    const t = G.time, W = G.weather;
    wind.strength.value += (((W ? 0.6 + W.wind * 1.8 : 1)) - wind.strength.value) * Math.min(1, dt);
    wind.time.value = t;
    waveFlags(t);
    for (const s of spinners) s.obj.rotation[s.axis] = s.swing ? s.base + Math.sin(t * s.speed) * s.swing : s.obj.rotation[s.axis] + s.speed * dt;
    const cam = G.camera.position;
    for (const F of fires) { const near = Math.hypot(F.x - cam.x, F.z - cam.z) < 140; F.g.visible = near; if (!near) continue;
      for (const T of F.tongues) { const k = T.base * (0.75 + 0.35 * Math.sin(t * 9 + T.ph) * Math.sin(t * 13.7 + T.ph * 2)); T.f.scale.set(1 - k * 0.15, k, 1 - k * 0.15); T.f.rotation.z = Math.sin(t * 5 + T.ph) * 0.18; } }
    for (const sm of smokes) {
      const near = Math.hypot(sm.x - cam.x, sm.z - cam.z) < 260;
      for (const p of sm.puffs) {
        p.visible = near; if (!near) continue;
        p.userData.t = (p.userData.t + dt * sm.rate) % 4; const k = p.userData.t / 4;
        p.position.set(sm.x + Math.sin(k * 5 + t * 0.3) * k * 1.5 + (W?.wind || 0.2) * k * 6, sm.y + k * 9, sm.z + Math.cos(k * 4) * k);
        p.scale.setScalar(1.0 + k * 4.2); p.material.rotation += p.userData.r * dt; p.material.opacity = 0.5 * (1 - k) * Math.min(1, k * 8);
      }
    }
  }
};
