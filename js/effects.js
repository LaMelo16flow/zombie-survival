import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { SOFT_DOT } from './style.js';
import { heightAt, WATER } from './world.js';
import { quality, settings } from './settings.js';

// Anime hit effects: blood/dust bursts, white impact stars, camera shake.
const MAX = 400;
let parts, stars = [];
const pool = [];   // {x,y,z,vx,vy,vz,life,max,size}
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();

function starGeo() {
  const sh = new THREE.Shape();
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 0.22 : (i % 4 === 0 ? 1 : 0.6); i ? sh.lineTo(Math.sin(a) * r, Math.cos(a) * r) : sh.moveTo(0, r); }
  return new THREE.ShapeGeometry(sh);
}

// effects right in front of the camera fill the screen (a cut-scene camera can stand in the middle of a fight): skip them
const nearLens = (x, y, z, r2) => { const c = G.camera?.position; return !!c && (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2 < r2; };
export function burst(x, y, z, color, n = 8, speed = 4, size = 0.12) {
  if (nearLens(x, y, z, 12)) return;
  for (let i = 0; i < n; i++) {
    if (pool.length >= MAX) pool.shift();
    const a = Math.random() * Math.PI * 2, up = Math.random();
    pool.push({ x, y, z, vx: Math.sin(a) * speed * (0.4 + Math.random()), vy: speed * (0.4 + up), vz: Math.cos(a) * speed * (0.4 + Math.random()),
      life: 0, max: 0.5 + Math.random() * 0.4, size: size * (0.6 + Math.random() * 0.8), color });
  }
}
export function impact(x, y, z, color = 0xffffff, size = 0.6) {
  if (nearLens(x, y, z, 12)) return;
  const st = stars.find(t => t.t >= t.max); if (!st) return;
  st.mesh.position.set(x, y, z); st.mesh.material.color.set(color); st.t = 0; st.size = size; st.mesh.visible = true;
  st.mesh.rotation.z = Math.random() * 6;
}
/* ---- v0.42: dust puffs, ground decals (blood, scorch), rain splashes ---- */
const PMAX = 160, puffs = [];       // {x,y,z,vx,vy,vz,life,max,size,color}
let puffMesh, decals = [], rings, ringPool = [];
export function puff(x, y, z, color = 0xd9ccb0, n = 5, size = 0.35, spread = 1.2) {
  if (nearLens(x, y, z, 16)) return;
  for (let i = 0; i < n; i++) {
    if (puffs.length >= PMAX) puffs.shift();
    const a = Math.random() * 6.283, sp = spread * (0.4 + Math.random() * 0.8);
    puffs.push({ x: x + Math.sin(a) * 0.2, y, z: z + Math.cos(a) * 0.2, vx: Math.sin(a) * sp, vy: 0.4 + Math.random() * 0.6, vz: Math.cos(a) * sp,
      life: 0, max: 0.55 + Math.random() * 0.45, size: size * (0.7 + Math.random() * 0.6), color });
  }
}
// v0.49: blood sprayed on a wall: a splat standing upright, facing back along the hit (nx, nz = hit direction)
const wallDecals = [];
export function wallDecal(x, y, z, nx, nz) {
  let d = wallDecals.find(o => !o.mesh.visible) || wallDecals.reduce((a, b) => (a.t > b.t ? a : b), wallDecals[0]); if (!d) return;
  d.mesh.position.set(x, y, z); d.mesh.rotation.set(0, Math.atan2(-nx, -nz), Math.random() * 6);
  const k = 0.35 + Math.random() * 0.3; d.mesh.scale.set(k, k * (1.2 + Math.random() * 0.6), 1); d.t = 0; d.ttl = 90; d.r = k; d.mesh.visible = true;
}
// a flat mark on the ground that fades away after a while
export function decal(x, z, r = 0.9, color = 0x5e0d10, ttl = 60) {
  let d = decals.find(o => !o.mesh.visible); if (!d) { d = decals.reduce((a, b) => (a.t > b.t ? a : b)); }
  const y = heightAt(x, z); if (y < WATER) return;
  d.mesh.position.set(x, y + 0.04, z); d.mesh.rotation.z = Math.random() * 6; d.mesh.material.color.set(color);
  d.mesh.scale.set(r * (0.8 + Math.random() * 0.5), r * (0.6 + Math.random() * 0.5), 1); d.r = d.mesh.scale.x; d.t = 0; d.ttl = ttl; d.mesh.visible = true;
}
function splatGeo() {   // an irregular splat
  const sh = new THREE.Shape(), N = 14;
  for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, r = 0.7 + Math.random() * 0.35 + (i % 4 === 0 ? 0.25 : 0); i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(r, 0); }
  return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).rotateX(Math.PI / 2);
}
// a ring that sweeps out across the ground (screamer's scream, bash impacts)
const waves = [];
export function shockwave(x, y, z, color = 0xffffff, R = 12, dur = 0.7) {
  if (document.body.classList.contains('cine')) return;   // a cut-scene camera would sit inside the ring: the whole frame washes out
  let w = waves.find(o => o.t >= o.dur); if (!w) return;
  w.mesh.position.set(x, y + 0.15, z); w.mesh.material.color.set(color); w.R = R; w.dur = dur; w.t = 0; w.mesh.visible = true;
}
// sunlit pollen floating around you on clear days (v0.47); off on Low quality
let motes, motePos, moteVel;
const MOTES = 70, MBOX = 26;
export const shake = amt => { if (settings.shake === false) return; G.shake = Math.min(0.5, (G.shake || 0) + amt); };

export const effectsSystem = {
  init() {
    parts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX);
    parts.count = 0; parts.frustumCulled = false; G.scene.add(parts);
    const geo = starGeo();
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      mesh.renderOrder = 10; mesh.visible = false; G.scene.add(mesh);
      stars.push({ mesh, t: 1, max: 0.18, size: 0.6 });
    }
    // dust puffs
    puffMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }), PMAX);
    puffMesh.count = 0; puffMesh.frustumCulled = false; G.scene.add(puffMesh);
    // ground decals
    const sg = splatGeo();
    for (let i = 0; i < 48; i++) { const m = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ color: 0x5e0d10, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.rotation.order = 'XYZ'; m.visible = false; m.renderOrder = 2; G.scene.add(m); decals.push({ mesh: m, t: 0, ttl: 60, r: 1 }); }
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(splatGeo(), new THREE.MeshBasicMaterial({ color: 0x5e0d10, transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: true }));
      m.visible = false; m.renderOrder = 2; G.scene.add(m); wallDecals.push({ mesh: m, t: 0, ttl: 90, r: 1 }); }
    // rain splashes: little rings that open on the ground around you
    rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.7, 1, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.45, depthWrite: false }), 90);
    rings.count = 0; rings.frustumCulled = false; G.scene.add(rings);
    { const g = new THREE.BufferGeometry(); motePos = new Float32Array(MOTES * 3); moteVel = new Float32Array(MOTES * 3);
      for (let i = 0; i < MOTES; i++) { for (let k = 0; k < 3; k++) { motePos[i * 3 + k] = Math.random() * MBOX; moteVel[i * 3 + k] = (Math.random() - 0.5) * 0.25; } motePos[i * 3 + 1] *= 0.25; }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
      motes = new THREE.Points(g, new THREE.PointsMaterial({ map: SOFT_DOT, color: 0xfff2c4, size: 0.07, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      motes.frustumCulled = false; G.scene.add(motes); }
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      mesh.visible = false; mesh.frustumCulled = false; G.scene.add(mesh); waves.push({ mesh, t: 1, dur: 1, R: 1 });
    }
    G.on('zombieKilled', zb => { burst(zb.pos.x, zb.pos.y + 1, zb.pos.z, 0x7a0f14, 14, 5, 0.14); burst(zb.pos.x, zb.pos.y + 0.2, zb.pos.z, 0xb8a888, 8, 2, 0.2);
      decal(zb.pos.x + (Math.random() - 0.5) * 0.6, zb.pos.z + (Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.5); puff(zb.pos.x, zb.pos.y + 0.15, zb.pos.z, 0xc9bb9c, 6, 0.4, 1.6); });
    G.on('explosion', e => { if (!e) return; decal(e.x, e.z, 3.2, 0x2a2420, 90); puff(e.x, (e.y ?? heightAt(e.x, e.z)) + 0.5, e.z, 0x6a6460, 16, 1.1, 4); });
    G.fx = { puff, decal };
    G.on('npcDied', n => burst(n.pos.x, n.pos.y + 1, n.pos.z, 0x9a1018, 12, 4, 0.12));
  },
  update(dt) {
    let k = 0;
    for (let i = pool.length - 1; i >= 0; i--) {
      const o = pool[i]; o.life += dt;
      if (o.life > o.max) { pool.splice(i, 1); continue; }
      o.vy -= 14 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      const sc = o.size * (1 - o.life / o.max);
      m.compose(p.set(o.x, o.y, o.z), q, s.set(sc, sc, sc));
      parts.setMatrixAt(k, m); parts.setColorAt(k, c.set(o.color)); k++;
    }
    parts.count = k; parts.instanceMatrix.needsUpdate = true; if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
    for (const st of stars) {
      if (st.t >= st.max) { st.mesh.visible = false; continue; }
      st.t += dt; const f = st.t / st.max;
      st.mesh.scale.setScalar(st.size * (0.4 + f * 0.9)); st.mesh.material.opacity = 1 - f;
      st.mesh.quaternion.copy(G.camera.quaternion);
    }
    if (G.shake) { G.shake = Math.max(0, G.shake - dt * 1.5); }
    // puffs: drift, swell, then shrink away
    k = 0;
    for (let i = puffs.length - 1; i >= 0; i--) {
      const o = puffs[i]; o.life += dt; if (o.life > o.max) { puffs.splice(i, 1); continue; }
      const f = o.life / o.max; o.vx *= 1 - dt * 3; o.vz *= 1 - dt * 3; o.vy *= 1 - dt * 1.5;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      const sc = o.size * (0.5 + f * 1.6) * (f > 0.6 ? 1 - (f - 0.6) / 0.4 : 1);
      m.compose(p.set(o.x, o.y, o.z), q, s.set(sc, sc * 0.8, sc)); puffMesh.setMatrixAt(k, m); puffMesh.setColorAt(k, c.set(o.color)); k++;
    }
    puffMesh.count = k; puffMesh.instanceMatrix.needsUpdate = true; if (puffMesh.instanceColor) puffMesh.instanceColor.needsUpdate = true;
    // decals fade by shrinking at the end of their life
    for (const d of wallDecals) { if (!d.mesh.visible) continue; d.t += dt; if (d.t > d.ttl) d.mesh.visible = false; }
    for (const d of decals) { if (!d.mesh.visible) continue; d.t += dt; const left = d.ttl - d.t;
      if (left < 0) d.mesh.visible = false; else if (left < 4) d.mesh.scale.x = d.mesh.scale.y = d.r * left / 4; }
    // rain splashes
    const rain = (G.weather?.rain || 0) * (G.save?.world && !(G.player?.indoor) ? 1 : 0);
    if (rain > 0.15 && G.player) { const P = G.player.pos;
      for (let i = 0; i < Math.round(rain * 6); i++) { if (ringPool.length >= 90) ringPool.shift();
        const a = Math.random() * 6.283, r = 1 + Math.random() * 14, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; ringPool.push({ x, y: heightAt(x, z) + 0.05, z, t: 0 }); } }
    k = 0;
    for (let i = ringPool.length - 1; i >= 0; i--) { const o = ringPool[i]; o.t += dt; if (o.t > 0.35) { ringPool.splice(i, 1); continue; }
      const sc = 0.05 + o.t * 0.7; m.compose(p.set(o.x, Math.max(o.y, WATER + 0.06), o.z), q.identity(), s.set(sc, 1, sc)); rings.setMatrixAt(k++, m); }
    rings.count = k; rings.instanceMatrix.needsUpdate = true;
    if (motes) {
      const h = G.save?.world?.hour ?? 12, W = G.weather || {}, day = h > 7 && h < 18.5 ? 1 : 0;
      const want = day * (1 - (W.rain || 0)) * (1 - (W.fog || 0)) * (quality() === 'low' ? 0 : 1) * 0.85;
      motes.material.opacity += (want - motes.material.opacity) * Math.min(1, dt);
      motes.visible = motes.material.opacity > 0.02;
      if (motes.visible) {
        const c = G.camera.position, wind = (W.wind || 0.2) * 0.6, gy = heightAt(c.x, c.z), disp = motes.geometry.attributes.position.array;
        const wrap = (v, o) => o + ((v - o) % MBOX + MBOX) % MBOX;
        for (let i = 0; i < MOTES; i++) {
          const j = i * 3; moteVel[j + 1] += (Math.random() - 0.5) * dt * 0.2; moteVel[j + 1] *= 0.98;
          motePos[j] += (moteVel[j] + wind) * dt; motePos[j + 1] = ((motePos[j + 1] + moteVel[j + 1] * dt) % 6 + 6) % 6; motePos[j + 2] += moteVel[j + 2] * dt;
          disp[j] = wrap(motePos[j], c.x - MBOX / 2); disp[j + 1] = gy + 0.2 + motePos[j + 1]; disp[j + 2] = wrap(motePos[j + 2], c.z - MBOX / 2);   // always a box of specks around you, fixed in the world
        }
        motes.geometry.attributes.position.needsUpdate = true;
      }
    }
    for (const w of waves) if (w.t < w.dur) {
      w.t += dt; const f = Math.min(1, w.t / w.dur), r = 0.5 + w.R * (1 - Math.pow(1 - f, 2.2));
      w.mesh.scale.set(r, 1, r); w.mesh.material.opacity = 0.75 * (1 - f); if (f >= 1) w.mesh.visible = false;
    }
  }
};
