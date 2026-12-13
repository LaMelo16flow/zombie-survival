import * as THREE from '../lib/three.module.min.js';
import { rng, fbm, clamp } from './util.js';
import { toon, merge, windMaterial, groundMaterial, withSee } from './style.js';

let _t = 0; const G_time = () => _t; export const tickWorld = t => { _t = t; };
export const G_grass = [];
/* ---------- Performance: split big instanced meshes into map tiles so only nearby tiles are drawn ---------- */
export const cullables = [];      // { obj, x, z, r, max } — hidden when farther than max from the camera
export function addCullable(obj, x, z, r, max) { cullables.push({ obj, x, z, r, max }); }
let cullT = 0;
export function updateCulling(dt, cam, fogFar = 260, scale = 1) {
  cullT -= dt; if (cullT > 0) return; cullT = 0.25;
  for (const c of cullables) { const d = Math.hypot(c.x - cam.x, c.z - cam.z) - c.r; c.obj.visible = d < Math.min(c.max * scale, fogFar + 30) && (!c.obj.userData.off); }
}
const TILE = 150;
function splitInstanced(scene, im, max = 300) {
  const n = im.count, m = new THREE.Matrix4(), c = new THREE.Color(), p = new THREE.Vector3(), buckets = new Map();
  for (let i = 0; i < n; i++) {
    im.getMatrixAt(i, m); p.setFromMatrixPosition(m);
    const k = Math.floor(p.x / TILE) + ',' + Math.floor(p.z / TILE);
    if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(i);
  }
  const out = [];
  for (const [k, ids] of buckets) {
    const t = new THREE.InstancedMesh(im.geometry, im.material, ids.length);
    ids.forEach((id, j) => { im.getMatrixAt(id, m); t.setMatrixAt(j, m); if (im.instanceColor) { im.getColorAt(id, c); t.setColorAt(j, c); } if (im.userData.where) im.userData.where[id] = [t, j]; });   // where: original instance → its tile mesh (used to fell one tree)
    t.castShadow = im.castShadow; t.receiveShadow = im.receiveShadow;
    t.computeBoundingSphere();               // a tight sphere per tile, so the camera can skip tiles it doesn't see
    scene.add(t); out.push(t);
    const [tx, tz] = k.split(',').map(Number);
    addCullable(t, (tx + 0.5) * TILE, (tz + 0.5) * TILE, TILE * 0.72, max);
  }
  im.dispose?.();
  return out;
}
export const WORLD_SIZE = 1800;          // metres, square, centred on 0,0 (the first 1 km in the middle is the original valley)
export const HALF = WORLD_SIZE / 2;
const SEED = 1337;
export const WATER = 5;                  // lakes fill everything below this height
export const inWater = (x, z) => heightAt(x, z) < WATER - 0.4;

// Flat areas (towns, bases) register here so the terrain levels out under them.
export const flats = [];                 // {x, z, r, h}

/* ---------- THE LAST BREATH map: the ruins of Ashford in the middle, a river to the east,
   a scorched ridge to the north, dust flats to the west, Eden's hills in the far north-east. ---------- */
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const RUINS = 270;                                                   // half-size of the ruined city square
export const riverX = z => 445 + Math.sin(z / 170) * 55 + Math.sin(z / 61) * 12;
export function biome(x, z) {
  const city = (1 - ss(RUINS - 40, RUINS + 30, Math.abs(x))) * (1 - ss(RUINS - 40, RUINS + 30, Math.abs(z)));
  const ridge = ss(430, 560, -z), dust = ss(380, 520, -x) * (1 - ridge * 0.7);
  const eden = 1 - ss(120, 260, Math.hypot(x - 700, z + 660));
  const river = 1 - ss(16, 46, Math.abs(x - riverX(z)));
  return { city, snow: 0, swamp: 0, ridge, dust, eden, river };
}
export const CITY_H = 14;
function rawHeight(x, z) {
  const n = fbm(x / 180, z / 180, SEED, 4);
  let h = 8 + Math.pow(n, 1.5) * 34;
  const edge = Math.max(0, (Math.max(Math.abs(x), Math.abs(z)) - (HALF - 60)) / 60); // mountains at the border
  h += edge * edge * 60;
  const b = biome(x, z);
  if (b.ridge > 0) h += b.ridge * (26 + fbm(x / 80, z / 80, SEED + 9, 3) * 48);                    // the scorched ridge
  if (b.eden > 0) h += b.eden * (18 + fbm(x / 60, z / 60, SEED + 13, 2) * 22);                      // Eden's hills
  if (b.dust > 0) {                                                                                 // dust plain with long wind-blown dunes
    const w = x * 0.8 + z * 0.6 + fbm(x / 90, z / 90, SEED + 5, 2) * 70, ph = (w / 70) % 1, saw = ph < 0 ? ph + 1 : ph;
    const dune = Math.pow(saw < 0.75 ? saw / 0.75 : (1 - saw) / 0.25, 1.6) * 3.2 * ss(0.35, 0.65, fbm(x / 160, z / 160, SEED + 6, 2));   // gentle windward side, steep lee
    h = h * (1 - b.dust) + b.dust * (11 + fbm(x / 50, z / 50, SEED + 4, 2) * 3 + dune);
  }
  if (b.city > 0) h = h * (1 - b.city) + b.city * CITY_H;                                          // flat city ground
  if (b.river > 0) h = h * (1 - b.river) + b.river * (WATER - 1.6);                                // the river channel
  const d = (WATER + 1.5) - h;           // dig lakes deeper so shores are crisp
  if (d > 0) h -= d * d * 0.9;
  return h;
}

export function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const f of flats) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r + 25) {
      const t = clamp((d - f.r) / 25, 0, 1);
      h = f.h + (h - f.h) * t * t;
    }
  }
  return h;
}

export function addFlat(x, z, r) {
  const f = { x, z, r, h: Math.max(rawHeight(x, z), WATER + 1.2) };
  flats.push(f);
  return f;
}

/* ---------- Collision: circles + boxes in a coarse grid ---------- */
const CELL = 20;
const grid = new Map();
const key = (cx, cz) => cx + ',' + cz;
function insert(c, minX, minZ, maxX, maxZ) {
  c.cells = [];
  for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++)
    for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
      const k = key(cx, cz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(c); c.cells.push(k);
    }
}
export function removeCollider(c) {
  for (const k of c.cells || []) { const l = grid.get(k); const i = l ? l.indexOf(c) : -1; if (i >= 0) l.splice(i, 1); }
  c.cells = [];
}
// Oriented box (for walls you can rotate): stored as a box in the rotated frame
export function addOBox(x, z, w, d, rot) {
  const c = { t: 2, x, z, hw: w / 2, hd: d / 2, cs: Math.cos(rot), sn: Math.sin(rot) };
  const r = Math.hypot(w, d) / 2; insert(c, x - r, z - r, x + r, z + r); return c;
}
export function addCircle(x, z, r) { const c = { t: 0, x, z, r }; insert(c, x - r, z - r, x + r, z + r); return c; }
// A roof or ceiling slab: only the camera treats it as solid (people and zombies walk under it).
export function addSlab(x, z, w, d, bottom, top) { const c = { t: 3, x, z, hw: w / 2, hd: d / 2, bottom, top }; insert(c, x - w / 2, z - d / 2, x + w / 2, z + d / 2); return c; }
export function addBox(x, z, w, d, top) { const c = { t: 1, x, z, hw: w / 2, hd: d / 2, top }; insert(c, x - w / 2, z - d / 2, x + w / 2, z + d / 2); return c; }
// Is this point inside something solid and tall (city towers)? Used to stop the camera going through walls.
export function solidAt(x, y, z) {
  const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (list) for (const c of list) {
    if (c.t === 1 && c.top !== undefined && y < c.top && Math.abs(x - c.x) < c.hw + 0.3 && Math.abs(z - c.z) < c.hd + 0.3) return true;
    if (c.t === 3 && !c.off && y > c.bottom && y < c.top && Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd) return true;   // off: the roof of the house you're in
  }
  return false;
}

// Push a moving circle (pos.x/pos.z, radius r) out of obstacles.
// Would something of radius r standing at x,z be inside an obstacle?
export function blockedAt(x, z, r) { const p = { x, z }; collide(p, r); return Math.abs(p.x - x) + Math.abs(p.z - z) > 0.02; }
// Push something of radius r out of every obstacle around it.
// • checks every grid cell the circle touches (no misses at cell borders)
// • up to 3 passes, so being squeezed between two things settles instead of snagging
// • y (optional): things whose top is below your feet don't block you — you're standing on them
const seen = new Set();
function resolve(c, pos, r) {
  if (c.t === 0) {
    const dx = pos.x - c.x, dz = pos.z - c.z, rr = r + c.r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), p = (rr - d) / d; pos.x += dx * p; pos.z += dz * p; return true; }
  } else if (c.t === 2) {
    const rx = pos.x - c.x, rz = pos.z - c.z;
    const lx = rx * c.cs - rz * c.sn, lz = rx * c.sn + rz * c.cs;
    const nx = clamp(lx, -c.hw, c.hw), nz = clamp(lz, -c.hd, c.hd);
    const dx = lx - nx, dz = lz - nz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      let ox = 0, oz = 0;
      if (d2 > 1e-6) { const d = Math.sqrt(d2), p = (r - d) / d; ox = dx * p; oz = dz * p; }
      else { const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz); if (px < pz) ox = Math.sign(lx || 1) * (px + r); else oz = Math.sign(lz || 1) * (pz + r); }
      pos.x += ox * c.cs + oz * c.sn; pos.z += -ox * c.sn + oz * c.cs;
      c.touched = G_time(); return true;
    }
  } else if (c.t === 1) {
    const nx = clamp(pos.x, c.x - c.hw, c.x + c.hw), nz = clamp(pos.z, c.z - c.hd, c.z + c.hd);
    const dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2), p = (r - d) / d; pos.x += dx * p; pos.z += dz * p; }
      else { const px = c.hw - Math.abs(pos.x - c.x), pz = c.hd - Math.abs(pos.z - c.z);
        if (px < pz) pos.x += Math.sign(pos.x - c.x || 1) * (px + r); else pos.z += Math.sign(pos.z - c.z || 1) * (pz + r); }
      return true;
    }
  }
  return false;
}
export function collide(pos, r, y) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false; seen.clear();
    const x0 = Math.floor((pos.x - r) / CELL), x1 = Math.floor((pos.x + r) / CELL), z0 = Math.floor((pos.z - r) / CELL), z1 = Math.floor((pos.z + r) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const list = grid.get(key(cx, cz)); if (!list) continue;
      for (const c of list) {
        if (c.t === 3 || seen.has(c)) continue; seen.add(c);
        if (y !== undefined && c.top !== undefined && y >= c.top - 0.12) continue;
        if (c.bottom !== undefined && (y === undefined || y + 1.6 < c.bottom)) continue;   // v0.49: upstairs things only block people upstairs
        if (resolve(c, pos, r)) moved = true;
      }
    }
    if (!moved) break;
  }
  const lim = HALF - 8;
  pos.x = clamp(pos.x, -lim, lim); pos.z = clamp(pos.z, -lim, lim);
}
// Is a wall (or anything solid) between two points? Used so the Burned can't hit you through walls.
export function wallBetween(ax, az, bx, bz, y) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.floor(d / 0.3), p = { x: 0, z: 0 };
  for (let i = 1; i < n; i++) { const t = i / n; if (t * d < 0.3 || (1 - t) * d < 0.3) continue;
    p.x = ax + (bx - ax) * t; p.z = az + (bz - az) * t; const x0 = p.x, z0 = p.z; collide(p, 0.05, y); if (Math.abs(p.x - x0) + Math.abs(p.z - z0) > 0.01) return true; }
  return false;
}
// The highest top of anything you could stand on at x,z (no higher than maxY), or -Infinity.
export function topAt(x, z, maxY, r = 0.15) {
  const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); let best = -Infinity;
  if (list) for (const c of list) {
    if (c.top === undefined || c.top > maxY || c.top <= best || c.t === 3) continue;
    let inside = false;
    if (c.t === 0) inside = Math.hypot(x - c.x, z - c.z) < c.r + r;
    else if (c.t === 1) inside = Math.abs(x - c.x) < c.hw + r && Math.abs(z - c.z) < c.hd + r;
    else if (c.t === 2) { const rx = x - c.x, rz = z - c.z, lx = rx * c.cs - rz * c.sn, lz = rx * c.sn + rz * c.cs; inside = Math.abs(lx) < c.hw + r && Math.abs(lz) < c.hd + r; }
    if (inside) best = c.top;
  }
  return best;
}
// Give an obstacle a height (absolute y of its top) so you can jump on it, climb it or vault it.
export const withTop = (c, top) => { if (c) c.top = top; return c; };

/* ---------- Building the 3D world (anime style) ---------- */
const C_ASH = new THREE.Color(0x8c8580);
const GRASS = [new THREE.Color(0x6f7c4c), new THREE.Color(0x7d8752), new THREE.Color(0x5c6a42)], DRY = new THREE.Color(0x9a9462), SOIL = new THREE.Color(0x5e4e3c);   // a muted summer county: grass, dry patches, soil
export function buildTerrain(scene) {
  const SEG = 320;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3), surf = new Float32Array(pos.count * 4);   // surf: grass, dirt, asphalt, dust
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const n = fbm(x / 40, z / 40, 99, 2);
    // painted bands rather than smooth noise
    const bm = biome(x, z);
    const ash = fbm(x / 23, z / 23, 41, 2);
    if (bm.city > 0.6) col.set(n > 0.5 ? 0x6c7a4a : 0x5f6e44);   // Ashford's lawns
    else if (h > 46 || bm.ridge > 0.6 && h > 30) col.set(n > 0.5 ? 0x7a766a : 0x625e54);                // rock
    else if (h < WATER + 0.9) col.set(h < WATER - 0.3 ? 0x5a4e40 : 0x8a7c66);                          // river mud / grey sand
    else if (bm.dust > 0.5) { col.set(n > 0.55 ? 0x8e8c5a : 0x7d8250);   // farm fields and meadows
      if (fbm(x / 35, z / 35, 71, 2) > 0.6) col.lerp(SOIL, 0.4); }                         // ploughed strips
    else { col.copy(GRASS[n < 0.42 ? 2 : n < 0.6 ? 0 : 1]);
      const fine = fbm(x / 7, z / 7, 31, 2), dryP = fbm(x / 60, z / 60, 57, 2);
      col.multiplyScalar(0.9 + fine * 0.16);
      if (dryP > 0.58) col.lerp(DRY, Math.min(1, (dryP - 0.58) * 4) * 0.6);              // bleached patches
      if (fine > 0.7 && n < 0.55) col.lerp(SOIL, 0.35); }                                 // bare soil
    let inFlat = false;
    for (const f of flats) { const d = Math.hypot(x - f.x, z - f.z); if (d < f.r) { const path = fbm(x / 9, z / 9, 7, 2); inFlat = true;
      if (bm.city > 0.6) col.set(path > 0.5 ? 0x6e6a66 : 0x625e5a); else col.set(d < f.r * 0.8 && path > 0.55 ? 0x8c7c5c : path > 0.4 ? 0x737a50 : 0x66704a); } }
    colors.set([col.r, col.g, col.b], i * 3);
    // which photo texture shows here: asphalt in the ruins, dust on the flats, dirt on rock, mud and bare patches, dead grass elsewhere
    const sm = (a, b, v) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    const asph = inFlat ? sm(0.45, 0.7, bm.city) : 0, dust = sm(0.35, 0.6, bm.dust) * (1 - asph) * 0.35;   // fields are mostly grass   // town streets are their own meshes; parking lots stay asphalt
    const pan = dust * sm(0.55, 0.65, fbm(x / 35, z / 35, 71, 2));                     // hardpan shows the cracked dirt texture
    const bare = Math.max(h > 46 || h < WATER + 0.9 ? 1 : 0, sm(0.58, 0.75, fbm(x / 30, z / 30, 23, 2)) * 0.7) * (1 - asph - dust);
    surf.set([Math.max(0, 1 - asph - dust - bare), bare + pan, asph, dust - pan], i * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
  geo.computeVertexNormals();
  // One mesh can't be culled, so the ground is cut into TILES×TILES meshes that share the same vertices
  // (same normals, no seams); three.js then skips the tiles that are out of view.
  const TILES = 8, per = SEG / TILES, row = SEG + 1, mat = groundMaterial(), group = new THREE.Group();
  for (let ty = 0; ty < TILES; ty++) for (let tx = 0; tx < TILES; tx++) {
    const idx = [];
    for (let y = ty * per; y < (ty + 1) * per; y++) for (let x = tx * per; x < (tx + 1) * per; x++) {
      const a = y * row + x, b = a + row, c = b + 1, d = a + 1;
      idx.push(a, b, d, b, c, d);                    // same winding as PlaneGeometry
    }
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color', 'surf']) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(idx);
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let y = ty * per; y <= (ty + 1) * per; y++) for (let x = tx * per; x <= (tx + 1) * per; x++) box.expandByPoint(v.fromBufferAttribute(pos, y * row + x));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
  }
  scene.add(group);
  buildWater(scene);
  return group;
}

// Stylised water: deep/shallow colours, white foam where it meets the shore, moving glints.
export const waterUniforms = { time: { value: 0 }, light: { value: 1 } };
function buildWater(scene) {
  const SEG = 200;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, depth = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) depth[i] = WATER - heightAt(pos.getX(i), pos.getZ(i));
  geo.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
  // keep only triangles that touch water (most of the map is dry land, no need to draw it twice)
  const idx = geo.index.array, keep = [];
  for (let i = 0; i < idx.length; i += 3) if (depth[idx[i]] > -0.6 || depth[idx[i + 1]] > -0.6 || depth[idx[i + 2]] > -0.6) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  geo.setIndex(keep); geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    transparent: true, fog: true,
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), waterUniforms),
    vertexShader: `attribute float depth; varying float vDepth; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vDepth = depth; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float time; uniform float light; varying float vDepth; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        if (vDepth < 0.0) discard;
        vec3 shallow = vec3(0.35, 0.80, 0.85), deep = vec3(0.12, 0.42, 0.66);
        vec3 c = mix(shallow, deep, smoothstep(0.3, 3.5, vDepth));
        float wave = sin(vW.x * 0.35 + time * 1.3) * sin(vW.z * 0.31 - time * 1.1);
        float glint = step(0.96, wave) * 0.45;
        float foam = 1.0 - smoothstep(0.05, 0.22, vDepth + sin(vW.x * 0.8 + vW.z * 0.6 + time * 2.0) * 0.04);
        c = mix(c + glint, vec3(1.0), foam);
        c *= mix(vec3(0.16, 0.2, 0.42), vec3(1.0), light);
        gl_FragColor = vec4(c, mix(0.82, 0.95, foam));
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`
  });
  const water = new THREE.Mesh(geo, mat);
  water.position.y = WATER;
  water.renderOrder = 1;
  scene.add(water);
}

// Resource spots you can gather from (trees → wood, big rocks → stone/metal, bushes → berries/herbs)
export const spots = { tree: [], rock: [], bush: [] };
const spotGrid = new Map();
export const treeParts = {};   // the tree instanced meshes (and where each tree went after splitting), for felling.js
export function nearestSpot(kind, x, z, r) {
  if (!spotGrid.has(kind)) { const g = new Map(); for (const s of spots[kind]) { const k = Math.floor(s.x / 10) + ',' + Math.floor(s.z / 10); if (!g.has(k)) g.set(k, []); g.get(k).push(s); } spotGrid.set(kind, g); }
  const g = spotGrid.get(kind), cx = Math.floor(x / 10), cz = Math.floor(z / 10);
  let best = null, bd = r;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of g.get((cx + i) + ',' + (cz + j)) || []) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
  return best;
}

/* ---------- v0.42 nature helpers ----------
  Trees are built from soft lumpy blobs (an indexed sphere pushed in and out by noise, so the surface
  stays smooth) with a vertex-colour gradient: dark and cool underneath, bright on top. Instance colours
  tint each tree, the gradient gives it volume. */
function shade(geo, lo = 0.55, hi = 1.08, yMin = null, yMax = null, jitter = 0.06, seed = 1) {
  const pos = geo.attributes.position; geo.computeBoundingBox();
  const y0 = yMin ?? geo.boundingBox.min.y, y1 = yMax ?? geo.boundingBox.max.y, col = new Float32Array(pos.count * 3);
  const rr = rng(seed);
  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) - y0) / Math.max(0.001, y1 - y0), 0, 1);
    const k = lo + (hi - lo) * Math.pow(t, 0.8) + (rr() - 0.5) * jitter;
    col[i * 3] = k * 0.97; col[i * 3 + 1] = k; col[i * 3 + 2] = k * (0.92 + 0.12 * (1 - t));   // shadows lean blue
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); return geo;
}
const LITE = typeof window !== 'undefined' && 'ontouchstart' in window;   // phones get lighter trees
function lumpy(r, x, y, z, seed, wseg = 10, hseg = 7, amt = 0.18, squash = 0.86) {
  if (LITE) { wseg = Math.max(6, wseg - 2); hseg = Math.max(4, hseg - 1); }
  const g = new THREE.SphereGeometry(r, wseg, hseg), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const n = Math.sin(vx * 3.1 / r + seed) * Math.cos(vz * 2.7 / r + seed * 1.7) + Math.sin(vy * 3.7 / r + seed * 0.6) * 0.6;
    const k = 1 + n * amt;
    pos.setXYZ(i, vx * k, vy * k * squash - (vy < 0 ? r * 0.12 : 0), vz * k);
  }
  g.computeVertexNormals(); g.translate(x, y, z); return g;
}
function jaggedCone(r, h, y, seg, seed) {   // a pine tier with a ragged, drooping rim
  const g = new THREE.ConeGeometry(r, h, seg, 1), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i); if (vy > -h / 2 + 0.01) continue;
    const a = Math.atan2(pos.getZ(i), pos.getX(i)), k = 1 + 0.16 * Math.sin(a * seg + seed);
    pos.setXYZ(i, pos.getX(i) * k, vy - 0.25 * Math.abs(Math.sin(a * seg * 0.5 + seed)), pos.getZ(i) * k);
  }
  g.computeVertexNormals(); g.translate(0, y, 0); return g;
}
// a tuft: four tapered blades leaning out, dark at the root, bright at the tip
function bladeGeo(h, w, lean, rot) {
  const g = new THREE.PlaneGeometry(w, h, 1, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + h / 2) / h; p.setXYZ(i, p.getX(i) * (1 - t * 0.92), t * h, t * t * lean); }
  g.computeVertexNormals(); g.rotateY(rot); return shade(g, 0.5, 1.18, 0, h, 0, 1);
}
const TUFT = merge([bladeGeo(0.5, 0.05, 0.16, 0), bladeGeo(0.4, 0.045, 0.2, 1.6), bladeGeo(0.56, 0.045, 0.14, 3.2), bladeGeo(0.36, 0.05, 0.22, 4.7), bladeGeo(0.44, 0.04, 0.26, 2.4), bladeGeo(0.3, 0.04, 0.3, 5.5)]);   // thin, many blades

/* Dense grass around the player: a grid of 6 m cells that follows you. Each cell's tufts are worked out
   once and cached; only the new row is computed when you cross a cell edge. Tufts fade out toward the
   edge of the patch (in the shader) so there is no hard border. */
const GCELL = 6;
export const nearGrass = {
  init(scene, avoid) {
    const mobile = 'ontouchstart' in window;
    this.R = mobile ? 3 : 5; this.per = mobile ? 45 : 70; this.avoid = avoid; this.cache = new Map(); this.cx = 1e9; this.cz = 1e9;
    const n = (this.R * 2 + 1) ** 2 * this.per;
    const mat = toon(0xffffff, { unique: true, vertexColors: true, side: THREE.DoubleSide });
    this.u = { uCenter: { value: new THREE.Vector2() }, uR: { value: this.R * GCELL } };
    windMaterial(mat, 0.05, 0.35);
    const wind0 = mat.onBeforeCompile, U = this.u;
    mat.onBeforeCompile = sh => { wind0(sh); sh.uniforms.uCenter = U.uCenter; sh.uniforms.uR = U.uR;
      sh.vertexShader = 'uniform vec2 uCenter; uniform float uR;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]); float d = length(ip - uCenter) / uR; transformed *= 1.0 - smoothstep(0.62, 0.98, d); }`); };
    mat.customProgramCacheKey = () => 'neargrass';
    this.mesh = new THREE.InstancedMesh(TUFT, mat, n); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  },
  cell(cx, cz) {
    const k = cx + ',' + cz; let c = this.cache.get(k); if (c) return c;
    const r = rng(((cx * 73856093) ^ (cz * 19349663)) >>> 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const mats = [], cols = [], col = new THREE.Color();
    for (let i = 0; i < this.per; i++) {
      const x = (cx + r()) * GCELL, z = (cz + r()) * GCELL, h = heightAt(x, z), b = biome(x, z);
      if (h < WATER + 0.8 || h > 42 || b.city > 0.4 || b.dust > 0.7 || this.avoid(x, z)) continue;
      if (fbm(x / 14, z / 14, 61, 2) < 0.46) continue;                    // bare patches between clumps
      const sc = 0.55 + r() * 0.6; q.setFromAxisAngle(up, r() * 6.28);
      m.compose(p.set(x, h - 0.04, z), q, s.set(sc, sc * (0.8 + r() * 0.5), sc)); mats.push(...m.elements);
      col.setHSL(0.18 + r() * 0.06, 0.24 + r() * 0.12, 0.22 + r() * 0.1); cols.push(col.r, col.g, col.b);   // summer grass, muted
    }
    c = { m: new Float32Array(mats), c: new Float32Array(cols) };
    if (this.cache.size > 600) this.cache.clear();
    this.cache.set(k, c); return c;
  },
  update(px, pz) {
    if (!this.mesh) return;
    this.u.uCenter.value.set(px, pz);
    const cx = Math.floor(px / GCELL), cz = Math.floor(pz / GCELL);
    if (cx === this.cx && cz === this.cz) return;
    this.cx = cx; this.cz = cz;
    const IM = this.mesh.instanceMatrix.array; let n = 0;
    if (!this.mesh.instanceColor) this.mesh.setColorAt(0, new THREE.Color());
    const IC = this.mesh.instanceColor.array;
    for (let i = -this.R; i <= this.R; i++) for (let j = -this.R; j <= this.R; j++) {
      const c = this.cell(cx + i, cz + j), k = c.m.length / 16;
      IM.set(c.m, n * 16); IC.set(c.c, n * 3); n += k;
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
};
// a broadleaf crown: a dozen jittered leaf clumps round a centre, flattened a little underneath
function leafCrown() {
  const r = rng(SEED + 33), parts = [];
  const clumps = [[0, 5.2, 0, 1.9], [1.3, 4.6, 0.4, 1.4], [-1.2, 4.7, -0.3, 1.45], [0.3, 4.5, 1.3, 1.35], [-0.4, 4.6, -1.3, 1.4], [0.9, 5.9, -0.6, 1.25], [-0.8, 6.0, 0.7, 1.2], [0, 6.6, 0, 1.1], [1.5, 5.4, -1.0, 1.0], [-1.5, 5.3, 1.0, 1.05]];
  for (const [x, y, z, rad] of clumps) { const g = new THREE.IcosahedronGeometry(rad, 1), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const k = 0.82 + r() * 0.3; P.setXYZ(i, P.getX(i) * k, P.getY(i) * k * 0.85, P.getZ(i) * k); }
    g.computeVertexNormals(); parts.push(g.translate(x, y, z)); }
  return merge(parts);
}
// a dead tree's crown: the trunk carries on up, five limbs fork off it, each with two twigs (tapered 5-sided tubes)
function deadBranches() {
  const r = rng(SEED + 31), parts = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), d = new THREE.Vector3();
  const seg = (a, b, r0, r1) => { d.subVectors(b, a); const len = d.length(); q.setFromUnitVectors(up, d.normalize());
    parts.push(new THREE.CylinderGeometry(r1, r0, len, 5, 1, true).translate(0, len / 2, 0).applyQuaternion(q).translate(a.x, a.y, a.z)); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  seg(V(0, 3.1, 0), V(0.12, 6.0, -0.06), 0.19, 0.05);
  for (let i = 0; i < 5; i++) {
    const az = i * 2.4 + r() * 0.5, el = 0.55 + r() * 0.4, len = 1.7 + r() * 1.1, y = 2.7 + i * 0.55 + r() * 0.2;
    const a = V(Math.cos(az) * 0.08, y, Math.sin(az) * 0.08), dir = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), b = a.clone().addScaledVector(dir, len);
    seg(a, b, 0.1, 0.03);
    for (const t of [0.5, 0.82]) { const s0 = a.clone().lerp(b, t), az2 = az + (r() - 0.5) * 1.4, el2 = el + 0.25 + r() * 0.35, l2 = (0.7 + r() * 0.6) * (1.2 - t * 0.4);
      seg(s0, s0.clone().add(V(Math.cos(az2) * Math.cos(el2) * l2, Math.sin(el2) * l2, Math.sin(az2) * Math.cos(el2) * l2)), 0.04, 0.012); }
  }
  return merge(parts);
}
export function buildForest(scene, avoid = () => false, extra = []) {
  nearGrass.init(scene, avoid);
  const r = rng(SEED + 7);
  const dry = (x, z) => heightAt(x, z) > WATER + 0.8;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  // Two tree shapes: tall pines and round "anime" broadleaf trees
  // trunk with a flared root and two branches reaching into the crown (bark darker at the base)
  const trunkGeo = merge([
    shade(new THREE.CylinderGeometry(0.2, 0.34, 3.4, 8).translate(0, 1.7, 0), 0.62, 1.0, 0, 3.4, 0.04, 3),
    shade(new THREE.CylinderGeometry(0.34, 0.55, 0.5, 8).translate(0, 0.2, 0), 0.55, 0.7, 0, 0.5, 0.02, 4),
    shade(new THREE.CylinderGeometry(0.08, 0.14, 1.9, 6).rotateZ(-0.75).translate(0.62, 3.2, 0.1), 0.8, 1.0, 2.4, 4, 0.03, 5),
    shade(new THREE.CylinderGeometry(0.07, 0.12, 1.6, 6).rotateZ(0.8).rotateY(2.2).translate(-0.4, 3.4, -0.45), 0.8, 1.0, 2.6, 4.2, 0.03, 6)
  ]);
  const pineGeo = shade(merge([
    jaggedCone(2.4, 3.2, 3.2, 10, 1), jaggedCone(1.95, 2.8, 4.7, 9, 2), jaggedCone(1.45, 2.4, 6.0, 8, 3), jaggedCone(0.9, 1.9, 7.2, 7, 4)
  ]), 0.5, 1.12, 1.4, 8.2, 0.07, 7);
  // a summer broadleaf: a lumpy crown of leaf clumps (darker underneath)
  const roundGeo = shade(leafCrown(), 0.55, 1.1, 2.6, 7.6, 0.08, 9);
  const N = 2600;
  const trunks = new THREE.InstancedMesh(trunkGeo, toon(0x7a5236, { vertexColors: true, see: true }), N * 2);
  const pines = new THREE.InstancedMesh(pineGeo, withSee(windMaterial(toon(0xffffff, { unique: true, vertexColors: true }), 2.5, 0.028)), N);
  const rounds = new THREE.InstancedMesh(roundGeo, withSee(windMaterial(toon(0xffffff, { unique: true, vertexColors: true }), 2.5, 0.04)), N);
  let nt = 0, np = 0, nr = 0;
  const r2 = rng(SEED + 99);
  for (const t of extra) {   // THE LAST BREATH: trees the town plants (front yards, back yards, the park)
    const h = heightAt(t.x, t.z), sc = 0.7 + r2() * 0.45, pine = r2() < 0.2;
    q.setFromAxisAngle(up, r2() * 6.28); m.compose(p.set(t.x, h - 0.2, t.z), q, s.set(sc, sc, sc));
    if (pine) { pines.setMatrixAt(np, m); pines.setColorAt(np++, c.setHSL(0.3, 0.2, 0.2 + r2() * 0.05)); }
    else { rounds.setMatrixAt(nr, m); rounds.setColorAt(nr++, c.setHSL(0.2 + r2() * 0.06, 0.26, 0.3 + r2() * 0.08)); }
    trunks.setMatrixAt(nt++, m);
    spots.tree.push({ x: t.x, z: t.z, i: spots.tree.length, sc, coll: addCircle(t.x, t.z, 0.5 * sc), trunk: nt - 1, crown: pine ? np - 1 : nr - 1, pine });
  }
  for (let tries = 0; (np + nr) < N * 1.7 && tries < N * 10; tries++) {
    const x = (r() - 0.5) * (WORLD_SIZE - 40), z = (r() - 0.5) * (WORLD_SIZE - 40);
    const density = fbm(x / 120, z / 120, SEED + 3, 2);
    const bm = biome(x, z);
    if (density < 0.56 || bm.city > 0.4 || bm.dust > 0.6 || bm.river > 0.3 || avoid(x, z) || Math.hypot(x, z) < 15 || !dry(x, z)) continue;
    const h = heightAt(x, z);
    if (h > 62) continue;
    const sc = 0.75 + r() * 0.7;
    q.setFromAxisAngle(up, r() * 6.28);
    m.compose(p.set(x, h - 0.2, z), q, s.set(sc, sc, sc));
    const pine = h > 22 || bm.snow > 0.4 || r() < 0.45;
    if (pine && np < N) { pines.setMatrixAt(np, m); pines.setColorAt(np++, c.setHSL(0.28 + r() * 0.05, 0.2, 0.18 + r() * 0.06)); }   // dark green needless
    else if (!pine && nr < N) { rounds.setMatrixAt(nr, m); rounds.setColorAt(nr++, c.setHSL(0.19 + r() * 0.07, 0.26, 0.28 + r() * 0.09)); }
    else continue;
    trunks.setMatrixAt(nt++, m);
    spots.tree.push({ x, z, i: spots.tree.length, sc, coll: addCircle(x, z, 0.5 * sc), trunk: nt - 1, crown: pine ? np - 1 : nr - 1, pine });
  }
  trunks.count = nt; pines.count = np; rounds.count = nr;
  for (const t of [trunks, pines, rounds]) { t.castShadow = true; t.userData.where = []; splitInstanced(scene, t, 330); }
  treeParts.trunk = trunks; treeParts.pine = pines; treeParts.round = rounds;

  // Rocks
  const rockGeo = new THREE.DodecahedronGeometry(1, 1); { const ps = rockGeo.attributes.position, rc = new Float32Array(ps.count * 3); const rr = rng(77);
    for (let i = 0; i < ps.count; i += 3) { const k = 0.9 + rr() * 0.22; for (let j = 0; j < 3; j++) ps.setXYZ(i + j, ps.getX(i + j) * k, ps.getY(i + j) * k, ps.getZ(i + j) * k); }
    rockGeo.computeVertexNormals(); const nr = rockGeo.attributes.normal;
    for (let i = 0; i < ps.count; i++) { const up = nr.getY(i), moss = up > 0.55 ? 1 : 0, sh = 0.75 + 0.3 * (ps.getY(i) + 1) / 2;
      rc.set(moss ? [0.72 * sh, 0.68 * sh, 0.63 * sh] : [sh, sh * 0.98, sh * 0.94], i * 3); } rockGeo.setAttribute('color', new THREE.BufferAttribute(rc, 3)); }
  const rocks = new THREE.InstancedMesh(rockGeo, toon(0xb3ada2, { vertexColors: true }), 750);
  let k = 0;
  for (let i = 0; i < 750; i++) {
    const x = (r() - 0.5) * (WORLD_SIZE - 40), z = (r() - 0.5) * (WORLD_SIZE - 40);
    if (avoid(x, z)) continue;
    const sc = 0.5 + r() * 1.6;
    q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
    m.compose(p.set(x, heightAt(x, z), z), q, s.set(sc, sc * 0.7, sc));
    rocks.setMatrixAt(k++, m);
    if (sc > 1) { withTop(addCircle(x, z, sc * 0.8), heightAt(x, z) + sc * 0.6); spots.rock.push({ x, z, i: spots.rock.length }); }
  }
  rocks.count = k; rocks.castShadow = true;
  splitInstanced(scene, rocks, 260);

  // Grass tufts and flowers
  const blade = TUFT;
  const G = ('ontouchstart' in window) ? 12000 : 26000, grass = new THREE.InstancedMesh(blade, windMaterial(toon(0xffffff, { unique: true, vertexColors: true, side: THREE.DoubleSide }), 0.05, 0.35), G);
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.14, 0).translate(0, 0.55, 0), toon(0xffffff), 3000);
  const PETALS = [0xff8fb1, 0xffffff, 0xffe066, 0xb39cff, 0xff6b6b];
  let g = 0, f = 0;
  for (let i = 0; i < G * 2 && g < G; i++) {
    const x = (r() - 0.5) * (WORLD_SIZE - 60), z = (r() - 0.5) * (WORLD_SIZE - 60);
    const h = heightAt(x, z);
    const gb = biome(x, z);
    if (h < WATER + 1 || h > 40 || gb.city > 0.4 || gb.dust > 0.7 || avoid(x, z)) continue;
    const sc = 0.7 + r() * 0.9;
    q.setFromAxisAngle(up, r() * 6.28);
    m.compose(p.set(x, h, z), q, s.set(sc, sc, sc));
    grass.setMatrixAt(g, m); grass.setColorAt(g++, c.setHSL(0.18 + r() * 0.06, 0.24 + r() * 0.12, 0.22 + r() * 0.1));   // summer grass, muted
    if (f < 3000 && r() < 0) { m.compose(p.set(x + 0.3, h, z + 0.2), q, s.set(1, 1, 1)); flowers.setMatrixAt(f, m); flowers.setColorAt(f++, c.set(PETALS[Math.floor(r() * PETALS.length)])); }
  }
  grass.count = g; flowers.count = f;
  G_grass.push(...splitInstanced(scene, grass, 90), ...splitInstanced(scene, flowers, 90));

  // Berry / herb bushes
  const bushGeo = shade(merge([lumpy(0.8, 0, 0.62, 0, 1.1, 9, 6), lumpy(0.62, 0.6, 0.46, 0.22, 2.3, 8, 6), lumpy(0.56, -0.52, 0.45, -0.2, 3.1, 8, 6)]), 0.55, 1.08, 0, 1.4, 0.07, 12);
  const NB = 1000, bushes = new THREE.InstancedMesh(bushGeo, toon(0xffffff, { vertexColors: true }), NB);
  const dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.1, 0), toon(0xffffff), NB * 4);
  let nb = 0, nd = 0;
  for (let i = 0; i < NB * 4 && nb < NB; i++) {
    const x = (r() - 0.5) * (WORLD_SIZE - 60), z = (r() - 0.5) * (WORLD_SIZE - 60), h = heightAt(x, z);
    const bb = biome(x, z);
    if (h < WATER + 1 || h > 38 || bb.city > 0.4 || bb.dust > 0.7 || avoid(x, z)) continue;
    const herb = r() < 0.4;
    m.compose(p.set(x, h, z), q.setFromAxisAngle(up, r() * 6), s.set(1, 1, 1));
    bushes.setMatrixAt(nb, m); bushes.setColorAt(nb, c.setHSL(herb ? 0.2 : 0.24, herb ? 0.3 : 0.24, herb ? 0.32 : 0.24));   // green scrub; herbs a little brighter
    for (let k = 0; k < 4; k++) { m.compose(p.set(x + (r() - 0.5) * 1.2, h + 0.7 + r() * 0.6, z + (r() - 0.5) * 1.2), q, s.set(1, 1, 1)); dots.setMatrixAt(nd, m); dots.setColorAt(nd++, c.set(herb ? 0xf4f0ff : 0xe8364a)); }
    spots.bush.push({ x, z, i: nb, herb }); nb++;
  }
  bushes.count = nb; dots.count = nd;
  splitInstanced(scene, bushes, 200); splitInstanced(scene, dots, 120);

  // The dust flats: bleached dead trees, sandstone, half-buried car wrecks and lines of old fence posts
  const inDust = (x, z) => biome(x, z).dust > 0.65 && !avoid(x, z) && dry(x, z);
  const pick = () => { for (let t = 0; t < 60; t++) { const x = -HALF + 30 + r() * (HALF - 400), z = (r() - 0.5) * (WORLD_SIZE - 80); if (inDust(x, z)) return [x, z]; } return null; };
  const deadT = new THREE.InstancedMesh(trunkGeo, toon(0xffffff, { vertexColors: true, see: true }), 160); let nd2 = 0;
  for (let i = 0; i < 160; i++) { const at = pick(); if (!at) continue; const [x, z] = at, sc = 0.8 + r() * 0.7;
    m.compose(p.set(x, heightAt(x, z) - 0.4, z), q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3)), s.set(sc, sc, sc));
    deadT.setMatrixAt(nd2, m); deadT.setColorAt(nd2++, c.setHSL(0.08, 0.08, 0.55 + r() * 0.15)); addCircle(x, z, 0.4 * sc); }
  deadT.count = nd2; deadT.castShadow = true; splitInstanced(scene, deadT, 260);
  const stones = new THREE.InstancedMesh(rockGeo, toon(0xffffff, { vertexColors: true }), 260); let ns = 0;
  for (let i = 0; i < 260; i++) { const at = pick(); if (!at) continue; const [x, z] = at, sc = 0.4 + Math.pow(r(), 2) * 2.4;
    m.compose(p.set(x, heightAt(x, z) - sc * 0.3, z), q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), s.set(sc * 1.3, sc * 0.55, sc));
    stones.setMatrixAt(ns, m); stones.setColorAt(ns++, c.setHSL(0.07 + r() * 0.02, 0.3, 0.45 + r() * 0.12)); if (sc > 1) addCircle(x, z, sc); }
  stones.count = ns; stones.castShadow = true; splitInstanced(scene, stones, 260);
  const carGeo = shade(merge([new THREE.BoxGeometry(4.2, 0.9, 1.9).translate(0, 0.75, 0), new THREE.BoxGeometry(2.2, 0.75, 1.7).translate(-0.3, 1.55, 0),
    new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10).rotateX(Math.PI / 2).translate(1.35, 0.42, 0.95), new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10).rotateX(Math.PI / 2).translate(-1.35, 0.42, -0.95)]), 0.5, 1.0, 0, 2, 0.12, 17);
  const cars = new THREE.InstancedMesh(carGeo, toon(0xffffff, { vertexColors: true }), 36); let nc = 0;
  for (let i = 0; i < 36; i++) { const at = pick(); if (!at) continue; const [x, z] = at;
    m.compose(p.set(x, heightAt(x, z) - 0.5 - r() * 0.5, z), q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.35, r() * 6.28, (r() - 0.5) * 0.4)), s.set(1, 1, 1));   // sunk and tilted in the sand
    cars.setMatrixAt(nc, m); cars.setColorAt(nc++, c.setHSL(0.05 + r() * 0.04, 0.45, 0.28 + r() * 0.1)); addCircle(x, z, 2.1); }
  cars.count = nc; cars.castShadow = true; splitInstanced(scene, cars, 260);
  const postGeo = new THREE.BoxGeometry(0.16, 1.3, 0.16).translate(0, 0.65, 0), posts = new THREE.InstancedMesh(postGeo, toon(0xffffff), 400); let npo = 0;
  for (let l = 0; l < 14 && npo < 380; l++) { const at = pick(); if (!at) continue; let [x, z] = at; const a = r() * 6.28, dx = Math.cos(a) * 3.2, dz = Math.sin(a) * 3.2;
    for (let k = 0; k < 26 && npo < 400; k++, x += dx, z += dz) { if (!inDust(x, z) || r() < 0.25) continue;   // gaps where posts fell or got buried
      m.compose(p.set(x, heightAt(x, z) - r() * 0.6, z), q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.4, r(), (r() - 0.5) * 0.4)), s.set(1, 0.6 + r() * 0.5, 1));
      posts.setMatrixAt(npo, m); posts.setColorAt(npo++, c.setHSL(0.07, 0.2, 0.3 + r() * 0.12)); } }
  posts.count = npo; posts.castShadow = true; splitInstanced(scene, posts, 200);
}
