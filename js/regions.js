import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { biome, heightAt, addBox, CITY_H, HALF, RUINS, addCullable } from './world.js';
import { nearLocation } from './locations.js';
import { paint, merge, toon, grimy } from './style.js';
import { rng } from './util.js';
import { banner } from './ui.js';
import { ARMOR } from './items.js';

/*
  THE BIGGER WORLD — three new regions around the original valley:
  • Kessler City (east): roads, tall towers, lots of zombies and the best scrap, metal and ammo.
  • The Frozen North (north): snowy peaks, falling snow, frozen zombies — and the cold: keep warm
    with armour, a campfire or a car, or you start freezing.
  • The Drowned Marsh (south-west): half-flooded bog, thick fog, drowned zombies, herbs and boars.
*/
const VC = grimy();   // weathered: grime from a concrete photo texture

/* ---------- City: road grid + towers ---------- */
function buildCity(scene) {
  const r = rng(77), g = [], roads = [];
  const X0 = -RUINS + 20, X1 = RUINS - 20, Z0 = -RUINS + 20, Z1 = RUINS - 20, STEP = 60;   // THE LAST BREATH: Ashford's ruins fill the middle of the map
  // roads (flat strips just above the ground) with lane lines
  for (let x = X0; x <= X1; x += STEP) { roads.push(paint(new THREE.BoxGeometry(10, 0.1, Z1 - Z0).translate(x, CITY_H + 0.06, 0), 0x3d4148)); for (let z = Z0; z < Z1; z += 8) if (r() > 0.3) roads.push(paint(new THREE.BoxGeometry(0.25, 0.12, 3.5).translate(x, CITY_H + 0.08, z), 0x8e887c)); }   // faded, worn-away lane lines
  for (let z = Z0; z <= Z1; z += STEP) roads.push(paint(new THREE.BoxGeometry(X1 - X0 + 10, 0.1, 10).translate((X0 + X1) / 2, CITY_H + 0.06, z), 0x3d4148));
  const rm = new THREE.Mesh(merge(roads), VC); rm.receiveShadow = true; scene.add(rm);
  // towers on each block (skip places like downtown that have their own buildings)
  const COLS = [0x6e6a66, 0x8a7c6c, 0x5e5c5a, 0x7a6e64, 0x4e4c4c, 0x8a6e5e, 0x686258];   // soot-stained concrete
  const win = (x, z, ww, d, h) => { for (let fy = 3; fy < h - 1; fy += 3.4) for (const s of [-1, 1]) {   // window bands
      g.push(paint(new THREE.BoxGeometry(ww * 0.86, 1.2, 0.12).translate(x, CITY_H + fy, z + s * (d / 2 + 0.03)), r() < 0.04 ? 0xc86a2a : 0x1c1a1a));
      g.push(paint(new THREE.BoxGeometry(0.12, 1.2, d * 0.86).translate(x + s * (ww / 2 + 0.03), CITY_H + fy, z), r() < 0.04 ? 0xc86a2a : 0x1c1a1a));   // dark, broken windows; a few still burn
    } };
  const holes = (x, z, ww, d, h) => { for (let k = Math.floor(r() * 4); k > 0; k--) {   // blast holes torn through the walls, scorched round the edge
      const s = r() < 0.5 ? -1 : 1, onX = r() < 0.5, hw = 2 + r() * 4, hh = 2 + r() * 4, y = CITY_H + 2 + r() * Math.max(0, h - 6), u = (r() - 0.5) * ((onX ? d : ww) - hw);
      const geo = onX ? new THREE.BoxGeometry(0.3, hh, hw).translate(x + s * (ww / 2 + 0.05), y, z + u) : new THREE.BoxGeometry(hw, hh, 0.3).translate(x + u, y, z + s * (d / 2 + 0.05));
      g.push(paint(geo, 0x0e0c0b));
      g.push(paint((onX ? new THREE.BoxGeometry(0.2, hh + 1.4, hw + 1.4).translate(x + s * (ww / 2 + 0.02), y, z + u) : new THREE.BoxGeometry(hw + 1.4, hh + 1.4, 0.2).translate(x + u, y, z + s * (d / 2 + 0.02))), 0x2e2a28));
    } };
  const mound = (x, z, rad, ht) => {   // a heap of broken concrete: a squashed rock plus loose chunks and a few slabs
    const m = new THREE.DodecahedronGeometry(1, 1); m.scale(rad, ht, rad * (0.7 + r() * 0.5)); m.rotateY(r() * 6); m.translate(x, CITY_H - ht * 0.25, z);
    g.push(paint(m, COLS[Math.floor(r() * COLS.length)]));
    for (let k = 0; k < 5 + rad; k++) { const a = r() * 6.28, d2 = rad * (0.5 + r() * 0.7), c = 0.5 + r() * 1.4;
      g.push(paint(new THREE.BoxGeometry(c * 1.6, c * 0.5, c).rotateX(r() - 0.5).rotateY(r() * 3).rotateZ(r() - 0.5).translate(x + Math.cos(a) * d2, CITY_H + 0.2 + r() * ht * 0.5, z + Math.sin(a) * d2), 0x625e58)); }
    for (let k = 0; k < 2; k++) g.push(paint(new THREE.BoxGeometry(4 + r() * 3, 0.35, 2.5 + r() * 2).rotateZ(0.3 + r() * 0.5).rotateY(r() * 6).translate(x + (r() - 0.5) * rad, CITY_H + ht * 0.4, z + (r() - 0.5) * rad), 0x6a655e));
    for (let k = 0; k < 4; k++) g.push(paint(new THREE.CylinderGeometry(0.05, 0.05, 2 + r() * 2, 4).rotateZ(r() * 1.2 - 0.6).rotateX(r() * 1.2 - 0.6).translate(x + (r() - 0.5) * rad, CITY_H + ht * 0.6 + 0.8, z + (r() - 0.5) * rad), 0x3a2a20));   // bent rebar
    addBox(x, z, rad * 1.2, rad * 1.2, CITY_H + ht * 0.6);   // low enough at the edges to climb over the top
  };
  for (let bx = X0; bx < X1; bx += STEP) for (let bz = Z0; bz < Z1; bz += STEP) {
    const cx = bx + STEP / 2, cz = bz + STEP / 2;
    if (nearLocation(cx, cz, 10) || biome(cx, cz).city < 0.7) continue;
    const n = r() < 0.5 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const w = 14 + r() * 14, d = 14 + r() * 14, h = 8 + Math.pow(r(), 1.6) * 40;
      const x = cx + (n === 2 ? (i ? 11 : -11) : 0), z = cz + (r() - 0.5) * 8, col = COLS[Math.floor(r() * COLS.length)];
      const ww = n === 2 ? Math.min(w, 20) : w;
      if (r() < 0.32) {   // collapsed: one corner of the building has come down into a heap of rubble
        const sx = r() < 0.5 ? -1 : 1, sz = r() < 0.5 ? -1 : 1, fa = 0.5 + r() * 0.2, aw = ww * fa, bw = ww - aw, lh = h * (0.25 + r() * 0.3);
        const ax = x - sx * bw / 2, bxx = x + sx * aw / 2, bd = d * 0.5, bz2 = z - sz * d / 4;
        g.push(paint(new THREE.BoxGeometry(aw, h, d).translate(ax, CITY_H + h / 2, z), col)); win(ax, z, aw, d, h); holes(ax, z, aw, d, h);
        g.push(paint(new THREE.BoxGeometry(bw, lh, bd).translate(bxx, CITY_H + lh / 2, bz2), col)); win(bxx, bz2, bw, bd, lh);
        for (let k = 0; k < 3; k++) { const jw = bw * (0.2 + r() * 0.3), jh = 1 + r() * 3;   // jagged broken top on the low wing
          g.push(paint(new THREE.BoxGeometry(jw, jh, bd * (0.3 + r() * 0.6)).translate(bxx + (r() - 0.5) * (bw - jw), CITY_H + lh + jh / 2, bz2 + (r() - 0.5) * bd * 0.4), col)); }
        for (let fy = 3.4; fy < h - 2; fy += 3.4) if (r() < 0.7) { const len = 1 + r() * Math.min(5, bw * 0.6);   // floor slabs left hanging out of the torn face
          g.push(paint(new THREE.BoxGeometry(len, 0.35, d * (0.3 + r() * 0.6)).rotateZ(sx * (r() * 0.25)).translate(ax + sx * (aw / 2 + len / 2 - 0.2), CITY_H + fy, z + (r() - 0.5) * d * 0.3), 0x8a847a)); }
        g.push(paint(new THREE.BoxGeometry(aw + 0.6, 0.6, d + 0.6).translate(ax, CITY_H + h + 0.3, z), 0x4a4f57));
        addBox(ax, z, aw, d, CITY_H + h); addBox(bxx, bz2, bw, bd, CITY_H + lh);
        mound(bxx, z + sz * d / 4, Math.max(4, Math.min(bw, d / 2) * 0.6), 2 + Math.min(h * 0.12, 5));
        continue;
      }
      g.push(paint(new THREE.BoxGeometry(ww, h, d).translate(x, CITY_H + h / 2, z), col));
      g.push(paint(new THREE.BoxGeometry(ww + 0.6, 0.6, d + 0.6).translate(x, CITY_H + h + 0.3, z), 0x4a4f57));
      win(x, z, ww, d, h); holes(x, z, ww, d, h);
      if (r() < 0.45) {   // a broken top: a jagged stump of the upper floors
        const sw = ww * (0.4 + r() * 0.4), sd = d * (0.4 + r() * 0.4), sh = 2 + r() * 6;
        g.push(paint(new THREE.BoxGeometry(sw, sh, sd).translate(x + (r() - 0.5) * (ww - sw), CITY_H + h + sh / 2, z + (r() - 0.5) * (d - sd)), col));
      }
      addBox(x, z, ww, d, CITY_H + h);
    }
  }
  // the streets: small rubble heaps that spilled off the buildings, loose chunks, and burnt-out cars
  const CAR = [0x3a2a22, 0x4a3226, 0x2e2622, 0x5a3a28];
  for (let k = 0; k < 560; k++) {
    const onX = r() < 0.5, line = (onX ? X0 : Z0) + Math.floor(r() * ((X1 - X0) / STEP + 1)) * STEP, along = (r() - 0.5) * (X1 - X0), off = (r() < 0.5 ? -1 : 1) * (1.5 + r() * 5);   // mostly toward the kerbs
    const x = onX ? line + off : along, z = onX ? along : line + off;
    if (nearLocation(x, z, 4) || biome(x, z).city < 0.7) continue;
    const kind = r();
    if (kind < 0.25) mound(x, z, 2.5 + r() * 2, 1 + r() * 1.2);
    else if (kind < 0.55) {   // a burnt car, skewed across the lane
      const a = (onX ? Math.PI / 2 : 0) + (r() - 0.5) * 1.2, c = CAR[Math.floor(r() * CAR.length)];
      const car = merge([paint(new THREE.BoxGeometry(4.3, 0.9, 1.9).translate(0, 0.7, 0), c), paint(new THREE.BoxGeometry(2.2, 0.7, 1.7).translate(-0.3, 1.5, 0), 0x1a1614),
        paint(new THREE.CylinderGeometry(0.4, 0.4, 2.0, 8).rotateX(Math.PI / 2).translate(1.4, 0.35, 0), 0x141210), paint(new THREE.CylinderGeometry(0.4, 0.4, 2.0, 8).rotateX(Math.PI / 2).translate(-1.4, 0.35, 0), 0x141210)]);
      car.rotateZ((r() - 0.5) * 0.12); car.rotateY(a); car.translate(x, CITY_H, z); g.push(car);
      const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a)); addBox(x, z, 4.3 * ca + 1.9 * sa, 4.3 * sa + 1.9 * ca, CITY_H + 1.8);
    } else for (let j = 0; j < 6; j++) { const c = 0.3 + r() * 0.8;   // a scatter of loose chunks
      g.push(paint(new THREE.BoxGeometry(c * 1.5, c * 0.6, c).rotateY(r() * 3).rotateX(r() - 0.5).translate(x + (r() - 0.5) * 5, CITY_H + c * 0.25, z + (r() - 0.5) * 5), 0x6e6862)); }
  }
  // merge in chunks so no single mesh gets too large
  // one mesh per city block row-chunk, each hidden when far away
  for (let i = 0; i < g.length; i += 160) { const m = new THREE.Mesh(merge(g.slice(i, i + 160)), VC); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere; addCullable(m, bs.center.x, bs.center.z, bs.radius, 380); }
}

/* ---------- Falling snow (follows the camera) ---------- */
let snow, snowPos;
const NS = 1200, BOX = 40;
function buildSnow(scene) {
  const geo = new THREE.BufferGeometry(); snowPos = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) snowPos.set([Math.random() * BOX, Math.random() * 24, Math.random() * BOX], i * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 3, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  snow.frustumCulled = false; scene.add(snow);
}

const NAMES = { city: ['The Ruins of Ashford', 'Toxic air. Full of the Burned — and of what people left behind'], ridge: ['The Scorched Ridge', 'High ground. The Iron Order watches from here'], dust: ['The Dust Flats', 'Open ground. Nowhere to hide from an ash storm'] };
let current = null;

export const regionSystem = {
  init() {
    buildCity(G.scene); buildSnow(G.scene);
    G.regionFx = { fog: 0, snow: 0, city: 0 };
    G.biomeAt = biome;
  },
  update(dt) {
    const P = G.player.pos, b = biome(P.x, P.z), fx = G.regionFx;
    fx.fog += ((b.swamp * 0.75) - fx.fog) * Math.min(1, dt);
    fx.snow += ((b.snow > 0.3 ? b.snow : 0) - fx.snow) * Math.min(1, dt);
    fx.city = b.city;
    // entering a region shows its name once per visit
    const now = b.city > 0.6 ? 'city' : b.ridge > 0.6 ? 'ridge' : b.dust > 0.6 ? 'dust' : null;
    if (now !== current) { current = now; if (now) { banner(NAMES[now][0], NAMES[now][1], 3.5); G.save.world.regions = G.save.world.regions || []; if (!G.save.world.regions.includes(now)) { G.save.world.regions.push(now); G.addXP?.(60); } } }
    // snowfall
    snow.material.opacity = fx.snow * 0.9; snow.visible = fx.snow > 0.03;
    if (snow.visible) {
      for (let i = 0; i < NS; i++) {
        const o = i * 3; snowPos[o + 1] -= dt * (2.2 + (i % 5) * 0.3); snowPos[o] += Math.sin(G.time + i) * dt * 0.6;
        if (snowPos[o + 1] < 0) { snowPos[o + 1] += 24; snowPos[o] = Math.random() * BOX; snowPos[o + 2] = Math.random() * BOX; }
      }
      snow.geometry.attributes.position.needsUpdate = true;
      const c = G.camera.position; snow.position.set(c.x - BOX / 2, c.y - 12, c.z - BOX / 2);
    }
    // the cold
    const st = G.save.stats; if (st.warmth === undefined) st.warmth = 100;
    const night = G.save.world.hour >= 20 || G.save.world.hour < 6;
    const nearFire = G.nearStation?.('fire') || G.driving;
    const armour = (ARMOR[G.save.inv.armor] || ARMOR.none).block;   // jackets keep you warm too
    if (b.snow > 0.5 && !nearFire) st.warmth = Math.max(0, st.warmth - dt * (1.6 + (night ? 1.2 : 0) + (G.weather?.rain || 0)) * (1 - armour * 1.3));
    else st.warmth = Math.min(100, st.warmth + dt * (nearFire ? 8 : 2.5));
    if (st.warmth <= 0) { G.player.hurt(dt * 2, 'cold'); if (!this.warned) { G.toast?.('You are freezing! Find a fire or get in a car.', 3); this.warned = true; } }
    else if (st.warmth > 30) this.warned = false;
  }
};
