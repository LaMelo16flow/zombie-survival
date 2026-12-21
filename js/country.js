/* THE LAST BREATH — the country round Ashford, filled the way Project Zomboid fills Kentucky: a road out to every
   place, and along the roads, every hundred-odd metres, something to find. Farms with a barn and a silo, lone houses
   with a shed, trailers, a hunters' camp, a pile-up of cars round a jack-knifed truck, a water tower, billboards
   telling people to stay indoors. Each one stands on its own levelled patch of ground (registered before the
   terrain is made) and is built with the same pieces and materials as the town. */
import * as THREE from '../lib/three.module.min.js';
import { heightAt, addFlat, addBox, addCircle, addCullable, biome, WATER, HALF, riverX } from './world.js';
import { LOCATIONS } from './locations.js';
import { rng } from './util.js';
import * as T from './town.js';

const { L, K } = T;
// the roads: waypoints, smoothed. 'end: broken' stops at the river where the bridge came down
export const ROADS = [
  { w: 9, pts: [[-312, 200], [-380, 214], [-460, 250], [-540, 292], [-604, 314]] },                     // Route 4 west to Kerr Farm
  { w: 8, pts: [[60, -244], [56, -320], [30, -410], [0, -500], [-28, -588]] },                          // north, up onto the ridge to Station Kilo
  { w: 8, pts: [[-228, -244], [-270, -320], [-330, -400], [-402, -484]] },                              // north-west to the Great Air Plant
  { w: 8, pts: [[-244, 32], [-320, 10], [-410, -30], [-524, -78]] },                                    // west from Main Street to the Overpass
  { w: 7, pts: [[-156, 200], [-200, 280], [-280, 340], [-360, 362], [-345, 470], [-318, 560], [-303, 606]] },   // south-west, past Harrow End, to the Glasshouse
  { w: 6, pts: [[-360, 362], [-388, 384]] },                                                            // into Harrow End
  { w: 8, pts: [[60, 426], [120, 480], [220, 540], [334, 592]] },                                       // south to Blackmoor Works
  { w: 7, pts: [[345, 52], [330, -60], [310, -200], [290, -350], [272, -526]] },                        // north from Greyhaven to Burnt Pines Lodge
  { w: 7, pts: [[372, 118], [400, 200], [424, 270], [452, 300]], end: 'broken' },                       // east: the river bridge is down
  { w: 7, pts: [[525, 302], [560, 318], [574, 324]] }                                                   // the far bank, on to the Old Pump House
];
// a smooth line through the waypoints, a point every ~6 m
function smooth(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); }
  }
  out.push(pts[pts.length - 1]); return out;
}

let PLAN = null;
const KINDS = [['farm', 26], ['house', 26], ['trailer', 14], ['camp', 9], ['wreck', 10], ['tower', 5], ['billboard', 10]];
const RAD = { farm: 26, house: 16, trailer: 12, camp: 10, wreck: 0, tower: 8, billboard: 0 };
export function planCountry() {
  if (PLAN) return PLAN;
  const r = rng(9090), roads = ROADS.map(R => ({ ...R, line: smooth(R.pts) })), sites = [];
  // a shuffled deck of kinds, so every road gets a mix instead of whatever the dice say
  let deck = []; const pickKind = () => { if (!deck.length) { deck = KINDS.flatMap(([k, w]) => Array(Math.round(w / 2)).fill(k)); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } } return deck.pop(); };
  const okSpot = (x, z, rad) => {
    if (Math.abs(x) > HALF - 80 || Math.abs(z) > HALF - 80 || (Math.abs(x) < 300 && Math.abs(z) < 300)) return false;
    const h = heightAt(x, z), b = biome(x, z); if (h < WATER + 1.6 || b.river > 0.05 || Math.abs(x - riverX(z)) < 70) return false;
    if (LOCATIONS.some(l => Math.hypot(x - l.x, z - l.z) < l.r + rad + 25)) return false;
    if (sites.some(s => Math.hypot(x - s.x, z - s.z) < s.r + rad + 30)) return false;
    let lo = h, hi = h; for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1.4], [1.4, 0]]) { const hh = heightAt(x + dx * (rad * 0.7 + 4), z + dz * (rad * 0.7 + 4)); lo = Math.min(lo, hh); hi = Math.max(hi, hh); }
    if (hi - lo > 9) return false;
    return !roads.some(R => R.line.some(([px, pz]) => Math.hypot(px - x, pz - z) < rad + R.w / 2 + 2));
  };
  for (const R of roads) {
    const L0 = R.line; let acc = 50 + r() * 40, side = r() < 0.5 ? -1 : 1;
    for (let i = 1; i < L0.length; i++) {
      const [ax, az] = L0[i - 1], [bx, bz] = L0[i]; acc -= Math.hypot(bx - ax, bz - az); if (acc > 0) continue;
      acc = 70 + r() * 45; side = -side;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = -dz / l * side, nz = dx / l * side;
      let kind = pickKind(); if (kind === 'billboard' || kind === 'wreck') { const off = kind === 'billboard' ? R.w / 2 + 6 : 0;
        const x = bx + nx * off, z = bz + nz * off; if (Math.abs(x) < 300 && Math.abs(z) < 300) continue;
        if (heightAt(x, z) < WATER + 1) continue;
        sites.push({ kind, x, z, r: 6, yaw: Math.atan2(-nx, -nz), roadYaw: Math.atan2(dx, dz), seed: Math.floor(r() * 1e9) }); continue; }
      const rad = RAD[kind], off = R.w / 2 + rad + 3, x = bx + nx * off, z = bz + nz * off;
      if (!okSpot(x, z, rad)) continue;
      // face the road, squared to the four directions so walls and fences stay straight
      const face = Math.round(Math.atan2(-nx, -nz) / (Math.PI / 2)) * (Math.PI / 2);
      sites.push({ kind, x, z, r: rad, yaw: face, seed: Math.floor(r() * 1e9) });
    }
  }
  // the hills between roads get a few lone places too: camps, a trailer, a water tower
  for (let k = 0; k < 220 && sites.length < 120; k++) {
    const x = (r() - 0.5) * (2 * HALF - 200), z = (r() - 0.5) * (2 * HALF - 200), kind = ['camp', 'trailer', 'tower', 'house', 'farm', 'camp'][Math.floor(r() * 6)], rad = RAD[kind];
    if (okSpot(x, z, rad)) sites.push({ kind, x, z, r: rad, yaw: Math.floor(r() * 4) * Math.PI / 2, seed: Math.floor(r() * 1e9) });
  }
  return (PLAN = { roads, sites });
}
// level each place's ground before the terrain is made
export function registerCountryFlats() { for (const s of planCountry().sites) if (s.r) addFlat(s.x, s.z, s.r); }
// trees stay off the roads and out of yards
let AV = null;
export function countryAvoid(x, z) {
  if (!AV) { AV = new Map(); const put = (px, pz, rr) => { for (let i = Math.floor((px - rr) / 20); i <= Math.floor((px + rr) / 20); i++) for (let j = Math.floor((pz - rr) / 20); j <= Math.floor((pz + rr) / 20); j++) { const k = i + ',' + j; (AV.get(k) || AV.set(k, []).get(k)).push([px, pz, rr]); } };
    const P = planCountry(); for (const R of P.roads) for (const [px, pz] of R.line) put(px, pz, R.w / 2 + 3); for (const s of P.sites) put(s.x, s.z, (s.r || 6) + 4); }
  const l = AV.get(Math.floor(x / 20) + ',' + Math.floor(z / 20)); return !!l && l.some(([px, pz, rr]) => (x - px) ** 2 + (z - pz) ** 2 < rr * rr);
}
export function countryTrees() {
  const out = [], P = planCountry();
  for (const s of P.sites) { const q = rng(s.seed + 5); if (s.kind === 'farm' || s.kind === 'house') for (let k = 0; k < (s.kind === 'farm' ? 3 : 2); k++) { const a = q() * 6.28; out.push({ x: s.x + Math.cos(a) * (s.r + 2), z: s.z + Math.sin(a) * (s.r + 2) }); } }
  return out;
}

/* ---------- Building it ---------- */
const lotAt = (s, lw, ld) => ({ ox: s.x + Math.sin(s.yaw) * ld / 2, oz: s.z + Math.cos(s.yaw) * ld / 2, yaw: s.yaw, lw, ld, seed: s.seed, zone: 'house' });
function house(g, gr, s, lw = 24, ld = 26) {
  const q = rng(s.seed), W = 10 + q() * 3, D = 8.5 + q() * 2, set = 6 + q() * 2, drive = q() < 0.5 ? -1 : 1, hx = -drive * 2.5;
  const lot = { ...lotAt(s, lw, ld), p: { W, D, set, hx, drive } };
  T.buildHouse(g, gr, lot); return lot;
}
// a red barn: walk in through the big doors; hay, feed bins, a loft ladder
T.FURN.hay = (g, c, q) => { for (let k = 0; k < 3; k++) g.box((k - 1) * 0.95, 0.27, (q() - 0.5) * 0.1, 0.9, 0.54, 0.5, 0xa88a50, L.carpet, { ry: (q() - 0.5) * 0.1 });
  g.box(-0.45, 0.8, 0, 0.9, 0.54, 0.5, 0xb0925a, L.carpet); return { w: 2.9, d: 0.6, h: 1.1, search: ['Search the hay', 'farm'] }; };
function barn(g, gr, c, yaw, id, q) {
  const W = 9, D = 13, Hb = 4.4, bd = new T.Bld(g, gr, c.x, c.z, yaw, id, q), red = [0x7a3428, 0x6a3a2e, 0x7a5a44][Math.floor(q() * 3)], E = () => [red, L.plank], I = () => [0x8a7a64, L.plank];
  g.box(0, 0.035, 0, W, 0.05, D, 0x6a5a44, L.plank, { skip: T.NOBOT });
  T.wallRun(bd, 'x', D / 2, -W / 2 - 0.1, W / 2 + 0.1, 0.2, Hb, E, I, [T.door(0, 3.4, 3.3, false)], [], 1, { trim: 0xd8d0c0 });
  T.wallRun(bd, 'x', -D / 2, -W / 2 - 0.1, W / 2 + 0.1, 0.2, Hb, I, E, [T.door(-2, 1.5, 2.15, false)], [], -1, { trim: 0xd8d0c0 });
  for (const sd of [-1, 1]) T.wallRun(bd, 'z', sd * W / 2, -D / 2 + 0.1, D / 2 - 0.1, 0.2, Hb, sd > 0 ? E : I, sd > 0 ? I : E, [T.win(q, 0, 1.2, 1.6, 2.6)], [], sd);
  gr.frame(c.x, T.base(), c.z, yaw + Math.PI / 2); T.gable(gr, D, W, Hb, 0.72, 0x5a5e62, [red, L.plank], 0.5, 0.4, true); gr.frame(c.x, T.base(), c.z, yaw);
  T.furnish(bd, { x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2, wins: {}, clear: [[-2, D / 2 - 3, 2, D / 2], [-3, -D / 2, -1, -D / 2 + 1.5]] }, [{ k: 'hay', walls: 'ew' }, { k: 'hay', walls: 'ew' }, { k: 'bench', walls: 'nsew' }, { k: 'hay', walls: 'nsew' }, { k: 'toolshelf', walls: 'nsew' }]);
  if (q() < 0.5) bd.pick(q() < 0.5 ? 'fuel' : 'wood', 2.5, 0.06, -2);
  bd.inside(-W / 2 - 0.5, -D / 2 - 0.5, W / 2 + 0.5, D / 2 + 0.5, Hb + W / 2 * Math.tan(0.72) + 0.4, Hb);
}
function silo(g, x, z) { const y = T.base(); g.frame(0, 0, 0, 0); g.cyl(x, y + 5.5, z, 2.3, 11, 14, 0x8a8e90, L.metal); g.cone(x, y + 11, z, 2.45, 1.6, 14, 0x6a6e70, L.metal); addCircle(x, z, 2.4); }
function trailer(g, gr, s) {
  const q = rng(s.seed), W = 11, D = 3.6, Ht = 2.5, c = { x: s.x, z: s.z }, bd = new T.Bld(g, gr, c.x, c.z, s.yaw, 'tr' + s.seed, q);
  const col = [0xd8d0bc, 0xb8c0b8, 0xd0c4a4][Math.floor(q() * 3)], E = () => [col, L.metal], I = () => [0xc8bca0, L.plas], xb = 2.2;
  g.box(0, 0.035, 0, W, 0.05, D, T.CARPETC[Math.floor(q() * T.CARPETC.length)], L.carpet, { skip: T.NOBOT });
  T.wallRun(bd, 'x', D / 2, -W / 2 - 0.1, W / 2 + 0.1, 0.16, Ht, E, I, [T.door(-1.5, 1.4, 2.05), T.win(q, -4, 1.2, 1.0, 1.9), T.win(q, 1.0, 1.4, 1.0, 1.9), T.win(q, 4.2, 1.0, 1.0, 1.9)], [xb], 1);
  T.wallRun(bd, 'x', -D / 2, -W / 2 - 0.1, W / 2 + 0.1, 0.16, Ht, I, E, [T.win(q, -2.5, 1.2, 1.0, 1.9)], [xb], -1);
  for (const sd of [-1, 1]) T.wallRun(bd, 'z', sd * W / 2, -D / 2 + 0.08, D / 2 - 0.08, 0.16, Ht, sd > 0 ? E : I, sd > 0 ? I : E, [], [], sd);
  T.wallRun(bd, 'z', xb, -D / 2 + 0.08, D / 2 - 0.08, 0.1, Ht, I, I, [T.door(0, 1.4, 2.05)]);
  gr.box(0, Ht + 0.08, 0, W + 0.2, 0.16, D + 0.2, col, L.metal);
  T.furnish(bd, { x0: -W / 2, x1: xb, z0: -D / 2, z1: D / 2, wins: {}, clear: [[-2.3, 0.4, -0.7, D / 2], [xb - 1.4, -0.8, xb, 0.8]] }, [{ k: 'counter', c: 0xd8d0c0, arg: 2.0, walls: 'ns' }, { k: 'fridge', c: 0xd8d4c8, walls: 'nsw' }, { k: 'sofa', c: T.FABRIC[0], walls: 'ns' }]);
  T.furnish(bd, { x0: xb, x1: W / 2, z0: -D / 2, z1: D / 2, wins: {}, clear: [[xb, -0.8, xb + 1.4, 0.8]] }, [{ k: 'bed', c: T.FABRIC[2], arg: 1.4, walls: 'e' }, { k: 'night', walls: 'ns' }]);
  bd.inside(-W / 2 - 0.3, -D / 2 - 0.3, W / 2 + 0.3, D / 2 + 0.3, Ht + 0.5, Ht);
  g.box(-1.5, 0.12, D / 2 + 0.55, 1.4, 0.24, 0.9, 0x8a8478, L.conc);
  if (q() < 0.6) { const w = T.local({ ox: s.x, oz: s.z, yaw: s.yaw }, 5 * (q() < 0.5 ? -1 : 1), D / 2 + 4); T.car(w.x, w.z, s.yaw + Math.PI / 2 + (q() - 0.5) * 0.4, q); }
}
function camp(g, gr, s) {
  const q = rng(s.seed), y = T.base(); new T.Bld(g, gr, s.x, s.z, s.yaw, 'cp' + s.seed, q);
  for (let k = 0; k < 2 + Math.floor(q() * 2); k++) {   // tents
    const a = k * 2.1 + q(), tx = Math.cos(a) * 4.2, tz = Math.sin(a) * 4.2, ty = a + Math.PI / 2, c = [0x4a5a3a, 0x6a4a2a, 0x3a4a5a, 0x7a6a4a][Math.floor(q() * 4)], h = 1.4, w = 1.3, l = 2.2;
    const cs = Math.cos(ty), sn = Math.sin(ty), P = (lx, ly, lz) => [tx + lx * cs + lz * sn, ly, tz - lx * sn + lz * cs];
    g.tri(P(-w, 0, l / 2), P(w, 0, l / 2), P(0, h, l / 2), c, L.carpet); g.tri(P(w, 0, -l / 2), P(-w, 0, -l / 2), P(0, h, -l / 2), c, L.carpet);
    g.tri(P(w, 0, l / 2), P(w, 0, -l / 2), P(0, h, -l / 2), c, L.carpet); g.tri(P(w, 0, l / 2), P(0, h, -l / 2), P(0, h, l / 2), c, L.carpet);
    g.tri(P(-w, 0, -l / 2), P(-w, 0, l / 2), P(0, h, l / 2), c, L.carpet); g.tri(P(-w, 0, -l / 2), P(0, h, l / 2), P(0, h, -l / 2), c, L.carpet);
    const w2 = T.local({ ox: s.x, oz: s.z, yaw: s.yaw }, tx, tz); addCircle(w2.x, w2.z, 1.1);
    T.search('cpt' + s.seed + k, w2.x, w2.z, 'Search the tent', 'campsite');
  }
  for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; g.box(Math.cos(a) * 0.7, 0.1, Math.sin(a) * 0.7, 0.3, 0.2, 0.25, 0x7a7670, L.conc, { ry: a }); }
  for (let k = 0; k < 3; k++) g.box((q() - 0.5) * 0.6, 0.12, (q() - 0.5) * 0.6, 0.9, 0.1, 0.1, 0x2a2420, L.plank, { ry: q() * 3 });
  for (const a of [0.6, 2.6, 4.4]) g.box(Math.cos(a) * 2, 0.22, Math.sin(a) * 2, 1.6, 0.36, 0.36, 0x6a5440, L.plank, { ry: a + Math.PI / 2 });
  const p = T.local({ ox: s.x, oz: s.z, yaw: s.yaw }, 1.2, 1.6); T.pickup(['food', 'water', 'ammo', 'cloth'][Math.floor(q() * 4)], p.x, y + 0.05, p.z, q() * 6, 'cpk' + s.seed);
}
function wreck(g, gr, s) {
  const q = rng(s.seed), y = T.base(), ry = s.roadYaw ?? s.yaw; g.frame(s.x, y, s.z, ry);
  // a jack-knifed truck across the road, cars piled into it
  const tilt = (q() - 0.5) * 0.15;
  g.box(0, 1.9, -1.5, 2.5, 2.9, 9, [0x8a8e90, 0xa8a49a, 0x6a7a8a][Math.floor(q() * 3)], L.metal, { ry: 0.5, rz: tilt });
  g.box(-2.6, 1.4, 4.0, 2.4, 2.4, 2.4, [0x7a2a24, 0x2a3a5a, 0xd8d0c0][Math.floor(q() * 3)], L.metal, { ry: -0.4 }); g.box(-2.6, 1.9, 4.6, 2.2, 1.0, 0.05, 0x1a2228, L.glass, { ry: -0.4 });
  for (const [wx, wz] of [[-1.1, -4.5], [1.1, -4.5], [-1.1, 1.5], [1.1, 1.5]]) g.box(wx, 0.5, wz, 0.4, 1.0, 1.0, 0x161616, L.conc, { ry: 0.5 });
  const c = Math.cos(ry), sn = Math.sin(ry), W2 = (lx, lz) => ({ x: s.x + lx * c + lz * sn, z: s.z - lx * sn + lz * c });
  const a = W2(0, -1.5); addBox(a.x, a.z, 6, 6, y + 3.2); const b = W2(-2.6, 4); addBox(b.x, b.z, 2.6, 2.6, y + 2.6);
  for (let k = 0; k < 2 + Math.floor(q() * 3); k++) { const p = W2((q() - 0.5) * 12, 6 + q() * 10); T.car(p.x, p.z, ry + (q() - 0.5) * 1.4, q, q() < 0.3); }
  const t = W2(1.6, -6.2); T.search('wk' + s.seed, t.x, t.z, 'Search the truck', 'truck');
  for (let k = 0; k < 2; k++) { const p = W2((q() - 0.5) * 8, (q() - 0.5) * 10); T.pickup(['scrap', 'fuel', 'water', 'food'][Math.floor(q() * 4)], p.x, heightAt(p.x, p.z) + 0.05, p.z, q() * 6, 'wkp' + s.seed + k); }
}
function tower(g, s) {
  const y = T.base(); g.frame(0, 0, 0, 0);
  for (const [dx, dz] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) { g.box(s.x + dx * 0.8, y + 7, s.z + dz * 0.8, 0.3, 14.2, 0.3, 0x6a6e70, L.metal, { rx: dz * 0.03, rz: -dx * 0.03 }); addCircle(s.x + dx * 0.8, s.z + dz * 0.8, 0.25); }
  for (const hy of [4, 9]) { g.box(s.x, y + hy, s.z - 1.8, 3.8, 0.12, 0.12, 0x6a6e70, L.metal); g.box(s.x, y + hy, s.z + 1.8, 3.8, 0.12, 0.12, 0x6a6e70, L.metal); g.box(s.x - 1.8, y + hy, s.z, 0.12, 0.12, 3.8, 0x6a6e70, L.metal); g.box(s.x + 1.8, y + hy, s.z, 0.12, 0.12, 3.8, 0x6a6e70, L.metal); }
  g.cyl(s.x, y + 16.2, s.z, 3.3, 4.4, 16, 0xb8b4a8, L.metal); g.cone(s.x, y + 18.4, s.z, 3.5, 1.6, 16, 0x8a8e90, L.metal);
  g.cyl(s.x, y + 14.05, s.z, 3.6, 0.1, 16, 0x6a6e70, L.metal);
  for (let k = 0; k < 28; k++) g.box(s.x + 2.05, y + 0.4 + k * 0.5, s.z, 0.05, 0.05, 0.5, 0x5a5e60, L.metal);
}
const BILLS = ['KXAF 98.1 · THE SOUND OF ASHFORD COUNTY', 'ASHFORD COUNTY FAIR · JULY 12', 'ASHFORD 5 MILES', 'TRI-COUNTY SUPPLY · HARDWARE & FEED', 'ST. AGNES HOSPITAL · NEXT LEFT', 'KERR FARM FRESH EGGS', 'GAS & GO · NEXT EXIT'];
function billboard(g, s) {
  const q = rng(s.seed), y = heightAt(s.x, s.z), ry = s.yaw;   // the printed side faces the road
  g.frame(s.x, y, s.z, ry);
  for (const dx of [-2.6, 2.6]) g.box(dx, 3.2, -0.2, 0.3, 6.4, 0.3, 0x5a4a3a, L.plank, { skip: T.NOBOT });
  g.box(0, 5.2, -0.3, 8.6, 3.8, 0.2, 0x6a6458, L.plank);
  const c = Math.cos(ry), sn = Math.sin(ry);
  for (const dx of [-2.6, 2.6]) addCircle(s.x + dx * c, s.z - dx * sn, 0.25);
  T.SIGNS.push({ x: s.x - 0.18 * sn, y: y + 5.2, z: s.z - 0.18 * c, w: 8.2, h: 3.4, yaw: ry, text: BILLS[Math.floor(q() * BILLS.length)], bg: [0xd8d0b8, 0x2a3a4a, 0x7a2a24, 0x2a4a3a][Math.floor(q() * 4)] });
}
function brokenBridge(g, pts, w) {   // the deck runs out over the water and stops, rebar hanging off the end
  const [ax, az] = pts[pts.length - 2], [bx, bz] = pts[pts.length - 1], d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d, y = heightAt(bx, bz) + 0.3, ry = Math.atan2(ux, uz);
  g.frame(bx, y, bz, ry);
  g.box(0, -0.25, 11, w + 1, 0.5, 22, 0x9a958c, L.conc); for (const sd of [-1, 1]) g.box(sd * (w / 2 + 0.4), 0.5, 11, 0.25, 1.0, 22, 0x8a857c, L.conc);
  for (const zz of [8, 18]) g.box(0, -3, zz, w - 1, 5.5, 1.2, 0x8a857c, L.conc);
  for (let k = 0; k < 6; k++) g.box(-w / 2 + k * w / 5, -0.6, 22.5, 0.06, 0.06, 1.6, 0x5a3a2a, L.metal, { rx: 0.6 + k * 0.08 });
  const e = { x: bx + ux * 21.5, z: bz + uz * 21.5 }; addBox(e.x, e.z, Math.abs(uz) > 0.5 ? w + 1 : 1, Math.abs(uz) > 0.5 ? 1 : w + 1, y + 1.2);   // don't walk off the end
}

export function buildCountry(scene) {
  const t0 = performance.now(), P = planCountry(), main = T.townMat(), roof = T.townMat(true);
  const rg = new T.Geo();
  for (const R of P.roads) {
    rg.ribbon(R.line, R.w, 0.1, K(L.asph, 0.95), L.asph);
    for (let i = 0; i < R.line.length - 1; i += 2) { const [ax, az] = R.line[i], [bx, bz] = R.line[i + 1]; rg.ribbon([[ax, az], [ax + (bx - ax) * 0.5, az + (bz - az) * 0.5]], 0.12, 0.12, 0xb8a878, L.conc); }
    if (R.end === 'broken') brokenBridge(rg, R.line, R.w);
  }
  if (P.roads.length) scene.add(rg.mesh(main));
  let n = 0;
  for (const s of P.sites) {
    const g = new T.Geo(), gr = new T.Geo(), q = rng(s.seed + 1);
    T.setBase(heightAt(s.x, s.z));
    if (s.kind === 'farm') {
      const lot = house(g, gr, s, 22, 26), b = T.local(lot, (lot.p.drive || 1) * 15, -17); barn(g, gr, b, s.yaw, 'bn' + s.seed, q);
      if (q() < 0.7) { const sp = T.local(lot, -(lot.p.drive || 1) * 14, -24); silo(g, sp.x, sp.z); }
    } else if (s.kind === 'house') house(g, gr, s);
    else if (s.kind === 'trailer') trailer(g, gr, s);
    else if (s.kind === 'camp') camp(g, gr, s);
    else if (s.kind === 'wreck') wreck(g, gr, s);
    else if (s.kind === 'tower') tower(g, s);
    else if (s.kind === 'billboard') billboard(g, s);
    for (const [gg, mat] of [[g, main], [gr, roof]]) if (gg.nv) { const m = gg.mesh(mat); scene.add(m); const bs = m.geometry.boundingSphere; addCullable(m, bs.center.x, bs.center.z, bs.radius, 330); }
    n++;
  }
  T.setBase();
  console.info(`country: ${P.roads.length} roads, ${n} places, ${Math.round(performance.now() - t0)} ms`);
}
